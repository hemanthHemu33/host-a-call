import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Pressable, Text, TextInput, View } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallReportDraft } from './call-safety';

const { api, haptics } = vi.hoisted(() => ({
  api: {
    clear: vi.fn(),
    load: vi.fn(),
    persist: vi.fn(),
    submit:
      vi.fn<
        (input: {
          draft: CallReportDraft;
        }) => Promise<{ success: true; reportId: string }>
      >(),
  },
  haptics: { reject: vi.fn(), success: vi.fn() },
}));

vi.mock('./call-safety', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  callReportAdapter: { submitReport: api.submit },
  clearCallReportDraft: api.clear,
  loadCallReportDraft: api.load,
  persistCallReportDraft: api.persist,
}));
vi.mock('lucide-react-native', () => ({ Flag: View, ShieldAlert: View }));
vi.mock('@/motion/MotionProvider', () => ({ useHaptics: () => haptics }));
vi.mock('@/components/ui', () => ({
  Button: ({
    disabled,
    onPress,
    testID,
    title,
  }: {
    disabled?: boolean;
    onPress: () => void;
    testID?: string;
    title: string;
  }) => (
    <Pressable disabled={disabled} onPress={onPress} testID={testID}>
      <Text>{title}</Text>
    </Pressable>
  ),
  RadioCard: ({
    onPress,
    testID,
    label,
  }: {
    onPress: () => void;
    testID: string;
    label: string;
  }) => (
    <Pressable onPress={onPress} testID={testID}>
      <Text>{label}</Text>
    </Pressable>
  ),
  TextArea: ({
    onChangeText,
    testID,
    value,
  }: {
    onChangeText: (value: string) => void;
    testID: string;
    value: string;
  }) => <TextInput onChangeText={onChangeText} testID={testID} value={value} />,
}));
vi.mock('@/components/ui/feedback', () => ({
  Banner: ({ title }: { title: string }) => <Text>{title}</Text>,
  InlineError: ({ message }: { message: string }) => <Text>{message}</Text>,
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  Skeleton: View,
  StatusBadge: View,
}));

import { CallReportComposer } from './CallReportComposer';

const context = {
  callId: 'call-1',
  connectedDurationMs: 60_000,
  reportedUserId: 'caller-1',
  reportedUserName: 'Caller',
  mediaMode: 'voice' as const,
  sessionId: 'call-1',
};

describe('call report composer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.load.mockResolvedValue(null);
    api.persist.mockResolvedValue(undefined);
    api.submit.mockResolvedValue({ success: true, reportId: 'report-1' });
    api.clear.mockResolvedValue(undefined);
  });

  it('submits the latest draft once and clears it after server success', async () => {
    const onSubmitted = vi.fn();
    await render(
      <CallReportComposer
        context={context}
        onSubmitted={onSubmitted}
        showSubmitAndEnd={false}
      />,
    );
    await screen.findByText('Report this call');
    void fireEvent.press(
      screen.getByTestId('call-report-category-safety-concern'),
    );
    void fireEvent.changeText(
      screen.getByTestId('call-report-comments'),
      'A caller threatened me.',
    );
    void fireEvent.press(screen.getByTestId('call-report-submit'));
    void fireEvent.press(screen.getByTestId('call-report-submit'));

    await waitFor(() => {
      expect(onSubmitted).toHaveBeenCalledOnce();
    });
    expect(api.submit).toHaveBeenCalledOnce();
    expect(api.submit.mock.calls[0]?.[0].draft.category).toBe('safety-concern');
    expect(api.submit.mock.calls[0]?.[0].draft.comments).toBe(
      'A caller threatened me.',
    );
    expect(api.clear).toHaveBeenCalledOnce();
  });

  it('allows submission when local draft storage is unavailable', async () => {
    api.load.mockRejectedValue(new Error('Storage unavailable'));
    api.persist.mockRejectedValue(new Error('Storage unavailable'));
    const onSubmitted = vi.fn();
    await render(
      <CallReportComposer
        context={context}
        onSubmitted={onSubmitted}
        showSubmitAndEnd={false}
      />,
    );
    await screen.findByText('Report this call');
    expect(screen.getByText('Draft storage')).toBeTruthy();
    void fireEvent.press(
      screen.getByTestId('call-report-category-safety-concern'),
    );
    void fireEvent.press(screen.getByTestId('call-report-submit'));

    await waitFor(() => {
      expect(onSubmitted).toHaveBeenCalledOnce();
    });
    expect(api.submit).toHaveBeenCalledOnce();
  });
});
