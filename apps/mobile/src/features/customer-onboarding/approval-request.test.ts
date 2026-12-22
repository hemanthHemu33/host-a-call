import { describe, expect, it } from 'vitest';
import { beginApprovalRequest } from './approval-request';

describe('host approval polling', () => {
  it('prevents overlapping requests and rejects a stale response', () => {
    const state = { generation: 0, inFlight: false };
    const first = beginApprovalRequest(state);
    expect(first).not.toBeNull();
    expect(beginApprovalRequest(state)).toBeNull();
    state.generation += 1;
    expect(first?.isCurrent()).toBe(false);
    first?.finish();
    expect(beginApprovalRequest(state)?.isCurrent()).toBe(true);
  });
});
