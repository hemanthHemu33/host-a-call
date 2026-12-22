import { z } from 'zod';
import {
  requestSamvadApi,
  SamvadApiError,
  verifySamvadPayment,
} from '@/features/auth/samvad-auth.api';
import { assertOtpRequestActive } from '@/features/auth/otp-request';
import { assertProfileOwner } from '@/features/auth/profile-request';
import {
  getSamvadSessionVersion,
  withSamvadTokenRefresh,
} from '@/features/auth/samvad-session.storage';

const orderIdSchema = z.string().regex(/^order_[A-Za-z0-9_-]{1,94}$/);
const orderSchema = z
  .object({
    orderId: orderIdSchema,
    customerId: z.string().min(1),
    amountPaise: z.number().int().positive().max(1_000_000),
    currency: z.literal('INR'),
    paymentId: z
      .string()
      .regex(/^pay_[A-Za-z0-9_-]{1,94}$/)
      .nullable(),
    razorpayKeyId: z.string().max(256),
    status: z.enum([
      'CREATED',
      'CAPTURED',
      'CAPTURED_FORFEITED',
      'FAILED',
      'REFUND_PENDING',
      'REFUNDED',
    ]),
    nextCheckAtIso: z.iso.datetime().nullable(),
    walletCreditedPaise: z
      .number()
      .int()
      .nonnegative()
      .max(1_000_000)
      .optional(),
    debtRepaidPaise: z.number().int().nonnegative().max(1_000_000).optional(),
    refundReason: z
      .enum(['WALLET_OVERFLOW', 'CUSTOMER_REQUEST'])
      .nullable()
      .optional(),
  })
  .refine(
    (value) =>
      ![
        'CAPTURED',
        'CAPTURED_FORFEITED',
        'REFUND_PENDING',
        'REFUNDED',
      ].includes(value.status) || value.paymentId !== null,
  )
  .refine(
    (value) =>
      (value.walletCreditedPaise === undefined &&
        value.debtRepaidPaise === undefined) ||
      (value.walletCreditedPaise !== undefined &&
        value.debtRepaidPaise !== undefined &&
        value.walletCreditedPaise + value.debtRepaidPaise <=
          value.amountPaise &&
        (value.status !== 'CAPTURED' ||
          value.walletCreditedPaise + value.debtRepaidPaise ===
            value.amountPaise)),
  );
export type CallerPaymentOrder = z.infer<typeof orderSchema>;
export type PaymentRequestContext = {
  accountId?: string;
  signal?: AbortSignal;
  sessionVersion?: number;
};

export async function paymentRequest<T>(
  operation: (token: string, signal: AbortSignal) => Promise<T>,
  context: PaymentRequestContext,
) {
  assertOtpRequestActive(context.signal);
  const version = context.sessionVersion ?? getSamvadSessionVersion();
  const assertOwner = () => {
    if (context.accountId !== undefined)
      assertProfileOwner({
        userId: context.accountId,
        role: 'customer',
        version,
      });
  };
  assertOwner();
  const controller = new AbortController();
  let rejectCancelled!: (error: Error) => void;
  const cancelled = new Promise<never>((_resolve, reject) => {
    rejectCancelled = reject;
  });
  const abort = () => {
    controller.abort();
    const error = new Error('Payment confirmation was cancelled.');
    error.name = 'AbortError';
    rejectCancelled(error);
  };
  context.signal?.addEventListener('abort', abort, { once: true });
  const deadline = setTimeout(() => {
    controller.abort();
    rejectCancelled(
      new SamvadApiError(
        'Payment confirmation is taking longer than expected. Check this order again shortly.',
        503,
      ),
    );
  }, 30_000);
  try {
    const work = withSamvadTokenRefresh(
      (accessToken) => {
        assertOwner();
        return operation(accessToken, controller.signal);
      },
      controller.signal,
      version,
    );
    const { result } = await Promise.race([work, cancelled]);
    assertOwner();
    assertOtpRequestActive(controller.signal);
    return result;
  } finally {
    clearTimeout(deadline);
    context.signal?.removeEventListener('abort', abort);
  }
}
async function requestOrder(
  orderId: string,
  reconcile: boolean,
  context: PaymentRequestContext,
) {
  orderIdSchema.parse(orderId);
  const result = await paymentRequest(
    (accessToken, signal) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method: reconcile ? 'POST' : 'GET',
        path: `payments/orders/${orderId}${reconcile ? '/reconcile' : ''}`,
        signal,
      }),
    context,
  );
  const parsed = orderSchema.safeParse(result);
  if (!parsed.success || parsed.data.orderId !== orderId)
    throw new SamvadApiError(
      'Payment status could not be confirmed. Please check this order again.',
      502,
    );
  return parsed.data;
}
export const getCallerPaymentOrder = (
  orderId: string,
  context: PaymentRequestContext = {},
) => requestOrder(orderId, false, context);
export const reconcileCallerPaymentOrder = (
  orderId: string,
  context: PaymentRequestContext = {},
) => requestOrder(orderId, true, context);
export const verifyCallerPayment = async (
  callback: { orderId: string; paymentId: string; signature: string },
  context: PaymentRequestContext = {},
) => {
  const result = await paymentRequest(
    (token, signal) => verifySamvadPayment(token, callback, signal),
    context,
  );
  if (
    result.success !== (result.status === 'CAPTURED') ||
    result.orderId !== callback.orderId ||
    result.paymentId !== callback.paymentId
  )
    throw new SamvadApiError(
      'The API did not confirm this payment. Please check this order again.',
      502,
    );
  return result;
};
