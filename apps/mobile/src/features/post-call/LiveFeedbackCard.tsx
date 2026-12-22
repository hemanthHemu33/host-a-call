import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { Star } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/ui/controls';
import { TextArea } from '@/components/ui/fields';
import { Card, ErrorState } from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import { useHaptics } from '@/motion/MotionProvider';
import { callerConnectionsKey } from '@/features/connections/connections.hooks';
import {
  useProfileFormSession,
  useProfileMutationScope,
  type ProfileMutationTask,
} from '@/features/auth/profile-mutation-scope';
import {
  assertProfileOwner,
  type ProfileSessionOwner,
} from '@/features/auth/profile-request';

import {
  getLiveFeedback,
  submitLiveFeedback,
  type LiveFeedbackInput,
  type LiveFeedbackStatus,
} from './live-feedback.api';
import {
  postCallRatingTagSchema,
  resolvePostCallRatingTagLabel,
  type PostCallRatingTag,
} from './post-call.models';

const choices = [
  { value: 'YES', label: 'Yes' },
  { value: 'MAYBE', label: 'Maybe' },
  { value: 'NO', label: 'No' },
] as const;
const ratingTags = postCallRatingTagSchema.options;

type SupportIssue = 'call-dropped' | 'technical-issue' | null;
type FeedbackProps = {
  sessionId: string;
  onSupport?: (issue: SupportIssue) => void;
};

export function LiveFeedbackCard(props: FeedbackProps) {
  const owner = useProfileFormSession();
  if (owner.userId === null || owner.role !== 'customer') return null;
  return (
    <CallerFeedbackSession
      key={`${owner.userId}:${String(owner.version)}:${props.sessionId}`}
      {...props}
      owner={{ userId: owner.userId, role: 'customer', version: owner.version }}
    />
  );
}

