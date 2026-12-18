import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialAuthStore, useAuthStore } from '@/store/auth.store';
const session = vi.hoisted(() => ({ version: 7 }));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  getSamvadSessionVersion: () => session.version,
  assertSamvadSessionVersion: (expected: number) => {
    if (expected !== session.version)
      throw Object.assign(new Error('Session changed'), { name: 'AbortError' });
  },
  withSamvadTokenRefresh: async <T>(
    operation: (token: string) => Promise<T>,
    signal?: AbortSignal,
    expected = session.version,
  ) => {
    const check = () => {
      if (signal?.aborted || expected !== session.version) {
        const error = new Error('Session changed');
        error.name = 'AbortError';
        throw error;
      }
    };
    check();
    const result = await operation('synthetic-access');
    check();
    return { result };
  },
}));
import {
  getCallerPaymentOrder,
  reconcileCallerPaymentOrder,
  verifyCallerPayment,
  paymentRequest,
} from './caller-payment.api';
import {
  getRechargeRefundOffer,
  createRechargeRefundRequest,
} from './recharge-refund.api';

const stored = () => ({
  orderId: 'order_1',
  customerId: 'caller_1',
  amountPaise: 2000,
  currency: 'INR',
  paymentId: null,
  razorpayKeyId: 'rzp_test_public',
  status: 'CREATED',
  nextCheckAtIso: null,
});
describe('owned Caller payment recovery API', () => {
  it('preserves a confirmed capture allocation between debt and wallet cash', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ...stored(),
            status: 'CAPTURED',
            paymentId: 'pay_1',
            walletCreditedPaise: 1000,
            debtRepaidPaise: 1000,
          }),
          { status: 200 },
        ),
      ),
    );
    expect(await getCallerPaymentOrder('order_1')).toMatchObject({
      walletCreditedPaise: 1000,
      debtRepaidPaise: 1000,
    });
  });
  it.each([
    { walletCreditedPaise: 1000 },
    { walletCreditedPaise: 1000, debtRepaidPaise: -1 },
    { walletCreditedPaise: 1000, debtRepaidPaise: 1001 },
    { walletCreditedPaise: 1000, debtRepaidPaise: 999 },
    { walletCreditedPaise: '1000', debtRepaidPaise: 1000 },
  ])('rejects inconsistent capture allocation %j', async (allocation) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ...stored(),
            status: 'CAPTURED',
            paymentId: 'pay_1',
            ...allocation,
          }),
          { status: 200 },
        ),
      ),
    );
    await expect(getCallerPaymentOrder('order_1')).rejects.toThrow(
      'could not be confirmed',
    );
  });
  const customerId = '690000000000000000000001';
  const refund = () => ({
    id: '690000000000000000000002',
    customerId,
    orderId: 'order_1',
    amountPaise: 2000,
    reason: 'Please return this entire recharge.',
    status: 'REQUESTED',
    revision: 0,
    createdAt: '2026-11-21T00:00:00.000Z',
    updatedAt: '2026-11-21T00:00:00.000Z',
    decisionReason: null,
    refundStatus: null,
  });
  const offer = () => ({
    customerId,
    orderId: 'order_1',
    amountPaise: 2000,
    eligible: true,
    blockedReason: null,
    request: null,
  });
  it('loads an owned refund offer without accepting Admin-only fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ...offer(),
          request: {
            ...refund(),
            status: 'REJECTED',
            decisionReason: 'This request was declined.',
            proposedByAdminId: 'private-admin',
          },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await getRechargeRefundOffer('order_1', customerId);
    expect(result.request).not.toHaveProperty('proposedByAdminId');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'GET',
      cache: 'no-store',
    });
  });
  it('submits only the immutable request identity and reason, with no amount or approval assertions', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(refund())));
    vi.stubGlobal('fetch', fetchMock);
    const input = {
      requestId: '69000000-0000-4000-8000-000000000001',
      reason: `  ${refund().reason}  `,
    };
    await expect(
      createRechargeRefundRequest('order_1', customerId, input),
    ).resolves.toEqual(refund());
    const options = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    if (typeof options?.body !== 'string')
      throw new Error('Expected a JSON request body.');
    expect(JSON.parse(options.body)).toEqual({
      requestId: input.requestId,
      reason: refund().reason,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each([
    { customerId: '690000000000000000000009' },
    { orderId: 'order_other' },
    { amountPaise: 1 },
    { eligible: true, blockedReason: 'Contradictory result' },
    { request: { ...refund(), orderId: 'order_other' } },
    {
      eligible: false,
      blockedReason: 'Pending',
      request: { ...refund(), status: 'APPROVED', refundStatus: null },
    },
    {
      eligible: false,
      blockedReason: 'Pending',
      request: { ...refund(), status: 'REQUESTED', refundStatus: 'PROCESSED' },
    },
  ])('rejects inconsistent or unrelated refund offers %#', async (patch) => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ ...offer(), ...patch })),
        ),
    );
    await expect(
      getRechargeRefundOffer('order_1', customerId),
    ).rejects.toMatchObject({ status: 502 });
  });
  it('does not report a changed-account refund result as a successful request', async () => {
    let release!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            release = resolve;
          }),
      ),
    );
    const pending = createRechargeRefundRequest(
      'order_1',
      customerId,
      {
        requestId: '69000000-0000-4000-8000-000000000001',
        reason: refund().reason,
      },
      { sessionVersion: 7 },
    );
    session.version++;
    release(new Response(JSON.stringify(refund())));
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
  beforeEach(() => {
    session.version = 7;
    useAuthStore.setState({
      ...initialAuthStore,
      sessionId: 'caller_1',
      role: 'customer',
    });
  });
  afterEach(() => {
    useAuthStore.setState(initialAuthStore);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it.each(['owner', 'role', 'version'] as const)(
    'rejects a payment before transport when its captured %s is stale',
    async (change) => {
      if (change === 'owner')
        useAuthStore.setState({ sessionId: 'caller_other' });
      if (change === 'role') useAuthStore.setState({ role: 'host' });
      if (change === 'version') session.version++;
      const operation = vi.fn().mockResolvedValue('unexpected');
      await expect(
        paymentRequest(operation, { accountId: 'caller_1', sessionVersion: 7 }),
      ).rejects.toMatchObject({ name: 'AbortError' });
      expect(operation).not.toHaveBeenCalled();
    },
  );
  it('rejects a successful transport when ownership changed without a credential-version change', async () => {
    const operation = vi.fn(() => {
      useAuthStore.setState({ sessionId: 'caller_other' });
      return Promise.resolve('obsolete');
    });
    await expect(
      paymentRequest(operation, { accountId: 'caller_1', sessionVersion: 7 }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(operation).toHaveBeenCalledTimes(1);
  });
  it('reads the original order without a provider or recharge assertion from route parameters', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ ...stored(), signature: 'must-not-project' }),
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(getCallerPaymentOrder('order_1')).resolves.toEqual(stored());
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/payments/orders/order_1');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'GET',
      cache: 'no-store',
      headers: { Authorization: 'Bearer synthetic-access' },
      signal: expect.any(AbortSignal) as unknown,
    });
  });
  it('asks the backend to reconcile the same order, with no amount or payment assertions', async () => {
    const response = { ...stored(), paymentId: 'pay_1', status: 'CAPTURED' };
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(response)));
    vi.stubGlobal('fetch', fetchMock);
    await expect(reconcileCallerPaymentOrder('order_1')).resolves.toEqual(
      response,
    );
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      '/payments/orders/order_1/reconcile',
    );
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      cache: 'no-store',
      body: undefined,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each([
    { orderId: 'order_other' },
    { status: 'SUCCESS' },
    { status: 'CAPTURED', paymentId: null },
    { amountPaise: -1 },
    { amountPaise: 2000.5 },
    { currency: 'USD' },
    { nextCheckAtIso: 'invalid' },
    { customerId: '' },
    { paymentId: 'pay_bad/path' },
  ])(
    'rejects malformed or unrelated successful responses %p',
    async (patch) => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue(
            new Response(JSON.stringify({ ...stored(), ...patch })),
          ),
      );
      await expect(getCallerPaymentOrder('order_1')).rejects.toMatchObject({
        status: 502,
      });
    },
  );
  it('rejects invalid IDs and cancellation before making a request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(getCallerPaymentOrder('../order_1')).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(
      getCallerPaymentOrder('order_1', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('returns an outage as uncertainty without retrying a payment operation', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ message: 'Payment status unavailable' }),
          { status: 503 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(reconcileCallerPaymentOrder('order_1')).rejects.toMatchObject({
      status: 503,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('rejects a late response after account switching', async () => {
    let release!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            release = resolve;
          }),
      ),
    );
    const pending = getCallerPaymentOrder('order_1', { sessionVersion: 7 });
    session.version += 1;
    release(new Response(JSON.stringify(stored())));
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('bounds a fetch that ignores abort and discards its late completion', async () => {
    vi.useFakeTimers();
    let release!: (response: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            release = resolve;
          }),
      ),
    );
    const pending = reconcileCallerPaymentOrder('order_1');
    const rejected = expect(pending).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(30_000);
    await rejected;
    release(
      new Response(
        JSON.stringify({ ...stored(), status: 'CAPTURED', paymentId: 'pay_1' }),
      ),
    );
    await Promise.resolve();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('does not accept a verification response for another order or payment', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            amountInr: 20,
            amountPaise: 2000,
            currency: 'INR',
            customerId: 'caller_1',
            orderId: 'order_other',
            paymentId: 'pay_1',
            paymentProvider: 'RAZORPAY',
            status: 'CAPTURED',
            success: true,
          }),
        ),
      ),
    );
    await expect(
      verifyCallerPayment({
        orderId: 'order_1',
        paymentId: 'pay_1',
        signature: 'signed-callback',
      }),
    ).rejects.toMatchObject({ status: 502 });
  });
});
