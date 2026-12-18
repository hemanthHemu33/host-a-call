import { SamvadApiError } from '@/features/auth/samvad-auth.api';
import { CallerPaymentRecoveryRows } from './CallerPaymentRecoveryRows';
import { RechargeRefundRequestCard } from './RechargeRefundRequestCard';
import {
  getCallerPaymentIntent,
  readCallerPaymentIntent,
  clearCallerPaymentIntent,
} from './caller-payment-intent';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Gift,
  History,
  RefreshCw,
  ShieldCheck,
  TimerReset,
  Wallet,
  XCircle,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  normalizeApiError,
  type Payment,
  type Transaction,
} from '@connecto/domain';

import { LottieIllustration } from '@/components/animations/LottieIllustration';
import { KeyboardScreen, ScrollScreen } from '@/components/layout';
import { Button } from '@/components/ui/controls';
import { Banner } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/fields';
import { BackHeader } from '@/components/ui/navigation';
import {
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { invalidateDomainQueries } from '@/data/query-client';
import { useHaptics } from '@/motion/MotionProvider';
import { appRoutes } from '@/navigation/routes';
import { useAuthStore } from '@/store/auth.store';
import { mobileRuntimeConfig } from '@/config/runtime';
import {
  assertSamvadSessionVersion,
  getSamvadSessionVersion,
} from '@/features/auth/samvad-session.storage';
import { assertOtpRequestActive } from '@/features/auth/otp-request';
import {
  useProfileFormSession,
  useProfileMutationScope,
} from '@/features/auth/profile-mutation-scope';
import { isProfileMutationCancelled } from '@/features/auth/profile-request';

import { financePaymentAdapter } from './finance.adapters';
import {
  createInrMoney,
  detailIdFromParams,
  formatRupees,
  formatAccountingRupees,
  formatSignedTransactionAmount,
  parsePaymentRouteParams,
  parseRupeeAmount,
  pickPaymentCallReturnParams,
  quickAmountRupees,
  statusTone,
  transactionTitle,
  type PaymentTerminalKind,
  terminalKindForPayment,
} from './finance.models';
import {
  useTransactionsQuery,
  useWalletQuery,
  useWalletTransactionHistoryQuery,
  useWalletTransactionDetailQuery,
} from '../data/mobileDataHooks';

const transactionTimestamp = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    hour: 'numeric',
    hour12: true,
    minute: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));

const isDebit = (transaction: Transaction) =>
  transaction.type === 'promotional-recovery' ||
  transaction.type === 'account-closure-debit' ||
  transaction.type === 'call-debit' ||
  transaction.type === 'recharge-refund' ||
  transaction.type === 'payment-reversal' ||
  transaction.type === 'debt-repayment' ||
  transaction.type === 'withdrawal-debit';

function TransactionCard({ transaction }: { transaction: Transaction }) {
  const router = useRouter();

  return (
    <Pressable
      accessibilityLabel={`${transactionTitle(transaction)}, ${formatSignedTransactionAmount(transaction)}`}
      accessibilityRole="button"
      onPress={() => {
        router.push(
          appRoutes.customerTransactionDetail.path.replace(
            '[transactionId]',
            encodeURIComponent(transaction.id),
          ) as never,
        );
      }}
      style={({ pressed }) => [
        styles.transactionPressable,
        pressed ? styles.pressed : null,
      ]}
      testID={`transaction-${transaction.id}`}
    >
      <View style={styles.transactionCopy}>
        <Text style={styles.transactionTitle}>
          {transactionTitle(transaction)}
        </Text>
        <Text style={styles.meta}>
          {transactionTimestamp(transaction.occurredAtIso)}
        </Text>
      </View>
      <View style={styles.transactionAmountWrap}>
        <Text
          style={[
            styles.transactionAmount,
            isDebit(transaction) ? styles.debit : styles.credit,
          ]}
        >
          {formatSignedTransactionAmount(transaction)}
        </Text>
        <StatusBadge
          label={transaction.status}
          tone={statusTone(transaction.status)}
        />
      </View>
    </Pressable>
  );
}

