export const releaseHostVoiceRecorder = async (
  recordingRef: { current: boolean },
  stop: () => Promise<unknown>,
  restoreAudioMode: () => Promise<unknown>,
) => {
  const wasRecording = recordingRef.current;
  recordingRef.current = false;
  try {
    if (wasRecording) await stop();
  } catch {
    // The native recorder may already have been released by the route change.
  } finally {
    await restoreAudioMode().catch(() => undefined);
  }
};
