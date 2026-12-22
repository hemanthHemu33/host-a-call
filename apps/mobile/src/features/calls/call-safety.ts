import { z } from 'zod';
import {
  submitSafetyReport,
  type SafetyReportCategory,
} from '@/features/safety/safety.api';
import { secureStorage } from '@/platform/secure-storage';

const readParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const optionalNonEmptyRouteParam = z
  .string()
  .min(1)
  .optional()
  .catch(undefined);
const optionalIsoRouteParam = z.iso.datetime().optional().catch(undefined);

const callSafetyRuntimeConfigSchema = z.object({
  addMoneyGraceMs: z.coerce.number().int().positive().catch(90_000),
  lowBalanceModalThresholdMs: z.coerce.number().int().positive().catch(60_000),
  lowBalanceWarningThresholdMs: z.coerce
    .number()
    .int()
    .positive()
    .catch(120_000),
  reconnectWindowMs: z.coerce.number().int().positive().catch(30_000),
});
export type CallSafetyRuntimeConfig = z.infer<
  typeof callSafetyRuntimeConfigSchema
>;

const parseCallSafetyRuntimeConfig = (
  input: Record<string, string | undefined>,
): CallSafetyRuntimeConfig =>
  callSafetyRuntimeConfigSchema.parse({
    addMoneyGraceMs: input.EXPO_PUBLIC_CONNECTO_CALL_ADD_MONEY_GRACE_MS,
    lowBalanceModalThresholdMs:
      input.EXPO_PUBLIC_CONNECTO_CALL_LOW_BALANCE_MODAL_MS,
    lowBalanceWarningThresholdMs:
      input.EXPO_PUBLIC_CONNECTO_CALL_LOW_BALANCE_WARNING_MS,
    reconnectWindowMs: input.EXPO_PUBLIC_CONNECTO_CALL_RECONNECT_WINDOW_MS,
  });

export const callSafetyRuntimeConfig = parseCallSafetyRuntimeConfig(
  process.env,
);

export type CallSummaryEndReason =
  'balance-zero' | 'manual' | 'reconnect-timeout' | 'report-submit-end';

const callSummaryEndReasonSchema = z.enum([
  'balance-zero',
  'manual',
  'reconnect-timeout',
  'report-submit-end',
]);

const normalizeCallSummaryEndReason = (
  reason: string | undefined,
): CallSummaryEndReason =>
  reason === 'balance-zero' ||
  reason === 'reconnect-timeout' ||
  reason === 'report-submit-end'
    ? reason
    : 'manual';

const callSummaryRouteParamsSchema = z.object({
  callId: z.string().min(1).optional(),
  connectedDurationMs: z.coerce.number().int().nonnegative().catch(0),
  endedAtIso: z.iso.datetime().optional(),
  hostId: z.string().min(1).optional(),
  hostName: z.string().min(1).optional(),
  mediaMode: z.enum(['video', 'voice']).catch('voice'),
  remainingBalancePaise: z.coerce.number().int().nonnegative().catch(0),
  reason: callSummaryEndReasonSchema.optional(),
  sessionId: z.string().min(1).optional(),
  videoDurationMs: z.coerce.number().int().nonnegative().catch(0),
});
export type CallSummaryRouteParams = z.infer<
  typeof callSummaryRouteParamsSchema
>;

const lenientCallSummaryRouteParamsSchema = callSummaryRouteParamsSchema.extend(
  {
    callId: optionalNonEmptyRouteParam,
    endedAtIso: optionalIsoRouteParam,
    hostId: optionalNonEmptyRouteParam,
    hostName: optionalNonEmptyRouteParam,
    reason: callSummaryEndReasonSchema.optional().catch(undefined),
    sessionId: optionalNonEmptyRouteParam,
  },
);

export const parseCallSummaryRouteParams = (
  params: Record<string, string | string[] | undefined>,
): CallSummaryRouteParams =>
  lenientCallSummaryRouteParamsSchema.parse({
    callId: readParam(params.callId),
    connectedDurationMs: readParam(params.connectedDurationMs),
    endedAtIso: readParam(params.endedAtIso),
    hostId: readParam(params.hostId),
    hostName: readParam(params.hostName),
    mediaMode: readParam(params.mediaMode),
    remainingBalancePaise: readParam(params.remainingBalancePaise),
    reason: readParam(params.reason),
    sessionId: readParam(params.sessionId),
    videoDurationMs: readParam(params.videoDurationMs),
  });

export const createCallSummaryRouteParams = (input: {
  callId?: string;
  connectedDurationMs?: number;
  endedAtIso?: string;
  hostId?: string;
  hostName?: string;
  mediaMode?: 'video' | 'voice';
  remainingBalancePaise?: number;
  reason: string;
  sessionId?: string;
  videoDurationMs?: number;
}) =>
  callSummaryRouteParamsSchema.parse({
    ...(input.callId === undefined ? {} : { callId: input.callId }),
    ...(input.connectedDurationMs === undefined
      ? {}
      : { connectedDurationMs: input.connectedDurationMs }),
    ...(input.endedAtIso === undefined ? {} : { endedAtIso: input.endedAtIso }),
    ...(input.hostId === undefined ? {} : { hostId: input.hostId }),
    ...(input.hostName === undefined ? {} : { hostName: input.hostName }),
    ...(input.mediaMode === undefined ? {} : { mediaMode: input.mediaMode }),
    ...(input.remainingBalancePaise === undefined
      ? {}
      : { remainingBalancePaise: input.remainingBalancePaise }),
    reason: normalizeCallSummaryEndReason(input.reason),
    ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
    ...(input.videoDurationMs === undefined
      ? {}
      : { videoDurationMs: input.videoDurationMs }),
  });

