import { beforeEach, describe, expect, it, vi } from 'vitest';

const { request, refresh } = vi.hoisted(() => ({
  request: vi.fn(),
  refresh: vi.fn(
    async (
      operation: (token: string) => Promise<unknown>,
      signal?: AbortSignal,
    ) => {
      if (signal?.aborted)
        throw Object.assign(new Error('Synthetic cancelled request'), {
          name: 'AbortError',
        });
      return { result: await operation('caller-token') };
    },
  ),
}));
vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: request,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: refresh,
}));

import {
  getLiveFeedback,
  submitLiveFeedback,
  type LiveFeedbackInput,
} from './live-feedback.api';

const sessionId = '9c7e3f01-7b37-41a7-b290-6cbb5d7d4755';
const feedback: LiveFeedbackInput & { sessionId: string } = {
  sessionId,
  rating: 5,
  talkAgain: 'YES' as const,
  listenedWell: true,
  profileMatched: false,
  feltComfortable: true,
  tags: ['helpful'],
  comment: 'Good conversation',
};

describe('post-call feedback API', () => {
  beforeEach(() => {
    request.mockReset();
    refresh.mockClear();
  });

  it.each(['read', 'submit'])(
    'rejects feedback for a different call in a successful %s response',
    async (operation) => {
      const wrongFeedback = {
        ...feedback,
        sessionId: 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74',
      };
      request.mockResolvedValue(
        operation === 'read'
          ? { eligible: true, feedback: wrongFeedback }
          : { success: true, feedback: wrongFeedback },
      );
      await expect(
        operation === 'read'
          ? getLiveFeedback(sessionId)
          : submitLiveFeedback(sessionId, feedback),
      ).rejects.toThrow();
    },
  );

  it('binds the submitted call ID to the argument and strips unsupported runtime fields', async () => {
    request.mockResolvedValue({ success: true, feedback });
    await submitLiveFeedback(sessionId, {
      ...feedback,
      sessionId: 'e80a06c6-b7b0-4e94-ae64-e5eafdfb9f74',
      hostId: '000000000000000000000102',
    } as LiveFeedbackInput);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ body: feedback }),
    );
  });

  it('passes read cancellation through the shared authentication refresh wait', async () => {
    const controller = new AbortController();
    request.mockResolvedValue({ eligible: true, feedback });
    await getLiveFeedback(sessionId, controller.signal);
    expect(refresh).toHaveBeenCalledWith(
      expect.any(Function),
      controller.signal,
    );
  });

  it('passes submission cancellation to authentication and the HTTP request', async () => {
    const controller = new AbortController();
    request.mockResolvedValue({ success: true, feedback });
    await submitLiveFeedback(sessionId, feedback, controller.signal);
    expect(refresh).toHaveBeenCalledWith(
      expect.any(Function),
      controller.signal,
    );
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ signal: controller.signal }),
    );
  });

  it.each(['', 'invalid-call-id'])(
    'rejects malformed call identity %j before making a read or submission',
    async (id) => {
      request.mockResolvedValue({ eligible: true, success: true, feedback });
      await expect(getLiveFeedback(id)).rejects.toThrow();
      await expect(submitLiveFeedback(id, feedback)).rejects.toThrow();
      expect(request).not.toHaveBeenCalled();
    },
  );

  it.each([1.5, 9])(
    'rejects invalid rating %s before submission',
    async (rating) => {
      request.mockResolvedValue({ success: true, feedback });
      await expect(
        submitLiveFeedback(sessionId, { ...feedback, rating }),
      ).rejects.toThrow();
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('loads persisted eligibility and feedback using the caller token', async () => {
    request.mockResolvedValue({ eligible: true, feedback });
    await expect(getLiveFeedback(sessionId)).resolves.toMatchObject({
      feedback,
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'caller-token',
        cache: 'no-store',
        method: 'GET',
        path: `connections/feedback/${sessionId}`,
      }),
    );
  });

  it('submits only server-supported fields and validates the saved response', async () => {
    request.mockResolvedValue({ success: true, feedback });
    await expect(
      submitLiveFeedback(sessionId, feedback),
    ).resolves.toMatchObject({ feedback });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: 'connections/feedback',
        body: feedback,
      }),
    );
  });

  it('rejects an HTTP success with malformed feedback', async () => {
    request.mockResolvedValue({
      eligible: true,
      feedback: { ...feedback, rating: 9 },
    });
    await expect(getLiveFeedback(sessionId)).rejects.toThrow();
  });
});
