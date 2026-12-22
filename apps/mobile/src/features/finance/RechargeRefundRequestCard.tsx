import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/controls';
import { TextField } from '@/components/ui/fields';
import {
  Card,
  ErrorState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import {
  getSamvadSessionVersion,
  assertSamvadSessionVersion,
} from '@/features/auth/samvad-session.storage';
import { SamvadApiError } from '@/features/auth/samvad-auth.api';
import { useAuthStore } from '@/store/auth.store';
import { useHaptics } from '@/motion/MotionProvider';
import { newRequestKey } from '@/utils/request-key';
import { invalidateDomainQueries } from '@/data/query-client';
import {
  createRechargeRefundRequest,
  getRechargeRefundOffer,
  type RechargeRefundOffer,
} from './recharge-refund.api';
import { formatRupees } from './finance.models';

export function RechargeRefundRequestCard({ orderId }: { orderId: string }) {
  const owner = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const version = getSamvadSessionVersion();
  if (!owner || role !== 'customer') return null;
  return (
    <RefundRequest
      key={`${owner}:${String(version)}:${orderId}`}
      owner={owner}
      version={version}
      orderId={orderId}
    />
  );
}

function RefundRequest({
  owner,
  version,
  orderId,
}: {
  owner: string;
  version: number;
  orderId: string;
}) {
  const client = useQueryClient();
  const haptics = useHaptics();
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempted, setAttempted] = useState<{
    requestId: string;
    reason: string;
  } | null>(null);
  const busy = useRef(false),
    mounted = useRef(true);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);
  const key = ['payment', 'refund-request', owner, version, orderId] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      getRechargeRefundOffer(orderId, owner, {
        signal,
        sessionVersion: version,
      }),
    retry: false,
    staleTime: 15_000,
    refetchIntervalInBackground: false,
    refetchInterval: ({ state }) =>
      state.error === null &&
      state.data?.request?.status === 'APPROVED' &&
      ['QUEUED', 'SUBMITTED'].includes(state.data.request.refundStatus ?? '')
        ? 30_000
        : false,
  });
  const approved = query.data?.request?.status === 'APPROVED';
  useEffect(() => {
    if (approved && getSamvadSessionVersion() === version)
      void invalidateDomainQueries(client, 'wallet');
  }, [approved, client, version]);
  const check = async () => {
    if (busy.current) return;
    const result = await query.refetch();
    if (!mounted.current || result.isError) return;
    try {
      assertSamvadSessionVersion(version);
    } catch {
      return;
    }
    if (result.data?.request) {
      setError(null);
      setAttempted(null);
      setReason('');
    }
  };
  const submit = async () => {
    if (
      busy.current ||
      query.isFetching ||
      !query.data?.eligible ||
      query.isError
    )
      return;
    const text = reason.trim();
    if (text.length < 8 || text.length > 500) {
      setError('Add a reason between 8 and 500 characters.');
      haptics.reject();
      return;
    }
    busy.current = true;
    setPending(true);
    setError(null);
    const attempt = attempted ?? { requestId: newRequestKey(), reason: text };
    setAttempted(attempt);
    const requestController = new AbortController();
    controller.current = requestController;
    try {
      const request = await createRechargeRefundRequest(
        orderId,
        owner,
        attempt,
        { sessionVersion: version, signal: requestController.signal },
      );
      assertSamvadSessionVersion(version);
      if (!mounted.current || requestController.signal.aborted) return;
      if (request.amountPaise !== query.data.amountPaise)
        throw new SamvadApiError(
          'The recorded recharge changed. Check this original request before trying again.',
          502,
        );
      client.setQueryData<RechargeRefundOffer>(key, {
        ...query.data,
        eligible: false,
        blockedReason: 'A refund request already exists for this recharge.',
        request,
      });
      setAttempted(null);
      setReason('');
      if (request.status === 'REJECTED') void query.refetch();
      haptics.selection();
    } catch (cause) {
      if (
        !mounted.current ||
        requestController.signal.aborted ||
        getSamvadSessionVersion() !== version
      )
        return;
      if (cause instanceof SamvadApiError && cause.status === 400)
        setAttempted(null);
      setError(
        cause instanceof Error
          ? cause.message
          : 'The request could not be confirmed. Check this original request before trying again.',
      );
      haptics.reject();
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  };
  if (query.isPending)
    return (
      <Card>
        <Skeleton lines={3} />
      </Card>
    );
  if (query.isError && !query.data)
    return (
      <ErrorState
        title="Could not load refund request"
        message="Check this original recharge again."
        onRetry={() => {
          void check();
        }}
      />
    );
  const offer = query.data;
  if (!offer) return null;
  const saved = offer.request;
  const label = !saved
    ? null
    : saved.status === 'REQUESTED'
      ? 'Awaiting review'
      : saved.status === 'PROPOSED'
        ? 'Awaiting independent approval'
        : saved.status === 'REJECTED'
          ? 'Request declined'
          : saved.refundStatus === 'PROCESSED'
            ? 'Refund processed'
            : saved.refundStatus === 'REVIEW'
              ? 'Refund needs review'
              : 'Refund pending';
  return (
    <Card style={styles.card}>
      <Text style={styles.title}>Recharge refund</Text>
      <Text style={styles.body}>
        Full original recharge:{' '}
        {formatRupees({ amountPaise: offer.amountPaise, currency: 'INR' })}
      </Text>
      {label ? (
        <StatusBadge
          label={label}
          tone={
            saved?.status === 'REJECTED'
              ? 'error'
              : saved?.refundStatus === 'PROCESSED'
                ? 'success'
                : 'info'
          }
        />
      ) : null}
      {saved ? (
        <>
          <Text style={styles.body}>{saved.reason}</Text>
          {saved.status === 'REJECTED' ? (
            <Text style={styles.body}>{saved.decisionReason}</Text>
          ) : (
            <Text style={styles.body}>
              {saved.status === 'APPROVED'
                ? saved.refundStatus === 'PROCESSED'
                  ? 'The provider processed your full refund. The cash was removed from your wallet. Bank posting times may vary.'
                  : saved.refundStatus === 'REVIEW'
                    ? 'Your full refund remains pending review. The cash has been removed from your wallet. Contact support if you need help.'
                    : 'Your full refund was approved. The cash was removed from your wallet and the refund is pending.'
                : 'Your request is awaiting review. No wallet cash has been removed.'}
            </Text>
          )}
        </>
      ) : null}
      {offer.eligible ? (
        <View style={styles.form}>
          <Text style={styles.body}>
            The full recharge must still be available as cash when the refund is
            approved. Promotional credit cannot be refunded.
          </Text>
          <TextField
            label="Reason for refund"
            testID="recharge-refund-reason"
            value={reason}
            onChangeText={setReason}
            maxLength={500}
            multiline
            editable={!pending && attempted === null}
            helperText="8–500 characters"
          />
          <Button
            title={
              pending
                ? 'Sending refund request…'
                : attempted
                  ? 'Retry the same refund request'
                  : 'Request full refund'
            }
            testID="recharge-refund-submit"
            disabled={pending || query.isFetching || query.isError}
            loading={pending}
            onPress={() => {
              void submit();
            }}
          />
        </View>
      ) : !saved ? (
        <Text style={styles.body}>{offer.blockedReason}</Text>
      ) : null}
      {error || query.isError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error ??
            'The latest request status could not be loaded. Check again.'}
        </Text>
      ) : null}
      <Button
        title="Check original request"
        testID="recharge-refund-check"
        variant="secondary"
        disabled={pending || query.isFetching}
        onPress={() => {
          void check();
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: ui.spacing[3] },
  form: { gap: ui.spacing[3] },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: 20,
  },
  body: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: 15,
    lineHeight: 22,
  },
  error: {
    color: ui.color.status.error,
    fontFamily: ui.font.regular,
    fontSize: 14,
  },
});