const callReportRouteParamsSchema = z.object({
  callId: z.string().min(1).optional(),
  connectedDurationMs: z.coerce.number().int().nonnegative().catch(0),
  hostId: z.string().min(1).optional(),
  hostName: z.string().min(1).optional(),
  mediaMode: z.enum(['video', 'voice']).catch('voice'),
  remainingBalancePaise: z.coerce.number().int().nonnegative().catch(0),
  sessionId: z.string().min(1).optional(),
});
export type CallReportRouteParams = z.infer<typeof callReportRouteParamsSchema>;

const lenientCallReportRouteParamsSchema = callReportRouteParamsSchema.extend({
  callId: optionalNonEmptyRouteParam,
  hostId: optionalNonEmptyRouteParam,
  hostName: optionalNonEmptyRouteParam,
  sessionId: optionalNonEmptyRouteParam,
});

export const parseCallReportRouteParams = (
  params: Record<string, string | string[] | undefined>,
): CallReportRouteParams =>
  lenientCallReportRouteParamsSchema.parse({
    callId: readParam(params.callId),
    connectedDurationMs: readParam(params.connectedDurationMs),
    hostId: readParam(params.hostId),
    hostName: readParam(params.hostName),
    mediaMode: readParam(params.mediaMode),
    remainingBalancePaise: readParam(params.remainingBalancePaise),
    sessionId: readParam(params.sessionId),
  });

const callReportCategorySchema = z.enum([
  'abusive-behaviour',
  'explicit-content',
  'fraud-or-scam',
  'safety-concern',
]);
export type CallReportCategory = z.infer<typeof callReportCategorySchema>;

type CallReportCategoryOption = {
  description: string;
  category: SafetyReportCategory;
  label: string;
  value: CallReportCategory;
};

export const callReportCategories = [
  {
    description: 'Harassment, threats, or coercive behaviour during the call.',
    category: 'HARASSMENT',
    label: 'Abusive behaviour',
    value: 'abusive-behaviour',
  },
  {
    description:
      'Sexual, explicit, or otherwise unsafe content during the call.',
    category: 'INAPPROPRIATE_BEHAVIOR',
    label: 'Explicit content',
    value: 'explicit-content',
  },
  {
    description: 'Payment manipulation, scams, or identity misrepresentation.',
    category: 'FRAUD_SCAM',
    label: 'Fraud or scam',
    value: 'fraud-or-scam',
  },
  {
    description:
      'Anything safety-related that does not fit the other categories.',
    category: 'OTHER',
    label: 'Safety concern',
    value: 'safety-concern',
  },
] as const satisfies readonly CallReportCategoryOption[];

const callReportCategoryMap = new Map<
  CallReportCategory,
  CallReportCategoryOption
>(callReportCategories.map((option) => [option.value, option]));

const resolveCallReportCategory = (value: CallReportCategory) => {
  const resolved = callReportCategoryMap.get(value);

  if (resolved === undefined) {
    throw new Error(`Unknown call report category: ${value}`);
  }

  return resolved;
};

export type CallReportContext = {
  callId: string;
  connectedDurationMs: number;
  customerId?: string;
  reportedUserId: string;
  reportedUserName: string;
  mediaMode: 'video' | 'voice';
  remainingBalancePaise?: number;
  sessionId: string;
};

const callReportDraftEvidenceSchema = z.object({
  callId: z.string().min(1),
  capturedAtIso: z.iso.datetime(),
  connectedDurationMs: z.number().int().nonnegative(),
  reportedUserId: z.string().min(1),
  reportedUserName: z.string().min(1),
  mediaMode: z.enum(['video', 'voice']),
  sessionId: z.string().min(1),
});

const callReportDraftSchema = z.object({
  category: callReportCategorySchema.nullable(),
  comments: z.string(),
  evidence: callReportDraftEvidenceSchema,
  idempotencyKey: z.string().min(1),
  lastUpdatedAtIso: z.iso.datetime(),
});
export type CallReportDraft = z.infer<typeof callReportDraftSchema>;

const legacyCallReportDraftSchema = callReportDraftSchema.extend({
  evidence: callReportDraftEvidenceSchema
    .omit({ reportedUserId: true, reportedUserName: true })
    .extend({ hostId: z.string().min(1), hostName: z.string().min(1) }),
});

const callReportDraftStorageKey = 'connecto.call.report.draft';
let draftStorageQueue: Promise<void> = Promise.resolve();

const queueDraftStorageOperation = <T>(
  operation: () => Promise<T>,
): Promise<T> => {
  const result = draftStorageQueue.then(operation);
  draftStorageQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
};

