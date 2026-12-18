import { z } from 'zod';
import { requestSamvadApi } from './samvad-auth.api';
import { assertOtpRequestActive } from './otp-request';
import {
  getSamvadSessionVersion,
  invalidateSamvadSession,
  withSamvadTokenRefresh,
} from './samvad-session.storage';

const sessionId = z
  .string()
  .regex(
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i,
  );
const sessionSchema = z.object({
  id: sessionId,
  current: z.literal(true),
  deviceName: z.string().trim().min(1).max(120),
  platform: z.enum(['android', 'ios', 'web', 'unknown']),
  createdAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
});
const sessionsSchema = z.object({ sessions: z.array(sessionSchema).length(1) });
const revokedSchema = z.object({
  success: z.literal(true),
  currentSessionRevoked: z.literal(true),
  callSettlementPending: z.boolean(),
});

async function sessionRequest(
  method: 'GET' | 'DELETE' | 'POST',
  path: string,
  signal?: AbortSignal,
  version = getSamvadSessionVersion(),
) {
  assertOtpRequestActive(signal);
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
          cache: 'no-store',
          method,
          path,
          signal: controller.signal,
        }),
      controller.signal,
      version,
    );
    assertOtpRequestActive(controller.signal);
    return { result, version };
  } finally {
    clearTimeout(deadline);
    signal?.removeEventListener('abort', abort);
  }
}

export async function getDeviceSessions(signal?: AbortSignal) {
  const { result } = await sessionRequest('GET', 'auth/sessions', signal);
  return sessionsSchema.parse(result).sessions;
}

export async function revokeDeviceSession(
  target: string,
  expectedVersion = getSamvadSessionVersion(),
) {
  const path =
    target === 'all'
      ? 'auth/logout-all'
      : `auth/sessions/${sessionId.parse(target)}`;
  const { result, version } = await sessionRequest(
    target === 'all' ? 'POST' : 'DELETE',
    path,
    undefined,
    expectedVersion,
  );
  const revoked = revokedSchema.parse(result);
  await invalidateSamvadSession(version);
  return revoked;
}
