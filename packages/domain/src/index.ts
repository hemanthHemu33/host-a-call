import { z } from 'zod';

export type Currency = 'INR';
export type Money = { amountPaise: number; currency: Currency };
export type Language =
  | 'Bangla'
  | 'Bengali'
  | 'English'
  | 'Gujarati'
  | 'Hindi'
  | 'Kannada'
  | 'Malayalam'
  | 'Marathi'
  | 'Odia'
  | 'Punjabi'
  | 'Tamil'
  | 'Telugu';
export type Role = 'admin' | 'customer' | 'host';
export type ProviderMode = 'mock' | 'production' | 'staging';
export type FrontendProviderMode = ProviderMode;
export type HostAvailability = 'busy' | 'offline' | 'online' | 'paused';
export type HostRank = 'bronze' | 'diamond' | 'gold' | 'platinum' | 'silver';
export type HostVerificationStatus =
  | 'changes-requested'
  | 'draft'
  | 'not-started'
  | 'rejected'
  | 'submitted'
  | 'suspended'
  | 'under-review'
  | 'verified';
export type ConnectionQuality =
  'excellent' | 'good' | 'offline' | 'poor' | 'reconnecting';
export type PaymentResultScenario =
  | 'duplicate-callback'
  | 'failure'
  | 'pending'
  | 'success'
  | 'timeout'
  | 'user-cancelled';
export type ReportHistoryScenario = 'empty' | 'open' | 'resolved';
export type SimulationMode =
  'empty' | 'failure' | 'offline' | 'partial-data' | 'success';

export type DevelopmentScenario = {
  applicationStatus: HostVerificationStatus;
  hostAvailability: HostAvailability;
  hostRank: HostRank;
  networkQuality: ConnectionQuality;
  paymentResult: PaymentResultScenario;
  reportHistory: ReportHistoryScenario;
  role: Exclude<Role, 'admin'>;
  walletBalancePaise: number;
};

export type DataSimulationControls = {
  latencyMs: number;
  mode: SimulationMode;
};

export const defaultDevelopmentScenario: DevelopmentScenario = {
  applicationStatus: 'submitted',
  hostAvailability: 'online',
  hostRank: 'gold',
  networkQuality: 'good',
  paymentResult: 'success',
  reportHistory: 'open',
  role: 'customer',
  walletBalancePaise: 50_000,
};

export const defaultDataSimulationControls: DataSimulationControls = {
  latencyMs: 0,
  mode: 'success',
};

export const moneySchema = z.object({
  amountPaise: z.number().int(),
  currency: z.literal('INR'),
});
export const languageSchema = z.enum([
  'Bengali',
  'Bangla',
  'English',
  'Gujarati',
  'Hindi',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Odia',
  'Punjabi',
  'Tamil',
  'Telugu',
]);
export const customerGenderSchema = z.enum([
  'man',
  'non-binary',
  'prefer-not-to-say',
  'woman',
]);
export const hostRankSchema = z.enum([
  'bronze',
  'diamond',
  'gold',
  'platinum',
  'silver',
]);
export const providerModeSchema = z.enum(['mock', 'production', 'staging']);
export const reportKindSchema = z.enum([
  'call',
  'content',
  'host',
  'payment',
  'user',
]);
export type ReportKind = z.infer<typeof reportKindSchema>;

export type Customer = {
  ageConfirmed: boolean;
  dateOfBirthIso?: string;
  displayName: string;
  gender?: z.infer<typeof customerGenderSchema>;
  id: string;
  notificationPermission: 'granted' | 'not-now' | 'unknown';
  onboardingCompletedAtIso?: string;
  preferredLanguages: Language[];
  profileImageUri?: string;
  referralCode: string;
  walletId: string;
};

export type CustomerProfileUpdate = {
  ageConfirmed: boolean;
  dateOfBirthIso: string;
  displayName: string;
  gender: z.infer<typeof customerGenderSchema>;
  notificationPermission: Customer['notificationPermission'];
  onboardingCompletedAtIso: string;
  preferredLanguages: Language[];
  profileImageUri: string | null;
};

export const customerSchema = z.object({
  ageConfirmed: z.boolean(),
  dateOfBirthIso: z.string().optional(),
  displayName: z.string().min(1),
  gender: customerGenderSchema.optional(),
  id: z.string().min(1),
  notificationPermission: z.enum(['granted', 'not-now', 'unknown']),
  onboardingCompletedAtIso: z.string().optional(),
  preferredLanguages: z.array(languageSchema),
  profileImageUri: z.string().optional(),
  referralCode: z.string(),
  walletId: z.string(),
});

