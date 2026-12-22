import React, { act } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
} from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const { api, config } = vi.hoisted(() => ({
  api: vi.fn(),
  config: { providerMode: 'staging' },
}));
vi.mock('@/config/runtime', () => ({ mobileRuntimeConfig: config }));
vi.mock('./legal-documents.api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getLegalDocument: api,
}));
vi.mock('@/components/layout', () => ({ ScrollScreen: View }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('@/components/ui/navigation', () => ({
  BackHeader: ({ onPress, title }: { onPress: () => void; title: string }) => (
    <Pressable onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/surfaces', () => ({
  Skeleton: () => <Text>Loading content</Text>,
  StatusBadge: ({ label }: { label: string }) => <Text>{label}</Text>,
  LegalContent: ({
    title,
    children,
  }: {
    title: string;
    children: React.ReactNode;
  }) => (
    <View>
      <Text>{title}</Text>
      {children}
    </View>
  ),
  ErrorState: ({
    title,
    message,
    onRetry,
  }: {
    title: string;
    message: string;
    onRetry?: () => void;
  }) => (
    <View>
      <Text>{title}</Text>
      <Text>{message}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry}>
          <Text>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  ),
}));
import { LegalDocumentReader } from './LegalDocumentReader';
const styles = {
  badgeWrap: {},
  legalSection: {},
  legalSectionTitle: {},
  helper: {},
};
const value = {
  key: 'terms',
  revision: 1,
  contentHash: 'a'.repeat(64),
  publishedAtIso: '2026-11-24T00:00:00.000Z',
  content: {
    title: 'Synthetic Terms',
    version: 'synthetic-1',
    effectiveDateIso: '2026-01-01',
    sections: [
      { title: 'Heading', body: ['Database text'] },
      { title: 'Heading', body: ['Database text'] },
    ],
  },
};
const views: { client: QueryClient; unmount: () => Promise<void> }[] = [];
async function mount(onBack = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = await render(
    <QueryClientProvider client={client}>
      <LegalDocumentReader
        documentKey="terms"
        onBack={onBack}
        styles={styles}
      />
    </QueryClientProvider>,
  );
  views.push({ client, unmount: view.unmount });
  return { client, onBack, unmount: view.unmount };
}
describe('existing legal document reader', () => {
  beforeEach(() => {
    api.mockReset();
    config.providerMode = 'staging';
    notifyManager.setNotifyFunction((callback) => {
      act(callback);
    });
  });
  afterEach(async () => {
    for (const view of views.splice(0)) {
      await view.unmount();
      await view.client.cancelQueries();
      view.client.clear();
    }
    notifyManager.setNotifyFunction((callback) => {
      callback();
    });
  });
  it('renders published paragraphs in the existing legal layout and preserves back navigation', async () => {
    api.mockResolvedValue(value);
    const { onBack } = await mount();
    expect(await screen.findByText('Synthetic Terms')).toBeTruthy();
    expect(screen.getByText('Database text')).toBeTruthy();
    expect(screen.getByText('Effective January 1, 2026')).toBeTruthy();
    expect(screen.getByText('synthetic-1')).toBeTruthy();
    await Promise.resolve(fireEvent.press(screen.getByText('Legal')));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
  it('shows loading while the backend is pending', async () => {
    api.mockReturnValue(new Promise(() => undefined));
    await mount();
    expect(screen.getByText('Loading content')).toBeTruthy();
  });
  it('shows an honest prepared state for no published document', async () => {
    api.mockResolvedValue(null);
    await mount();
    expect(
      await screen.findByText('Terms of Service is being prepared'),
    ).toBeTruthy();
  });
  it('does not make live requests or display mock policy text in mock mode', async () => {
    config.providerMode = 'mock';
    await mount();
    expect(screen.getByText('Terms of Service is being prepared')).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });
  it('shows an error and supports an explicit retry', async () => {
    api
      .mockRejectedValueOnce(new Error('Synthetic offline'))
      .mockResolvedValue(value);
    await mount();
    expect(await screen.findByText('Could not load document')).toBeTruthy();
    await Promise.resolve(fireEvent.press(screen.getByText('Retry')));
    expect(await screen.findByText('Database text')).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(2);
  });
  it('hides cached content when its refresh fails', async () => {
    api
      .mockResolvedValueOnce(value)
      .mockRejectedValue(new Error('Synthetic failed refresh'));
    const { client } = await mount();
    expect(await screen.findByText('Database text')).toBeTruthy();
    await act(async () => {
      await client.invalidateQueries({
        queryKey: ['legal-document', 'terms', true],
      });
    });
    expect(await screen.findByText('Could not load document')).toBeTruthy();
    expect(() => {
      screen.getByText('Database text');
    }).toThrow();
  });
  it('cancels an outstanding read on unmount', async () => {
    let signal: AbortSignal | undefined;
    api.mockImplementation((_: unknown, value: AbortSignal) => {
      signal = value;
      return new Promise(() => undefined);
    });
    const view = await mount();
    await view.unmount();
    expect(signal?.aborted).toBe(true);
  });
});