function TransactionsList({ onBack }: { onBack: () => void }) {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const mockMode = mobileRuntimeConfig.providerMode === 'mock';
  const legacy = useTransactionsQuery(mockMode);
  const history = useWalletTransactionHistoryQuery();
  const items = mockMode
    ? legacy.data
    : history.data?.pages.flatMap((page) => page.items);
  const isPending = mockMode ? legacy.isPending : history.isPending;
  const isError = mockMode ? legacy.isError : history.isError && !history.data;
  const error = mockMode ? legacy.error : history.error;

  return (
    <>
      <BackHeader onPress={onBack} title="Transactions" />
      {!mockMode ? <CallerPaymentRecoveryRows /> : null}
      {!mockMode && (sessionId === null || role !== 'customer') ? (
        <ErrorState
          title="Caller sign-in required"
          message="Sign in as a Caller to view transactions."
        />
      ) : isPending ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : isError ? (
        <ErrorState
          message={normalizeApiError(error).message}
          onRetry={() => {
            if (mockMode) void legacy.refetch();
            else void history.refetch();
          }}
          title="Could not load transactions"
        />
      ) : items?.length === 0 ? (
        <EmptyState
          message="Your verified wallet activity will appear here."
          title="No transactions yet"
        />
      ) : (
        <View style={styles.stack}>
          {items?.map((transaction) => (
            <Card key={transaction.id} style={styles.transactionCard}>
              <TransactionCard transaction={transaction} />
            </Card>
          ))}
          {!mockMode && history.isFetchNextPageError ? (
            <ErrorState
              title="Could not load more transactions"
              message={normalizeApiError(history.error).message}
              onRetry={() => {
                void history.fetchNextPage();
              }}
            />
          ) : null}
          {!mockMode && history.hasNextPage && !history.isFetchNextPageError ? (
            <Button
              title="Load more"
              variant="secondary"
              loading={history.isFetchingNextPage}
              onPress={() => {
                void history.fetchNextPage();
              }}
              testID="load-more-transactions"
            />
          ) : null}
        </View>
      )}
    </>
  );
}