export type HostSummary = {
  age: number;
  availability: HostAvailability;
  completedCalls: number;
  displayName: string;
  id: string;
  isNewHost?: boolean;
  language: Language;
  languages: Language[];
  location: string;
  profileImageUri?: string;
  rank: HostRank;
  rating: number;
  videoAvailableAfterMinutes: number;
  videoRate: Money;
  voiceIntro?: {
    durationSeconds: number;
    recordingUri: string;
  };
  voiceRate: Money;
};

export type Host = HostSummary & {
  categories?: string[];
  verificationStatus: HostVerificationStatus;
};

export type Earnings = {
  available: Money;
  hostId: string;
  lifetime: Money;
  pending: Money;
  weekToDate: Money;
};

export type HostDashboard = {
  earnings: Earnings;
  host: Host;
};

export type Wallet = {
  balance: Money;
  customerId: string;
  id: string;
  debtBalance?: Money;
  pendingCashRestoration?: Money;
};

export type WalletAccountingDetails = {
  recoveredPaise?: number;
  reviewPaise?: number;
  adjustmentAmountPaise?: number;
  debtBalanceBeforePaise?: number;
  debtBalanceAfterPaise?: number;
  pendingCashRestorationBeforePaise?: number;
  pendingCashRestorationAfterPaise?: number;
  cashRestorationForfeitedPaise?: number;
  forfeitedRestorationConsumedPaise?: number;
  debtRepaidPaise?: number;
  walletCreditedPaise?: number;
};

export type Transaction = {
  amount: Money;
  id: string;
  linkedCallId?: string;
  occurredAtIso: string;
  referenceId: string;
  accounting?: WalletAccountingDetails;
  status: 'failed' | 'pending' | 'posted';
  type:
    | 'account-closure-debit'
    | 'call-debit'
    | 'call-refund'
    | 'recharge-refund'
    | 'payment-reversal'
    | 'cash-restoration'
    | 'cash-restoration-release'
    | 'debt-repayment'
    | 'debt-transfer-in'
    | 'debt-transfer-out'
    | 'promotional-credit'
    | 'promotional-recovery'
    | 'referral-credit'
    | 'wallet-credit'
    | 'withdrawal-debit';
};

export type PaymentStatus =
  | 'refund-pending'
  | 'refunded'
  | 'cancelled'
  | 'failed'
  | 'failure'
  | 'pending'
  | 'success'
  | 'timeout'
  | 'verification-pending';
export type Payment = {
  amount: Money;
  customerId: string;
  id: string;
  providerOrderId: string;
  status: PaymentStatus;
  refundReason?: 'WALLET_OVERFLOW' | 'CUSTOMER_REQUEST' | null;
  debtRepaidPaise?: number;
  walletCreditedPaise?: number;
};

export type Withdrawal = {
  amount: Money;
  hostId: string;
  id: string;
  requestedAtIso: string;
  status:
    | 'cancelled'
    | 'compliance-review'
    | 'failed'
    | 'paid'
    | 'pending'
    | 'processing'
    | 'requested';
};

export type Report = {
  createdAtIso: string;
  description: string;
  id: string;
  kind: ReportKind;
  reporterId: string;
  status: 'dismissed' | 'open' | 'resolved' | 'reviewing';
  targetId: string;
};

export type Notification = {
  body: string;
  category?: string;
  createdAtIso: string;
  customerId: string;
  id: string;
  readAtIso?: string;
  title: string;
  type?: string;
};

export type SupportTicket = {
  attachments?: string[];
  category?: string;
  createdAtIso: string;
  id: string;
  source?: string;
  status: 'closed' | 'open' | 'resolved' | 'waiting-on-support';
  subject: string;
};

export type CompletedCallRecord = {
  customer: Pick<Customer, 'displayName' | 'id'>;
  endedAtIso: string;
  endReason:
    | 'customer-ended'
    | 'host-ended'
    | 'network-failed'
    | 'no-answer'
    | 'rejected';
  finalCharge: Money;
  host: HostSummary;
  hostRankSnapshot: HostRank;
  id: string;
  mediaMode: 'video' | 'voice';
  pricingSnapshot: {
    perMinuteRate: Money;
    videoUpgradeRate: Money;
  };
  timerSnapshot: {
    billableSeconds: number;
    connectedSeconds: number;
    startedAtIso: string;
  };
};

