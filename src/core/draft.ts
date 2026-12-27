/** One crossing as the user has filled it in so far. */
import { assess, middle, type CrossingResult } from './calc';
import { SPEEDS } from './rules';

export type LngLat = [lng: number, lat: number];
export type SpeedId = (typeof SPEEDS)[number]['id'] | 'own';
/** Where the green time came from. Anything but "measured" is labelled on every screen and in the letter. */
export type Origin = 'measured' | 'sample' | 'practice';

export interface Run {
  s: number;
  /** ISO date and time. */
  at: string;
}

export interface Draft {
  id: string;
  origin: Origin;
  place: string;
  ends: [LngLat, LngLat] | null;
  lengthM: number | null;
  lengthFrom: 'map' | 'typed';
  runs: Run[];
  speedId: SpeedId;
  speed: number;
  delayS: number;
}

export function newDraft(id: string): Draft {
  return {
    id,
    origin: 'measured',
    place: '',
    ends: null,
    lengthM: null,
    lengthFrom: 'map',
    runs: [],
    speedId: 'slow',
    speed: SPEEDS[0].value,
    delayS: 0,
  };
}

/** Made-up numbers. Kept apart from any real place so nobody mistakes them for a finding. */
export function sampleDraft(id: string): Draft {
  return {
    ...newDraft(id),
    origin: 'sample',
    lengthM: 20,
    lengthFrom: 'typed',
    runs: [17.8, 18, 18.3].map((s) => ({ s, at: '' })),
  };
}

export function greenOf(draft: Draft): number | null {
  return middle(draft.runs.map((r) => r.s));
}

export function resultOf(draft: Draft): CrossingResult | null {
  const greenS = greenOf(draft);
  if (draft.lengthM === null || greenS === null) return null;
  return assess({ lengthM: draft.lengthM, greenS, speed: draft.speed, delayS: draft.delayS });
}

export function middleOf(ends: [LngLat, LngLat]): LngLat {
  return [(ends[0][0] + ends[1][0]) / 2, (ends[0][1] + ends[1][1]) / 2];
}
