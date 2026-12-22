import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Flag, ShieldAlert } from 'lucide-react-native';

import { normalizeApiError } from '@connecto/domain';

import { Button, RadioCard, TextArea } from '@/components/ui';
import { Banner, InlineError } from '@/components/ui/feedback';
import { Card, Skeleton, StatusBadge } from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { useHaptics } from '@/motion/MotionProvider';

import {
  callReportAdapter,
  callReportCategories,
  clearCallReportDraft,
  createCallReportDraft,
  formatCallSafetyDuration,
  isCallReportDraftForContext,
  loadCallReportDraft,
  persistCallReportDraft,
  type CallReportCategory,
  type CallReportContext,
  type CallReportDraft,
  updateCallReportDraft,
} from './call-safety';

type CallReportComposerProps = {
  context: CallReportContext;
  onCancel?: () => void;
  onSupport?: () => void;
  onSubmitted?: (result: { endedCall: boolean }) => void;
  showSubmitAndEnd: boolean;
};

type SubmissionMode = 'submit' | 'submit-and-end' | null;

export function CallReportComposer({
  context,
  onCancel,
  onSupport,
  onSubmitted,
  showSubmitAndEnd,
}: CallReportComposerProps) {
  const haptics = useHaptics();
  const [draft, setDraft] = useState<CallReportDraft | null>(null);
  const [draftLoading, setDraftLoading] = useState(true);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [draftStorageWarning, setDraftStorageWarning] = useState<string | null>(
    null,
  );
  const [submissionMode, setSubmissionMode] = useState<SubmissionMode>(null);
  const draftRef = useRef<CallReportDraft | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const draftEvidenceSeedRef = useRef({
    connectedDurationMs: context.connectedDurationMs,
  });

  const loading = submissionMode !== null;
  const draftReady =
    draft ??
    createCallReportDraft({
      ...context,
      connectedDurationMs: context.connectedDurationMs,
    });

  const queueDraftSave = useCallback((next: CallReportDraft) => {
    saveQueueRef.current = saveQueueRef.current.then(async () => {
      try {
        await persistCallReportDraft(next);
        if (mountedRef.current) setDraftStorageWarning(null);
      } catch {
        if (mountedRef.current) {
          setDraftStorageWarning(
            'Draft could not be saved. Keep this screen open until your report is sent.',
          );
        }
      }
    });
  }, []);

  const scheduleDraftSave = useCallback(
    (next: CallReportDraft) => {
      if (pendingSaveTimerRef.current !== null)
        clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = setTimeout(() => {
        pendingSaveTimerRef.current = null;
        queueDraftSave(next);
      }, 300);
    },
    [queueDraftSave],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pendingSaveTimerRef.current !== null) {
        clearTimeout(pendingSaveTimerRef.current);
        pendingSaveTimerRef.current = null;
        if (!submittingRef.current && draftRef.current !== null) {
          queueDraftSave(draftRef.current);
        }
      }
    };
  }, [queueDraftSave]);

  useEffect(() => {
    draftEvidenceSeedRef.current = {
      connectedDurationMs: context.connectedDurationMs,
    };
  }, [context.connectedDurationMs]);

  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      setDraftLoading(true);

      try {
        const stored = await loadCallReportDraft();

        if (cancelled) {
          return;
        }

        if (
          stored !== null &&
          isCallReportDraftForContext(stored, {
            callId: context.callId,
            reportedUserId: context.reportedUserId,
            sessionId: context.sessionId,
          })
        ) {
          draftRef.current = stored;
          setDraft(stored);
          queueDraftSave(stored);
          return;
        }

        const fresh = createCallReportDraft({
          callId: context.callId,
          connectedDurationMs: draftEvidenceSeedRef.current.connectedDurationMs,
          reportedUserId: context.reportedUserId,
          reportedUserName: context.reportedUserName,
          mediaMode: context.mediaMode,
          sessionId: context.sessionId,
        });
        draftRef.current = fresh;
        setDraft(fresh);
        queueDraftSave(fresh);
      } catch {
        if (cancelled) return;
        const fresh = createCallReportDraft({
          callId: context.callId,
          connectedDurationMs: draftEvidenceSeedRef.current.connectedDurationMs,
          reportedUserId: context.reportedUserId,
          reportedUserName: context.reportedUserName,
          mediaMode: context.mediaMode,
          sessionId: context.sessionId,
        });
        draftRef.current = fresh;
        setDraft(fresh);
        setDraftStorageWarning(
          'Saved drafts are unavailable. Keep this screen open until your report is sent.',
        );
      } finally {
        if (!cancelled) {
          setDraftLoading(false);
        }
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [
    context.callId,
    context.reportedUserId,
    context.reportedUserName,
    context.mediaMode,
    context.sessionId,
    queueDraftSave,
  ]);

  const metaBadges = useMemo(
    () => [
      { label: context.mediaMode === 'video' ? 'Video call' : 'Voice call' },
      ...(context.connectedDurationMs > 0
        ? [
            {
              label: `Connected ${formatCallSafetyDuration(context.connectedDurationMs)}`,
            },
          ]
        : []),
    ],
    [context.connectedDurationMs, context.mediaMode],
  );

  const updateCategory = (category: CallReportCategory) => {
    if (pendingSaveTimerRef.current !== null) {
      clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = null;
    }
    const next = updateCallReportDraft(
      draftRef.current ?? createCallReportDraft(context),
      { category },
    );
    draftRef.current = next;
    setDraft(next);
    queueDraftSave(next);
    setCategoryError(null);
    setSubmitError(null);
  };

  const updateComments = (comments: string) => {
    const next = updateCallReportDraft(
      draftRef.current ?? createCallReportDraft(context),
      { comments },
    );
    draftRef.current = next;
    setDraft(next);
    scheduleDraftSave(next);
    setSubmitError(null);
  };

  const submit = async (mode: Exclude<SubmissionMode, null>) => {
    if (submittingRef.current) return;
    const currentDraft = draftRef.current ?? createCallReportDraft(context);

    if (currentDraft.category === null) {
      setCategoryError('Choose a report category.');
      haptics.reject();
      return;
    }

    submittingRef.current = true;
    if (pendingSaveTimerRef.current !== null) {
      clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = null;
    }
    setSubmissionMode(mode);
    setSubmitError(null);

    try {
      const preparedDraft = updateCallReportDraft(currentDraft, {
        comments: currentDraft.comments,
      });

      draftRef.current = preparedDraft;
      await saveQueueRef.current;
      try {
        await persistCallReportDraft(preparedDraft);
        setDraftStorageWarning(null);
      } catch {
        setDraftStorageWarning(
          'Draft could not be saved. Keep this screen open until your report is sent.',
        );
      }
      await callReportAdapter.submitReport({
        draft: preparedDraft,
      });
      try {
        await clearCallReportDraft();
      } catch {
        setDraftStorageWarning(
          'Report sent, but the saved draft could not be removed from this device.',
        );
      }
      draftRef.current = null;
      setDraft(null);
      haptics.success();
      onSubmitted?.({ endedCall: mode === 'submit-and-end' });
    } catch (error: unknown) {
      setSubmitError(normalizeApiError(error).message);
      haptics.reject();
    } finally {
      submittingRef.current = false;
      setSubmissionMode(null);
    }
  };

  if (draftLoading) {
    return (
      <Card style={styles.loadingCard}>
        <Skeleton lines={5} />
      </Card>
    );
  }

  return (
    <View style={styles.stack}>
      <Card style={styles.heroCard}>
        <View style={styles.heroHeader}>
          <View style={styles.heroIcon}>
            <ShieldAlert color={ui.color.status.warning} size={22} />
          </View>
          <View style={styles.heroCopy}>
            <Text accessibilityRole="header" style={styles.heroTitle}>
              Report this call
            </Text>
            <Text style={styles.body}>
              Tell safety what happened with {context.reportedUserName}. Your
              report is linked to this call for review.
            </Text>
          </View>
        </View>
        <View style={styles.badgesRow}>
          {metaBadges.map((badge) => (
            <StatusBadge key={badge.label} label={badge.label} tone="warning" />
          ))}
        </View>
      </Card>

      <View accessibilityRole="radiogroup" style={styles.stack}>
        <Text style={styles.sectionTitle}>Category</Text>
        {callReportCategories.map((option) => (
          <RadioCard
            description={option.description}
            disabled={loading}
            key={option.value}
            label={option.label}
            onPress={() => {
              updateCategory(option.value);
            }}
            selected={draftReady.category === option.value}
            testID={`call-report-category-${option.value}`}
          />
        ))}
        {categoryError === null ? null : (
          <InlineError message={categoryError} />
        )}
      </View>

      {onSupport ? (
        <Button
          disabled={loading}
          title="Call quality or technical issue? Contact support"
          variant="secondary"
          onPress={onSupport}
          testID="call-report-support"
        />
      ) : null}

      <TextArea
        editable={!loading}
        helperText="Include names, call behaviour, or timing details that help support review this faster."
        label="Comments"
        maxLength={500}
        onChangeText={updateComments}
        placeholder="Add the details you want safety to review."
        testID="call-report-comments"
        value={draftReady.comments}
      />

      {submitError === null ? null : (
        <Banner message={submitError} title="Report not sent" tone="error" />
      )}
      {draftStorageWarning === null ? null : (
        <Banner
          message={draftStorageWarning}
          title="Draft storage"
          tone="warning"
        />
      )}

      <View style={styles.actions}>
        {onCancel === undefined ? null : (
          <Button
            disabled={loading}
            onPress={onCancel}
            testID="call-report-cancel"
            title="Cancel"
            variant="secondary"
          />
        )}
        <Button
          disabled={loading}
          icon={Flag}
          loading={submissionMode === 'submit'}
          onPress={() => {
            void submit('submit');
          }}
          testID="call-report-submit"
          title="Submit report"
          variant="secondary"
        />
        {showSubmitAndEnd ? (
          <Button
            icon={Flag}
            loading={submissionMode === 'submit-and-end'}
            onPress={() => {
              void submit('submit-and-end');
            }}
            testID="call-report-submit-end"
            title="Submit and end"
            variant="destructive"
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: ui.spacing[3],
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[2],
  },
  body: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  heroCard: {
    gap: ui.spacing[4],
  },
  heroCopy: {
    flex: 1,
    gap: ui.spacing[1],
  },
  heroHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  heroIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.status.warningSoft,
    borderRadius: ui.radii.full,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  heroTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  loadingCard: {
    gap: ui.spacing[3],
  },
  sectionTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  stack: {
    gap: ui.spacing[4],
  },
});