export type CallToken = { expiresAtIso: string; token: string };
export const callTokenSchema: z.ZodType<CallToken> = z.object({
  expiresAtIso: z.string().min(1),
  token: z.string().min(1),
});
export const okResponseSchema = z.object({ ok: z.boolean() });

export type ApiErrorCode =
  | 'conflict'
  | 'forbidden'
  | 'not-found'
  | 'offline'
  | 'server'
  | 'unauthorized'
  | 'validation';
export type ApiError = {
  code: ApiErrorCode;
  details?: unknown;
  message: string;
  retryable: boolean;
};

export const createApiError = (
  error: Omit<ApiError, 'retryable'> & { retryable?: boolean },
): ApiError => ({ ...error, retryable: error.retryable ?? false });

export class FrontendApiError extends Error {
  readonly apiError: ApiError;

  constructor(apiError: ApiError) {
    super(apiError.message);
    this.name = 'FrontendApiError';
    this.apiError = apiError;
  }
}

export const normalizeApiError = (error: unknown): ApiError => {
  if (error instanceof FrontendApiError) {
    return error.apiError;
  }

  if (error instanceof Error) {
    return {
      code: 'server',
      message: error.message,
      retryable: false,
    };
  }

  return {
    code: 'server',
    message: 'Something went wrong. Please try again.',
    retryable: false,
  };
};

export type HttpRequest<T> = {
  body?: unknown;
  headers?: Record<string, string>;
  method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT';
  path: string;
  responseSchema: z.ZodType<T>;
  signal?: AbortSignal;
};

export interface HttpClient {
  request<T>(request: HttpRequest<T>): Promise<T>;
}

export const createFetchHttpClient = ({
  baseUrl,
}: {
  baseUrl: string;
}): HttpClient => ({
  async request<T>(request: HttpRequest<T>) {
    let response: Response;
    try {
      response = await fetch(`${baseUrl.replace(/\/$/, '')}${request.path}`, {
        body:
          request.body === undefined ? undefined : JSON.stringify(request.body),
        headers: {
          ...(request.body === undefined
            ? {}
            : { 'content-type': 'application/json' }),
          ...request.headers,
        },
        method: request.method,
        signal: request.signal,
      });
    } catch (error: unknown) {
      throw new FrontendApiError({
        code: 'offline',
        details: error,
        message: 'Unable to reach the service.',
        retryable: true,
      });
    }

    if (!response.ok) {
      throw new FrontendApiError({
        code: response.status === 404 ? 'not-found' : 'server',
        message: `Request failed with status ${String(response.status)}.`,
        retryable: response.status >= 500,
      });
    }

    return request.responseSchema.parse(await response.json());
  },
});

export const createMockHttpClient = (
  routes: Record<string, unknown>,
): HttpClient => ({
  request<T>(request: HttpRequest<T>) {
    const key = `${request.method} ${request.path}`;
    if (!(key in routes)) {
      return Promise.reject(new Error(`No mock response for ${key}.`));
    }

    return Promise.resolve(request.responseSchema.parse(routes[key]));
  },
});

export { parseMobileRuntimeConfig } from './runtime';

export const fixtureMoney = (amountPaise: number): Money => ({
  amountPaise,
  currency: 'INR',
});

const hostNames = [
  'Anjali',
  'Meghana',
  'Kavya',
  'Aarohi',
  'Nisha',
  'Rhea',
  'Priya',
  'Saanvi',
  'Diya',
  'Ishita',
] as const;
const hostLanguages: Language[] = [
  'Telugu',
  'Hindi',
  'Tamil',
  'Kannada',
  'English',
  'Malayalam',
  'Marathi',
  'Bengali',
];
const hostRanks: HostRank[] = [
  'gold',
  'silver',
  'platinum',
  'bronze',
  'diamond',
];

export const fixtureHosts: HostSummary[] = Array.from(
  { length: 500 },
  (_, index) => {
    const ordinal = index + 1;
    return {
      age: 22 + (index % 18),
      availability: index % 5 === 1 ? 'busy' : 'online',
      completedCalls: 420 - (index % 200),
      displayName:
        index === 0
          ? 'Anjali'
          : `${hostNames[index % hostNames.length] ?? 'Host'} ${String(ordinal)}`,
      id:
        index === 0
          ? 'host_anjali'
          : `host_${String(ordinal).padStart(3, '0')}`,
      isNewHost: index > 470,
      language: hostLanguages[index % hostLanguages.length] ?? 'English',
      languages: [
        hostLanguages[index % hostLanguages.length] ?? 'English',
        'English',
      ],
      location:
        index % 2 === 0 ? 'Hyderabad, Telangana' : 'Bengaluru, Karnataka',
      rank: hostRanks[index % hostRanks.length] ?? 'silver',
      rating: 4.5 + (index % 5) / 10,
      videoAvailableAfterMinutes: 3 + (index % 3),
      videoRate: fixtureMoney(1_500 + (index % 5) * 100),
      voiceRate: fixtureMoney(1_000 + (index % 4) * 100),
    };
  },
);