const buildDraftIdempotencyKey = () =>
  `call-report:${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}:${Math.random().toString(36).slice(2)}`;

export const createCallReportDraft = (
  context: CallReportContext,
): CallReportDraft => ({
  category: null,
  comments: '',
  evidence: {
    callId: context.callId,
    capturedAtIso: new Date().toISOString(),
    connectedDurationMs: Math.max(0, Math.trunc(context.connectedDurationMs)),
    reportedUserId: context.reportedUserId,
    reportedUserName: context.reportedUserName,
    mediaMode: context.mediaMode,
    sessionId: context.sessionId,
  },
  idempotencyKey: buildDraftIdempotencyKey(),
  lastUpdatedAtIso: new Date().toISOString(),
});

export const isCallReportDraftForContext = (
  draft: CallReportDraft,
  context: Pick<CallReportContext, 'callId' | 'sessionId' | 'reportedUserId'>,
) =>
  draft.evidence.callId === context.callId &&
  draft.evidence.sessionId === context.sessionId &&
  draft.evidence.reportedUserId === context.reportedUserId;

export const loadCallReportDraft =
  async (): Promise<CallReportDraft | null> => {
    const raw = await queueDraftStorageOperation(() =>
      secureStorage.getItemAsync(callReportDraftStorageKey),
    );

    if (raw === null) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as unknown;
      const current = callReportDraftSchema.safeParse(parsed);
      if (current.success) return current.data;

      const legacy = legacyCallReportDraftSchema.parse(parsed);
      const { hostId, hostName, ...evidence } = legacy.evidence;
      return callReportDraftSchema.parse({
        ...legacy,
        evidence: {
          ...evidence,
          reportedUserId: hostId,
          reportedUserName: hostName,
        },
      });
    } catch {
      await clearCallReportDraft();
      return null;
    }
  };

export const persistCallReportDraft = async (draft: CallReportDraft) => {
  const parsed = callReportDraftSchema.parse(draft);
  await queueDraftStorageOperation(() =>
    secureStorage.setItemAsync(
      callReportDraftStorageKey,
      JSON.stringify(parsed),
    ),
  );

  return parsed;
};

export const clearCallReportDraft = async () => {
  await queueDraftStorageOperation(() =>
    secureStorage.deleteItemAsync(callReportDraftStorageKey),
  );
};

export const updateCallReportDraft = (
  draft: CallReportDraft,
  patch: Partial<Pick<CallReportDraft, 'category' | 'comments'>>,
): CallReportDraft =>
  callReportDraftSchema.parse({
    ...draft,
    ...patch,
    idempotencyKey:
      (patch.category !== undefined && patch.category !== draft.category) ||
      (patch.comments !== undefined && patch.comments !== draft.comments)
        ? buildDraftIdempotencyKey()
        : draft.idempotencyKey,
    lastUpdatedAtIso: new Date().toISOString(),
  });

const buildCallReportDescription = (draft: CallReportDraft) => {
  const category =
    draft.category === null ? null : resolveCallReportCategory(draft.category);

  return [
    category === null ? 'Category: Unspecified' : `Category: ${category.label}`,
    draft.comments.trim().length > 0
      ? `Comments: ${draft.comments.trim()}`
      : 'Comments: No additional comments provided.',
    `Call: ${draft.evidence.sessionId}.`,
  ].join('\n');
};

const inFlightCallReports = new Map<
  string,
  ReturnType<typeof submitSafetyReport>
>();

export interface CallReportAdapter {
  submitReport(input: {
    draft: CallReportDraft;
  }): ReturnType<typeof submitSafetyReport>;
}

export const callReportAdapter: CallReportAdapter = {
  submitReport: async ({ draft }) => {
    const inFlight = inFlightCallReports.get(draft.idempotencyKey);

    if (inFlight !== undefined) {
      return inFlight;
    }

    if (draft.category === null) throw new Error('Choose a report category.');
    const request = submitSafetyReport({
      reportedUserId: draft.evidence.reportedUserId,
      category: resolveCallReportCategory(draft.category).category,
      description: buildCallReportDescription(draft),
      sessionId: draft.evidence.sessionId,
      idempotencyKey: draft.idempotencyKey,
    }).finally(() => {
      inFlightCallReports.delete(draft.idempotencyKey);
    });

    inFlightCallReports.set(draft.idempotencyKey, request);

    return request;
  },
};

export const formatCallSafetyDuration = (durationMs: number) => {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(
    2,
    '0',
  )}`;
};

export const formatPaise = (amountPaise: number) =>
  new Intl.NumberFormat('en-IN', {
    currency: 'INR',
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
    style: 'currency',
  }).format(Math.max(0, amountPaise) / 100);

export const getReconnectRemainingMs = (
  reconnectStartedAtMs: number | null,
  nowMs: number,
) =>
  reconnectStartedAtMs === null
    ? callSafetyRuntimeConfig.reconnectWindowMs
    : Math.max(
        0,
        callSafetyRuntimeConfig.reconnectWindowMs -
          Math.max(0, nowMs - reconnectStartedAtMs),
      );
