import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const backend = join(root, 'backend', 'samvad-api');
const admin = join(root, 'apps', 'admin', 'samvad-admin');
const requireBackend = createRequire(join(backend, 'package.json'));
const requireAdmin = createRequire(join(admin, 'package.json'));
requireBackend('reflect-metadata');
const { assertDisposableMongoUrl } = requireBackend(
  './dist/common/test-service-guard.js',
);
const uri = process.env.ADMIN_AUTH_TEST_MONGODB_URI;
assertDisposableMongoUrl(uri);
if (!uri || process.env.NODE_ENV !== 'test')
  throw new Error(
    'The Admin browser fixture requires an explicitly isolated test database.',
  );

const mongoose = requireBackend('mongoose');
const { Test } = requireBackend('@nestjs/testing');
const { getModelToken } = requireBackend('@nestjs/mongoose');
const { ValidationPipe } = requireBackend('@nestjs/common');
const { ConfigService } = requireBackend('@nestjs/config');
const { JwtService } = requireBackend('@nestjs/jwt');
const bcrypt = requireBackend('bcrypt');
const schemas = requireBackend('./dist/database/schemas/index.js');
const { NotificationRecord, NotificationRecordSchema } = requireBackend(
  './dist/modules/notifications/notifications.schemas.js',
);
const { TransactionHelper } = requireBackend(
  './dist/database/transaction.helper.js',
);
const { AuthService } = requireBackend('./dist/modules/auth/auth.service.js');
const { MobileSessionsService } = requireBackend(
  './dist/modules/auth/mobile-sessions.service.js',
);
const { AuthController } = requireBackend(
  './dist/modules/auth/auth.controller.js',
);
const { HostAccountService } = requireBackend(
  './dist/modules/auth/host-account.service.js',
);
const { CallerAccountService } = requireBackend(
  './dist/modules/auth/caller-account.service.js',
);
const { JwtStrategy } = requireBackend('./dist/modules/auth/jwt.strategy.js');
const { AdminLoginGuard } = requireBackend(
  './dist/modules/auth/admin-login.guard.js',
);
const { OtpRateLimitGuard } = requireBackend(
  './dist/modules/auth/otp-rate-limit.guard.js',
);
const { AdminService } = requireBackend(
  './dist/modules/admin/admin.service.js',
);
const { AdminController } = requireBackend(
  './dist/modules/admin/admin.controller.js',
);
const { PayoutsService } = requireBackend(
  './dist/modules/payouts/payouts.service.js',
);
const { PayoutVerificationService } = requireBackend(
  './dist/modules/payouts/payout-verification.service.js',
);
const { HostFinanceAdminService } = requireBackend(
  './dist/modules/payouts/host-finance-admin.service.js',
);
const { PayoutRecoveryMonitor } = requireBackend(
  './dist/modules/payouts/payout-recovery-monitor.service.js',
);
const { HostFinanceAdminController } = requireBackend(
  './dist/modules/payouts/host-finance-admin.controller.js',
);
const { PlatformPolicyRevision, PlatformPolicyRevisionSchema } = requireBackend(
  './dist/modules/platform-policy/platform-policy.schema.js',
);
const { PlatformPolicyService } = requireBackend(
  './dist/modules/platform-policy/platform-policy.service.js',
);
const { AdminPlatformPolicyController, PlatformBootstrapController } =
  requireBackend(
    './dist/modules/platform-policy/platform-policy.controller.js',
  );

const { PaymentOrderIntent, PaymentOrderIntentSchema } = requireBackend(
  './dist/modules/payments/payment-order-intent.schema.js',
);
const { PaymentsService } = requireBackend(
  './dist/modules/payments/payments.service.js',
);
const { PaymentOrdersService } = requireBackend(
  './dist/modules/payments/payment-orders.service.js',
);
const { PaymentRefundsService } = requireBackend(
  './dist/modules/payments/payment-refunds.service.js',
);
const { PaymentOperationsController } = requireBackend(
  './dist/modules/payments/payment-operations.controller.js',
);
const { PaymentsController } = requireBackend(
  './dist/modules/payments/payments.controller.js',
);
const { RechargeRefundRequest, RechargeRefundRequestSchema } = requireBackend(
  './dist/modules/payments/recharge-refund-request.schema.js',
);
const { RechargeRefundRequestsController } = requireBackend(
  './dist/modules/payments/recharge-refund-requests.controller.js',
);
const { RechargeRefundRequestsService } = requireBackend(
  './dist/modules/payments/recharge-refund-requests.service.js',
);
const { PaymentRecoveryMonitor } = requireBackend(
  './dist/modules/payments/payment-recovery-monitor.service.js',
);
const {
  PaymentFinancialEvent,
  PaymentFinancialEventSchema,
  PaymentFinancialLock,
  PaymentFinancialLockSchema,
  PaymentFinancialResource,
  PaymentFinancialResourceSchema,
} = requireBackend('./dist/modules/payments/payment-financial-event.schema.js');
const { PaymentFinancialProjectionService } = requireBackend(
  './dist/modules/payments/payment-financial-projection.service.js',
);
const { PaymentFinancialEventsService } = requireBackend(
  './dist/modules/payments/payment-financial-events.service.js',
);
const { WalletService } = requireBackend(
  './dist/modules/wallet/wallet.service.js',
);
const { NotificationsService } = requireBackend(
  './dist/modules/notifications/notifications.service.js',
);
const { NotificationPreferenceSchema, NotificationDeviceSchema } =
  requireBackend('./dist/modules/notifications/notifications.schemas.js');
const { ReferralSourceEventsService } = requireBackend(
  './dist/modules/referrals/referral-source-events.service.js',
);
const { ReferralSourceEvent, ReferralSourceEventSchema } = requireBackend(
  './dist/modules/referrals/referral-source-events.schema.js',
);
const { CallerReferralAttribution, CallerReferralAttributionSchema } =
  requireBackend(
    './dist/modules/referrals/caller-referral-attribution.schema.js',
  );
const { ReferralPilotReadiness } = requireBackend(
  './dist/modules/referrals/referral-pilot-readiness.js',
);
const { LegalConsentService } = requireBackend(
  './dist/modules/legal-documents/legal-consent.service.js',
);
const { LegalDocumentsService } = requireBackend(
  './dist/modules/legal-documents/legal-documents.service.js',
);
const { LegalDocumentRevision, LegalDocumentRevisionSchema } = requireBackend(
  './dist/modules/legal-documents/legal-documents.schema.js',
);
const { LegalConsentReceipt, LegalConsentReceiptSchema } = requireBackend(
  './dist/modules/legal-documents/legal-consent.schema.js',
);