export const fixtureCustomer: Customer = {
  ageConfirmed: true,
  dateOfBirthIso: '1995-01-01',
  displayName: 'Hemanth',
  gender: 'man',
  id: 'customer_1',
  notificationPermission: 'granted',
  onboardingCompletedAtIso: '2026-07-16T00:00:00.000Z',
  preferredLanguages: ['Telugu', 'English'],
  referralCode: 'CUSTOM0001',
  walletId: 'wallet_1',
};

export const fixtureWallet: Wallet = {
  balance: fixtureMoney(50_000),
  customerId: fixtureCustomer.id,
  id: 'wallet_1',
};

export const fixtureCompletedCallRecord: CompletedCallRecord = {
  customer: {
    displayName: fixtureCustomer.displayName,
    id: fixtureCustomer.id,
  },
  endedAtIso: '2026-07-16T10:05:00.000Z',
  endReason: 'customer-ended',
  finalCharge: fixtureMoney(3_200),
  host: fixtureHosts[0],
  hostRankSnapshot: 'gold',
  id: 'call_1',
  mediaMode: 'voice',
  pricingSnapshot: {
    perMinuteRate: fixtureMoney(1_000),
    videoUpgradeRate: fixtureMoney(1_600),
  },
  timerSnapshot: {
    billableSeconds: 192,
    connectedSeconds: 192,
    startedAtIso: '2026-07-16T10:01:48.000Z',
  },
};

export const fixtureSupportTickets: SupportTicket[] = [
  {
    createdAtIso: '2026-07-15T09:00:00.000Z',
    id: 'ticket_1',
    status: 'open',
    subject: 'Wallet balance issue',
  },
];

export type MockDatabase = {
  calls: CompletedCallRecord[];
  customer: Customer;
  earnings: Earnings;
  host: Host;
  hosts: HostSummary[];
  notifications: Notification[];
  payments: Payment[];
  reports: Report[];
  scenario: DevelopmentScenario;
  supportTickets: SupportTicket[];
  transactions: Transaction[];
  verifiedPaymentIds: Set<string>;
  wallet: Wallet;
  withdrawals: Withdrawal[];
};

const createTransactions = (): Transaction[] => [
  {
    amount: fixtureMoney(50_000),
    id: 'transaction_1',
    occurredAtIso: '2026-07-16T08:00:00.000Z',
    referenceId: 'topup_1',
    status: 'posted',
    type: 'wallet-credit',
  },
  {
    amount: fixtureMoney(-3_200),
    id: 'transaction_2',
    linkedCallId: 'call_1',
    occurredAtIso: '2026-07-16T10:05:00.000Z',
    referenceId: 'call_1',
    status: 'posted',
    type: 'call-debit',
  },
  {
    amount: fixtureMoney(10_000),
    id: 'transaction_3',
    occurredAtIso: '2026-07-17T08:10:00.000Z',
    referenceId: 'referral_1',
    status: 'posted',
    type: 'referral-credit',
  },
  {
    amount: fixtureMoney(5_000),
    id: 'transaction_4',
    occurredAtIso: '2026-07-18T12:00:00.000Z',
    referenceId: 'refund_1',
    status: 'posted',
    type: 'wallet-credit',
  },
];

