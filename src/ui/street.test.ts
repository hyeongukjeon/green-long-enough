import { describe, expect, it } from 'vitest';
import { frameAt, playSeconds, WALK } from './street';

describe('frameAt', () => {
  it('goes through every frame once per cycle and starts over', () => {
    const seen = Array.from({ length: WALK.frames }, (_, i) => frameAt(((i + 0.5) / WALK.frames) * WALK.cycle));
    expect(seen).toEqual(Array.from({ length: WALK.frames }, (_, i) => i));
    expect(frameAt(WALK.cycle * 3.001)).toBe(0);
  });

  it('never points at the standing frame or past the sheet', () => {
    for (let u = -1; u < 30; u += 0.0137) {
      expect(frameAt(u)).toBeGreaterThanOrEqual(0);
      expect(frameAt(u)).toBeLessThan(WALK.frames);
    }
    expect(WALK.frames).toBeLessThan(WALK.cols * WALK.rows);
  });
});

describe('playSeconds', () => {
  it('stays between four and eight seconds', () => {
    expect(playSeconds(0)).toBe(4);
    expect(playSeconds(100)).toBe(8);
    expect(playSeconds(7)).toBeCloseTo(7 / WALK.cycle / 1.6);
  });
});