function CallerFeedbackSession({
  sessionId,
  onSupport,
  owner,
}: FeedbackProps & { owner: ProfileSessionOwner }) {
  const queryClient = useQueryClient();
  const haptics = useHaptics();
  const submission = useProfileMutationScope(
    owner.userId,
    'customer',
    owner.version,
  );
  const [rating, setRating] = useState(0);
  const [talkAgain, setTalkAgain] = useState<
    LiveFeedbackInput['talkAgain'] | null
  >(null);
  const [listenedWell, setListenedWell] = useState(false);
  const [profileMatched, setProfileMatched] = useState(false);
  const [feltComfortable, setFeltComfortable] = useState(false);
  const [tags, setTags] = useState<PostCallRatingTag[]>([]);
  const [comment, setComment] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const queryKey = ['post-call-feedback', owner.userId, sessionId] as const;
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      assertProfileOwner(owner);
      const feedback = await getLiveFeedback(sessionId, signal);
      assertProfileOwner(owner);
      return feedback;
    },
    retry: 1,
  });
  const refetch = query.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  const mutation = useMutation({
    mutationFn: async ({
      input,
      task,
    }: {
      input: LiveFeedbackInput;
      task: ProfileMutationTask;
    }) => {
      task.assertCurrent();
      const result = await submitLiveFeedback(sessionId, input, task.signal);
      task.assertCurrent();
      return result;
    },
    onSuccess: ({ feedback }, { task }) => {
      if (!task.isCurrent()) return;
      queryClient.setQueryData<LiveFeedbackStatus>(queryKey, {
        eligible: true,
        feedback,
      });
      void queryClient.invalidateQueries({ queryKey: ['discovery', 'home'] });
      void queryClient.invalidateQueries({ queryKey: callerConnectionsKey });
      haptics.success();
    },
    onError: (_cause, { task }) => {
      if (!task.isCurrent()) return;
      haptics.reject();
      void queryClient.invalidateQueries({ queryKey });
    },
    onSettled: (_data, _error, { task }) => {
      task.finish();
    },
  });

  const supportAction = (selectedTags: readonly PostCallRatingTag[]) =>
    onSupport ? (
      <Button
        title="Call quality or technical issue? Contact support"
        variant="secondary"
        testID="live-feedback-support"
        onPress={() => {
          haptics.selection();
          onSupport(
            selectedTags.includes('call-dropped')
              ? 'call-dropped'
              : selectedTags.includes('technical-issue')
                ? 'technical-issue'
                : null,
          );
        }}
      />
    ) : null;

  if (query.isPending)
    return <ActivityIndicator color={ui.color.brand.primary} />;
  if (query.isError) {
    return (
      <View>
        <ErrorState
          title="Could not load feedback"
          message="Try again to see your call feedback."
          onRetry={() => void query.refetch()}
        />
        {supportAction([])}
      </View>
    );
  }
  if (!query.data.eligible) return supportAction([]);
  if (query.data.feedback !== null) {
    const saved = query.data.feedback;
    const positives = [
      saved.listenedWell ? 'Listened well' : null,
      saved.profileMatched ? 'Profile matched' : null,
      saved.feltComfortable ? 'Felt comfortable' : null,
    ].filter((value): value is string => value !== null);
    return (
      <Card style={styles.card}>
        <Text style={styles.title}>Your feedback</Text>
        <Text style={styles.body}>
          {'★'.repeat(saved.rating)} · Talk again:{' '}
          {choices.find((choice) => choice.value === saved.talkAgain)?.label}
        </Text>
        {positives.length > 0 ? (
          <Text style={styles.body}>Also selected: {positives.join(', ')}</Text>
        ) : null}
        {saved.tags.length > 0 ? (
          <Text style={styles.body}>
            Tags: {saved.tags.map(resolvePostCallRatingTagLabel).join(', ')}
          </Text>
        ) : null}
        {saved.comment ? (
          <Text style={styles.body}>{saved.comment}</Text>
        ) : null}
        {supportAction(saved.tags)}
      </Card>
    );
  }

  const submit = () => {
    const task = submission.begin();
    if (task === null) return;
    if (rating === 0 || talkAgain === null) {
      task.finish();
      setValidationError(
        rating === 0 && talkAgain === null
          ? 'Choose a star rating and whether you would talk again.'
          : rating === 0
            ? 'Choose a star rating.'
            : 'Choose whether you would talk to this host again.',
      );
      haptics.reject();
      return;
    }
    setValidationError(null);
    mutation.mutate({
      task,
      input: {
        rating,
        talkAgain,
        listenedWell,
        profileMatched,
        feltComfortable,
        tags,
        comment: comment.trim(),
      },
    });
  };
  return (
    <Card style={styles.card}>
      <Text style={styles.title}>Rate this call</Text>
      <Text style={styles.body}>How was your conversation?</Text>
      <View style={styles.row}>
        {Array.from({ length: 5 }, (_, index) => index + 1).map((stars) => (
          <Pressable
            key={stars}
            accessibilityLabel={`Rate ${String(stars)} star${stars === 1 ? '' : 's'}`}
            accessibilityRole="button"
            accessibilityState={{
              selected: rating === stars,
              disabled: mutation.isPending,
            }}
            disabled={mutation.isPending}
            onPress={() => {
              setRating(stars);
              setValidationError(null);
              haptics.selection();
            }}
            style={styles.star}
            testID={`live-feedback-star-${String(stars)}`}
          >
            <Star
              size={28}
              color={ui.color.brand.primary}
              fill={stars <= rating ? ui.color.brand.primary : 'transparent'}
            />
          </Pressable>
        ))}
      </View>
      <Text style={styles.body}>What went well?</Text>
      <View style={styles.row}>
        <Button
          compact
          accessibilityLabel={`Listened well, ${listenedWell ? 'selected' : 'not selected'}`}
          title="Listened well"
          variant={listenedWell ? 'tonal' : 'secondary'}
          disabled={mutation.isPending}
          hapticsEnabled={false}
          onPress={() => {
            setListenedWell(!listenedWell);
            haptics.selection();
          }}
        />
        <Button
          compact
          accessibilityLabel={`Profile matched, ${profileMatched ? 'selected' : 'not selected'}`}
          title="Profile matched"
          variant={profileMatched ? 'tonal' : 'secondary'}
          disabled={mutation.isPending}
          hapticsEnabled={false}
          onPress={() => {
            setProfileMatched(!profileMatched);
            haptics.selection();
          }}
        />
      </View>
      <Button
        compact
        accessibilityLabel={`Felt comfortable, ${feltComfortable ? 'selected' : 'not selected'}`}
        title="Felt comfortable"
        variant={feltComfortable ? 'tonal' : 'secondary'}
        disabled={mutation.isPending}
        hapticsEnabled={false}
        onPress={() => {
          setFeltComfortable(!feltComfortable);
          haptics.selection();
        }}
      />
      <Text style={styles.body}>Would you talk to this host again?</Text>
      <View style={styles.row}>
        {choices.map((choice) => (
          <Button
            key={choice.value}
            compact
            accessibilityLabel={`${choice.label}, ${talkAgain === choice.value ? 'selected' : 'not selected'}`}
            title={choice.label}
            variant={talkAgain === choice.value ? 'tonal' : 'secondary'}
            disabled={mutation.isPending}
            hapticsEnabled={false}
            onPress={() => {
              setTalkAgain(choice.value);
              setValidationError(null);
              haptics.selection();
            }}
          />
        ))}
      </View>
      <Text style={styles.body}>Anything else to share? (optional)</Text>
      <View style={styles.row}>
        {ratingTags.map((tag) => {
          const selected = tags.includes(tag);
          return (
            <Button
              key={tag}
              compact
              accessibilityLabel={`${resolvePostCallRatingTagLabel(tag)}, ${selected ? 'selected' : 'not selected'}`}
              title={resolvePostCallRatingTagLabel(tag)}
              variant={selected ? 'tonal' : 'secondary'}
              disabled={mutation.isPending}
              hapticsEnabled={false}
              testID={`live-feedback-tag-${tag}`}
              onPress={() => {
                setTags((current) =>
                  current.includes(tag)
                    ? current.filter((item) => item !== tag)
                    : [...current, tag],
                );
                haptics.selection();
              }}
            />
          );
        })}
      </View>
      <TextArea
        label="Comment"
        helperText={`${String(comment.length)}/500 characters · Optional`}
        maxLength={500}
        editable={!mutation.isPending}
        onChangeText={setComment}
        placeholder="Add details about your call."
        testID="live-feedback-comment"
        value={comment}
      />
      {validationError !== null ? (
        <Text style={styles.error}>{validationError}</Text>
      ) : null}
      {mutation.isError ? (
        <Text style={styles.error}>Feedback was not saved. Please retry.</Text>
      ) : null}
      <Button
        title="Submit feedback"
        loading={mutation.isPending}
        onPress={submit}
        testID="live-feedback-submit"
      />
      {supportAction(tags)}
    </Card>
  );
}

const styles = StyleSheet.create({
  body: {
    color: ui.color.text.secondary,
    fontSize: 15,
    marginBottom: 12,
    marginTop: 10,
  },
  card: { marginBottom: 18, padding: 20 },
  error: { color: ui.color.status.error, fontSize: 14, marginBottom: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  star: { padding: 4 },
  title: { color: ui.color.text.primary, fontSize: 20, fontWeight: '700' },
});