export const createMockDatabase = (
  scenario: DevelopmentScenario = defaultDevelopmentScenario,
): MockDatabase => {
  const hostSummary = {
    ...fixtureHosts[0],
    availability: scenario.hostAvailability,
    rank: scenario.hostRank,
  };

  return {
    calls: [fixtureCompletedCallRecord],
    customer: { ...fixtureCustomer },
    earnings: {
      available: fixtureMoney(82_500),
      hostId: hostSummary.id,
      lifetime: fixtureMoney(185_400),
      pending: fixtureMoney(12_500),
      weekToDate: fixtureMoney(32_500),
    },
    host: {
      ...hostSummary,
      categories: ['Friendship', 'Emotional support'],
      languages: [hostSummary.language, 'English'],
      location: 'Hyderabad, Telangana',
      verificationStatus: scenario.applicationStatus,
    },
    hosts: fixtureHosts.map((host, index) =>
      index === 0 ? hostSummary : { ...host },
    ),
    notifications: [
      {
        body: 'Your wallet is ready for calls.',
        createdAtIso: '2026-07-18T09:00:00.000Z',
        customerId: fixtureCustomer.id,
        id: 'notification_1',
        title: 'Welcome to Connecto',
      },
    ],
    payments: [
      {
        amount: fixtureMoney(25_000),
        customerId: fixtureCustomer.id,
        id: 'payment_1',
        providerOrderId: 'order_1',
        status: 'pending',
      },
    ],
    reports:
      scenario.reportHistory === 'empty'
        ? []
        : [
            {
              createdAtIso: '2026-07-16T10:10:00.000Z',
              description: 'Audio quality dropped during the call.',
              id: 'report_1',
              kind: 'call',
              reporterId: fixtureCustomer.id,
              status:
                scenario.reportHistory === 'resolved' ? 'resolved' : 'open',
              targetId: hostSummary.id,
            },
          ],
    scenario: { ...scenario },
    supportTickets: fixtureSupportTickets.map((ticket) => ({ ...ticket })),
    transactions: createTransactions(),
    verifiedPaymentIds: new Set<string>(),
    wallet: {
      ...fixtureWallet,
      balance: fixtureMoney(scenario.walletBalancePaise),
    },
    withdrawals: [
      {
        amount: fixtureMoney(10_000),
        hostId: hostSummary.id,
        id: 'withdrawal_1',
        requestedAtIso: '2026-07-17T10:00:00.000Z',
        status: 'paid',
      },
    ],
  };
};

export const seedMockDatabase = (
  database: MockDatabase,
  scenario: DevelopmentScenario,
) => {
  const seeded = createMockDatabase(scenario);
  Object.assign(database, seeded);
  return database;
};

const delayFor = async (controls: DataSimulationControls) => {
  if (controls.latencyMs > 0) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, controls.latencyMs);
    });
  }
  if (controls.mode === 'offline') {
    throw new FrontendApiError({
      code: 'offline',
      message: 'You appear to be offline.',
      retryable: true,
    });
  }
  if (controls.mode === 'failure') {
    throw new FrontendApiError({
      code: 'server',
      message: 'The mock service failed.',
      retryable: true,
    });
  }
};

export interface PaymentService {
  createPayment(input: { amount: Money; customerId: string }): Promise<Payment>;
  verifyPayment(input: { paymentId: string }): Promise<Payment>;
}

export type FrontendServices = ReturnType<typeof createMockFrontendServices>;

