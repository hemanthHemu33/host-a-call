import React, { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Pressable, Text, TextInput, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveFeedbackInput } from './live-feedback.api';

const { api, focus, haptics } = vi.hoisted(() => ({
  api: { get: vi.fn(), submit: vi.fn() },
  focus: { active: true, listeners: new Set<(active: boolean) => void>() },
  haptics: { selection: vi.fn(), success: vi.fn(), reject: vi.fn() },
}));
vi.mock('@/config/runtime', () => ({
  mobileRuntimeConfig: { providerMode: 'staging' },
}));
vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    React.useEffect(() => {
      let active = false;
      let cleanup: undefined | (() => void);
      const change = (next: boolean) => {
        if (active === next) return;
        active = next;
        if (next) cleanup = effect();
        else {
          cleanup?.();
          cleanup = undefined;
        }
      };
      focus.listeners.add(change);
      change(focus.active);
      return () => {
        focus.listeners.delete(change);
        change(false);
      };
    }, [effect]);
  },
}));
vi.mock('./live-feedback.api', () => ({
  getLiveFeedback: api.get,
  submitLiveFeedback: api.submit,
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => haptics,
  useReducedMotionEnabled: () => false,
}));
vi.mock('lucide-react-native', () => ({ Star: View }));
vi.mock('@/components/ui/controls', () => ({
  Button: ({
    title,
    onPress,
    testID,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    testID?: string;
    disabled?: boolean;
  }) => (
    <Pressable onPress={onPress} testID={testID} disabled={disabled}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  ErrorState: ({ title }: { title: string }) => <Text>{title}</Text>,
}));
vi.mock('@/components/ui/fields', () => ({
  TextArea: ({
    value,
    onChangeText,
    testID,
  }: {
    value: string;
    onChangeText: (value: string) => void;
    testID: string;
  }) => (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      testID={`${testID}-input`}
    />
  ),
}));

import { LiveFeedbackCard } from './LiveFeedbackCard';
import { useAuthStore } from '@/store/auth.store';
import { installAuthQueryIsolation } from '@/data/query-client';
import { clearSamvadTokens } from '@/features/auth/samvad-session.storage';

const sessionId = '9c7e3f01-7b37-41a7-b290-6cbb5d7d4755';
const nextCallId = 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74';
const saved = {
  sessionId,
  rating: 4,
  talkAgain: 'YES' as const,
  listenedWell: false,
  profileMatched: false,
  feltComfortable: false,
  tags: [],
  comment: '',
};

let queryClient: QueryClient;
let view: Awaited<ReturnType<typeof render>> | undefined;
let removeIsolation: (() => void) | undefined;
function FeedbackHarness({
  onSupport,
}: {
  onSupport?: (issue: 'call-dropped' | 'technical-issue' | null) => void;
}) {
  const [callId, setCallId] = React.useState(sessionId);
  return (
    <>
      <Pressable
        testID="change-feedback-call"
        onPress={() => {
          setCallId(nextCallId);
        }}
      />
      <LiveFeedbackCard sessionId={callId} onSupport={onSupport} />
    </>
  );
}
async function renderCard(
  onSupport?: (issue: 'call-dropped' | 'technical-issue' | null) => void,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient = client;
  removeIsolation = installAuthQueryIsolation(client);
  view = await render(
    <QueryClientProvider client={client}>
      <FeedbackHarness onSupport={onSupport} />
    </QueryClientProvider>,
  );
  return view;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

async function chooseFeedback() {
  expect(await screen.findByText('Rate this call')).toBeTruthy();
  void fireEvent.press(screen.getByTestId('live-feedback-star-4'));
  void fireEvent.press(screen.getByText('Yes'));
}

describe('live post-call feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.submit.mockReset();
    focus.active = true;
    useAuthStore.setState({ sessionId: 'caller-a', role: 'customer' });
    api.get.mockReset().mockResolvedValue({ eligible: true, feedback: null });
  });
  afterEach(async () => {
    await view?.unmount();
    view = undefined;
    removeIsolation?.();
    removeIsolation = undefined;
    queryClient?.clear();
    useAuthStore.setState({ sessionId: null, role: null });
  });

  it('identifies the missing required choice without blaming the selected stars', async () => {
    await renderCard();
    expect(await screen.findByText('Rate this call')).toBeTruthy();
    void fireEvent.press(screen.getByTestId('live-feedback-star-4'));
    void fireEvent.press(screen.getByTestId('live-feedback-submit'));
    expect(
      await screen.findByText(
        'Choose whether you would talk to this host again.',
      ),
    ).toBeTruthy();
    expect(api.submit).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByText('Yes'));
    api.submit.mockResolvedValue({ success: true, feedback: saved });
    void fireEvent.press(screen.getByTestId('live-feedback-submit'));
    await waitFor(() => {
      expect(api.submit).toHaveBeenCalledOnce();
    });
  });

  it('asks only for stars when talk-again is already selected', async () => {
    await renderCard();
    expect(await screen.findByText('Rate this call')).toBeTruthy();
    void fireEvent.press(screen.getByText('No'));
    void fireEvent.press(screen.getByTestId('live-feedback-submit'));
    expect(await screen.findByText('Choose a star rating.')).toBeTruthy();
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('starts an empty draft when the same card is reused for another call', async () => {
    await renderCard();
    await chooseFeedback();
    void fireEvent.changeText(
      screen.getByTestId('live-feedback-comment-input'),
      'Private first-call draft',
    );
    void fireEvent.press(screen.getByTestId('change-feedback-call'));
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(nextCallId, expect.any(AbortSignal));
    });
    expect(await screen.findByText('Rate this call')).toBeTruthy();
    expect(screen.getByTestId('live-feedback-comment-input').props.value).toBe(
      '',
    );
    expect(
      screen.getByTestId('live-feedback-star-4').props.accessibilityState,
    ).toEqual(expect.objectContaining({ selected: false }));
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('coalesces immediate submit taps before the pending state renders', async () => {
    const pending = deferred<{ success: true; feedback: typeof saved }>();
    api.submit.mockReturnValue(pending.promise);
    await renderCard();
    await chooseFeedback();
    const submit = screen.getByTestId('live-feedback-submit').props
      .onPress as () => void;
    try {
      await act(async () => {
        submit();
        submit();
        await new Promise((done) => setTimeout(done, 0));
      });
      expect(api.submit).toHaveBeenCalledOnce();
    } finally {
      pending.resolve({ success: true, feedback: saved });
    }
  });

  it.each(['success', 'failure'])(
    'ignores an old submission %s after account replacement, including cache-clear recovery',
    async (outcome) => {
      const pending = deferred<{ success: true; feedback: typeof saved }>();
      api.submit.mockReturnValue(pending.promise);
      await renderCard();
      await chooseFeedback();
      void fireEvent.press(screen.getByTestId('live-feedback-submit'));
      await waitFor(() => {
        expect(api.submit).toHaveBeenCalledOnce();
      });
      await act(async () => {
        useAuthStore.setState({ sessionId: 'caller-b' });
        await Promise.resolve();
      });
      const writes = vi.spyOn(queryClient, 'setQueryData');
      const invalidations = vi.spyOn(queryClient, 'invalidateQueries');
      haptics.success.mockClear();
      haptics.reject.mockClear();
      await act(async () => {
        if (outcome === 'success')
          pending.resolve({ success: true, feedback: saved });
        else pending.reject(new Error('Synthetic previous account failure'));
        await new Promise((done) => setTimeout(done, 0));
      });
      expect(writes).not.toHaveBeenCalled();
      expect(invalidations).not.toHaveBeenCalled();
      expect(haptics.success).not.toHaveBeenCalled();
      expect(haptics.reject).not.toHaveBeenCalled();
    },
  );

  it.each(['unmount', 'blur'])(
    'ignores mutation effects after %s and reconciles on the next visible read',
    async (change) => {
      const pending = deferred<{ success: true; feedback: typeof saved }>();
      api.submit.mockReturnValue(pending.promise);
      await renderCard();
      await chooseFeedback();
      void fireEvent.press(screen.getByTestId('live-feedback-submit'));
      await waitFor(() => {
        expect(api.submit).toHaveBeenCalledOnce();
      });
      await act(async () => {
        if (change === 'unmount') await view?.unmount();
        else {
          focus.active = false;
          for (const listener of focus.listeners) listener(false);
        }
        await Promise.resolve();
      });
      const invalidations = vi.spyOn(queryClient, 'invalidateQueries');
      haptics.success.mockClear();
      api.get.mockResolvedValue({ eligible: true, feedback: saved });
      await act(async () => {
        pending.resolve({ success: true, feedback: saved });
        await new Promise((done) => setTimeout(done, 0));
      });
      expect(haptics.success).not.toHaveBeenCalled();
      expect(invalidations).not.toHaveBeenCalled();
      if (change === 'blur') {
        await act(async () => {
          focus.active = true;
          for (const listener of focus.listeners) listener(true);
          await Promise.resolve();
        });
        expect(await screen.findByText('Your feedback')).toBeTruthy();
      }
    },
  );

  it.each(['host', 'signed-out'])(
    'does not request or render caller feedback for %s',
    async (identity) => {
      useAuthStore.setState(
        identity === 'host'
          ? { sessionId: 'host-a', role: 'host' }
          : { sessionId: null, role: null },
      );
      await renderCard();
      expect(screen.queryByTestId('live-feedback-submit')).toBeNull();
      expect(api.get).not.toHaveBeenCalled();
    },
  );

  it.each(['call', 'account'])(
    'aborts the prior eligibility read on %s replacement and ignores its late response',
    async (change) => {
      const pending = deferred<{ eligible: true; feedback: typeof saved }>();
      api.get.mockReturnValueOnce(pending.promise);
      await renderCard();
      await waitFor(() => {
        expect(api.get).toHaveBeenCalledOnce();
      });
      const signal = api.get.mock.calls[0]?.[1] as AbortSignal;
      await act(async () => {
        if (change === 'account')
          useAuthStore.setState({ sessionId: 'caller-b' });
        else void fireEvent.press(screen.getByTestId('change-feedback-call'));
        await Promise.resolve();
      });
      expect(signal.aborted).toBe(true);
      await act(async () => {
        pending.resolve({ eligible: true, feedback: saved });
        await new Promise((done) => setTimeout(done, 0));
      });
      expect(await screen.findByText('Rate this call')).toBeTruthy();
      expect(
        screen.getByTestId('live-feedback-star-4').props.accessibilityState,
      ).toEqual(expect.objectContaining({ selected: false }));
    },
  );

  it('ignores completion when credentials change for the same caller account', async () => {
    const pending = deferred<{ success: true; feedback: typeof saved }>();
    api.submit.mockReturnValue(pending.promise);
    await renderCard();
    await chooseFeedback();
    void fireEvent.press(screen.getByTestId('live-feedback-submit'));
    await waitFor(() => {
      expect(api.submit).toHaveBeenCalledOnce();
    });
    await clearSamvadTokens();
    const invalidations = vi.spyOn(queryClient, 'invalidateQueries');
    await act(async () => {
      pending.resolve({ success: true, feedback: saved });
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(haptics.success).not.toHaveBeenCalled();
    expect(haptics.reject).not.toHaveBeenCalled();
    expect(invalidations).not.toHaveBeenCalled();
  });

  it('recovers saved database feedback after the submission response is lost', async () => {
    const pending = deferred<{ success: true; feedback: typeof saved }>();
    api.submit.mockReturnValue(pending.promise);
    await renderCard();
    await chooseFeedback();
    void fireEvent.press(screen.getByTestId('live-feedback-submit'));
    await waitFor(() => {
      expect(api.submit).toHaveBeenCalledOnce();
    });
    api.get.mockResolvedValue({ eligible: true, feedback: saved });
    pending.reject(new Error('Synthetic lost response after commit'));
    expect(await screen.findByText('Your feedback')).toBeTruthy();
    expect(api.submit).toHaveBeenCalledOnce();
  });

  it('releases a failed submission so a deliberate retry can save the retained draft', async () => {
    api.submit
      .mockRejectedValueOnce(new Error('Synthetic connection failure'))
      .mockResolvedValueOnce({ success: true, feedback: saved });
    await renderCard();
    await chooseFeedback();
    void fireEvent.press(screen.getByTestId('live-feedback-submit'));
    expect(
      await screen.findByText('Feedback was not saved. Please retry.'),
    ).toBeTruthy();
    void fireEvent.press(screen.getByTestId('live-feedback-submit'));
    expect(await screen.findByText('Your feedback')).toBeTruthy();
    expect(api.submit).toHaveBeenCalledTimes(2);
    expect(haptics.success).toHaveBeenCalledOnce();
  });

  it('submits selected feedback and replaces the form with the saved database response', async () => {
    api.submit.mockImplementation(
      (_sessionId: string, input: LiveFeedbackInput) =>
        Promise.resolve({
          success: true,
          feedback: { sessionId, ...input },
        }),
    );
    await renderCard();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    expect(await screen.findByText('Rate this call')).toBeTruthy();
    void fireEvent.press(screen.getByTestId('live-feedback-star-4'));
    void fireEvent.press(screen.getByText('Listened well'));
    void fireEvent.press(screen.getByText('Yes'));
    void fireEvent.press(screen.getByTestId('live-feedback-tag-helpful'));
    void fireEvent.changeText(
      screen.getByTestId('live-feedback-comment-input'),
      '  Good conversation  ',
    );
    void fireEvent.press(screen.getByTestId('live-feedback-submit'));
    await waitFor(() => {
      expect(api.submit).toHaveBeenCalledWith(
        sessionId,
        {
          rating: 4,
          talkAgain: 'YES',
          listenedWell: true,
          profileMatched: false,
          feltComfortable: false,
          tags: ['helpful'],
          comment: 'Good conversation',
        },
        expect.any(AbortSignal),
      );
    });
    expect(await screen.findByText('Your feedback')).toBeTruthy();
    expect(haptics.success).toHaveBeenCalledOnce();
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['caller', 'connections'],
    });
  });

  it('shows persisted feedback after reopening without posting again', async () => {
    api.get.mockResolvedValue({
      eligible: true,
      feedback: {
        sessionId,
        rating: 5,
        talkAgain: 'NO',
        listenedWell: false,
        profileMatched: false,
        feltComfortable: false,
        tags: ['helpful'],
        comment: 'Good conversation',
      },
    });
    await renderCard();
    expect(await screen.findByText('Your feedback')).toBeTruthy();
    expect(await screen.findByText('Tags: Helpful')).toBeTruthy();
    expect(await screen.findByText('Good conversation')).toBeTruthy();
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('opens a linked support draft for a technical tag without submitting a ticket automatically', async () => {
    const onSupport = vi.fn();
    await renderCard(onSupport);
    expect(await screen.findByText('Rate this call')).toBeTruthy();
    void fireEvent.press(
      screen.getByTestId('live-feedback-tag-technical-issue'),
    );
    void fireEvent.press(screen.getByTestId('live-feedback-support'));
    expect(onSupport).toHaveBeenCalledWith('technical-issue');
    expect(api.submit).not.toHaveBeenCalled();
  });
});
