import { z } from 'zod';

import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { requestProfileForAccount } from '@/features/auth/profile-request';
import { useAuthStore } from '@/store/auth.store';

import {
  customerSupportDraftSchema,
  customerSupportTicketSchema,
} from './customer-account.models';

const idSchema = z.string().regex(/^[a-f\d]{24}$/);
const liveTicketSchema = customerSupportTicketSchema
  .extend({
    id: idSchema,
    requesterId: idSchema,
    subject: z.string().min(3).max(120),
    body: z.string().min(8).max(4000),
    attachments: z.array(z.never()).max(0),
    source: z.literal('account'),
    status: z.enum(['open', 'closed']),
    linkedCallId: z.string().min(1).max(100).nullable(),
    resolution: z.string().max(2000).nullable().optional(),
  })
  .refine(
    (ticket) =>
      ticket.ticketReference === `SUP-${ticket.id.slice(-8).toUpperCase()}` &&
      Date.parse(ticket.updatedAtIso) >= Date.parse(ticket.createdAtIso),
    'Invalid support ticket identity or timeline.',
  );
const pageSchema = z.object({
  items: z.array(liveTicketSchema).max(50),
  nextCursor: idSchema.nullable(),
});

const faqsSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        question: z.string().min(1).max(250),
        answer: z.string().min(1).max(2000),
      }),
    )
    .max(20),
});

const account = () => {
  const state = useAuthStore.getState();
  if (
    (state.role !== 'customer' && state.role !== 'host') ||
    !state.sessionId ||
    !/^[a-f\d]{24}$/i.test(state.sessionId)
  )
    throw new Error('Sign in to use support.');
  return { userId: state.sessionId, role: state.role };
};
async function ownedRequest(
  operation: (token: string, signal: AbortSignal) => Promise<unknown>,
  signal?: AbortSignal,
) {
  const owner = account();
  const result = await requestProfileForAccount(
    owner.userId,
    owner.role,
    operation,
    signal,
    'The support request timed out. Check your connection and try again.',
  );
  return { ownerId: owner.userId.toLowerCase(), result };
}
function ownedTicket(value: unknown, ownerId: string) {
  const ticket = liveTicketSchema.parse(value);
  if (ticket.requesterId !== ownerId)
    throw new Error('The API returned another account’s support ticket.');
  return ticket;
}

export const getSupportFaqs = async (signal?: AbortSignal) => {
  const { result } = await ownedRequest(
    (token, requestSignal) =>
      requestSamvadApi<unknown>({
        accessToken: token,
        cache: 'no-store',
        method: 'GET',
        path: 'support/tickets/faqs',
        signal: requestSignal,
      }),
    signal,
  );
  return faqsSchema.parse(result).items;
};

export const getSupportTickets = async (
  before?: string,
  signal?: AbortSignal,
) => {
  if (before && !/^[a-f\d]{24}$/i.test(before))
    throw new Error('Invalid support cursor.');
  const cursor = before?.toLowerCase();
  const { result, ownerId } = await ownedRequest(
    (token, requestSignal) =>
      requestSamvadApi<unknown>({
        accessToken: token,
        cache: 'no-store',
        method: 'GET',
        path: `support/tickets?limit=50${cursor ? `&before=${cursor}` : ''}`,
        signal: requestSignal,
      }),
    signal,
  );
  const page = pageSchema.parse(result);
  if (
    page.items.some(
      (ticket, index) =>
        ticket.requesterId !== ownerId ||
        (cursor && ticket.id >= cursor) ||
        (index > 0 && ticket.id >= (page.items[index - 1]?.id ?? '')),
    ) ||
    (page.nextCursor !== null && page.nextCursor !== page.items.at(-1)?.id)
  )
    throw new Error('The API returned an invalid support page.');
  return page;
};

export const getSupportTicket = async (id: string, signal?: AbortSignal) => {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new Error('Invalid support ticket ID.');
  id = id.toLowerCase();
  const { result, ownerId } = await ownedRequest(
    (token, requestSignal) =>
      requestSamvadApi<unknown>({
        accessToken: token,
        cache: 'no-store',
        method: 'GET',
        path: `support/tickets/${encodeURIComponent(id)}`,
        signal: requestSignal,
      }),
    signal,
  );
  const ticket = ownedTicket(result, ownerId);
  if (ticket.id !== id)
    throw new Error('The API returned a different support ticket.');
  return ticket;
};

export const submitSupportTicket = async (
  draft: z.infer<typeof customerSupportDraftSchema>,
  requesterId: string,
  signal?: AbortSignal,
) => {
  if (account().userId.toLowerCase() !== requesterId.toLowerCase())
    throw new Error('Your account changed. Reopen Support.');
  const input = customerSupportDraftSchema.parse(draft);
  if (input.subject.trim().length < 3 || input.subject.trim().length > 120)
    throw new Error('Add a clear subject for support.');
  if (input.body.trim().length < 8 || input.body.trim().length > 4000)
    throw new Error('Add details so support can help.');
  if (
    !input.idempotencyKey ||
    !/^[a-zA-Z0-9:_-]{1,128}$/.test(input.idempotencyKey)
  )
    throw new Error('Support draft is missing its request key.');
  if (input.attachments.length > 0)
    throw new Error('Attachments are not available yet.');
  if (input.linkedCallId !== null && input.linkedCallId.length > 100)
    throw new Error('Invalid linked call.');
  const { result, ownerId } = await ownedRequest(
    (token, requestSignal) =>
      requestSamvadApi<unknown>({
        accessToken: token,
        method: 'POST',
        cache: 'no-store',
        signal: requestSignal,
        path: 'support/tickets',
        body: {
          category: input.category,
          subject: input.subject.trim(),
          body: input.body.trim(),
          linkedCallId: input.linkedCallId,
          idempotencyKey: input.idempotencyKey,
        },
      }),
    signal,
  );
  const ticket = ownedTicket(result, ownerId);
  if (
    ticket.category !== input.category ||
    ticket.subject !== input.subject.trim() ||
    ticket.body !== input.body.trim() ||
    ticket.linkedCallId !== input.linkedCallId
  )
    throw new Error('The API did not confirm this support request.');
  return ticket;
};