export const createMockFrontendServices = (
  options: {
    database?: MockDatabase;
    getSimulationControls?: () => DataSimulationControls;
  } = {},
) => {
  const database = options.database ?? createMockDatabase();
  const controls = () =>
    options.getSimulationControls?.() ?? defaultDataSimulationControls;
  const beforeRead = () => delayFor(controls());
  const listOrEmpty = <T>(items: T[]) =>
    controls().mode === 'empty' ? [] : items;

  const payment: PaymentService = {
    async createPayment({ amount, customerId }) {
      await beforeRead();
      const next: Payment = {
        amount,
        customerId,
        id: `payment_${String(database.payments.length + 1)}`,
        providerOrderId: `order_${String(database.payments.length + 1)}`,
        status: 'pending',
      };
      database.payments.push(next);
      return { ...next };
    },
    async verifyPayment({ paymentId }) {
      await beforeRead();
      let existing = database.payments.find((item) => item.id === paymentId);
      if (existing === undefined) {
        existing = {
          amount: fixtureMoney(25_000),
          customerId: database.customer.id,
          id: paymentId,
          providerOrderId: `order_${paymentId}`,
          status: 'pending',
        };
        database.payments.push(existing);
      }

      const outcome = database.scenario.paymentResult;
      existing.status =
        outcome === 'failure'
          ? 'failed'
          : outcome === 'pending' || outcome === 'timeout'
            ? 'verification-pending'
            : 'success';

      if (
        existing.status === 'success' &&
        !database.verifiedPaymentIds.has(existing.id)
      ) {
        database.verifiedPaymentIds.add(existing.id);
        database.wallet.balance = fixtureMoney(
          database.wallet.balance.amountPaise + existing.amount.amountPaise,
        );
        database.transactions.push({
          amount: existing.amount,
          id: `transaction_${String(database.transactions.length + 1)}`,
          occurredAtIso: new Date().toISOString(),
          referenceId: existing.id,
          status: 'posted',
          type: 'wallet-credit',
        });
      }

      return { ...existing };
    },
  };

  return {
    auth: {
      signOut: async () => Promise.resolve({ ok: true }),
    },
    call: {
      listCompletedCalls: async (_ownerId: string) => {
        void _ownerId;
        await beforeRead();
        return listOrEmpty(database.calls).map((call) => ({ ...call }));
      },
    },
    customer: {
      getProfile: async (_customerId: string) => {
        void _customerId;
        await beforeRead();
        return { ...database.customer };
      },
      listHosts: async () => {
        await beforeRead();
        return listOrEmpty(database.hosts).map((host) => ({ ...host }));
      },
      updateProfile: async ({
        customerId,
        profile,
      }: {
        customerId: string;
        profile: CustomerProfileUpdate;
      }) => {
        await beforeRead();
        database.customer = {
          ...database.customer,
          ...profile,
          id: customerId,
          ...(profile.profileImageUri === null
            ? { profileImageUri: undefined }
            : { profileImageUri: profile.profileImageUri }),
        };
        return { ...database.customer };
      },
    },
    earnings: {
      getEarnings: async (_hostId: string) => {
        void _hostId;
        await beforeRead();
        return { ...database.earnings };
      },
    },
    host: {
      getDashboard: async (_hostId: string): Promise<HostDashboard> => {
        void _hostId;
        await beforeRead();
        return {
          earnings: { ...database.earnings },
          host: { ...database.host },
        };
      },
      getProfile: async (_hostId: string) => {
        void _hostId;
        await beforeRead();
        return { ...database.host };
      },
      updateAvailability: async ({
        availability,
      }: {
        availability: HostAvailability;
        hostId: string;
      }) => {
        await beforeRead();
        database.host.availability = availability;
        const firstHost = database.hosts[0];
        if (firstHost !== undefined) {
          firstHost.availability = availability;
        }
        return { ...database.host };
      },
    },
    notification: {
      listNotifications: async (_customerId: string) => {
        void _customerId;
        await beforeRead();
        return listOrEmpty(database.notifications).map((item) => ({ ...item }));
      },
      markRead: async (notificationId: string) => {
        await beforeRead();
        const notification = database.notifications.find(
          (item) => item.id === notificationId,
        );
        if (notification === undefined) {
          throw new FrontendApiError({
            code: 'not-found',
            message: 'Notification not found.',
            retryable: false,
          });
        }
        notification.readAtIso = new Date().toISOString();
        return { ...notification };
      },
    },
    payment,
    referral: {
      listReferrals: async (_customerId: string) => {
        void _customerId;
        await beforeRead();
        return listOrEmpty([
          {
            code: 'CONNECTO100',
            id: 'referral_1',
            status: 'rewarded',
          },
        ]);
      },
    },
    report: {
      createReport: async (
        input: Omit<Report, 'createdAtIso' | 'id' | 'status'>,
      ) => {
        await beforeRead();
        const report: Report = {
          ...input,
          createdAtIso: new Date().toISOString(),
          id: `report_${String(database.reports.length + 1)}`,
          status: 'open',
        };
        database.reports.unshift(report);
        return { ...report };
      },
      listReports: async () => {
        await beforeRead();
        return listOrEmpty(database.reports).map((item) => ({ ...item }));
      },
    },
    support: {
      listTickets: async (_customerId: string) => {
        void _customerId;
        await beforeRead();
        return listOrEmpty(database.supportTickets).map((item) => ({
          ...item,
        }));
      },
    },
    wallet: {
      getWallet: async (_customerId: string) => {
        void _customerId;
        await beforeRead();
        return { ...database.wallet, balance: { ...database.wallet.balance } };
      },
      listTransactions: async (_walletId: string) => {
        void _walletId;
        await beforeRead();
        return listOrEmpty(database.transactions).map((item) => ({ ...item }));
      },
    },
    withdrawal: {
      listWithdrawals: async (_hostId: string) => {
        void _hostId;
        await beforeRead();
        return listOrEmpty(database.withdrawals).map((item) => ({ ...item }));
      },
      requestWithdrawal: async ({
        amount,
        hostId,
      }: {
        amount: Money;
        hostId: string;
      }) => {
        await beforeRead();
        const withdrawal: Withdrawal = {
          amount,
          hostId,
          id: `withdrawal_${String(database.withdrawals.length + 1)}`,
          requestedAtIso: new Date().toISOString(),
          status: 'pending',
        };
        database.withdrawals.unshift(withdrawal);
        return { ...withdrawal };
      },
    },
  };
};

