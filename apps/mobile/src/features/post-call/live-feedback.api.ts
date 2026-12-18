import { z } from 'zod';

import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';
import { postCallRatingTagSchema } from './post-call.models';

const feedbackSchema = z.object({
  sessionId: z.uuid(),
  rating: z.number().int().min(1).max(5),
  talkAgain: z.enum(['YES', 'MAYBE', 'NO']),
  listenedWell: z.boolean(),
  profileMatched: z.boolean(),
  feltComfortable: z.boolean(),
  tags: postCallRatingTagSchema.array().max(8),
  comment: z.string().max(500),
});

const feedbackStatusSchema = z.object({
  eligible: z.boolean(),
  feedback: feedbackSchema.nullable(),
});

const submissionSchema = z.object({
  success: z.literal(true),
  feedback: feedbackSchema,
});
const feedbackInputSchema = feedbackSchema.omit({ sessionId: true });

export type LiveFeedbackInput = Pick<
  z.infer<typeof feedbackSchema>,
  | 'rating'
  | 'talkAgain'
  | 'listenedWell'
  | 'profileMatched'
  | 'feltComfortable'
  | 'tags'
  | 'comment'
>;
export type LiveFeedbackStatus = z.infer<typeof feedbackStatusSchema>;

export const getLiveFeedback = async (
  sessionId: string,
  signal?: AbortSignal,
) => {
  z.uuid().parse(sessionId);
  const { result } = await withSamvadTokenRefresh(
    (accessToken) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: `connections/feedback/${encodeURIComponent(sessionId)}`,
        signal,
      }),
    signal,
  );
  const parsed = feedbackStatusSchema.parse(result);
  if (parsed.feedback !== null && parsed.feedback.sessionId !== sessionId)
    throw new Error('The server returned feedback for a different call.');
  return parsed;
};

export const submitLiveFeedback = async (
  sessionId: string,
  input: LiveFeedbackInput,
  signal?: AbortSignal,
) => {
  z.uuid().parse(sessionId);
  const body = { ...feedbackInputSchema.parse(input), sessionId };
  const { result } = await withSamvadTokenRefresh(
    (accessToken) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'POST',
        path: 'connections/feedback',
        body,
        signal,
      }),
    signal,
  );
  const parsed = submissionSchema.parse(result);
  if (parsed.feedback.sessionId !== sessionId)
    throw new Error('The server returned feedback for a different call.');
  return parsed;
};
