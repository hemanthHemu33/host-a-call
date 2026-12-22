import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearHostWithdrawalIntent,
  readHostWithdrawalIntent,
  saveHostWithdrawalIntent,
} from './host-withdrawal-intent';

describe('Host withdrawal retry intent', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('restores the exact request for one Host without leaking it to another account', async () => {
    const intent = {
      amountPaise: 50_000,
      methodId: 'upi',
      requestKey: 'e8108219-55ad-4686-8eb9-220aa468024e',
    };
    await saveHostWithdrawalIntent('host-1', intent);
    await expect(readHostWithdrawalIntent('host-1')).resolves.toEqual(intent);
    await expect(readHostWithdrawalIntent('host-2')).resolves.toBeNull();
    await clearHostWithdrawalIntent('host-1');
    await expect(readHostWithdrawalIntent('host-1')).resolves.toBeNull();
  });

  it('fails closed if an in-flight request is corrupted', async () => {
    await AsyncStorage.setItem('host-withdrawal-intent:host-1', '{bad-json');
    await expect(readHostWithdrawalIntent('host-1')).rejects.toThrow(
      'Contact support',
    );
  });
});
