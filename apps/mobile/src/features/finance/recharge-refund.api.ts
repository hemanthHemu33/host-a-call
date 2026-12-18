import { z } from 'zod';
import {
  requestSamvadApi,
  SamvadApiError,
} from '@/features/auth/samvad-auth.api';
import {
  paymentRequest,
  type PaymentRequestContext,
} from './caller-payment.api';

const accountId = z.string().regex(/^[a-f\d]{24}$/i);
const orderId = z.string().regex(/^order_[A-Za-z0-9_-]{1,94}$/);
const amount = z.number().int().min(2000).max(1_000_000);
const requestSchema = z
  .object({
    id: accountId,
    customerId: accountId,
    orderId,
    amountPaise: amount,
    reason: z.string().min(8).max(500),
    status: z.enum(['REQUESTED', 'PROPOSED', 'APPROVED', 'REJECTED']),
    revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    decisionReason: z.string().min(8).max(500).nullable(),
    refundStatus: z
      .enum(['QUEUED', 'SUBMITTED', 'PROCESSED', 'REVIEW'])
      .nullable(),
  })
  .refine(
    (row) =>
      (row.status === 'APPROVED') === (row.refundStatus !== null) &&
      (row.status === 'REJECTED') === (row.decisionReason !== null),
  );
const offerSchema = z
  .object({
    customerId: accountId,
    orderId,
    amountPaise: amount,
    eligible: z.boolean(),
    blockedReason: z.string().min(1).max(1000).nullable(),
    request: requestSchema.nullable(),
  })
  .refine(
    (offer) =>
      offer.eligible === (offer.blockedReason === null) &&
      (!offer.request ||
        (offer.request.customerId === offer.customerId &&
          offer.request.orderId === offer.orderId &&
          offer.request.amountPaise === offer.amountPaise &&
          (!offer.eligible || offer.request.status === 'REJECTED'))),
  );
const inputSchema = z.object({
  requestId: z.uuidv4(),
  reason: z.string().trim().min(8).max(500),
});
export type RechargeRefundOffer = z.infer<typeof offerSchema>;

export async function getRechargeRefundOffer(
  paymentOrderId: string,
  customerId: string,
  context: PaymentRequestContext = {},
) {
  orderId.parse(paymentOrderId);
  accountId.parse(customerId);
  const response = await paymentRequest(
    (accessToken, signal) =>
      requestSamvadApi<unknown>({
        accessToken,
        signal,
        method: 'GET',
        cache: 'no-store',
        path: `payments/orders/${paymentOrderId}/refund-request`,
      }),
    context,
  );
  const result = offerSchema.safeParse(response);
  if (
    !result.success ||
    result.data.customerId !== customerId ||
    result.data.orderId !== paymentOrderId
  )
    throw new SamvadApiError(
      'The refund request could not be confirmed. Refresh this transaction.',
      502,
    );
  return result.data;
}

export async function createRechargeRefundRequest(
  paymentOrderId: string,
  customerId: string,
  input: z.infer<typeof inputSchema>,
  context: PaymentRequestContext = {},
) {
  orderId.parse(paymentOrderId);
  accountId.parse(customerId);
  const body = inputSchema.parse(input);
  const response = await paymentRequest(
    (accessToken, signal) =>
      requestSamvadApi<unknown>({
        accessToken,
        signal,
        method: 'POST',
        cache: 'no-store',
        path: `payments/orders/${paymentOrderId}/refund-requests`,
        body,
      }),
    context,
  );
  const result = requestSchema.safeParse(response);
  if (
    !result.success ||
    result.data.customerId !== customerId ||
    result.data.orderId !== paymentOrderId ||
    result.data.reason !== body.reason
  )
    throw new SamvadApiError(
      'The refund request outcome could not be confirmed. Refresh this transaction before trying again.',
      502,
    );
  return result.data;
}