const db = await mongoose
  .createConnection(uri, { serverSelectionTimeoutMS: 5000 })
  .asPromise();
const prefix = `browser_${randomUUID().replace(/-/g, '')}`;
const models = {};
for (const name of [
  'User',
  'AuthSession',
  'PhoneAuthProof',
  'CallerProfile',
  'CallerWallet',
  'CallerAccountClosure',
  'CallerFinancialIdentity',
  'CallerFinancialKeyPolicy',
  'HostProfile',
  'HostApplication',
  'HostEarningsWallet',
  'HostEarningTransaction',
  'AdminUser',
  'AdminAuthSession',
  'AuditLog',
  'CallSession',
  'WalletTransaction',
  'Payment',
  'Payout',
  'SafetyReport',
  'SupportTicket',
  'BonusCampaign',
])
  models[name] = db.model(name, schemas[`${name}Schema`], `${prefix}_${name}`);
const notifications = db.model(
  NotificationRecord.name,
  NotificationRecordSchema,
  `${prefix}_notifications`,
);
const policies = db.model(
  PlatformPolicyRevision.name,
  PlatformPolicyRevisionSchema,
  `${prefix}_platform_policies`,
);
const paymentIntents = db.model(
  PaymentOrderIntent.name,
  PaymentOrderIntentSchema,
  prefix + '_payment_intents',
);
const paymentFinancialEvents = db.model(
  PaymentFinancialEvent.name,
  PaymentFinancialEventSchema,
  prefix + '_payment_financial_events',
);
const paymentFinancialResources = db.model(
  PaymentFinancialResource.name,
  PaymentFinancialResourceSchema,
  prefix + '_payment_financial_resources',
);
const referralSourceEvents = db.model(
  ReferralSourceEvent.name,
  ReferralSourceEventSchema,
  prefix + '_referral_source_events',
);
const legalRevisions = db.model(
  LegalDocumentRevision.name,
  LegalDocumentRevisionSchema,
  prefix + '_legal_revisions',
);
const legalReceipts = db.model(
  LegalConsentReceipt.name,
  LegalConsentReceiptSchema,
  prefix + '_legal_receipts',
);
const referralAttributions = db.model(
  CallerReferralAttribution.name,
  CallerReferralAttributionSchema,
  prefix + '_referral_attributions',
);
const referralSources = new ReferralSourceEventsService(
  referralSourceEvents,
  referralAttributions,
  new TransactionHelper(db),
  new ReferralPilotReadiness(),
);
const financialEventsService = new PaymentFinancialEventsService(
  paymentFinancialEvents,
  models.Payment,
  db.model(
    PaymentFinancialLock.name,
    PaymentFinancialLockSchema,
    prefix + '_payment_financial_locks',
  ),
  new TransactionHelper(db),
  models.User,
  paymentFinancialResources,
  models.CallerFinancialIdentity,
  referralSources,
);
const paymentFinancialLocks = db.model(PaymentFinancialLock.name);
const refundRequests = db.model(
  RechargeRefundRequest.name,
  RechargeRefundRequestSchema,
  prefix + '_refund_requests',
);
const notificationPreferences = db.model(
  'NotificationPreference',
  NotificationPreferenceSchema,
  prefix + '_notification_preferences',
);
const notificationDevices = db.model(
  'NotificationDevice',
  NotificationDeviceSchema,
  prefix + '_notification_devices',
);
await Promise.all(
  [
    ...Object.values(models),
    notifications,
    policies,
    paymentIntents,
    paymentFinancialEvents,
    paymentFinancialLocks,
    paymentFinancialResources,
    refundRequests,
    referralSourceEvents,
    referralAttributions,
    legalRevisions,
    legalReceipts,
    notificationPreferences,
    notificationDevices,
  ].map((model) => model.init()),
);