export function AddMoneyScreen() {
  const owner = useProfileFormSession();
  return (
    <AddMoneyFlow
      key={`${owner.userId ?? ''}:${owner.role ?? ''}:${String(owner.version)}`}
      owner={owner}
    />
  );
}
function AddMoneyFlow({
  owner,
}: {
  owner: ReturnType<typeof useProfileFormSession>;
}) {
  const params = useLocalSearchParams<{
    amountRupees?: string;
    discoveryAutoConnect?: string;
    discoveryHostId?: string;
    discoveryHostLanguage?: string;
    discoveryHostName?: string;
    discoveryHostRank?: string;
    discoveryInitialState?: string;
    initialScreen?: string;
    origin?: string;
    returnTo?: string;
  }>();
  const router = useRouter();
  const accountId = owner.userId;
  const creation = useProfileMutationScope(
    accountId,
    'customer',
    owner.version,
  );
  const queryClient = useQueryClient();
  const wallet = useWalletQuery();
  const debtBalance = wallet.data?.debtBalance;
  const pendingCashRestoration = wallet.data?.pendingCashRestoration;
  const initialAmount = parseRupeeAmount(params.amountRupees ?? '100');
  const [amountText, setAmountText] = useState(
    initialAmount.kind === 'valid' ? String(initialAmount.rupees) : '100',
  );
  const [showTransactions, setShowTransactions] = useState(
    params.initialScreen === 'transactions',
  );
  const transactions = useTransactionsQuery(!showTransactions);
  const [intentLoading, setIntentLoading] = useState(accountId !== null);
  const [intentError, setIntentError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!accountId) return;
    void readCallerPaymentIntent(accountId)
      .then((intent) => {
        if (active && intent) setAmountText(String(intent.amountPaise / 100));
      })
      .catch((cause: unknown) => {
        if (active)
          setIntentError(
            cause instanceof Error
              ? cause.message
              : 'Previous recharge request unavailable.',
          );
      })
      .finally(() => {
        if (active) setIntentLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accountId]);
  const amountValidation = parseRupeeAmount(amountText);
  const createOrder = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      if (amountValidation.kind === 'invalid') {
        throw new Error(amountValidation.message);
      }

      const task = creation.begin();
      if (!task) return;
      let requestId: string | undefined;
      try {
        const intent = await getCallerPaymentIntent(
          task.userId,
          amountValidation.money.amountPaise,
        );
        requestId = intent.requestId;
        task.assertCurrent();
        const payment = await financePaymentAdapter.createOrder({
          amount: amountValidation.money,
          method: 'upi',
          requestId: intent.requestId,
          accountId: task.userId,
          sessionVersion: owner.version,
          signal: task.signal,
        });
        task.assertCurrent();
        if (
          payment.customerId !== task.userId ||
          payment.amount.amountPaise !== intent.amountPaise
        )
          throw new Error('The recharge response did not match this request.');
        await clearCallerPaymentIntent(task.userId, intent.requestId);
        task.assertCurrent();
        await invalidateDomainQueries(queryClient, 'payment');
        task.assertCurrent();
        router.replace({
          params: {
            amountPaise: String(payment.amount.amountPaise),
            ...pickPaymentCallReturnParams({
              discoveryAutoConnect: params.discoveryAutoConnect,
              discoveryHostId: params.discoveryHostId,
              discoveryHostLanguage: params.discoveryHostLanguage,
              discoveryHostName: params.discoveryHostName,
              discoveryHostRank: params.discoveryHostRank,
              discoveryInitialState: params.discoveryInitialState,
            }),
            method: 'upi',
            origin: params.origin ?? 'add-money',
            paymentId: payment.id,
            providerOrderId: payment.providerOrderId,
            razorpayKeyId: payment.checkoutKeyId,
            returnTo: params.returnTo ?? appRoutes.customerAddMoney.path,
          },
          pathname: appRoutes.customerPaymentStates.path,
        });
      } catch (cause) {
        if (
          cause instanceof SamvadApiError &&
          cause.status === 422 &&
          requestId &&
          task.isCurrent()
        )
          await clearCallerPaymentIntent(task.userId, requestId);
        throw cause;
      } finally {
        task.finish();
      }
    },
  });

  if (showTransactions) {
    return (
      <ScrollScreen testID="wallet-transactions-screen">
        <TransactionsList
          onBack={() => {
            setShowTransactions(false);
          }}
        />
      </ScrollScreen>
    );
  }

  return (
    <KeyboardScreen
      bottomAction={
        <Button
          disabled={
            intentLoading ||
            intentError !== null ||
            amountValidation.kind === 'invalid'
          }
          icon={CreditCard}
          loading={createOrder.isPending}
          onPress={() => {
            createOrder.mutate();
          }}
          testID="start-payment"
          title={
            amountValidation.kind === 'valid'
              ? `Add ${formatRupees(amountValidation.money)}`
              : 'Add money'
          }
        />
      }
      contentStyle={styles.screenContent}
      testID="add-money-screen"
    >
      <BackHeader
        onPress={() => {
          router.replace(
            (params.returnTo ?? appRoutes.customerHome.path) as never,
          );
        }}
        title="Wallet"
      />

      <Card style={styles.balanceCard} variant="strong">
        <View style={styles.balanceIcon}>
          <Wallet color={ui.color.brand.primary} size={28} />
        </View>
        <View style={styles.balanceCopy}>
          <Text style={styles.meta}>Available balance</Text>
          {wallet.isPending ? (
            <Skeleton lines={1} />
          ) : wallet.isError ? (
            <Text style={styles.balanceError}>Unavailable</Text>
          ) : (
            <Text style={styles.balanceValue}>
              {formatRupees(wallet.data.balance)}
            </Text>
          )}
        </View>
        <Button
          compact
          icon={History}
          onPress={() => {
            setShowTransactions(true);
          }}
          title="History"
          variant="secondary"
        />
      </Card>

      {wallet.isError ? (
        <Banner
          message={normalizeApiError(wallet.error).message}
          title="Balance unavailable"
          tone="warning"
        />
      ) : null}

      {!wallet.isError && debtBalance && debtBalance.amountPaise > 0 ? (
        <Banner
          title="Calls paused: chargeback debt"
          message={`${formatAccountingRupees(debtBalance.amountPaise)} remains to be repaid. Cash recharges repay this debt first; only the remainder becomes available cash. Promotional credit cannot repay debt.`}
          tone="warning"
        />
      ) : null}
      {!wallet.isError &&
      pendingCashRestoration &&
      pendingCashRestoration.amountPaise > 0 ? (
        <Banner
          title="Pending cash restoration"
          message={`${formatAccountingRupees(pendingCashRestoration.amountPaise)} is owed to your wallet and will become available as cash capacity opens. It is separate from your available balance.`}
          tone="info"
        />
      ) : null}

      <CallerPaymentRecoveryRows intents />
      <View style={styles.headerCopy}>
        <Text style={styles.heading}>Add money</Text>
        <Text style={styles.body}>
          Choose an amount from ₹20 to ₹10,000. Captured payments are credited
          after server verification. If the cash wallet limit prevents credit,
          the full payment is refunded.
        </Text>
      </View>

      <TextField
        errorText={
          amountValidation.kind === 'invalid'
            ? amountValidation.message
            : undefined
        }
        helperText="Whole rupees only"
        inputMode="numeric"
        keyboardType="number-pad"
        label="Amount in rupees"
        onChangeText={setAmountText}
        testID="recharge-amount"
        value={amountText}
      />

      <View style={styles.quickGrid}>
        {quickAmountRupees.map((amount) => (
          <Button
            compact
            key={amount}
            onPress={() => {
              setAmountText(String(amount));
            }}
            testID={`quick-amount-${String(amount)}`}
            title={formatRupees(createInrMoney(amount * 100))}
            variant={amountText === String(amount) ? 'primary' : 'secondary'}
          />
        ))}
      </View>

      <Card style={styles.securityCard}>
        <ShieldCheck color={ui.color.status.success} size={26} />
        <View style={styles.securityCopy}>
          <Text style={styles.cardTitle}>Secure Razorpay Checkout</Text>
          <Text style={styles.body}>
            UPI, cards, net banking, and supported wallets are shown by the
            payment provider. Connecto credits only captured, signed payments.
          </Text>
        </View>
      </Card>

      <View style={styles.sectionHeader}>
        <Text style={styles.cardTitle}>Recent transactions</Text>
        <Button
          compact
          onPress={() => {
            setShowTransactions(true);
          }}
          title="View all"
          variant="ghost"
        />
      </View>
      {transactions.isPending ? (
        <Card>
          <Skeleton lines={3} />
        </Card>
      ) : transactions.isError ? (
        <Banner
          message={normalizeApiError(transactions.error).message}
          title="Transactions unavailable"
          tone="warning"
        />
      ) : transactions.data.length === 0 ? (
        <EmptyState
          message="Your first verified recharge will appear here."
          title="No transactions yet"
        />
      ) : (
        <View style={styles.stack}>
          {transactions.data.slice(0, 4).map((transaction) => (
            <Card key={transaction.id} style={styles.transactionCard}>
              <TransactionCard transaction={transaction} />
            </Card>
          ))}
        </View>
      )}

      {(createOrder.isError &&
        !isProfileMutationCancelled(createOrder.error)) ||
      intentError ? (
        <Banner
          message={intentError ?? normalizeApiError(createOrder.error).message}
          title="Could not start payment"
          tone="error"
        />
      ) : null}
    </KeyboardScreen>
  );
}

