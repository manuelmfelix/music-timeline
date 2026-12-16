import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { REVEAL_HOLD_MS } from '../src/constants.ts';
import { Hold } from '../src/hold.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('triggers once, only after the full hold', () => {
  const done = vi.fn();
  const hold = new Hold(REVEAL_HOLD_MS, done);
  hold.start();
  vi.advanceTimersByTime(REVEAL_HOLD_MS - 1);
  expect(done).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  hold.cancel();
  vi.advanceTimersByTime(REVEAL_HOLD_MS * 2);
  expect(done).toHaveBeenCalledTimes(1);
});

it('does nothing when let go early, and short presses do not add up', () => {
  const done = vi.fn();
  const changes: boolean[] = [];
  const hold = new Hold(REVEAL_HOLD_MS, done, (h) => changes.push(h));
  for (let i = 0; i < 3; i++) {
    hold.start();
    vi.advanceTimersByTime(REVEAL_HOLD_MS - 100);
    hold.cancel();
  }
  vi.advanceTimersByTime(REVEAL_HOLD_MS);
  expect(done).not.toHaveBeenCalled();
  expect(changes).toEqual([true, false, true, false, true, false]);
});

it('ignores a second finger or a repeating key', () => {
  const done = vi.fn();
  const hold = new Hold(REVEAL_HOLD_MS, done);
  hold.start();
  vi.advanceTimersByTime(1000);
  hold.start();
  vi.advanceTimersByTime(REVEAL_HOLD_MS - 1000);
  expect(done).toHaveBeenCalledTimes(1);
});
