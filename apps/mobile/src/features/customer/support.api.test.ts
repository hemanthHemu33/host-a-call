import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { requestSamvadApi } from '@/features/auth/samvad-auth.api';

const request = vi.hoisted(() =>
  vi.fn<(input: Parameters<typeof requestSamvadApi>[0]) => Promise<unknown>>(),
);
const session = vi.hoisted(() => ({
  sessionId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  role: 'customer',
  version: 0,
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: { getState: () => session },
}));
vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: request,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
    signal?: AbortSignal,
  ) => {
    if (signal?.aborted)
      throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
    const result = await operation('caller-token');
    if (signal?.aborted)
      throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
    return { result };
  },
  getSamvadSessionVersion: () => session.version,
  assertSamvadSessionVersion: (version: number) => {
    if (version !== session.version)
      throw Object.assign(new Error('Session changed'), { name: 'AbortError' });
  },
}));

import {
  getSupportTicket,
  getSupportTickets,
  getSupportFaqs,
  submitSupportTicket as submit,
} from './support.api';

const id = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const submitSupportTicket = (draft: Parameters<typeof submit>[0]) =>
  submit(draft, id);
const ticket = {
  id,
  requesterId: id,
  ticketReference: 'SUP-AAAAAAAA',
  category: 'technical',
  subject: 'Audio quality',
  body: 'The audio dropped repeatedly.',
  linkedCallId: 'session-1',
  status: 'open',
  source: 'account',
  attachments: [],
  createdAtIso: '2026-11-12T00:00:00.000Z',
  updatedAtIso: '2026-11-12T00:00:00.000Z',
};