type PaymentPhase =
  | { kind: 'processing' }
  | { kind: 'verification-pending' }
  | { kind: PaymentTerminalKind; payment?: Payment; message?: string };

const resultCopy = {
  'refund-pending': {
    title: 'Refund pending',
    body: 'This payment could not fit within the wallet limit. A full refund is pending; no wallet credit was added.',
  },
  refunded: {
    title: 'Refund processed',
    body: 'The payment provider processed the full refund. Bank posting times may vary. No wallet credit was added.',
  },
  cancelled: {
    body: 'Checkout was closed. If you authorized a payment, check this order before making another payment.',
    title: 'Payment cancelled',
  },
  failure: {
    body: 'Payment confirmation is unavailable. Check this order before making another payment.',
    title: 'Payment not confirmed',
  },
  pending: {
    body: 'Confirmation is still pending. The wallet updates only after a captured payment is verified.',
    title: 'Verification pending',
  },
  success: {
    body: 'Payment verified. Your wallet balance and transaction history have been refreshed.',
    title: 'Payment successful',
  },
  timeout: {
    body: 'Checkout did not finish in time. A wallet credit is applied only after server verification.',
    title: 'Payment timed out',
  },
} as const;

export function PaymentProcessingScreen() {
  const params = useLocalSearchParams<{
    amountPaise?: string;
    discoveryAutoConnect?: string;
    discoveryHostId?: string;
    discoveryHostLanguage?: string;
    discoveryHostName?: string;
    discoveryHostRank?: string;
    discoveryInitialState?: string;
    method?: string;
    origin?: string;
    paymentId?: string;
    providerOrderId?: string;
    razorpayKeyId?: string;
    returnTo?: string;
    resume?: string;
  }>();
  const owner = useAuthStore((state) => state.sessionId);
  const sessionVersion = getSamvadSessionVersion();
  return (
    <PaymentProcessingFlow
      key={`${owner ?? 'signed-out'}:${String(sessionVersion)}:${params.providerOrderId ?? ''}`}
      params={params}
    />
  );
}