let app;
let ui;
let apiOrigin;
let uiOrigin;
let finish;
const finished = new Promise((resolve) => {
  finish = resolve;
});
const stop = () => {
  finish();
};
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
const control = {
  financialOutcome: 'lost',
  failFinancialRead: false,
  failQueue: false,
  failFinance: false,
  failProvider: false,
  failBonusAfterCommit: false,
  failPolicyAfterCommit: false,
  failPolicyRead: false,
  delayVerification: '',
  delayMs: 0,
};
const requests = [];
const financeHost = new mongoose.Types.ObjectId();
const refundCallerId = new mongoose.Types.ObjectId();
const projectionCallerId = new mongoose.Types.ObjectId();
const refundCallerSessionId = randomUUID();
let refundRequestId;
const providerCalls = { reads: 0, creates: 0 };
const tx = new TransactionHelper(db);
const platformPolicy = new PlatformPolicyService(
  policies,
  models.AdminUser,
  models.AuditLog,
  tx,
  models.AdminAuthSession,
);
// These credentials and signing keys exist only in this disposable loopback fixture.
const config = new ConfigService({
  JWT_ACCESS_SECRET: 'qa-only-access-key',
  JWT_REFRESH_SECRET: 'qa-only-refresh-key',
  PAYMENT_PROVIDER: 'razorpay',
  RAZORPAY_KEY_ID: 'rzp_test_synthetic_fixture',
  RAZORPAY_KEY_SECRET: 'synthetic-fixture-only',
});
const jwt = new JwtService();
const legalConsent = new LegalConsentService(
  new LegalDocumentsService(
    legalRevisions,
    models.AdminUser,
    models.AdminAuthSession,
    models.AuditLog,
    tx,
    config,
  ),
  legalReceipts,
  config,
);
const { CallerFinancialIdentityService } = requireBackend(
  './dist/modules/wallet/caller-financial-identity.service.js',
);
const fixtureMobileSessions = new MobileSessionsService(
  models.User,
  models.AuthSession,
  models.CallSession,
  tx,
  models.PhoneAuthProof,
);
const auth = new AuthService(
  models.User,
  models.AuthSession,
  models.CallerProfile,
  models.HostProfile,
  models.HostApplication,
  models.HostEarningsWallet,
  models.AdminUser,
  jwt,
  config,
  {},
  tx,
  {},
  models.AdminAuthSession,
  models.AuditLog,
  fixtureMobileSessions,
  {}, // Admin-login fixture does not run Caller registration.
  {}, // Caller referral code allocation is outside this Admin-login fixture.
  {}, // Caller referral attribution is outside this Admin-login fixture.
);
const fixtureRedis = {
  acquireLock: () => Promise.resolve(true),
  releaseLock: () => Promise.resolve(),
};
const paymentWallet = new WalletService(
  models.CallerWallet,
  models.WalletTransaction,
  tx,
  fixtureRedis,
);
const callerFinancialIdentity = new CallerFinancialIdentityService(
  models.User,
  models.CallerProfile,
  models.CallerAccountClosure,
  models.CallerFinancialIdentity,
  models.CallerFinancialKeyPolicy,
  models.CallerWallet,
  config,
  tx,
  paymentWallet,
);
await callerFinancialIdentity.onModuleInit();
const paymentNotifications = new NotificationsService(
  notifications,
  notificationPreferences,
  notificationDevices,
  models.AuthSession,
  models.CallSession,
  {},
);
const paymentProviderCalls = { creates: 0, reads: 0 };
const fixturePaymentProvider = {
  disputes: {
    fetch: (id) => {
      if (control.failFinancialRead)
        throw new Error('Injected local provider read failure.');
      assert.equal(id, 'disp_qa_projection');
      paymentProviderCalls.reads += 1;
      return Promise.resolve({
        id,
        payment_id: 'pay_qa_projection',
        amount: 2000,
        currency: 'INR',
        status: control.financialOutcome,
        amount_deducted: control.financialOutcome === 'lost' ? 2000 : 0,
      });
    },
  },
  orders: {
    create: () => {
      throw new Error('Browser fixture does not create provider orders.');
    },
    fetchPayments: () => Promise.resolve({ count: 0, items: [] }),
  },
  payments: {
    fetch: (paymentId) => {
      if (paymentId === 'pay_qa_projection') {
        if (control.failFinancialRead)
          throw new Error('Injected local provider read failure.');
        paymentProviderCalls.reads += 1;
        return Promise.resolve({
          id: paymentId,
          order_id: 'order_qa_projection',
          amount: 2000,
          currency: 'INR',
          status: 'captured',
          captured: true,
          amount_refunded: 0,
          refund_status: null,
        });
      }
      assert.equal(paymentId, 'pay_qa_voluntary');
      paymentProviderCalls.reads += 1;
      return Promise.resolve({
        id: paymentId,
        order_id: 'order_qa_voluntary',
        amount: 2000,
        currency: 'INR',
        status: 'captured',
        captured: true,
        amount_refunded: 0,
        refund_status: null,
      });
    },
  },
  refunds: {
    list: () => {
      paymentProviderCalls.reads += 1;
      return Promise.resolve({ count: 0, items: [] });
    },
    create: (paymentId, input) => {
      paymentProviderCalls.creates += 1;
      return Promise.resolve({
        id:
          paymentId === 'pay_qa_voluntary'
            ? 'rfnd_qa_voluntary'
            : 'rfnd_qa_overflow',
        payment_id: paymentId,
        amount: input.amount,
        receipt: input.receipt,
        currency: 'INR',
        status: 'processed',
      });
    },
    fetch: () => {
      throw new Error('Unexpected fixture refund read.');
    },
  },
};
const paymentOrders = new PaymentOrdersService(
  paymentIntents,
  models.Payment,
  fixturePaymentProvider,
  paymentWallet,
  config,
  models.CallerAccountClosure,
  callerFinancialIdentity,
  tx,
  fixtureMobileSessions,
  models.CallerProfile,
);
const paymentRefunds = new PaymentRefundsService(
  models.Payment,
  fixturePaymentProvider,
  tx,
  paymentNotifications,
  financialEventsService,
);
const refundRequestsService = new RechargeRefundRequestsService(
  refundRequests,
  models.Payment,
  models.User,
  models.AdminUser,
  models.WalletTransaction,
  models.CallerAccountClosure,
  models.AuditLog,
  paymentWallet,
  tx,
  paymentNotifications,
  models.CallSession,
  financialEventsService,
  fixturePaymentProvider,
  models.AdminAuthSession,
  fixtureMobileSessions,
);
const paymentService = new PaymentsService(
  models.Payment,
  models.CallerAccountClosure,
  fixturePaymentProvider,
  paymentWallet,
  config,
  tx,
  fixtureRedis,
  paymentNotifications,
  paymentRefunds,
  paymentOrders,
  financialEventsService,
  callerFinancialIdentity,
  referralSources,
);
const paymentFinancialProjection = new PaymentFinancialProjectionService(
  paymentFinancialResources,
  paymentFinancialEvents,
  paymentFinancialLocks,
  models.Payment,
  models.WalletTransaction,
  models.CallerWallet,
  models.CallerAccountClosure,
  fixturePaymentProvider,
  tx,
  paymentWallet,
  callerFinancialIdentity,
  paymentNotifications,
  financialEventsService,
  referralSources,
);
const strategy = new JwtStrategy(
  config,
  models.User,
  models.AdminUser,
  models.AuthSession,
  models.AdminAuthSession,
);
const payoutVerification = new PayoutVerificationService(
  models.HostProfile,
  models.HostApplication,
  { isConfigured: false, canValidateAccounts: false },
  models.AuditLog,
  tx,
  db,
  fixtureMobileSessions,
);
const service = new AdminService(
  models.HostApplication,
  models.HostProfile,
  models.CallSession,
  models.WalletTransaction,
  models.Payment,
  models.Payout,
  models.SafetyReport,
  models.SupportTicket,
  models.BonusCampaign,
  models.AuditLog,
  models.User,
  {},
  {
    getPrivateMediaDownloadUrl: () =>
      Promise.resolve({
        downloadUrl: `${apiOrigin}/qa/voice?revision=${Date.now().toString()}`,
      }),
    getKycDocumentDownloadUrl: () =>
      Promise.resolve({
        downloadUrl: `${apiOrigin}/qa/document`,
        expiresInSeconds: 60,
      }),
  },
  {
    create: async (input, session) => {
      await notifications.create(
        [{ ...input, expiresAt: new Date(Date.now() + 86400000) }],
        { session },
      );
    },
  },
  tx,
  payoutVerification,
  referralSources,
  models.AdminUser,
  models.AdminAuthSession,
);
const payoutService = new PayoutsService(
  models.Payout,
  models.HostEarningsWallet,
  models.HostEarningTransaction,
  models.HostApplication,
  models.HostProfile,
  tx,
  {
    isConfigured: true,
    canSubmitPayouts: false,
    createPayout: async () => {
      providerCalls.creates += 1;
      throw new Error('This fixture must never create a provider payout.');
    },
    fetchPayout: async (id) => {
      assert.equal(id, 'pout_fixture_completed');
      providerCalls.reads += 1;
      if (control.failProvider)
        throw new Error('Injected QA provider failure.');
      return {
        id,
        referenceId: 'qa-finance-completed',
        fundAccountId: 'fa_fixture',
        amountPaise: 50_000,
        status: 'reversed',
        utr: null,
      };
    },
    findPayoutByReference: async (id) => {
      assert.match(id, /^qa-finance-/);
      providerCalls.reads += 1;
      if (control.failProvider)
        throw new Error('Injected QA provider failure.');
      return null;
    },
  },
  {
    create: async (input, session) => {
      await notifications.create(
        [{ ...input, expiresAt: new Date(Date.now() + 86400000) }],
        { session },
      );
    },
  },
  fixtureMobileSessions,
);
const financeService = new HostFinanceAdminService(
  models.HostProfile,
  models.HostEarningsWallet,
  models.HostEarningTransaction,
  models.Payout,
  models.AuditLog,
  tx,
  payoutService,
  models.AdminUser,
  models.AdminAuthSession,
);

