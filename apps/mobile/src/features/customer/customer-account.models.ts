import { z } from 'zod';

import {
  type customerGenderSchema,
  type Language,
  type Money,
} from '@connecto/domain';

import { appRoutes } from '@/navigation/routes';
import type { AppNavigationTarget } from '@/navigation/typed-navigation';

const customerNotificationCategorySchema = z.enum([
  'payment',
  'call',
  'safety',
  'referral',
  'support',
  'platform',
  'offers',
]);
export type CustomerNotificationCategory = z.infer<
  typeof customerNotificationCategorySchema
>;

const customerNotificationDestinationSchema = z.enum([
  'home',
  'wallet',
  'calls',
  'profile',
  'referrals',
  'support',
  'support-ticket',
  'privacy-safety',
  'report-history',
]);

const customerNotificationTargetRouteIdSchema = z.enum([
  'customerHome',
  'customerAddMoney',
  'customerCalls',
  'customerProfile',
  'customerReferrals',
  'customerSupport',
  'customerSupportTicket',
  'customerPrivacySafety',
  'customerReportHistory',
]);

export const customerNotificationFeedItemSchema = z.object({
  body: z.string().min(1),
  category: customerNotificationCategorySchema,
  createdAtIso: z.iso.datetime(),
  customerId: z.string().min(1),
  destination: customerNotificationDestinationSchema,
  id: z.string().min(1),
  readAtIso: z.iso.datetime().nullable(),
  source: z.enum(['domain', 'local']),
  targetParams: z.record(z.string(), z.string()).default({}),
  targetRouteId: customerNotificationTargetRouteIdSchema,
  title: z.string().min(1),
});
export type CustomerNotificationFeedItem = z.infer<
  typeof customerNotificationFeedItemSchema
>;

const notificationPreferencesSchema = z.object({
  call: z.boolean(),
  payment: z.boolean(),
  referral: z.boolean(),
  safety: z.boolean(),
  support: z.boolean(),
  platform: z.boolean().default(true),
  offers: z.boolean().default(false),
});
export type NotificationPreferences = z.infer<
  typeof notificationPreferencesSchema
>;

const defaultNotificationPreferences: NotificationPreferences = {
  call: true,
  payment: true,
  referral: true,
  safety: true,
  support: true,
  platform: true,
  offers: false,
};

const customerSupportCategorySchema = z.enum([
  'account',
  'notifications',
  'payments',
  'safety',
  'technical',
]);
export type CustomerSupportCategory = z.infer<
  typeof customerSupportCategorySchema
>;

const customerSupportTicketStatusSchema = z.enum([
  'closed',
  'open',
  'waiting-on-support',
  'waiting-on-user',
]);

export const customerSupportAttachmentSchema = z.object({
  attachmentId: z.string().min(1),
  capturedAtIso: z.iso.datetime(),
  fileName: z.string().min(1),
  height: z.number().int().positive(),
  sizeLabel: z.string().min(1),
  uri: z.string().min(1),
  width: z.number().int().positive(),
});
export type CustomerSupportAttachment = z.infer<
  typeof customerSupportAttachmentSchema
>;

export const customerSupportDraftSchema = z.object({
  attachments: customerSupportAttachmentSchema.array(),
  body: z.string(),
  category: customerSupportCategorySchema,
  idempotencyKey: z.string().min(1).optional(),
  linkedCallId: z.string().min(1).nullable(),
  subject: z.string(),
});
export type CustomerSupportDraft = z.infer<typeof customerSupportDraftSchema>;

export const createSupportRequestKey = () =>
  `support:${String(Date.now())}:${Math.random().toString(36).slice(2)}`;

export const defaultCustomerSupportDraft: CustomerSupportDraft = {
  attachments: [],
  body: '',
  category: 'technical',
  linkedCallId: null,
  subject: '',
};

export const prepareLinkedSupportDraft = (
  saved: CustomerSupportDraft,
  linkedCallId: string | null,
  issue: string | undefined,
): CustomerSupportDraft => {
  if (linkedCallId === null) return saved;
  const suggestedSubject =
    issue === 'call-dropped'
      ? 'Call dropped'
      : issue === 'technical-issue'
        ? 'Technical issue during call'
        : '';
  if (linkedCallId === saved.linkedCallId) {
    return {
      ...saved,
      category: 'technical',
      subject: saved.subject || suggestedSubject,
    };
  }
  return {
    ...defaultCustomerSupportDraft,
    linkedCallId,
    subject: suggestedSubject,
    idempotencyKey: createSupportRequestKey(),
  };
};

