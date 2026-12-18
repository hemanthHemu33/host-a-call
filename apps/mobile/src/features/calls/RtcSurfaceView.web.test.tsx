import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react-native';
import { RtcSurfaceView } from './RtcSurfaceView.web';

vi.mock('react-native-agora', () => {
  throw new Error('A browser must not evaluate the native Agora surface.');
});

describe('web call route surface', () => {
  it('renders without loading a native bridge and preserves the container', async () => {
    const view = await render(
      <RtcSurfaceView canvas={{ uid: 7 }} testID="web-surface" />,
    );
    try {
      expect(screen.getByTestId('web-surface')).toBeTruthy();
      expect(
        screen.getByText('Video is available in the mobile app.'),
      ).toBeTruthy();
    } finally {
      await view.unmount();
    }
  });
});
