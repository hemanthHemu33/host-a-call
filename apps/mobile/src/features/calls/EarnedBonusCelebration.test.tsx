import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { Animated } from 'react-native';
import { beforeEach, expect, it, vi } from 'vitest';
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('@/motion/MotionProvider', () => ({
  useReducedMotionEnabled: () => motion.reduced,
}));
import { EarnedBonusCelebration } from './EarnedBonusCelebration';

beforeEach(() => {
  motion.reduced = false;
  vi.restoreAllMocks();
});
it('highlights the confirmed bonus without adding it to earnings twice', async () => {
  const animate = vi.spyOn(Animated, 'timing');
  await render(<EarnedBonusCelebration bonusPaise={175} />);
  expect(screen.getByText('+₹1.75 bonus')).toBeTruthy();
  expect(screen.getByText('Included in your call earnings')).toBeTruthy();
  expect(animate).toHaveBeenCalledTimes(1);
});
it('retains the amount but suppresses animation for reduced motion', async () => {
  motion.reduced = true;
  const animate = vi.spyOn(Animated, 'timing');
  await render(<EarnedBonusCelebration bonusPaise={175} />);
  expect(screen.getByText('+₹1.75 bonus')).toBeTruthy();
  expect(animate).not.toHaveBeenCalled();
});
it.each([0, -1, NaN])(
  'never celebrates an invalid or zero bonus (%s)',
  async (bonusPaise) => {
    const animate = vi.spyOn(Animated, 'timing');
    await render(<EarnedBonusCelebration bonusPaise={bonusPaise} />);
    expect(() => screen.getByText('You earned a bonus!')).toThrow();
    expect(animate).not.toHaveBeenCalled();
  },
);