try {
  const passwordHash = await bcrypt.hash('qa-only-password', 4);
  await models.AdminUser.create(
    [
      { role: 'OPERATIONS', slug: 'operations' },
      { role: 'FINANCE', slug: 'finance' },
      { role: 'SUPER_ADMIN', slug: 'super-admin' },
      { role: 'SUPER_ADMIN', slug: 'second-super-admin' },
    ].map(({ role, slug }) => ({
      email: `qa-${slug}@example.test`,
      name: `Disposable QA ${slug}`,
      role,
      isActive: true,
      passwordHash,
    })),
  );
  for (let index = 0; index < 73; index += 1) {
    const id = new mongoose.Types.ObjectId();
    const status = index < 70 ? 'UNDER_REVIEW' : 'SUBMITTED';
    await models.User.create({
      _id: id,
      role: 'HOST',
      phoneNumber: `+91900000${index.toString().padStart(4, '0')}`,
    });
    await models.HostProfile.create({
      userId: index % 2 ? id : id.toString(),
      displayName: `QA Host ${index.toString().padStart(3, '0')}`,
      referralCode: randomUUID(),
      status,
      voiceIntroUrl: 'qa/voice',
      voiceIntroDurationSeconds: 20,
      languages: ['English'],
      categories: ['Advice'],
    });
    await models.HostApplication.create({
      userId: id,
      status,
      kycData: {
        provider:
          index % 3 === 0
            ? 'DIGILOCKER_UIDAI'
            : index % 3 === 1
              ? 'MANUAL_REVIEW'
              : 'OTHER',
        idType: 'TEST_ONLY',
        idNumberMasked: '****0000',
        fullName: `Synthetic Person ${index.toString()}`,
        documentObjectKey: 'qa/identity',
        documentConsentAt: new Date(),
      },
    });
  }
  await models.HostProfile.create({
    userId: financeHost,
    displayName: 'QA Finance Host',
    referralCode: randomUUID(),
    status: 'APPROVED',
    payoutMethods: [
      {
        id: 'qa-legacy-bank',
        bankName: 'Synthetic QA Bank',
        holderName: 'QA Finance Host',
        ifsc: 'TEST0001234',
        accountNumberLast4: '1234',
        primary: true,
        status: 'VERIFYING',
        providerValidationId: 'fav_fixturelegacy',
        verificationAttemptId: 'qa-legacy-attempt',
        verificationStartedAt: null,
      },
    ],
  });
  await models.HostEarningsWallet.create({
    hostId: financeHost,
    settledBalancePaise: 160_000,
    pendingBalancePaise: 5000,
    reservedPayoutPaise: 50_000,
    totalWithdrawnPaise: 50_000,
    lifetimeEarnedPaise: 265_000,
  });
  await models.HostEarningTransaction.insertMany(
    Array.from({ length: 53 }, (_, index) => ({
      hostId: financeHost,
      transactionId: `qa-earning-${index.toString()}`,
      idempotencyKey: `qa-earning-${index.toString()}`,
      type: 'CALL_BASE',
      amountPaise: 5000,
      referenceType: 'CALL',
      referenceId: `qa-call-${index.toString()}`,
      isSettled: index !== 52,
      settlesAt: new Date(),
    })),
  );
  await models.HostEarningTransaction.create({
    hostId: financeHost,
    transactionId: 'qa-withdrawal-debit',
    idempotencyKey: 'payout_tx:qa-finance-completed',
    type: 'WITHDRAWAL',
    amountPaise: -50_000,
    referenceType: 'PAYOUT',
    referenceId: 'qa-finance-completed',
    isSettled: true,
    settlesAt: new Date(),
  });
  await models.Payout.insertMany(
    [
      ...Array.from({ length: 51 }, (_, index) => ({
        payoutId: `qa-finance-failed-${index.toString()}`,
        status: 'FAILED',
      })),
      { payoutId: 'qa-finance-unconfirmed', status: 'UNDER_REVIEW' },
      {
        payoutId: 'qa-finance-completed',
        status: 'COMPLETED',
        providerPayoutId: 'pout_fixture_completed',
        processedAt: new Date(),
      },
    ].map((row) => ({
      hostId: financeHost,
      requestKey: row.payoutId,
      methodId: 'bank-1',
      methodType: 'BANK',
      providerFundAccountId: 'fa_fixture',
      bankDetails: { bankName: 'Synthetic QA Bank' },
      amountPaise: 50_000,
      ...row,
    })),
  );
  assert.equal(
    await models.HostEarningTransaction.countDocuments({ hostId: financeHost }),
    54,
  );
  assert.equal(await models.Payout.countDocuments({ hostId: financeHost }), 53);
  assert.deepEqual(await financeService.summary(financeHost.toHexString()), {
    hostId: financeHost.toHexString(),
    profileStatus: 'APPROVED',
    wallet: {
      availablePaise: 160_000,
      pendingPaise: 5000,
      reservedPaise: 50_000,
      withdrawnPaise: 50_000,
      lifetimePaise: 265_000,
    },
  });
  await models.BonusCampaign.insertMany(
    Array.from({ length: 53 }, (_, index) => ({
      campaignId: `qa-bonus-${index.toString()}`,
      name: `QA bonus ${index.toString()}`,
      type: 'NIGHT',
      bonusPercent: 10,
      startTime: new Date('2026-11-01T00:00:00.000Z'),
      endTime: new Date('2026-12-31T00:00:00.000Z'),
      activeDaysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startHourUtc: 22,
      endHourUtc: 6,
      isActive: true,
    })),
  );
  assert.equal(await models.BonusCampaign.countDocuments(), 53);
  const paymentCaller = await models.User.create({
    role: 'CALLER',
    phoneNumber: '+919000099999',
  });
  await models.User.create({
    _id: refundCallerId,
    role: 'CALLER',
    phoneNumber: '+919000099998',
    mobileSessionId: refundCallerSessionId,
  });
  await models.AuthSession.create({
    userId: refundCallerId,
    sessionId: refundCallerSessionId,
    refreshTokenHash: 'qa-unused-refresh-hash',
    expiresAt: new Date(Date.now() + 3600_000),
  });
  await models.CallerProfile.create({
    userId: refundCallerId,
    displayName: 'Refund QA Caller',
    gender: 'MALE',
    ageConfirmed: true,
  });
  await models.CallerProfile.create({
    userId: paymentCaller._id,
    displayName: 'Payment QA Caller',
    gender: 'MALE',
    ageConfirmed: true,
  });
  await models.User.create({
    _id: projectionCallerId,
    role: 'CALLER',
    phoneNumber: '+919000099997',
  });
  await models.CallerProfile.create({
    userId: projectionCallerId,
    displayName: 'Dispute QA Caller',
    gender: 'MALE',
    ageConfirmed: true,
  });
  await callerFinancialIdentity.ensureCaller(projectionCallerId.toString());
  await tx.executeRetryableTransaction(async (session) => {
    await models.Payment.create(
      [
        {
          userId: projectionCallerId,
          orderId: 'order_qa_projection',
          paymentId: 'pay_qa_projection',
          amountPaise: 2000,
          currency: 'INR',
          status: 'CAPTURED',
          creditDisposition: 'WALLET',
          idempotencyKey: 'recharge:order_qa_projection',
          walletCreditedPaise: 2000,
        },
      ],
      { session },
    );
    await paymentWallet.creditWallet(
      {
        userId: projectionCallerId.toString(),
        amountPaise: 2000,
        type: 'RECHARGE',
        referenceType: 'PAYMENT',
        referenceId: 'order_qa_projection',
        idempotencyKey: 'recharge:order_qa_projection',
      },
      { session },
    );
    await paymentWallet.debitWallet(
      {
        userId: projectionCallerId.toString(),
        amountPaise: 1000,
        referenceType: 'CALL',
        referenceId: 'qa-spend',
        idempotencyKey: 'qa-spend',
      },
      { session },
    );
    await paymentWallet.creditWallet(
      {
        userId: projectionCallerId.toString(),
        amountPaise: 1500,
        type: 'PROMO_CREDIT',
        isPromotional: true,
        referenceType: 'PROMO',
        referenceId: 'qa-promo',
        idempotencyKey: 'qa-promo',
      },
      { session },
    );
  });
  await financialEventsService.receive(
    {
      event: 'payment.dispute.lost',
      payload: {
        dispute: {
          entity: {
            id: 'disp_qa_projection',
            payment_id: 'pay_qa_projection',
            amount: 2000,
            currency: 'INR',
            amount_deducted: 2000,
            status: 'lost',
          },
        },
      },
    },
    'evt_qa_projection',
  );
  await models.CallerWallet.create({
    userId: refundCallerId,
    cashBalancePaise: 1000,
    promotionalBalancePaise: 1500,
  });
  await tx.executeRetryableTransaction(async (session) => {
    await models.Payment.create(
      [
        {
          userId: refundCallerId,
          orderId: 'order_qa_voluntary',
          paymentId: 'pay_qa_voluntary',
          amountPaise: 2000,
          currency: 'INR',
          status: 'CAPTURED',
          creditDisposition: 'WALLET',
          idempotencyKey: 'recharge:order_qa_voluntary',
        },
      ],
      { session },
    );
    await paymentWallet.creditWallet(
      {
        userId: refundCallerId.toString(),
        amountPaise: 2000,
        type: 'RECHARGE',
        referenceType: 'PAYMENT',
        referenceId: 'order_qa_voluntary',
        idempotencyKey: 'recharge:order_qa_voluntary',
      },
      { session },
    );
  });
  await models.CallerWallet.create({
    userId: paymentCaller._id,
    cashBalancePaise: 999000,
    promotionalBalancePaise: 0,
  });
  await models.Payment.insertMany(
    Array.from({ length: 28 }, (_, index) => ({
      userId: paymentCaller._id,
      orderId: 'order_qa_pending_' + String(index),
      amountPaise: 2000,
      currency: 'INR',
      status: 'CREATED',
      idempotencyKey: 'qa-payment-' + String(index),
    })),
  );
  const overflowReceipt =
    'qa_refund_' + randomUUID().replaceAll('-', '').slice(0, 24);
  await models.Payment.create({
    userId: paymentCaller._id,
    orderId: 'order_qa_overflow',
    paymentId: 'pay_qa_overflow',
    amountPaise: 2000,
    currency: 'INR',
    status: 'CAPTURED',
    creditDisposition: 'REFUND',
    refundStatus: 'QUEUED',
    refundKey: randomUUID(),
    refundReceipt: overflowReceipt,
    refundQueuedAt: new Date(),
    refundRequest: { amount: 2000, speed: 'normal', receipt: overflowReceipt },
    idempotencyKey: 'recharge:order_qa_overflow',
  });
  await financialEventsService.receive(
    {
      event: 'payment.dispute.lost',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        dispute: {
          entity: {
            id: 'disp_qa_review',
            payment_id: 'pay_qa_overflow',
            amount: 2000,
            currency: 'INR',
            amount_deducted: 2000,
            status: 'lost',
            respond_by: Math.floor(Date.now() / 1000) + 86400,
          },
        },
      },
    },
    'evt_qa_dispute',
  );
  await financialEventsService.receive(
    {
      event: 'refund.processed',
      payload: {
        refund: {
          entity: {
            id: 'rfnd_qa_external',
            payment_id: 'pay_qa_unmatched',
            amount: 1000,
            currency: 'INR',
            status: 'processed',
            receipt: null,
          },
        },
      },
    },
    'evt_qa_external',
  );
  const module = await Test.createTestingModule({
    controllers: [
      PaymentOperationsController,
      PaymentsController,
      RechargeRefundRequestsController,
      AuthController,
      AdminController,
      HostFinanceAdminController,
      AdminPlatformPolicyController,
      PlatformBootstrapController,
    ],
    providers: [
      {
        provide: RechargeRefundRequestsService,
        useValue: refundRequestsService,
      },
      { provide: PaymentsService, useValue: paymentService },
      { provide: PaymentOrdersService, useValue: paymentOrders },
      {
        provide: PaymentFinancialEventsService,
        useValue: financialEventsService,
      },
      {
        provide: PaymentFinancialProjectionService,
        useValue: paymentFinancialProjection,
      },
      { provide: WalletService, useValue: paymentWallet },
      {
        provide: CallerFinancialIdentityService,
        useValue: callerFinancialIdentity,
      },
      {
        provide: PaymentRecoveryMonitor,
        useValue: new PaymentRecoveryMonitor(
          models.Payment,
          paymentIntents,
          paymentFinancialResources,
          paymentFinancialEvents,
        ),
      },
      {
        provide: getModelToken(schemas.Payment.name),
        useValue: models.Payment,
      },
      {
        provide: getModelToken(PaymentOrderIntent.name),
        useValue: paymentIntents,
      },
      {
        provide: getModelToken(schemas.AuditLog.name),
        useValue: models.AuditLog,
      },
      ...[models.AdminUser, models.AdminAuthSession].map((model) => ({
        provide: getModelToken(model.modelName),
        useValue: model,
      })),
      { provide: TransactionHelper, useValue: tx },
      { provide: ConfigService, useValue: config },
      { provide: LegalConsentService, useValue: legalConsent },
      { provide: AuthService, useValue: auth },
      { provide: JwtStrategy, useValue: strategy },
      { provide: AdminService, useValue: service },
      { provide: HostFinanceAdminService, useValue: financeService },
      {
        provide: PayoutRecoveryMonitor,
        useValue: new PayoutRecoveryMonitor(
          models.Payout,
          models.HostEarningTransaction,
          models.HostProfile,
        ),
      },
      { provide: PlatformPolicyService, useValue: platformPolicy },
      { provide: PayoutsService, useValue: payoutService },
      {
        provide: PayoutVerificationService,
        useValue: payoutVerification,
      },
      ...[HostAccountService, CallerAccountService].map((provide) => ({
        provide,
        useValue: {},
      })),
    ],
  })
    .overrideGuard(OtpRateLimitGuard)
    .useValue({ canActivate: () => true })
    .overrideGuard(AdminLoginGuard)
    .useValue({ canActivate: () => true })
    .compile();
  // Redis admission and external storage/push delivery are separate acceptance gates.
  app = module.createNestApplication();
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableCors({
    origin: (origin, callback) => {
      callback(null, origin === uiOrigin);
    },
  });
  const express = app.getHttpAdapter().getInstance();
  express.use((req, res, next) => {
    if (req.path.startsWith('/api/v1/admin/platform-policy')) {
      requests.push({
        policyPath: req.path,
        method: req.method,
        before: req.query.before ?? null,
      });
      if (req.method === 'GET' && control.failPolicyRead) {
        res.status(503).json({
          message: 'Injected local QA policy read failure. Please retry.',
        });
        return;
      }
      if (req.method === 'POST' && control.failPolicyAfterCommit) {
        const json = res.json.bind(res);
        res.json = (body) => {
          if (res.statusCode === 201) {
            control.failPolicyAfterCommit = false;
            res.status(503);
            return json({
              message:
                'Injected QA response loss after policy committed. Retry the unchanged form.',
            });
          }
          return json(body);
        };
      }
    }
    if (req.method === 'POST' && req.path === '/api/v1/admin/bonus-campaigns') {
      requests.push({ bonusCreation: true });
      if (control.failBonusAfterCommit) {
        const json = res.json.bind(res);
        res.json = (body) => {
          if (res.statusCode === 201) {
            control.failBonusAfterCommit = false;
            res.status(503);
            return json({
              message:
                'Injected QA response failure after creation committed. Retry this unchanged form.',
            });
          }
          return json(body);
        };
      }
    }
    if (
      req.method === 'GET' &&
      req.path.startsWith('/api/v1/admin/host-finance/')
    ) {
      requests.push({
        financePath: req.path,
        cursor: Boolean(req.query.cursor),
        kind: req.query.kind,
        status: req.query.status,
      });
      if (control.failFinance) {
        res.status(503).json({
          message: 'Injected local QA financial read failure. Please retry.',
        });
        return;
      }
    }
    if (req.path === '/api/v1/admin/host-applications/page') {
      requests.push({
        verification: req.query.verification,
        before: Boolean(req.query.before),
      });
      if (control.failQueue) {
        res
          .status(503)
          .json({ message: 'Injected local QA queue failure. Please retry.' });
        return;
      }
      if (
        control.delayMs &&
        req.query.verification === control.delayVerification
      ) {
        const json = res.json.bind(res);
        res.json = (body) => {
          setTimeout(() => {
            json(body);
          }, control.delayMs);
          return res;
        };
      }
    }
    next();
  });
  express.get('/qa/status', async (_req, res) => {
    res.json({
      requests,
      applications: await models.HostApplication.countDocuments(),
      pending: await models.HostApplication.countDocuments({
        status: 'UNDER_REVIEW',
      }),
      approved: await models.HostApplication.countDocuments({
        status: 'APPROVED',
      }),
      rejected: await models.HostApplication.countDocuments({
        status: 'REJECTED',
      }),
      audits: await models.AuditLog.aggregate([
        { $group: { _id: '$action', count: { $sum: 1 } } },
      ]),
      notifications: await notifications.countDocuments(),
      callerPayments: {
        projection: {
          callerId: projectionCallerId.toString(),
          wallet: await models.CallerWallet.findOne({
            userId: {
              $in: [projectionCallerId, projectionCallerId.toString()],
            },
          })
            .select(
              'cashBalancePaise promotionalBalancePaise debtBalancePaise pendingCashRestorationPaise',
            )
            .lean(),
          liability: await paymentFinancialLocks
            .findOne({ paymentId: 'pay_qa_projection' })
            .select('accountedLiabilityPaise refundedPaise reviewPending')
            .lean(),
          reversals: await models.WalletTransaction.countDocuments({
            userId: {
              $in: [projectionCallerId, projectionCallerId.toString()],
            },
            type: 'PAYMENT_REVERSAL',
          }),
          restorations: await models.WalletTransaction.countDocuments({
            userId: {
              $in: [projectionCallerId, projectionCallerId.toString()],
            },
            type: 'CASH_RESTORATION',
          }),
        },
        financialEvents: await paymentFinancialEvents.countDocuments(),
        providerCalls: paymentProviderCalls,
        refundsProcessed: await models.Payment.countDocuments({
          refundStatus: 'PROCESSED',
        }),
        walletCredits: await models.WalletTransaction.countDocuments({
          referenceType: 'PAYMENT',
          type: 'RECHARGE',
        }),
        voluntaryRefund: {
          requestId: refundRequestId,
          wallet: await models.CallerWallet.findOne({ userId: refundCallerId })
            .select('cashBalancePaise promotionalBalancePaise')
            .lean(),
          request: await refundRequests
            .findById(refundRequestId)
            .select('status proposedByAdminId decidedByAdminId revision')
            .lean(),
          payment: await models.Payment.findOne({
            orderId: 'order_qa_voluntary',
          })
            .select('creditDisposition refundStatus refundReason amountPaise')
            .lean(),
          debitCount: await models.WalletTransaction.countDocuments({
            userId: { $in: [refundCallerId, refundCallerId.toString()] },
            type: 'RECHARGE_REFUND',
          }),
          creditCount: await models.WalletTransaction.countDocuments({
            userId: { $in: [refundCallerId, refundCallerId.toString()] },
            type: 'RECHARGE',
          }),
        },
      },
      sessions: await models.AdminAuthSession.countDocuments(),
      bonusCampaigns: await models.BonusCampaign.countDocuments(),
      policyRevisions: await policies.countDocuments(),
      currentPolicy: await platformPolicy.current(),
      finance: {
        hostId: financeHost.toHexString(),
        providerCalls,
        summary: await financeService.summary(financeHost.toHexString()),
        ledgerEntries: await models.HostEarningTransaction.countDocuments({
          hostId: financeHost,
        }),
        withdrawals: await models.Payout.countDocuments({
          hostId: financeHost,
        }),
        methodStatuses: (
          await models.HostProfile.findOne({ userId: financeHost })
            .select('payoutMethods')
            .lean()
        )?.payoutMethods.map((method) => ({
          id: method.id,
          status: method.status,
        })),
        retirements: await models.AuditLog.countDocuments({
          action: 'PAYOUT_METHOD_RETIRED',
        }),
      },
    });
  });
  express.post(
    '/qa/financial-projection/state',
    requireBackend('express').json(),
    async (req, res) => {
      try {
        if (!['lost', 'won', 'unavailable'].includes(req.body.outcome))
          return res
            .status(400)
            .json({ message: 'Invalid owned fixture state.' });
        control.failFinancialRead = req.body.outcome === 'unavailable';
        if (!control.failFinancialRead) {
          control.financialOutcome = req.body.outcome;
          await financialEventsService.receive(
            {
              event: 'payment.dispute.' + control.financialOutcome,
              payload: {
                dispute: {
                  entity: {
                    id: 'disp_qa_projection',
                    payment_id: 'pay_qa_projection',
                    amount: 2000,
                    currency: 'INR',
                    amount_deducted:
                      control.financialOutcome === 'lost' ? 2000 : 0,
                    status: control.financialOutcome,
                  },
                },
              },
            },
            'evt_' + randomUUID(),
          );
        }
        // Advance only the disposable fixture's manual-check clock.
        await paymentFinancialResources.updateOne(
          { resourceId: 'disp_qa_projection' },
          { $set: { lastRequestedAt: new Date(0) } },
        );
        return res.json({ configured: true });
      } catch {
        return res.status(503).json({
          message: 'Owned financial fixture state could not be prepared.',
        });
      }
    },
  );
  express.post('/qa/control', requireBackend('express').json(), (req, res) => {
    control.failQueue = req.body.failQueue === true;
    control.failFinance = req.body.failFinance === true;
    control.failProvider = req.body.failProvider === true;
    control.failBonusAfterCommit = req.body.failBonusAfterCommit === true;
    control.failPolicyAfterCommit = req.body.failPolicyAfterCommit === true;
    control.failPolicyRead = req.body.failPolicyRead === true;
    control.delayVerification = [
      'ALL',
      'DIGILOCKER',
      'MANUAL',
      'STANDARD',
    ].includes(req.body.delayVerification)
      ? req.body.delayVerification
      : '';
    control.delayMs = Number.isInteger(req.body.delayMs)
      ? Math.max(0, Math.min(5000, req.body.delayMs))
      : 0;
    res.json({ configured: true });
  });
  express.post('/qa/finish', (_req, res) => {
    res.json({ stopping: true });
    finish();
  });
  express.post('/qa/refunds/recover', async (_req, res) => {
    await paymentRefunds.reconcile('order_qa_voluntary');
    res.json({ checked: true });
  });
  express.get('/qa/document', (_req, res) => {
    res
      .type('image/svg+xml')
      .send(
        '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="200"><rect width="500" height="200" fill="white"/><text x="20" y="90">SYNTHETIC TEST DOCUMENT - NOT AN ID</text></svg>',
      );
  });
  express.get('/qa/voice', (_req, res) => {
    const audio = Buffer.alloc(44 + 16000 * 2 * 20);
    audio.write('RIFF');
    audio.writeUInt32LE(audio.length - 8, 4);
    audio.write('WAVEfmt ', 8);
    audio.writeUInt32LE(16, 16);
    audio.writeUInt16LE(1, 20);
    audio.writeUInt16LE(1, 22);
    audio.writeUInt32LE(16000, 24);
    audio.writeUInt32LE(32000, 28);
    audio.writeUInt16LE(2, 32);
    audio.writeUInt16LE(16, 34);
    audio.write('data', 36);
    audio.writeUInt32LE(audio.length - 44, 40);
    res.type('audio/wav').send(audio);
  });
  await app.listen(0, '127.0.0.1');
  apiOrigin = await app.getUrl();
  const callerToken = jwt.sign(
    {
      sub: refundCallerId.toString(),
      role: 'CALLER',
      sid: refundCallerSessionId,
    },
    { secret: config.getOrThrow('JWT_ACCESS_SECRET'), expiresIn: '1h' },
  );
  const callerRequest = await fetch(
    `${apiOrigin}/api/v1/payments/orders/order_qa_voluntary/refund-requests`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${callerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requestId: randomUUID(),
        reason: 'Please return this full original recharge.',
      }),
    },
  );
  assert.equal(callerRequest.status, 201);
  const savedRequest = await callerRequest.json();
  assert.equal(savedRequest.status, 'REQUESTED');
  refundRequestId = savedRequest.id;
  process.env.VITE_API_URL = `${apiOrigin}/api/v1`;
  const { createServer } = await import(
    pathToFileURL(
      join(
        dirname(requireAdmin.resolve('vite/package.json')),
        'dist/node/index.js',
      ),
    ).href
  );
  ui = await createServer({
    root: admin,
    configFile: false,
    envDir: false,
    optimizeDeps:
      process.env.CONNECTO_ADMIN_FIXTURE_SMOKE === '1'
        ? { noDiscovery: true, include: [] }
        : undefined,
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  });
  await ui.listen();
  uiOrigin = `http://127.0.0.1:${ui.httpServer.address().port.toString()}`;
  console.log(`Admin browser fixture: ${uiOrigin}`);
  console.log(`Fixture control: ${apiOrigin}/qa/status`);
  console.log(
    'Only disposable local records are used. Redis limiting and storage/push providers are excluded.',
  );
  if (process.env.CONNECTO_ADMIN_FIXTURE_SMOKE === '1') {
    const operator = await models.AdminUser.findOne({
      role: 'FINANCE',
    }).orFail();
    const sessionId = randomUUID();
    await models.AdminAuthSession.create({
      adminId: operator._id,
      sessionId,
      refreshTokenHash: 'synthetic-fixture-smoke',
      expiresAt: new Date(Date.now() + 3600_000),
    });
    const accessToken = jwt.sign(
      { sub: operator._id.toString(), role: 'ADMIN', sid: sessionId },
      { secret: config.getOrThrow('JWT_ACCESS_SECRET'), expiresIn: '1h' },
    );
    const headers = { Authorization: `Bearer ${accessToken}` };
    const completed = `${apiOrigin}/api/v1/admin/host-finance/${financeHost.toString()}/withdrawals/qa-finance-completed/reconcile`;
    const checked = await fetch(completed, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(checked.status, 201);
    assert.equal((await checked.json()).status, 'FAILED');
    const retry = await fetch(
      `${apiOrigin}/api/v1/admin/payouts/qa-finance-unconfirmed/retry`,
      { method: 'POST', headers, signal: AbortSignal.timeout(5000) },
    );
    assert.equal(retry.status, 201);
    assert.equal((await retry.json()).status, 'REQUESTED');
    const wallet = await models.HostEarningsWallet.findOne({
      hostId: financeHost,
    }).lean();
    await models.AdminAuthSession.deleteOne({ sessionId });
    const denied = await fetch(completed, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(denied.status, 401);
    assert.deepEqual(
      await models.HostEarningsWallet.findOne({ hostId: financeHost }).lean(),
      wallet,
    );
    assert.equal(providerCalls.creates, 0);
    assert.equal(providerCalls.reads, 1);
    console.log(
      JSON.stringify({
        event: 'ADMIN_PAYOUT_FIXTURE_SMOKE',
        startupCallerRefundStatus: savedRequest.status,
        reconciliation: 'FAILED',
        retry: 'REQUESTED',
        revokedSession: denied.status,
        providerCreates: providerCalls.creates,
        providerReads: providerCalls.reads,
      }),
    );

    const policyLogin = await fetch(`${apiOrigin}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'qa-super-admin@example.test',
        password: 'qa-only-password',
      }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(policyLogin.status, 201);
    const policyIdentity = await policyLogin.json();
    assert.equal(policyIdentity.admin.role, 'SUPER_ADMIN');
    assert.equal(typeof policyIdentity.accessToken, 'string');
    const policyRequest = async (path, body) => {
      const response = await fetch(`${apiOrigin}/api/v1/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${policyIdentity.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      return { status: response.status, body: await response.json() };
    };
    const emptyPolicy = await policyRequest('admin/platform-policy');
    assert.equal(emptyPolicy.status, 200);
    assert.deepEqual(emptyPolicy.body, { current: null });
    const policyInput = {
      expectedRevision: 0,
      requestKey: randomUUID(),
      reason: 'Disposable policy fixture acceptance',
      data: {
        maintenance: { active: false, message: 'Synthetic available policy.' },
        android: {
          enforceUpdate: false,
          minimumVersion: '0.1.0',
          minimumBuild: null,
          blockedBuilds: [],
          updateUrl:
            'https://play.google.com/store/apps/details?id=com.connecto.mobile',
        },
        ios: {
          enforceUpdate: false,
          minimumVersion: '0.1.0',
          minimumBuild: null,
          blockedBuilds: [],
          updateUrl: 'https://apps.apple.com/in/app/connecto/id12345',
        },
        featureFlags: {
          analyticsEnabled: false,
          referrals: false,
          videoCalls: false,
        },
      },
    };
    control.failPolicyAfterCommit = true;
    const lostPolicy = await policyRequest(
      'admin/platform-policy',
      policyInput,
    );
    assert.equal(lostPolicy.status, 503);
    assert.equal(await policies.countDocuments(), 1);
    const replayedPolicy = await policyRequest(
      'admin/platform-policy',
      policyInput,
    );
    assert.equal(replayedPolicy.status, 201);
    assert.equal(replayedPolicy.body.replayed, true);
    assert.equal(replayedPolicy.body.policy.revision, 1);
    assert.equal(await policies.countDocuments(), 1);
    const nextPolicy = await policyRequest('admin/platform-policy', {
      ...policyInput,
      expectedRevision: 1,
      requestKey: randomUUID(),
      data: {
        ...policyInput.data,
        maintenance: { active: true, message: 'Synthetic maintenance policy.' },
      },
    });
    assert.equal(nextPolicy.status, 201);
    assert.equal(nextPolicy.body.policy.revision, 2);
    const restoredPolicy = await policyRequest(
      'admin/platform-policy/1/restore',
      {
        expectedRevision: 2,
        requestKey: randomUUID(),
        reason: 'Restore the first synthetic policy',
      },
    );
    assert.equal(restoredPolicy.status, 201);
    assert.equal(restoredPolicy.body.policy.revision, 3);
    assert.equal(restoredPolicy.body.policy.restoredFromRevision, 1);
    const bootstrap = await policyRequest(
      'auth/app-config?platform=android&version=0.1.0',
    );
    assert.equal(bootstrap.status, 200);
    assert.equal(bootstrap.body.revision, 3);
    assert.equal(bootstrap.body.maintenance.active, false);
    const loggedOut = await policyRequest('auth/admin/logout', {});
    assert.equal(loggedOut.status, 201);
    assert.equal(loggedOut.body.success, true);
    const revokedPolicy = await policyRequest('admin/platform-policy', {
      ...policyInput,
      expectedRevision: 3,
      requestKey: randomUUID(),
    });
    assert.equal(revokedPolicy.status, 401);
    assert.equal(await policies.countDocuments(), 3);
    const publicationAudits = await models.AuditLog.countDocuments({
      action: 'PLATFORM_POLICY_PUBLISHED',
    });
    assert.equal(publicationAudits, 3);
    assert.equal(providerCalls.creates, 0);
    assert.equal(providerCalls.reads, 1);
    console.log(
      JSON.stringify({
        event: 'ADMIN_POLICY_FIXTURE_SMOKE',
        login: policyLogin.status,
        lostResponse: lostPolicy.status,
        replay: replayedPolicy.body.replayed,
        restoredRevision: restoredPolicy.body.policy.revision,
        publicRevision: bootstrap.body.revision,
        revokedSession: revokedPolicy.status,
        policyRecords: 3,
        publicationAudits,
      }),
    );
    finish();
  }
  await finished;
} finally {
  process.removeListener('SIGINT', stop);
  process.removeListener('SIGTERM', stop);
  await ui?.close();
  await app?.close();
  await db.close();
}
