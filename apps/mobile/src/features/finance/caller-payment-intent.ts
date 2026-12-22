import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';
import { newRequestKey } from '@/utils/request-key';

const schema = z.object({
  requestId: z.uuid(),
  amountPaise: z.number().int().min(2000).max(1_000_000),
});
const key = (owner: string) => `caller-payment-intent:${owner}`;
const pending = new Map<string, Promise<void>>();
function inOrder<T>(owner: string, work: () => Promise<T>): Promise<T> {
  const result = (pending.get(owner) ?? Promise.resolve()).then(work);
  const settled = result.then(
    () => undefined,
    () => undefined,
  );
  pending.set(owner, settled);
  void settled.then(() => {
    if (pending.get(owner) === settled) pending.delete(owner);
  });
  return result;
}
async function read(owner: string) {
  const saved = await AsyncStorage.getItem(key(owner));
  try {
    return saved ? schema.parse(JSON.parse(saved) as unknown) : null;
  } catch {
    throw new Error(
      'Your previous recharge request could not be read. Contact support before retrying.',
    );
  }
}
export function readCallerPaymentIntent(owner: string) {
  return inOrder(owner, () => read(owner));
}
export async function getCallerPaymentIntent(
  owner: string,
  amountPaise: number,
) {
  return inOrder(owner, async () => {
    const saved = await read(owner);
    const intent = saved
      ? saved
      : schema.parse({ requestId: newRequestKey(), amountPaise });
    if (intent.amountPaise !== amountPaise)
      throw new Error(
        'Recover your previous recharge request using its original amount before starting another payment.',
      );
    if (!saved) await AsyncStorage.setItem(key(owner), JSON.stringify(intent));
    return intent;
  });
}
export async function clearCallerPaymentIntent(
  owner: string,
  requestId?: string,
) {
  return inOrder(owner, async () => {
    if (requestId && (await read(owner))?.requestId !== requestId) return;
    await AsyncStorage.removeItem(key(owner));
  });
}
