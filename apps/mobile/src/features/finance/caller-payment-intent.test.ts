import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  clearCallerPaymentIntent,
  getCallerPaymentIntent,
  readCallerPaymentIntent,
} from './caller-payment-intent';

const write = vi.mocked(AsyncStorage.setItem).getMockImplementation();
if (!write)
  throw new Error('Expected the isolated AsyncStorage test implementation.');

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.mocked(AsyncStorage.setItem).mockReset().mockImplementation(write);
  await AsyncStorage.clear();
});
it('shares one durable request across concurrent attempts for the same account', async () => {
  const attempts = await Promise.all(
    Array.from({ length: 8 }, () => getCallerPaymentIntent('caller_one', 2000)),
  );
  expect(new Set(attempts.map((intent) => intent.requestId)).size).toBe(1);
  expect(await readCallerPaymentIntent('caller_one')).toEqual(attempts[0]);
});
it('rejects a simultaneous different amount without replacing the original intent', async () => {
  const original = getCallerPaymentIntent('caller_one', 2000);
  const conflicting = expect(
    getCallerPaymentIntent('caller_one', 3000),
  ).rejects.toThrow('previous recharge');
  const first = await original;
  await conflicting;
  expect(await readCallerPaymentIntent('caller_one')).toEqual(first);
});
it('orders a matching clear before a new intent and keeps that replacement', async () => {
  const first = await getCallerPaymentIntent('caller_one', 2000);
  const clearing = clearCallerPaymentIntent('caller_one', first.requestId);
  const replacement = getCallerPaymentIntent('caller_one', 3000);
  await clearing;
  const next = await replacement;
  expect(next.requestId).not.toBe(first.requestId);
  expect(await readCallerPaymentIntent('caller_one')).toEqual(next);
});
it('allows independent accounts to persist while another account storage is blocked', async () => {
  const setItem = write;
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(AsyncStorage, 'setItem').mockImplementation(async (key, value) => {
    if (key.endsWith(':caller_one')) await hold;
    return setItem(key, value);
  });
  const first = getCallerPaymentIntent('caller_one', 2000);
  const second = await getCallerPaymentIntent('caller_two', 3000);
  expect(second.amountPaise).toBe(3000);
  release();
  expect((await first).amountPaise).toBe(2000);
});
it('allows retry after a failed storage write without abandoning the account queue', async () => {
  vi.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(
    new Error('Disk unavailable'),
  );
  await expect(getCallerPaymentIntent('caller_one', 2000)).rejects.toThrow(
    'Disk unavailable',
  );
  const retry = await getCallerPaymentIntent('caller_one', 2000);
  expect(await readCallerPaymentIntent('caller_one')).toEqual(retry);
});
it('persists the same request across retries and rejects changing its amount', async () => {
  const first = await getCallerPaymentIntent('caller_one', 2000);
  expect(await getCallerPaymentIntent('caller_one', 2000)).toEqual(first);
  await expect(getCallerPaymentIntent('caller_one', 2100)).rejects.toThrow(
    'previous recharge',
  );
  expect((await getCallerPaymentIntent('caller_two', 2000)).requestId).not.toBe(
    first.requestId,
  );
  await clearCallerPaymentIntent('caller_one', 'not-the-original-request');
  expect(await getCallerPaymentIntent('caller_one', 2000)).toEqual(first);
  await clearCallerPaymentIntent('caller_one', first.requestId);
  expect((await getCallerPaymentIntent('caller_one', 2000)).requestId).not.toBe(
    first.requestId,
  );
});
it('does not replace a corrupted persisted request or submit when persistence fails', async () => {
  await AsyncStorage.setItem('caller-payment-intent:caller_one', '{bad');
  await expect(getCallerPaymentIntent('caller_one', 2000)).rejects.toThrow();
  expect(await AsyncStorage.getItem('caller-payment-intent:caller_one')).toBe(
    '{bad',
  );
  vi.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(
    new Error('Storage unavailable'),
  );
  await expect(getCallerPaymentIntent('caller_two', 2000)).rejects.toThrow(
    'Storage unavailable',
  );
});