export const createFrontendServices = (
  providerMode: FrontendProviderMode,
  options: {
    database?: MockDatabase;
    getSimulationControls?: () => DataSimulationControls;
    httpClient?: HttpClient;
  } = {},
): FrontendServices => {
  if (providerMode === 'mock') return createMockFrontendServices(options);
  const unavailable = () =>
    Promise.reject(
      new FrontendApiError({
        code: 'server',
        message:
          'This legacy feature is unavailable. Please use the connected account screens.',
        retryable: false,
      }),
    );
  return {
    auth: { signOut: unavailable },
    call: { listCompletedCalls: unavailable },
    customer: {
      getProfile: unavailable,
      listHosts: unavailable,
      updateProfile: unavailable,
    },
    earnings: { getEarnings: unavailable },
    host: {
      getDashboard: unavailable,
      getProfile: unavailable,
      updateAvailability: unavailable,
    },
    notification: { listNotifications: unavailable, markRead: unavailable },
    payment: { createPayment: unavailable, verifyPayment: unavailable },
    referral: { listReferrals: unavailable },
    report: { createReport: unavailable, listReports: unavailable },
    support: { listTickets: unavailable },
    wallet: { getWallet: unavailable, listTransactions: unavailable },
    withdrawal: {
      listWithdrawals: unavailable,
      requestWithdrawal: unavailable,
    },
  };
};

export const createFrontendAdapters = (providerMode: FrontendProviderMode) => ({
  calls: {
    completeCall: (callId: string) =>
      providerMode !== 'mock'
        ? Promise.reject(new Error('Legacy call completion is unavailable.'))
        : Promise.resolve({
            ...fixtureCompletedCallRecord,
            id: callId,
          }),
  },
});

export const mockHealthAdapter = (
  name: string,
  providerMode: FrontendProviderMode,
) => ({
  getHealth: () =>
    Promise.resolve({
      name,
      providerMode,
      status: 'ok' as const,
    }),
});

export const queryKeys = {
  call: { completed: (id: string) => ['call', 'completed', id] as const },
  customer: {
    hosts: ['customer', 'hosts'] as const,
    profile: (id: string) => ['customer', 'profile', id] as const,
  },
  earnings: { detail: (id: string) => ['earnings', id] as const },
  host: {
    dashboard: (id: string) => ['host', 'dashboard', id] as const,
    profile: (id: string) => ['host', 'profile', id] as const,
  },
  notification: { list: (id: string) => ['notification', id] as const },
  referral: { list: (id: string) => ['referral', id] as const },
  report: { list: ['report'] as const },
  support: { list: (id: string) => ['support', id] as const },
  wallet: {
    detail: (id: string) => ['wallet', id] as const,
    transactions: (id: string) => ['wallet', 'transactions', id] as const,
  },
  withdrawal: { list: (id: string) => ['withdrawal', id] as const },
};

export type InvalidationScope =
  'customer' | 'host' | 'notification' | 'payment' | 'wallet' | 'withdrawal';

export const invalidationPolicy: Record<
  InvalidationScope,
  readonly (readonly string[])[]
> = {
  customer: [['customer']],
  host: [['host']],
  notification: [['notification']],
  payment: [['wallet'], ['payment'], ['discovery', 'home']],
  wallet: [['wallet'], ['discovery', 'home']],
  withdrawal: [['withdrawal'], ['earnings']],
};

export type AppBootstrapState =
  'bootstrapping' | 'ready' | 'signed-in' | 'signed-out';
export type AppBootstrapEvent =
  'bootstrap-complete' | 'session-found' | 'sign-in' | 'sign-out';
export const transitionAppBootstrap = (
  state: AppBootstrapState,
  event: AppBootstrapEvent,
): AppBootstrapState => {
  if (event === 'bootstrap-complete') return 'signed-out';
  if (event === 'session-found' || event === 'sign-in') return 'signed-in';
  if (event === 'sign-out') return 'signed-out';
  return state;
};

export type OutgoingCallState =
  'accepted' | 'cancelled' | 'failed' | 'idle' | 'permission-check' | 'ringing';
export type OutgoingCallEvent =
  'cancel' | 'fail' | 'host-accepted' | 'permission-granted' | 'start';
