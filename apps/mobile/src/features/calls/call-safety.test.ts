import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { submitSafetyReport } from '@/features/safety/safety.api';
import { secureStorage } from '@/platform/secure-storage';

vi.mock('@/features/safety/safety.api', () => ({
  submitSafetyReport: vi.fn(),
  blockUser: vi.fn(),
}));

import {
  callReportAdapter,
  clearCallReportDraft,
  createCallReportDraft,
  isCallReportDraftForContext,
  loadCallReportDraft,
  parseCallReportRouteParams,
  parseCallSummaryRouteParams,
  persistCallReportDraft,
  updateCallReportDraft,
  type CallReportDraft,
} from './call-safety';

const draft = (): CallReportDraft =>
  createCallReportDraft({
    callId: 'call_1',
    connectedDurationMs: 65_000,
    reportedUserId: 'host_anjali',
    reportedUserName: 'Anjali',
    mediaMode: 'voice',
    sessionId: 'session_1',
  });

describe('call safety adapters', () => {
  beforeEach(async () => {
    await clearCallReportDraft();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await clearCallReportDraft();
  });

  it('submits reports idempotently for the same draft key', async () => {
    const reportDraft = {
      ...draft(),
      category: 'safety-concern' as const,
      comments: 'Unsafe pressure during the call.',
      idempotencyKey: 'idempotent-key',
    };
    const createReport = vi.mocked(submitSafetyReport).mockResolvedValue({
      success: true,
      reportId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    });

    const [first, second] = await Promise.all([
      callReportAdapter.submitReport({
        draft: reportDraft,
      }),
      callReportAdapter.submitReport({
        draft: reportDraft,
      }),
    ]);

    expect(createReport).toHaveBeenCalledTimes(1);
    expect(createReport).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'OTHER',
        reportedUserId: 'host_anjali',
        sessionId: 'session_1',
        idempotencyKey: 'idempotent-key',
      }),
    );
    expect(first).toEqual(second);
  });

  it('retains the persisted evidence draft when submission fails', async () => {
    const reportDraft = {
      ...draft(),
      category: 'safety-concern' as const,
      comments: 'Unsafe pressure during the call.',
      idempotencyKey: 'failing-key',
    };

    await persistCallReportDraft(reportDraft);
    vi.mocked(submitSafetyReport).mockRejectedValue(new Error('Offline'));

    await expect(
      callReportAdapter.submitReport({
        draft: reportDraft,
      }),
    ).rejects.toThrow('Offline');

    await expect(loadCallReportDraft()).resolves.toEqual(reportDraft);
  });

  it('uses a new retry key when a submitted draft is edited', () => {
    const original = draft();
    const changed = updateCallReportDraft(original, {
      comments: 'Updated details',
    });
    expect(changed.idempotencyKey).not.toBe(original.idempotencyKey);
    expect(
      updateCallReportDraft(changed, { comments: changed.comments })
        .idempotencyKey,
    ).toBe(changed.idempotencyKey);
  });

  it('keeps report retry keys within the backend limit for long call IDs', () => {
    const reportDraft = createCallReportDraft({
      callId: 'c'.repeat(100),
      connectedDurationMs: 0,
      reportedUserId: 'host_anjali',
      reportedUserName: 'Anjali',
      mediaMode: 'voice',
      sessionId: 's'.repeat(100),
    });
    expect(reportDraft.idempotencyKey).toMatch(/^[a-zA-Z0-9:_-]+$/);
    expect(reportDraft.idempotencyKey.length).toBeLessThanOrEqual(128);
  });

  it('does not reuse a caller report draft when the host reports the other participant', () => {
    const callerDraft = draft();
    expect(
      isCallReportDraftForContext(callerDraft, {
        callId: 'call_1',
        sessionId: 'session_1',
        reportedUserId: 'caller_1',
      }),
    ).toBe(false);
  });

  it('submits a host report against the caller ID supplied by the owned call', async () => {
    const hostDraft = createCallReportDraft({
      callId: 'call_1',
      connectedDurationMs: 65_000,
      reportedUserId: 'caller_1',
      reportedUserName: 'Caller',
      mediaMode: 'voice',
      sessionId: 'session_1',
    });
    const createReport = vi.mocked(submitSafetyReport).mockResolvedValue({
      success: true,
      reportId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    });
    await callReportAdapter.submitReport({
      draft: { ...hostDraft, category: 'safety-concern' },
    });
    expect(createReport).toHaveBeenCalledWith(
      expect.objectContaining({
        reportedUserId: 'caller_1',
        sessionId: 'session_1',
      }),
    );
  });

  it('restores a legacy caller draft without changing its retry key', async () => {
    const original = {
      ...draft(),
      category: 'safety-concern' as const,
      idempotencyKey: 'existing-report-key',
    };
    const { reportedUserId, reportedUserName, ...evidence } = original.evidence;
    await secureStorage.setItemAsync(
      'connecto.call.report.draft',
      JSON.stringify({
        ...original,
        evidence: {
          ...evidence,
          hostId: reportedUserId,
          hostName: reportedUserName,
        },
      }),
    );

    await expect(loadCallReportDraft()).resolves.toEqual(original);
  });

  it('reads a draft only after an in-flight storage write completes', async () => {
    const reportDraft = draft();
    const originalSet = vi
      .mocked(secureStorage.setItemAsync)
      .getMockImplementation();
    if (originalSet === undefined)
      throw new Error('Expected test storage mock.');
    let releaseWrite: () => void = () => undefined;
    const writeGate = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    vi.spyOn(secureStorage, 'setItemAsync').mockImplementation(
      async (key, value) => {
        await writeGate;
        await originalSet(key, value);
      },
    );

    const write = persistCallReportDraft(reportDraft);
    const read = loadCallReportDraft();
    releaseWrite();
    await write;
    await expect(read).resolves.toEqual(reportDraft);
  });
});

describe('call route params', () => {
  it('falls back instead of throwing for malformed summary deep-link params', () => {
    expect(
      parseCallSummaryRouteParams({
        callId: '',
        connectedDurationMs: 'invalid',
        endedAtIso: 'not-a-date',
        hostId: '',
        hostName: '',
        mediaMode: 'unknown',
        reason: 'customer-ended',
        remainingBalancePaise: 'invalid',
        sessionId: '',
        videoDurationMs: 'invalid',
      }),
    ).toEqual({
      callId: undefined,
      connectedDurationMs: 0,
      endedAtIso: undefined,
      hostId: undefined,
      hostName: undefined,
      mediaMode: 'voice',
      reason: undefined,
      remainingBalancePaise: 0,
      sessionId: undefined,
      videoDurationMs: 0,
    });
  });

  it('falls back instead of throwing for malformed report deep-link params', () => {
    expect(
      parseCallReportRouteParams({
        callId: '',
        connectedDurationMs: 'invalid',
        hostId: '',
        hostName: '',
        mediaMode: 'unknown',
        remainingBalancePaise: 'invalid',
        sessionId: '',
      }),
    ).toEqual({
      callId: undefined,
      connectedDurationMs: 0,
      hostId: undefined,
      hostName: undefined,
      mediaMode: 'voice',
      remainingBalancePaise: 0,
      sessionId: undefined,
    });
  });
});
