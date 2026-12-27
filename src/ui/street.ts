/**
 * Where each rendered piece of the street goes. The pieces come from art/, all
 * seen by the same camera. Sizes are in units: one unit is a third of the
 * picture's height. Each box is measured from the piece's own zero point, which
 * is the kerb edge for sidewalks and the feet for the walker, with y going up.
 */
import left from '../assets/street/left.webp';
import paint from '../assets/street/paint.webp';
import right from '../assets/street/right.webp';
import road from '../assets/street/road.webp';
import signalGreen from '../assets/street/signal-green.webp';
import signalOff from '../assets/street/signal-off.webp';
import signalRed from '../assets/street/signal-red.webp';
import walker from '../assets/street/walker.webp';

export interface Piece {
  href: string;
  x: number;
  /** Top edge, above the zero point. */
  top: number;
  w: number;
  h: number;
}

const piece = (href: string, x0: number, x1: number, bottom: number, top: number): Piece => ({ href, x: x0, top, w: x1 - x0, h: top - bottom });

export const PIECES = {
  /** Road surfaces repeat every 4 units. */
  road: piece(road, 0, 4, -1.2, 2.2),
  paint: piece(paint, 0, 4, -1.2, 2.2),
  left: piece(left, -2.6, 0.95, -1.2, 2.2),
  right: piece(right, -0.5, 2.6, -1.2, 2.2),
  signalOff: piece(signalOff, -0.42, 0.98, -0.12, 1.48),
  signalRed: piece(signalRed, -0.42, 0.98, -0.12, 1.48),
  signalGreen: piece(signalGreen, -0.42, 0.98, -0.12, 1.48),
  /** One frame of the walk. */
  walker: piece(walker, -0.62, 1.13, -0.28, 1.67),
};

/** The kerbs, bars and blocks lean this far right for each step up the picture. */
export const LEAN = 0.32;
/** The painted band, above and below the line the feet are on. */
export const BAND = { top: 0.66, bottom: -0.36 };
/** The foot of the signal, above the feet line. */
export const SIGNAL_UP = 0.78;

/** The walk: 32 frames, then one of standing still, six to a row. */
export const WALK = { frames: 32, cols: 6, rows: 6, cycle: 0.46 / 0.62 };

/** Which frame shows the person `units` along, so that feet on the ground stay put. */
export function frameAt(units: number): number {
  const turn = units / WALK.cycle;
  return Math.floor((turn - Math.floor(turn)) * WALK.frames) % WALK.frames;
}

/** How long to play a walk of `units` for: quick, but never so quick that the legs blur. */
export function playSeconds(units: number): number {
  return Math.min(8, Math.max(4, units / WALK.cycle / 1.6));
}

/** Starts fetching the pictures before the first drawing asks for them. */
export function preload(): void {
  for (const { href } of Object.values(PIECES)) new Image().src = href;
}