export const transitionOutgoingCall = (
  state: OutgoingCallState,
  event: OutgoingCallEvent,
): OutgoingCallState => {
  if (state === 'idle' && event === 'start') return 'permission-check';
  if (state === 'permission-check' && event === 'permission-granted')
    return 'ringing';
  if (state === 'ringing' && event === 'host-accepted') return 'accepted';
  if (event === 'cancel') return 'cancelled';
  if (event === 'fail') return 'failed';
  throw new Error(`Invalid outgoing call transition: ${state} + ${event}`);
};

export type ActiveCallState =
  | 'ended'
  | 'reconnecting'
  | 'video'
  | 'video-rejected'
  | 'video-requested'
  | 'voice'
  | 'voice-eligible'
  | 'voice-locked';
export type ActiveCallEvent =
  | 'accept-video'
  | 'cancel-video-request'
  | 'connection-lost'
  | 'connection-restored-video'
  | 'connection-restored-video-rejected'
  | 'connection-restored-video-requested'
  | 'connection-restored-voice'
  | 'connection-restored-voice-eligible'
  | 'connection-restored-voice-locked'
  | 'continue-voice'
  | 'downgrade-to-voice'
  | 'end'
  | 'reject-video'
  | 'request-video'
  | 'unlock-video';
export type CallState =
  | 'connected-video'
  | 'connected-voice'
  | 'ended'
  | 'reconnecting'
  | 'video-locked'
  | 'video-requested';

export const transitionActiveCall = (
  state: ActiveCallState,
  event: ActiveCallEvent,
): ActiveCallState => {
  if (event === 'end') return 'ended';
  if (event === 'connection-lost' && state !== 'ended') return 'reconnecting';
  const restored: Partial<Record<ActiveCallEvent, ActiveCallState>> = {
    'connection-restored-video': 'video',
    'connection-restored-video-rejected': 'video-rejected',
    'connection-restored-video-requested': 'video-requested',
    'connection-restored-voice': 'voice',
    'connection-restored-voice-eligible': 'voice-eligible',
    'connection-restored-voice-locked': 'voice-locked',
  };
  const restoredState = restored[event];
  if (state === 'reconnecting' && restoredState !== undefined)
    return restoredState;
  if (state === 'voice-locked' && event === 'unlock-video')
    return 'voice-eligible';
  if (
    (state === 'voice-eligible' || state === 'voice') &&
    event === 'request-video'
  )
    return 'video-requested';
  if (state === 'video-requested' && event === 'accept-video') return 'video';
  if (state === 'video-requested' && event === 'reject-video')
    return 'video-rejected';
  if (state === 'video-requested' && event === 'cancel-video-request')
    return 'voice-eligible';
  if (state === 'video-rejected' && event === 'continue-voice')
    return 'voice-eligible';
  if (state === 'video' && event === 'downgrade-to-voice') return 'voice';
  throw new Error(`Invalid active call transition: ${state} + ${event}`);
};

export type PaymentState =
  'failed' | 'idle' | 'order-requested' | 'pending' | 'success';
export type PaymentEvent =
  'fail' | 'mark-pending' | 'request-order' | 'reset' | 'succeed';
export const transitionPayment = (
  state: PaymentState,
  event: PaymentEvent,
): PaymentState => {
  if (event === 'request-order') return 'order-requested';
  if (event === 'mark-pending') return 'pending';
  if (event === 'succeed') return 'success';
  if (event === 'fail') return 'failed';
  if (event === 'reset') return 'idle';
  return state;
};

export type WithdrawalState = 'failed' | 'idle' | 'paid' | 'requested';
export type WithdrawalEvent = 'fail' | 'mark-paid' | 'request' | 'reset';
export const transitionWithdrawal = (
  state: WithdrawalState,
  event: WithdrawalEvent,
): WithdrawalState => {
  if (event === 'request') return 'requested';
  if (event === 'mark-paid') return 'paid';
  if (event === 'fail') return 'failed';
  if (event === 'reset') return 'idle';
  return state;
};

export type ReferralQualificationState =
  'code-entered' | 'qualified' | 'rejected' | 'rewarded' | 'unqualified';
export type ReferralQualificationEvent =
  'enter-code' | 'qualify' | 'reject' | 'reset' | 'reward';
export const transitionReferralQualification = (
  state: ReferralQualificationState,
  event: ReferralQualificationEvent,
): ReferralQualificationState => {
  if (event === 'enter-code') return 'code-entered';
  if (event === 'qualify') return 'qualified';
  if (event === 'reward') return 'rewarded';
  if (event === 'reject') return 'rejected';
  if (event === 'reset') return 'unqualified';
  return state;
};
