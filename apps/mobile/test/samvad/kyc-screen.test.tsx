import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import KycScreen from '@/samvad-app/kyc';
import { useSamvadAuthStore } from '@/samvad/auth-state';

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('expo-router', () => ({
  useRouter: () => ({ replace }),
}));

describe('KYC screen', () => {
  beforeEach(() => {
    replace.mockReset();
    useSamvadAuthStore.setState({
      accountState: null,
      session: {
        profile: { voiceIntroSubmitted: true },
        tokens: {
          accessToken: 'access-token',
          refreshToken: 'refresh-token',
          tokenType: 'Bearer',
        },
        user: {
          id: 'host-1',
          isNewUser: false,
          isProfileComplete: true,
          phoneNumber: '+919999999999',
          role: 'HOST',
        },
      },
    });
  });

  afterEach(() => {
    useSamvadAuthStore.setState({ accountState: null, session: null });
  });

  it('lets a Host select a document type before showing the upload placeholder', async () => {
    await render(<KycScreen />);

    void fireEvent.press(screen.getByTestId('kyc-document-type'));
    void fireEvent.press(screen.getByText('PAN Card'));
    void fireEvent.press(screen.getByText('Upload document'));

    expect(
      screen.getByText(
        'PAN Card selected. Secure document picking and upload will be connected in the KYC integration.',
      ),
    ).toBeTruthy();
  });

  it('keeps the screen after voice verification and does not call a KYC API', async () => {
    await render(<KycScreen />);

    expect(replace).not.toHaveBeenCalled();
  });
});
