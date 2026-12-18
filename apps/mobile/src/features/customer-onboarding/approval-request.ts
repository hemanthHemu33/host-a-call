export type ApprovalRequestState = { generation: number; inFlight: boolean };

export const beginApprovalRequest = (state: ApprovalRequestState) => {
  if (state.inFlight) return null;
  state.inFlight = true;
  const generation = state.generation;
  return {
    isCurrent: () => state.generation === generation,
    finish: () => {
      state.inFlight = false;
    },
  };
};