function PaymentProcessingFlow({
  params,
}: {
  params: Record<string, string | undefined>;
}) {
  const parsedParams = useMemo(() => parsePaymentRouteParams(params), [params]);
  const queryClient = useQueryClient();
  const router = useRouter();
  const haptics = useHaptics();
  const phoneNumber = useAuthStore((state) => state.phoneNumber);
  const accountId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const sessionVersion = getSamvadSessionVersion();
  const hasValidCheckoutInput =
    /^order_[A-Za-z0-9_-]{1,94}$/.test(parsedParams.providerOrderId) &&
    role === 'customer' &&
    accountId !== null;
  const checkoutRun = useRef<{
    key: string;
    controller: AbortController;
    observers: number;
    promise: Promise<PaymentPhase>;
  } | null>(null);
  const checking = useRef<AbortController | null>(null);
  const [retryAt, setRetryAt] = useState<string | null>(null);
  const [recordedAmount, setRecordedAmount] = useState<
    Payment['amount'] | null
  >(null);
  const [phase, setPhase] = useState<PaymentPhase>(
    hasValidCheckoutInput ? { kind: 'processing' } : { kind: 'failure' },
  );

  const returnToOrigin = () => {
    if (parsedParams.returnTo === appRoutes.callOutgoing.path) {
      router.replace({
        params: pickPaymentCallReturnParams(parsedParams),
        pathname: appRoutes.callOutgoing.path,
      });
      return;
    }

    if (
      parsedParams.returnTo === appRoutes.callVoice.path ||
      parsedParams.returnTo === appRoutes.callVideo.path ||
      parsedParams.returnTo === appRoutes.callReconnecting.path
    ) {
      router.replace(parsedParams.returnTo);
      return;
    }

    router.replace(appRoutes.customerAddMoney.path);
  };

  useEffect(() => {
    if (!hasValidCheckoutInput) return;
    let active = true;
    const key = `${accountId ?? ''}:${String(sessionVersion)}:${parsedParams.providerOrderId}`;
    if (checkoutRun.current?.key !== key) {
      checkoutRun.current?.controller.abort();
      const controller = new AbortController();
      const context = { signal: controller.signal, sessionVersion };
      const assertCurrent = () => {
        assertSamvadSessionVersion(sessionVersion);
        assertOtpRequestActive(controller.signal);
      };
      const promise = (async (): Promise<PaymentPhase> => {
        const recorded = await financePaymentAdapter.getOrder({
          orderId: parsedParams.providerOrderId,
          ...context,
        });
        assertCurrent();
        if (recorded.customerId !== accountId)
          throw new Error('The order belongs to another account.');
        setRecordedAmount(recorded.amount);
        if (recorded.status === 'success') {
          await invalidateDomainQueries(queryClient, 'payment');
          assertCurrent();
          return { kind: 'success', payment: recorded };
        }
        if (
          recorded.status === 'refund-pending' ||
          recorded.status === 'refunded'
        )
          return { kind: recorded.status, payment: recorded };
        if (parsedParams.resume === 'check')
          return { kind: 'pending', payment: recorded };
        if (recorded.status !== 'pending' || !recorded.checkoutKeyId)
          return { kind: 'pending' };
        if (
          recorded.nextCheckAtIso !== null &&
          Date.parse(recorded.nextCheckAtIso) > Date.now()
        ) {
          setRetryAt(recorded.nextCheckAtIso);
          return { kind: 'pending', payment: recorded };
        }
        const checkout = await financePaymentAdapter.openCheckout({
          amount: recorded.amount,
          checkoutKeyId: recorded.checkoutKeyId,
          ...(phoneNumber === null ? {} : { customerPhoneNumber: phoneNumber }),
          method: parsedParams.method,
          providerOrderId: recorded.providerOrderId,
        });
        assertCurrent();
        if (checkout.kind === 'cancelled') return { kind: 'cancelled' };
        if (checkout.kind === 'timeout') return { kind: 'timeout' };
        if (checkoutRun.current?.controller === controller)
          setPhase({ kind: 'verification-pending' });
        const payment = await financePaymentAdapter.verifyPayment(
          checkout.callback,
          context,
        );
        assertCurrent();
        if (
          payment.customerId !== accountId ||
          payment.amount.amountPaise !== recorded.amount.amountPaise
        )
          throw new Error(
            'The payment response did not match this account and order.',
          );
        await invalidateDomainQueries(queryClient, 'payment');
        assertCurrent();
        return { kind: terminalKindForPayment(payment), payment };
      })().catch((cause: unknown): PaymentPhase => ({
        kind: 'pending',
        message: normalizeApiError(cause).message,
      }));
      checkoutRun.current = { key, controller, promise, observers: 0 };
    }
    const run = checkoutRun.current;
    run.observers += 1;
    void run.promise.then((result) => {
      if (
        !active ||
        run.controller.signal.aborted ||
        getSamvadSessionVersion() !== sessionVersion
      )
        return;
      haptics.paymentResult(
        result.kind === 'success'
          ? 'success'
          : result.kind === 'cancelled'
            ? 'failure'
            : 'pending',
      );
      setPhase(result);
    });
    return () => {
      active = false;
      run.observers -= 1;
      queueMicrotask(() => {
        if (run.observers === 0) run.controller.abort();
      });
      checking.current?.abort();
    };
  }, [
    accountId,
    role,
    sessionVersion,
    haptics,
    hasValidCheckoutInput,
    parsedParams,
    phoneNumber,
    queryClient,
  ]);

  useEffect(() => {
    if (retryAt === null) return;
    const timer = setTimeout(
      () => {
        setRetryAt(null);
      },
      Math.min(60_000, Math.max(0, Date.parse(retryAt) - Date.now())),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [retryAt]);

  const checkOriginalOrder = async () => {
    if (!hasValidCheckoutInput || checking.current || retryAt !== null) return;
    const controller = new AbortController();
    checking.current = controller;
    setPhase({ kind: 'verification-pending' });
    try {
      const payment = await financePaymentAdapter.checkOrder({
        orderId: parsedParams.providerOrderId,
        signal: controller.signal,
        sessionVersion,
      });
      assertSamvadSessionVersion(sessionVersion);
      assertOtpRequestActive(controller.signal);
      if (payment.customerId !== accountId)
        throw new Error('The order belongs to another account.');
      setRecordedAmount(payment.amount);
      if (payment.status === 'success') {
        await invalidateDomainQueries(queryClient, 'payment');
        assertSamvadSessionVersion(sessionVersion);
        assertOtpRequestActive(controller.signal);
        haptics.paymentResult('success');
        setPhase({ kind: 'success', payment });
      } else {
        setRetryAt(payment.nextCheckAtIso);
        setPhase({ kind: terminalKindForPayment(payment), payment });
        haptics.paymentResult('pending');
      }
    } catch (cause) {
      if (
        !controller.signal.aborted &&
        getSamvadSessionVersion() === sessionVersion
      )
        setPhase({
          kind: 'pending',
          message: normalizeApiError(cause).message,
        });
    } finally {
      if (checking.current === controller) checking.current = null;
    }
  };

  const amount = recordedAmount;

  if (phase.kind === 'processing' || phase.kind === 'verification-pending') {
    return (
      <ScrollScreen testID="payment-processing-screen">
        <BackHeader onPress={returnToOrigin} title="Payment" />
        <Card style={styles.processingCard}>
          <View style={styles.processingIcon}>
            {phase.kind === 'processing' ? (
              <TimerReset color={ui.color.brand.primary} size={34} />
            ) : (
              <RefreshCw color={ui.color.status.warning} size={34} />
            )}
          </View>
          <Text accessibilityRole="header" style={styles.resultTitle}>
            {phase.kind === 'processing'
              ? amount === null
                ? 'Checking your payment order'
                : 'Opening secure checkout'
              : 'Verifying payment'}
          </Text>
          <Text style={styles.body}>
            {phase.kind === 'processing'
              ? 'Complete the payment in Razorpay Checkout. You can safely cancel before confirming.'
              : 'Connecto is checking the original order. Your wallet updates after a captured payment is confirmed.'}
          </Text>
          <StatusBadge
            label={amount === null ? 'Checking order' : formatRupees(amount)}
            tone="info"
          />
        </Card>
      </ScrollScreen>
    );
  }

  const copy = resultCopy[phase.kind];
  const refundBody =
    phase.payment?.refundReason === 'CUSTOMER_REQUEST'
      ? phase.kind === 'refund-pending'
        ? 'Your full recharge refund was approved. The cash was removed from your wallet and the refund is pending.'
        : phase.kind === 'refunded'
          ? 'The payment provider processed your full recharge refund. The cash was removed from your wallet. Bank posting times may vary.'
          : null
      : null;
  const debtBody =
    phase.kind === 'success' && (phase.payment?.debtRepaidPaise ?? 0) > 0
      ? `${formatAccountingRupees(phase.payment?.debtRepaidPaise ?? 0)} repaid chargeback debt. ${formatAccountingRupees(phase.payment?.walletCreditedPaise ?? 0)} was added to wallet cash. Promotional credit was not used for repayment.`
      : null;
  const success = phase.kind === 'success' || phase.kind === 'refunded';
  const pending =
    phase.kind === 'pending' ||
    phase.kind === 'timeout' ||
    phase.kind === 'refund-pending';

  return (
    <ScrollScreen testID={`payment-${phase.kind}-screen`}>
      <BackHeader onPress={returnToOrigin} title="Payment result" />
      <Card style={styles.resultCard}>
        <LottieIllustration
          assetId="connectoPulse"
          fallback={
            success ? (
              <CheckCircle2 color={ui.color.status.success} size={48} />
            ) : pending ? (
              <AlertCircle color={ui.color.status.warning} size={48} />
            ) : (
              <XCircle color={ui.color.status.error} size={48} />
            )
          }
          fallbackLabel={copy.title}
          loop={pending}
          playing
          style={styles.resultIllustration}
        />
        <Text accessibilityRole="header" style={styles.resultTitle}>
          {copy.title}
        </Text>
        <Text style={styles.body}>
          {phase.message ?? refundBody ?? debtBody ?? copy.body}
        </Text>
        <Text style={styles.resultAmount}>
          {phase.payment
            ? formatRupees(phase.payment.amount)
            : amount === null
              ? 'Amount not confirmed'
              : formatRupees(amount)}
        </Text>
        <StatusBadge label={phase.kind} tone={statusTone(phase.kind)} />
      </Card>
      <View style={styles.actionStack}>
        <Button
          icon={success ? Wallet : RefreshCw}
          disabled={!success && (!hasValidCheckoutInput || retryAt !== null)}
          onPress={() => {
            if (success) {
              returnToOrigin();
              return;
            }

            void checkOriginalOrder();
          }}
          testID="payment-result-primary-action"
          title={
            success
              ? 'Done'
              : retryAt === null
                ? 'Check status'
                : 'Check again shortly'
          }
        />
        <Button
          icon={ArrowLeft}
          onPress={returnToOrigin}
          testID="payment-result-secondary-action"
          title="Go back"
          variant="secondary"
        />
      </View>
    </ScrollScreen>
  );
}

export function TransactionDetailScreen() {
  const params = useLocalSearchParams<{
    returnTo?: string | string[];
    transactionId?: string | string[];
  }>();
  const router = useRouter();
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const transactionId = detailIdFromParams(params, 'transactionId');
  const mockMode = mobileRuntimeConfig.providerMode === 'mock';
  const transactions = useTransactionsQuery(mockMode);
  const detail = useWalletTransactionDetailQuery(transactionId);
  const transaction = mockMode
    ? transactions.data?.find((item) => item.id === transactionId)
    : detail.data;
  const isPending = mockMode ? transactions.isPending : detail.isPending;
  const isError = mockMode ? transactions.isError : detail.isError;
  const error = mockMode ? transactions.error : detail.error;

  return (
    <ScrollScreen testID="transaction-detail-screen">
      <BackHeader
        onPress={() => {
          router.replace(
            (detailIdFromParams(params, 'returnTo') ||
              `${appRoutes.customerAddMoney.path}?initialScreen=transactions`) as never,
          );
        }}
        title="Transaction"
      />
      {!mockMode && (sessionId === null || role !== 'customer') ? (
        <ErrorState
          title="Caller sign-in required"
          message="Sign in as a Caller to view this transaction."
        />
      ) : !transactionId ? (
        <EmptyState
          message="This transaction is unavailable or no longer belongs to this wallet."
          title="Transaction not found"
        />
      ) : isPending ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : isError ? (
        <ErrorState
          message={normalizeApiError(error).message}
          onRetry={() => {
            if (mockMode) void transactions.refetch();
            else void detail.refetch();
          }}
          title="Could not load transaction"
        />
      ) : transaction === undefined ? (
        <EmptyState
          message="This transaction is unavailable or no longer belongs to this wallet."
          title="Transaction not found"
        />
      ) : (
        <>
          <Card style={styles.detailCard}>
            <View style={styles.detailIcon}>
              {transaction.type === 'promotional-credit' ? (
                <Gift color={ui.color.status.success} size={30} />
              ) : (
                <Wallet color={ui.color.brand.primary} size={30} />
              )}
            </View>
            <Text style={styles.resultTitle}>
              {transactionTitle(transaction)}
            </Text>
            <Text
              style={[
                styles.resultAmount,
                isDebit(transaction) ? styles.debit : styles.credit,
              ]}
            >
              {formatSignedTransactionAmount(transaction)}
            </Text>
            <StatusBadge
              label={transaction.status}
              tone={statusTone(transaction.status)}
            />
            <View style={styles.detailRows}>
              <DetailLine label="Transaction ID" value={transaction.id} />
              <DetailLine label="Reference" value={transaction.referenceId} />
              {transaction.type === 'promotional-recovery' ? (
                <>
                  <DetailLine
                    label="Promotional credit recovered"
                    value={formatAccountingRupees(
                      transaction.amount.amountPaise,
                    )}
                  />
                  <DetailLine
                    label="Remaining for review"
                    value={
                      transaction.accounting?.reviewPaise === undefined
                        ? 'Unavailable'
                        : formatAccountingRupees(
                            transaction.accounting.reviewPaise,
                          )
                    }
                  />
                </>
              ) : null}
              {transaction.accounting?.adjustmentAmountPaise !== undefined ? (
                <DetailLine
                  label="Financial adjustment"
                  value={formatAccountingRupees(
                    transaction.accounting.adjustmentAmountPaise,
                  )}
                />
              ) : null}
              {transaction.accounting?.debtBalanceAfterPaise !== undefined ? (
                <DetailLine
                  label="Debt after this transaction"
                  value={formatAccountingRupees(
                    transaction.accounting.debtBalanceAfterPaise,
                  )}
                />
              ) : null}
              {transaction.accounting?.pendingCashRestorationAfterPaise !==
              undefined ? (
                <DetailLine
                  label="Pending cash after this transaction"
                  value={formatAccountingRupees(
                    transaction.accounting.pendingCashRestorationAfterPaise,
                  )}
                />
              ) : null}
              {(transaction.accounting?.debtRepaidPaise ?? 0) > 0 ? (
                <DetailLine
                  label="Debt repaid"
                  value={formatAccountingRupees(
                    transaction.accounting?.debtRepaidPaise ?? 0,
                  )}
                />
              ) : null}
              {(transaction.accounting?.cashRestorationForfeitedPaise ?? 0) >
              0 ? (
                <DetailLine
                  label="Restoration forfeited after account closure"
                  value={formatAccountingRupees(
                    transaction.accounting?.cashRestorationForfeitedPaise ?? 0,
                  )}
                />
              ) : null}
              {(transaction.accounting?.forfeitedRestorationConsumedPaise ??
                0) > 0 ? (
                <DetailLine
                  label="Covered by previously forfeited restoration"
                  value={formatAccountingRupees(
                    transaction.accounting?.forfeitedRestorationConsumedPaise ??
                      0,
                  )}
                />
              ) : null}
              <DetailLine
                label="Date"
                value={transactionTimestamp(transaction.occurredAtIso)}
              />
            </View>
          </Card>
          {!mockMode &&
          role === 'customer' &&
          transaction.status === 'posted' &&
          ['wallet-credit', 'recharge-refund'].includes(transaction.type) &&
          /^order_[A-Za-z0-9_-]{1,94}$/.test(transaction.referenceId) ? (
            <RechargeRefundRequestCard orderId={transaction.referenceId} />
          ) : null}
        </>
      )}
    </ScrollScreen>
  );
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailLine}>
      <Text style={styles.meta}>{label}</Text>
      <Text selectable style={styles.detailValue}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  actionStack: {
    gap: ui.spacing[3],
  },
  balanceCard: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[4],
  },
  balanceCopy: {
    flex: 1,
    gap: ui.spacing[1],
  },
  balanceError: {
    color: ui.color.status.error,
    fontFamily: ui.font.semibold,
    fontSize: 18,
  },
  balanceIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderRadius: ui.radii.full,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  balanceValue: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: 26,
    fontVariant: ['tabular-nums'],
    lineHeight: 32,
  },
  body: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  cardTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  credit: {
    color: ui.color.status.success,
  },
  debit: {
    color: ui.color.status.error,
  },
  detailCard: {
    alignItems: 'center',
    gap: ui.spacing[4],
  },
  detailIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderRadius: ui.radii.full,
    height: 72,
    justifyContent: 'center',
    width: 72,
  },
  detailLine: {
    borderTopColor: ui.glass.border,
    borderTopWidth: 1,
    gap: ui.spacing[1],
    paddingTop: ui.spacing[3],
  },
  detailRows: {
    alignSelf: 'stretch',
    gap: ui.spacing[3],
  },
  detailValue: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  headerCopy: {
    gap: ui.spacing[2],
  },
  heading: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.headline.fontSize,
    lineHeight: ui.type.headline.lineHeight,
  },
  meta: {
    color: ui.color.text.tertiary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  pressed: {
    opacity: ui.opacity.pressed,
  },
  processingCard: {
    alignItems: 'center',
    gap: ui.spacing[4],
  },
  processingIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderRadius: ui.radii.full,
    height: 80,
    justifyContent: 'center',
    width: 80,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[3],
  },
  resultAmount: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: 26,
    fontVariant: ['tabular-nums'],
    lineHeight: 32,
  },
  resultCard: {
    alignItems: 'center',
    gap: ui.spacing[4],
  },
  resultIllustration: {
    height: 112,
    width: 112,
  },
  resultTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
    textAlign: 'center',
  },
  screenContent: {
    gap: ui.spacing[5],
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  securityCard: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  securityCopy: {
    flex: 1,
    gap: ui.spacing[2],
  },
  stack: {
    gap: ui.spacing[3],
  },
  transactionAmount: {
    fontFamily: ui.font.bold,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
    lineHeight: 22,
  },
  transactionAmountWrap: {
    alignItems: 'flex-end',
    gap: ui.spacing[2],
  },
  transactionCard: {
    padding: 0,
  },
  transactionCopy: {
    flex: 1,
    gap: ui.spacing[1],
  },
  transactionPressable: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
    minHeight: 86,
    padding: ui.spacing[4],
  },
  transactionTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
});
