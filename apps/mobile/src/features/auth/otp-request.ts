export const assertOtpRequestActive = (signal?: AbortSignal) => {
  if (signal?.aborted) {
    const error = new Error('The verification request was cancelled.');
    error.name = 'AbortError';
    throw error;
  }
};
