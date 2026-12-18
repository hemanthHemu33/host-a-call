import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';

const intentSchema = z.object({
  amountPaise: z.number().int().positive(),
  methodId: z.string().min(1),
  requestKey: z.uuid(),
});

export type HostWithdrawalIntent = z.infer<typeof intentSchema>;

const storageKey = (hostId: string) => `host-withdrawal-intent:${hostId}`;

export async function readHostWithdrawalIntent(
  hostId: string,
): Promise<HostWithdrawalIntent | null> {
  const raw = await AsyncStorage.getItem(storageKey(hostId));
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return intentSchema.parse(parsed);
  } catch {
    // Do not submit a malformed persisted request or invent a replacement key.
    throw new Error(
      'The previous withdrawal request could not be read. Contact support before retrying.',
    );
  }
}

export async function saveHostWithdrawalIntent(
  hostId: string,
  intent: HostWithdrawalIntent,
) {
  await AsyncStorage.setItem(
    storageKey(hostId),
    JSON.stringify(intentSchema.parse(intent)),
  );
}

export async function clearHostWithdrawalIntent(hostId: string) {
  await AsyncStorage.removeItem(storageKey(hostId));
}
