import { z } from 'zod';
import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { assertOtpRequestActive } from '@/features/auth/otp-request';
import { newRequestKey } from '@/utils/request-key';

const legalDocumentKeys = [
  'terms',
  'privacy',
  'community-guidelines',
  'host-agreement',
] as const;
export type LegalDocumentKey = (typeof legalDocumentKeys)[number];
export const legalDocumentTitles: Record<LegalDocumentKey, string> = {
  terms: 'Terms of Service',
  privacy: 'Privacy Policy',
  'community-guidelines': 'Community Guidelines',
  'host-agreement': 'Host Agreement',
};
const text = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) =>
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
  );
export const legalDocumentSnapshotSchema = z
  .object({
    key: z.enum(legalDocumentKeys),
    revision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    contentHash: z.string().regex(/^[a-f0-9]{64}$/),
    publishedAtIso: z.iso.datetime(),
    content: z
      .object({
        title: text(160),
        version: text(80),
        effectiveDateIso: date,
        sections: z
          .array(
            z
              .object({
                title: text(160),
                body: z.array(text(4000)).min(1).max(12),
              })
              .strict(),
          )
          .min(1)
          .max(20),
      })
      .strict(),
  })
  .strict();
type LegalDocumentSnapshot = z.infer<typeof legalDocumentSnapshotSchema>;
const reference = z
  .object({
    key: z.enum(['terms', 'privacy']),
    revision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
const manifestSchema = z.discriminatedUnion('status', [
  z
    .object({ status: z.literal('UNPUBLISHED'), documents: z.tuple([]) })
    .strict(),
  z
    .object({
      status: z.literal('READY'),
      documents: z.tuple([
        reference.extend({ key: z.literal('terms') }),
        reference.extend({ key: z.literal('privacy') }),
      ]),
    })
    .strict(),
]);
type SignInLegalManifest = z.infer<typeof manifestSchema>;
export type SignInLegalConsent = {
  accepted: true;
  requestKey: string;
  documents: z.infer<typeof reference>[];
};

export function signInLegalConsent(
  manifest: SignInLegalManifest,
): SignInLegalConsent | undefined {
  return manifest.status === 'READY'
    ? {
        accepted: true,
        requestKey: newRequestKey(),
        documents: manifest.documents.map(({ key, revision, contentHash }) => ({
          key,
          revision,
          contentHash,
        })),
      }
    : undefined;
}
export async function getSignInLegalManifest(
  signal?: AbortSignal,
): Promise<SignInLegalManifest> {
  let payload: unknown;
  try {
    payload = await requestLegal('/legal/sign-in', signal, 5_000);
  } catch (error: unknown) {
    if (
      error instanceof Error &&
      !signal?.aborted &&
      (error.name === 'AbortError' ||
        error.message ===
          'The request timed out. Check your connection and try again.')
    ) {
      throw Object.assign(new Error('The legal manifest request timed out.'), {
        name: 'LegalManifestTimeoutError',
      });
    }
    throw error;
  }
  const result = manifestSchema.safeParse(payload);
  if (!result.success)
    throw new Error(
      'Terms and Privacy Policy could not be loaded. Please try again.',
    );
  return result.data;
}

export async function getLegalDocument(
  key: LegalDocumentKey,
  signal?: AbortSignal,
  revision?: unknown,
): Promise<LegalDocumentSnapshot | null> {
  if (!legalDocumentKeys.includes(key))
    throw new Error('This legal document is not available.');
  if (
    revision !== undefined &&
    (typeof revision !== 'string' ||
      !/^[1-9]\d{0,15}$/.test(revision) ||
      !Number.isSafeInteger(Number(revision)))
  )
    throw new Error('This legal document revision is not available.');
  const payload = await requestLegal(
    `/legal/documents/${key}${revision === undefined ? '' : `/revisions/${revision}`}`,
    signal,
  );
  const result = z
    .object({ document: legalDocumentSnapshotSchema.nullable() })
    .strict()
    .safeParse(payload);
  if (
    !result.success ||
    (result.data.document &&
      (result.data.document.key !== key ||
        (revision !== undefined &&
          result.data.document.revision !== Number(revision)))) ||
    (revision !== undefined && result.data.document === null)
  )
    throw new Error(
      'The legal document could not be verified. Please try again.',
    );
  return result.data.document;
}

async function requestLegal(
  path: string,
  signal?: AbortSignal,
  timeoutMs = 15_000,
): Promise<unknown> {
  assertOtpRequestActive(signal);
  const controller = new AbortController();
  const abort = () => {
    controller.abort();
  };
  signal?.addEventListener('abort', abort, { once: true });
  const deadline = setTimeout(abort, timeoutMs);
  try {
    const payload = await requestSamvadApi<unknown>({
      method: 'GET',
      path,
      cache: 'no-store',
      signal: controller.signal,
    });
    assertOtpRequestActive(controller.signal);
    return payload;
  } finally {
    clearTimeout(deadline);
    signal?.removeEventListener('abort', abort);
  }
}