export const customerSupportTicketSchema = z.object({
  attachments: customerSupportAttachmentSchema.array(),
  body: z.string().min(1),
  category: customerSupportCategorySchema,
  createdAtIso: z.iso.datetime(),
  id: z.string().min(1),
  linkedCallId: z.string().min(1).nullable(),
  requesterId: z.string().min(1),
  resolution: z.string().nullable().optional(),
  source: z.enum(['account', 'post-call']),
  status: customerSupportTicketStatusSchema,
  subject: z.string().min(1),
  ticketReference: z.string().min(1),
  updatedAtIso: z.iso.datetime(),
});
export type CustomerSupportTicket = z.infer<typeof customerSupportTicketSchema>;

export type BlockedHostSummary = {
  availability: string;
  displayName: string;
  hostId: string;
  language: Language;
  rank: 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';
};

export type DeleteAccountBlockReason =
  'wallet-balance' | 'active_call' | 'unsettled_call';

const deleteAccountRequestSchema = z.object({
  id: z.string().min(1),
  requestedAtIso: z.iso.datetime(),
  status: z.literal('pending'),
});
export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>;

export type DeleteAccountState =
  | {
      status: 'eligible';
      cashBalancePaise?: number;
      debtBalancePaise?: number;
      pendingCashRestorationPaise?: number;
      promotionalBalancePaise?: number;
    }
  | {
      reasons: DeleteAccountBlockReason[];
      status: 'blocked';
      cashBalancePaise?: number;
      debtBalancePaise?: number;
      pendingCashRestorationPaise?: number;
      promotionalBalancePaise?: number;
    }
  | {
      request: DeleteAccountRequest;
      status: 'pending';
    };

export const customerAccountPersistedStateSchema = z.object({
  deleteAccountRequest: deleteAccountRequestSchema.nullable(),
  localNotifications: customerNotificationFeedItemSchema
    .array()
    .refine(
      (items) => items.every((item) => item.source === 'local'),
      'Only local notifications can be persisted in account state.',
    ),
  notificationPreferences: notificationPreferencesSchema,
  supportDraft: customerSupportDraftSchema.nullable(),
  supportTickets: customerSupportTicketSchema
    .array()
    .refine(
      (items) => items.every((item) => item.source === 'account'),
      'Only account tickets can be persisted in account state.',
    ),
  version: z.literal(1),
});
export type CustomerAccountPersistedState = z.infer<
  typeof customerAccountPersistedStateSchema
>;

export const initialCustomerAccountState: CustomerAccountPersistedState = {
  deleteAccountRequest: null,
  localNotifications: [],
  notificationPreferences: defaultNotificationPreferences,
  supportDraft: null,
  supportTickets: [],
  version: 1,
};

export type CustomerProfileForm = {
  dateOfBirthInput: string;
  displayName: string;
  gender: z.infer<typeof customerGenderSchema> | null;
  profileImageUri: string | null;
};

export type { LegalDocumentKey } from '@/features/legal/legal-documents.api';

export const seededCustomerLocalNotifications =
  customerNotificationFeedItemSchema.array().parse([
    {
      body: 'Your add-money verification is complete. Open Add Money to review the updated balance and transactions.',
      category: 'payment',
      createdAtIso: '2026-07-17T08:05:00.000Z',
      customerId: 'customer_1',
      destination: 'wallet',
      id: 'local_notification_payment_1',
      readAtIso: null,
      source: 'local',
      targetParams: {},
      targetRouteId: 'customerAddMoney',
      title: 'Wallet top-up verified',
    },
    {
      body: 'Invite qualification is progressing. The reward will release only after verification.',
      category: 'referral',
      createdAtIso: '2026-07-17T07:00:00.000Z',
      customerId: 'customer_1',
      destination: 'referrals',
      id: 'local_notification_referral_1',
      readAtIso: '2026-07-17T07:10:00.000Z',
      source: 'local',
      targetParams: {},
      targetRouteId: 'customerReferrals',
      title: 'Referral qualification update',
    },
    {
      body: 'Support asked for one more detail on your latest issue. Reply from the ticket if you want review to continue faster.',
      category: 'support',
      createdAtIso: '2026-07-17T06:30:00.000Z',
      customerId: 'customer_1',
      destination: 'support',
      id: 'local_notification_support_1',
      readAtIso: null,
      source: 'local',
      targetParams: {},
      targetRouteId: 'customerSupport',
      title: 'Support follow-up ready',
    },
    {
      body: 'A recent safety report is still being reviewed. You can see current status from Privacy & Safety.',
      category: 'safety',
      createdAtIso: '2026-07-17T05:55:00.000Z',
      customerId: 'customer_1',
      destination: 'privacy-safety',
      id: 'local_notification_safety_1',
      readAtIso: null,
      source: 'local',
      targetParams: {},
      targetRouteId: 'customerPrivacySafety',
      title: 'Safety review active',
    },
  ]);

const longDateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export const formatCustomerDateTime = (iso: string) =>
  longDateFormatter.format(new Date(iso));

export const resolveNotificationCategoryLabel = (
  category: CustomerNotificationCategory,
) =>
  ({
    call: 'Call',
    payment: 'Payment',
    referral: 'Referral',
    safety: 'Safety',
    support: 'Support',
    platform: 'Platform updates',
    offers: 'Offers',
  })[category];

export const resolveSupportCategoryLabel = (
  category: CustomerSupportCategory,
) =>
  ({
    account: 'Account access',
    notifications: 'Notifications',
    payments: 'Payments',
    safety: 'Safety',
    technical: 'Technical',
  })[category];

export const resolveDeleteAccountReasonLabel = (
  reason: DeleteAccountBlockReason,
  balance?: Money,
) => {
  if (reason === 'active_call')
    return 'End your active call before deleting your account.';
  if (reason === 'unsettled_call')
    return 'Wait for your recent call to finish settling.';
  return balance === undefined
    ? 'Clear your wallet balance before requesting deletion.'
    : 'Wallet balance must be cleared before deletion. Current balance remains in your wallet.';
};

export const resolveNotificationTarget = (
  item: Pick<CustomerNotificationFeedItem, 'targetParams' | 'targetRouteId'>,
): AppNavigationTarget => {
  if (item.targetRouteId === 'customerCalls' && item.targetParams.callId) {
    return {
      pathname: appRoutes.customerCallDetail.path,
      params: { callId: item.targetParams.callId },
    };
  }
  if (item.targetRouteId === 'customerSupportTicket') {
    const ticketId = item.targetParams.ticketId;

    if (ticketId !== undefined) {
      return {
        params: { ticketId },
        pathname: appRoutes.customerSupportTicket.path,
      };
    }
  }

  return appRoutes[item.targetRouteId].path;
};

export const buildNotificationDeepLink = (
  item: Pick<
    CustomerNotificationFeedItem,
    'destination' | 'id' | 'targetParams'
  >,
) => {
  const query = new URLSearchParams({
    notificationId: item.id,
    ...item.targetParams,
  });

  return `/link/notification/${item.destination}?${query.toString()}`;
};

export const resolveNotificationLinkTarget = ({
  destination,
  params,
}: {
  destination: string;
  params: Record<string, string | undefined>;
}): AppNavigationTarget | null => {
  switch (destination) {
    case 'home':
      return appRoutes.customerHome.path;
    case 'wallet':
      return appRoutes.customerAddMoney.path;
    case 'calls':
      return params.callId
        ? {
            pathname: appRoutes.customerCallDetail.path,
            params: { callId: params.callId },
          }
        : appRoutes.customerCalls.path;
    case 'profile':
      return appRoutes.customerProfile.path;
    case 'referrals':
      return appRoutes.customerReferrals.path;
    case 'support': {
      const ticketId = params.ticketId;

      if (ticketId !== undefined) {
        return {
          params: { ticketId },
          pathname: appRoutes.customerSupportTicket.path,
        };
      }

      return appRoutes.customerSupport.path;
    }
    case 'support-ticket': {
      const ticketId = params.ticketId;

      return ticketId === undefined
        ? null
        : {
            params: { ticketId },
            pathname: appRoutes.customerSupportTicket.path,
          };
    }
    case 'privacy-safety':
      return appRoutes.customerPrivacySafety.path;
    case 'report-history':
      return appRoutes.customerReportHistory.path;
    default:
      return null;
  }
};

export const buildDeleteAccountState = (input: {
  request: DeleteAccountRequest | null;
  walletBalanceAmountPaise: number;
}): DeleteAccountState => {
  if (input.request !== null) {
    return {
      request: input.request,
      status: 'pending',
    };
  }

  const reasons: DeleteAccountBlockReason[] = [];

  if (input.walletBalanceAmountPaise > 0) {
    reasons.push('wallet-balance');
  }

  if (reasons.length > 0) {
    return {
      reasons,
      status: 'blocked',
    };
  }

  return {
    status: 'eligible',
  };
};
