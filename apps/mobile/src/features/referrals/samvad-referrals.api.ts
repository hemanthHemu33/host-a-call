import { z } from 'zod';
import { requestSamvadApi } from '../auth/samvad-auth.api';
import {
  referralHistoryRecordSchema,
  referralOverviewSchema,
} from './referral.models';

const callerReferralCodeSchema = z
  .object({
    code: z.string().regex(/^SAMVAD-C-[A-Z0-9]{8}$/),
    role: z.literal('CALLER'),
    programAvailable: z.boolean(),
    sharingAvailable: z.boolean(),
    shareUrl: z.string().max(500).nullable(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      v.programAvailable !== v.sharingAvailable ||
      (v.sharingAvailable
        ? !v.shareUrl || !safeInvitationLink(v.shareUrl, v.code)
        : v.shareUrl !== null)
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Invitation availability could not be verified.',
      });
  });
export type SamvadCallerReferralCode = z.infer<typeof callerReferralCodeSchema>;

export async function ensureSamvadCallerReferralCode(
  accessToken: string,
  signal?: AbortSignal,
): Promise<SamvadCallerReferralCode> {
  if (
    typeof accessToken !== 'string' ||
    !accessToken.trim() ||
    accessToken !== accessToken.trim()
  )
    throw new Error('Sign in to load your referral code.');
  return callerReferralCodeSchema.parse(
    await requestSamvadApi<unknown>({
      accessToken,
      method: 'POST',
      path: 'referrals/me/code',
      body: {},
      cache: 'no-store',
      signal,
    }),
  );
}

const id = z.string().regex(/^[a-f\d]{24}$/);
const safeInvitationLink = (value: string, code: string) => {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      !url.search &&
      /^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(url.hostname) &&
      url.pathname === `/referral/${code}` &&
      value === url.href
    );
  } catch {
    return false;
  }
};
const record = referralHistoryRecordSchema
  .strict()
  .extend({ id, code: z.string().regex(/^SAMVAD-C-[A-Z0-9]{8}$/) })
  .superRefine((value, ctx) => {
    const keys = [
      'joined',
      'minimum-add-money-met',
      'first-paid-call-completed',
      'verification',
      'reward-released',
    ];
    if (
      Date.parse(value.createdAtIso) > Date.parse(value.updatedAtIso) ||
      value.timeline.some((step, index) => step.key !== keys[index]) ||
      value.rewardAmount.amountPaise !==
        (value.perspective === 'new-customer' ? 1000 : 2000) ||
      (value.status === 'rewarded' &&
        (value.rewardTransactionId === null ||
          value.rewardReleasedAtIso === null ||
          Date.parse(value.rewardReleasedAtIso) <
            Date.parse(value.createdAtIso) ||
          Date.parse(value.rewardReleasedAtIso) >
            Date.parse(value.updatedAtIso) ||
          value.timeline[4].state !== 'complete' ||
          value.timeline[4].completedAtIso !== value.rewardReleasedAtIso)) ||
      (value.status !== 'rewarded' &&
        (value.rewardTransactionId !== null ||
          value.rewardReleasedAtIso !== null))
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Invalid saved referral reward.',
      });
  });
const page = z
  .object({
    ownerId: id,
    items: record.array().max(20),
    nextCursor: id.nullable(),
  })
  .strict();
const overview = referralOverviewSchema
  .strict()
  .extend({
    ownerId: id,
    ownReferralCode: z
      .string()
      .regex(/^SAMVAD-C-[A-Z0-9]{8}$/)
      .nullable(),
    history: record.array().max(20),
    joinedReward: record.nullable(),
    nextCursor: id.nullable(),
    programAvailable: z.boolean(),
    sharingAvailable: z.boolean(),
    shareLink: z.string().max(500).nullable(),
    shareMessage: z.string().min(1).max(500).nullable(),
  })
  .superRefine((v, ctx) => {
    if (
      v.sharingAvailable
        ? !v.programAvailable ||
          !v.ownReferralCode ||
          !v.shareLink ||
          !v.shareMessage ||
          !safeInvitationLink(v.shareLink, v.ownReferralCode)
        : v.shareLink !== null || v.shareMessage !== null
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Invitation availability could not be verified.',
      });
  });
export async function resolveSamvadReferralInvitation(
  code: string,
  signal?: AbortSignal,
) {
  z.string()
    .regex(/^SAMVAD-C-[A-Z0-9]{8}$/)
    .parse(code);
  const result = z
    .object({
      code: z.literal(code),
      attributionStatus: z.enum(['resolved', 'invalid']),
      campaignLabel: z.string().min(1).max(100).nullable(),
      inviterDisplayName: z.null(),
      landingMessage: z.string().min(1).max(500),
      shareLink: z.string().max(500).nullable(),
    })
    .strict()
    .parse(
      await requestSamvadApi<unknown>({
        method: 'GET',
        path: `referrals/invites/${encodeURIComponent(code)}`,
        cache: 'no-store',
        signal,
      }),
    );
  if (
    result.attributionStatus === 'resolved'
      ? !result.shareLink ||
        !result.campaignLabel ||
        !safeInvitationLink(result.shareLink, code)
      : result.shareLink !== null || result.campaignLabel !== null
  )
    throw new Error('This invitation could not be verified.');
  return result;
}
const detail = z.object({ ownerId: id, record }).strict();
function validatePage(value: z.infer<typeof page>, cursor?: string) {
  if (
    value.items.some(
      (item, index) =>
        (cursor !== undefined && item.id >= cursor) ||
        (index > 0 && value.items[index - 1].id <= item.id),
    ) ||
    (value.nextCursor !== null &&
      (value.items.length !== 20 ||
        value.nextCursor !== value.items.at(-1)?.id))
  )
    throw new Error('The backend returned invalid referral pagination.');
  return value;
}
export async function getSamvadReferralOverview(
  accessToken: string,
  signal?: AbortSignal,
) {
  const read = async () =>
    overview.parse(
      await requestSamvadApi<unknown>({
        accessToken,
        method: 'GET',
        path: 'referrals/me/overview',
        cache: 'no-store',
        signal,
      }),
    );
  let result = await read();
  if (result.ownReferralCode === null) {
    await ensureSamvadCallerReferralCode(accessToken, signal);
    result = await read();
  }
  if (result.ownReferralCode === null)
    throw new Error(
      'Your saved referral code is unavailable. Please try again.',
    );
  validatePage({
    ownerId: result.ownerId,
    items: result.history,
    nextCursor: result.nextCursor,
  });
  return { ...result, ownReferralCode: result.ownReferralCode };
}
export async function getSamvadReferralHistory(
  accessToken: string,
  cursor: string,
  signal?: AbortSignal,
) {
  id.parse(cursor);
  return validatePage(
    page.parse(
      await requestSamvadApi<unknown>({
        accessToken,
        method: 'GET',
        path: `referrals/me/history?cursor=${encodeURIComponent(cursor)}`,
        cache: 'no-store',
        signal,
      }),
    ),
    cursor,
  );
}
export async function getSamvadReferralDetail(
  accessToken: string,
  referralId: string,
  signal?: AbortSignal,
) {
  id.parse(referralId);
  const result = detail.parse(
    await requestSamvadApi<unknown>({
      accessToken,
      method: 'GET',
      path: `referrals/me/history/${encodeURIComponent(referralId)}`,
      cache: 'no-store',
      signal,
    }),
  );
  if (result.record.id !== referralId)
    throw new Error('The backend returned a different referral.');
  return result;
}
