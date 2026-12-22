import type {
  HostAvailability,
  HostRank,
  Language,
  Money,
} from '@connecto/domain';

export type DiscoveryHost = {
  age?: number;
  availability: HostAvailability;
  categories?: string[];
  completedCalls?: number;
  displayName: string;
  id: string;
  isNewHost?: boolean;
  language: Language;
  languages: Language[];
  location?: string;
  profileImageUri?: string;
  rank: HostRank;
  rating: number | null;
  ratingCount?: number;
  videoAvailableAfterMinutes?: number;
  videoRate: Money;
  voiceIntro?: {
    durationSeconds: number;
    recordingUri: string;
  };
  voiceRate: Money;
};

export type DiscoveryHome = {
  nextCursor: string | null;
  filters: {
    intents: string[];
    languages: Language[];
  };
  hosts: DiscoveryHost[];
  preferredLanguages: Language[];
  wallet: {
    balance: Money;
    id: string;
  };
};

export type DiscoveryContext = Omit<
  DiscoveryHome,
  'hosts' | 'nextCursor' | 'filters'
>;
export type DiscoveryHostPage = Pick<DiscoveryHome, 'hosts' | 'nextCursor'> & {
  previousCursor?: string | null;
  nextEmpty: boolean;
  previousEmpty: boolean;
};
export type DiscoveryFilterPage = DiscoveryHome['filters'] & {
  nextCursor: string | null;
  previousCursor?: string | null;
  mode: 'legacy' | 'catalog';
};
