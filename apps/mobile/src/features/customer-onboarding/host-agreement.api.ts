import { z } from 'zod';
import {
  requestSamvadApi,
  SamvadApiError,
} from '@/features/auth/samvad-auth.api';
import {
  assertSamvadSessionVersion,
  getSamvadSessionVersion,
  withSamvadTokenRefresh,
} from '@/features/auth/samvad-session.storage';
import { assertOtpRequestActive } from '@/features/auth/otp-request';
import { legalDocumentSnapshotSchema } from '@/features/legal/legal-documents.api';
import { newRequestKey } from '@/utils/request-key';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const reference = z
  .object({
    key: z.literal('host-agreement'),
    revision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
const documentSchema = legalDocumentSnapshotSchema.extend({
  key: z.literal('host-agreement'),
});
const receiptSchema = z
  .object({
    id,
    requestKey: z.uuidv4(),
    action: z.literal('HOST_AGREEMENT'),
    document: reference,
    acceptedAtIso: z.iso.datetime(),
  })
  .strict();
const intentSchema = z
  .object({
    accepted: z.literal(true),
    requestKey: z.uuidv4(),
    revision: reference.shape.revision,
    contentHash: reference.shape.contentHash,
  })
  .strict();
export type HostAgreementIntent = z.infer<typeof intentSchema>;
const invalid = () =>
  new Error('The Host Agreement could not be verified. Please try again.');

export const isHostAgreementRequired = (error: unknown) =>
  error instanceof SamvadApiError &&
  error.status === 409 &&
  error.code === 'HOST_AGREEMENT_REQUIRED';
export function createHostAgreementIntent(
  document: z.infer<typeof documentSchema>,
): HostAgreementIntent {
  return {
    accepted: true,
    requestKey: newRequestKey(),
    revision: document.revision,
    contentHash: document.contentHash,
  };
}
async function requestHostAgreement(
  userId: string,
  method: 'GET' | 'POST',
  signal?: AbortSignal,
  body?: HostAgreementIntent,
): Promise<unknown> {
  if (!id.safeParse(userId).success) throw invalid();
  assertOtpRequestActive(signal);
  const version = getSamvadSessionVersion();
  const controller = new AbortController();
  const abort = () => {
    controller.abort();
  };
  signal?.addEventListener('abort', abort, { once: true });
  const deadline = setTimeout(abort, 15_000);
  try {
    const { result } = await withSamvadTokenRefresh(
      (accessToken) =>
        requestSamvadApi<unknown>({
          accessToken,
          path: 'hosts/application/agreement',
          method,
          cache: 'no-store',
          body,
          signal: controller.signal,
        }),
      controller.signal,
      version,
    );
    assertOtpRequestActive(controller.signal);
    assertSamvadSessionVersion(version);
    return result;
  } finally {
    clearTimeout(deadline);
    signal?.removeEventListener('abort', abort);
  }
}
export async function getHostAgreement(userId: string, signal?: AbortSignal) {
  const parsed = z
    .object({
      userId: id,
      document: documentSchema.nullable(),
      receipt: receiptSchema.nullable(),
    })
    .strict()
    .safeParse(await requestHostAgreement(userId, 'GET', signal));
  if (!parsed.success || parsed.data.userId !== userId) throw invalid();
  const { document, receipt } = parsed.data;
  if (
    receipt &&
    (!document ||
      receipt.document.revision !== document.revision ||
      receipt.document.contentHash !== document.contentHash)
  )
    throw invalid();
  return parsed.data;
}
export async function acceptHostAgreement(
  userId: string,
  intent: HostAgreementIntent,
  signal?: AbortSignal,
) {
  const input = intentSchema.safeParse(intent);
  if (!input.success) throw invalid();
  const parsed = z
    .object({ userId: id, receipt: receiptSchema, replayed: z.boolean() })
    .strict()
    .safeParse(await requestHostAgreement(userId, 'POST', signal, input.data));
  if (
    !parsed.success ||
    parsed.data.userId !== userId ||
    parsed.data.receipt.requestKey !== input.data.requestKey.toLowerCase() ||
    parsed.data.receipt.document.revision !== input.data.revision ||
    parsed.data.receipt.document.contentHash !== input.data.contentHash
  )
    throw invalid();
  return parsed.data.receipt;
}