describe('live support API', () => {
  beforeEach(() => {
    request.mockReset();
    session.sessionId = id;
    session.role = 'customer';
    session.version = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends only a linked ticket and stable request key', async () => {
    request.mockResolvedValue(ticket);
    await expect(
      submitSupportTicket({
        attachments: [],
        body: ticket.body,
        category: 'technical',
        idempotencyKey: 'support-key',
        linkedCallId: ticket.linkedCallId,
        subject: ticket.subject,
      }),
    ).resolves.toMatchObject({ id });
    const requestSignal: unknown = request.mock.calls[0]?.[0]?.signal;
    expect(requestSignal).toBeInstanceOf(AbortSignal);
    expect(request).toHaveBeenCalledWith({
      accessToken: 'caller-token',
      method: 'POST',
      cache: 'no-store',
      signal: requestSignal,
      path: 'support/tickets',
      body: {
        category: 'technical',
        subject: 'Audio quality',
        body: 'The audio dropped repeatedly.',
        linkedCallId: 'session-1',
        idempotencyKey: 'support-key',
      },
    });
  });

  it('loads a ticket page and an owned detail using the caller token', async () => {
    request.mockResolvedValueOnce({ items: [ticket], nextCursor: null });
    await expect(getSupportTickets()).resolves.toMatchObject({
      items: [{ id }],
    });
    request.mockResolvedValueOnce(ticket);
    await expect(getSupportTicket(id)).resolves.toMatchObject({ id });
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accessToken: 'caller-token',
        method: 'GET',
        path: `support/tickets/${id}`,
      }),
    );
  });

  it('does not pretend metadata-only attachments were uploaded', async () => {
    await expect(
      submitSupportTicket({
        attachments: [
          {
            attachmentId: 'a',
            capturedAtIso: '2026-11-12T00:00:00.000Z',
            fileName: 'x.png',
            height: 1,
            width: 1,
            sizeLabel: '1 KB',
            uri: 'file:x.png',
          },
        ],
        body: ticket.body,
        category: 'technical',
        idempotencyKey: 'key',
        linkedCallId: null,
        subject: ticket.subject,
      }),
    ).rejects.toThrow('Attachments');
    expect(request).not.toHaveBeenCalled();
  });

  it('loads server-owned FAQs for Host Settings', async () => {
    session.role = 'host';
    request.mockResolvedValue({
      items: [
        {
          id: 'withdrawal',
          question: 'When can I withdraw?',
          answer: 'After verification.',
        },
      ],
    });
    await expect(getSupportFaqs()).resolves.toHaveLength(1);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        path: 'support/tickets/faqs',
        cache: 'no-store',
      }),
    );
  });

  it.each([
    { requesterId: 'bbbbbbbbbbbbbbbbbbbbbbbb' },
    { id: 'bbbbbbbbbbbbbbbbbbbbbbbb', ticketReference: 'SUP-BBBBBBBB' },
    { source: 'mock' },
    { attachments: [{}] },
    { status: 'pending' },
    { resolution: 'x'.repeat(2001) },
    { linkedCallId: 'x'.repeat(101) },
    { updatedAtIso: '2026-11-11T00:00:00.000Z' },
  ])('rejects an unowned or invalid detail response %j', async (patch) => {
    request.mockResolvedValue({ ...ticket, ...patch });
    await expect(getSupportTicket(id)).rejects.toThrow();
  });

  it.each([
    { items: [ticket, ticket], nextCursor: null },
    { items: [ticket], nextCursor: 'bbbbbbbbbbbbbbbbbbbbbbbb' },
    { items: [], nextCursor: id },
    { items: Array.from({ length: 51 }, () => ticket), nextCursor: null },
    {
      items: [{ ...ticket, requesterId: 'bbbbbbbbbbbbbbbbbbbbbbbb' }],
      nextCursor: null,
    },
  ])('rejects malformed or looping pages %j', async (page) => {
    request.mockResolvedValue(page);
    await expect(getSupportTickets()).rejects.toThrow();
  });

  it('requires an exclusive cursor and propagates cancellation through reads', async () => {
    const controller = new AbortController();
    request.mockResolvedValue({ items: [ticket], nextCursor: null });
    await expect(getSupportTickets(id, controller.signal)).rejects.toThrow(
      'invalid support page',
    );
    const requestSignal: unknown = request.mock.calls.at(-1)?.[0]?.signal;
    expect(requestSignal).toBeInstanceOf(AbortSignal);
    expect(requestSignal).not.toBe(controller.signal);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ signal: requestSignal, cache: 'no-store' }),
    );
    request.mockResolvedValue({ items: [ticket], nextCursor: null });
    await expect(
      getSupportTickets('BBBBBBBBBBBBBBBBBBBBBBBB', controller.signal),
    ).resolves.toMatchObject({ items: [ticket] });
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        path: 'support/tickets?limit=50&before=bbbbbbbbbbbbbbbbbbbbbbbb',
      }),
    );
  });

  it('discards a completed response after an account switch', async () => {
    request.mockImplementation(() => {
      session.sessionId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
      return Promise.resolve(ticket);
    });
    await expect(getSupportTicket(id)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('refuses an old account draft before sending it as the newly signed-in account', async () => {
    session.sessionId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    await expect(
      submitSupportTicket({
        attachments: [],
        body: ticket.body,
        category: 'technical',
        idempotencyKey: 'stable-key',
        linkedCallId: ticket.linkedCallId,
        subject: ticket.subject,
      }),
    ).rejects.toThrow('account changed');
    expect(request).not.toHaveBeenCalled();
  });

  it('preserves transport failure instead of manufacturing an empty list', async () => {
    request.mockRejectedValue(new Error('Service unavailable'));
    await expect(getSupportTickets()).rejects.toThrow('Service unavailable');
  });

  it('rejects invalid identifiers and signed-out sessions before HTTP', async () => {
    await expect(getSupportTicket('../other')).rejects.toThrow();
    await expect(getSupportTickets('bad')).rejects.toThrow();
    session.role = 'none';
    await expect(getSupportTickets()).rejects.toThrow('Sign in');
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    { subject: 'x' },
    { body: 'x'.repeat(4001) },
    { idempotencyKey: 'unsafe.*' },
    { linkedCallId: 'x'.repeat(101) },
  ])('rejects invalid submissions before HTTP %j', async (patch) => {
    await expect(
      submitSupportTicket({
        attachments: [],
        body: ticket.body,
        category: 'technical',
        idempotencyKey: 'stable-key',
        linkedCallId: ticket.linkedCallId,
        subject: ticket.subject,
        ...patch,
      }),
    ).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it('does not confirm a different write response and preserves the retry key', async () => {
    const draft = {
      attachments: [],
      body: ticket.body,
      category: 'technical' as const,
      idempotencyKey: 'stable-key',
      linkedCallId: ticket.linkedCallId,
      subject: ticket.subject,
    };
    request.mockResolvedValue({
      ...ticket,
      body: 'Different request details.',
    });
    await expect(submitSupportTicket(draft)).rejects.toThrow('did not confirm');
    request.mockResolvedValue(ticket);
    await expect(submitSupportTicket(draft)).resolves.toMatchObject({ id });
    for (const index of [1, 2])
      expect(request.mock.calls[index - 1]?.[0]).toMatchObject({
        body: { idempotencyKey: 'stable-key' },
      });
  });

  it('rejects oversized server FAQs instead of silently truncating', async () => {
    request.mockResolvedValue({
      items: Array.from({ length: 21 }, () => ({
        id: 'faq',
        question: 'Question',
        answer: 'Answer',
      })),
    });
    await expect(getSupportFaqs()).rejects.toThrow();
  });

  const draft = () => ({
    attachments: [],
    body: ticket.body,
    category: 'technical' as const,
    idempotencyKey: 'stable-timeout-key',
    linkedCallId: ticket.linkedCallId,
    subject: ticket.subject,
  });

  it('bounds a stalled support POST, ignores a late result and retains explicit retry identity', async () => {
    vi.useFakeTimers();
    let complete!: (value: unknown) => void;
    request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    let state = 'pending';
    const observed = submitSupportTicket(draft()).then(
      () => {
        state = 'success';
        return null;
      },
      (error: unknown) => {
        state = 'failed';
        return error;
      },
    );
    try {
      await vi.advanceTimersByTimeAsync(15_001);
      expect(state).toBe('failed');
      const failure = await observed;
      expect(failure).toBeInstanceOf(Error);
      if (failure instanceof Error)
        expect(failure.message).toMatch(/support request timed out/i);
      const signal: unknown = request.mock.calls[0]?.[0]?.signal;
      expect(signal).toBeInstanceOf(AbortSignal);
      if (signal instanceof AbortSignal) expect(signal.aborted).toBe(true);
      expect(request).toHaveBeenCalledOnce();
    } finally {
      complete(ticket);
      await observed;
    }
    expect(state).toBe('failed');
    request.mockResolvedValue(ticket);
    await expect(submitSupportTicket(draft())).resolves.toMatchObject({ id });
    expect(request).toHaveBeenCalledTimes(2);
    for (const [input] of request.mock.calls)
      expect(input).toMatchObject({
        body: { idempotencyKey: 'stable-timeout-key' },
      });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('settles caller cancellation even when the support transport ignores abort', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    let complete!: (value: unknown) => void;
    request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    let failure: unknown;
    const observed = submit(draft(), id, controller.signal).catch(
      (error: unknown) => {
        failure = error;
      },
    );
    try {
      await vi.advanceTimersByTimeAsync(0);
      controller.abort();
      await vi.advanceTimersByTimeAsync(0);
      expect(failure).toMatchObject({ name: 'AbortError' });
    } finally {
      complete(ticket);
      await observed;
    }
    expect(request).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not send a pre-cancelled support submission', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(submit(draft(), id, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('cleans the deadline after a successful support submission', async () => {
    vi.useFakeTimers();
    request.mockResolvedValue(ticket);
    await expect(submitSupportTicket(draft())).resolves.toMatchObject({ id });
    expect(request).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cleans a failed submission without retrying an uncertain write', async () => {
    vi.useFakeTimers();
    request.mockRejectedValue(new Error('Support connection lost'));
    await expect(submitSupportTicket(draft())).rejects.toThrow(
      'Support connection lost',
    );
    expect(request).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('discards support completion after a role change on the same account', async () => {
    request.mockImplementationOnce(() => {
      session.role = 'host';
      return Promise.resolve(ticket);
    });
    await expect(submitSupportTicket(draft())).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
