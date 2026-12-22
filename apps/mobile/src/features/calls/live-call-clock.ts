export const formatLiveCallElapsed = (
  connectedAt: string,
  serverNow: string,
  receivedAt: number,
  now: number,
) => {
  const start = Date.parse(connectedAt);
  const server = Date.parse(serverNow);
  if (![start, server, receivedAt, now].every(Number.isFinite)) return null;
  const seconds = Math.max(
    0,
    Math.floor((server - start + Math.max(0, now - receivedAt)) / 1_000),
  );
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
};
