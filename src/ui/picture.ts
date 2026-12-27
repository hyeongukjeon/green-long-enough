/**
 * The crossing, drawn to scale. One white bar per metre, so the picture is also
 * the ruler. A person walks it at the chosen speed and stops where the light
 * turns red; the road still ahead of them is hatched and labelled.
 *
 * The street is made of rendered pieces (see street.ts and art/). The bars are cut
 * out of a fully painted road, so any length keeps exactly one bar per metre.
 */
import { assess } from '../core/calc';
import type { Strings } from '../i18n';
import { calm, svg } from './dom';
import { BAND, frameAt, LEAN, PIECES, playSeconds, preload, SIGNAL_UP, WALK, type Piece } from './street';

export type Light = 'red' | 'green' | 'flash';

export interface Scene {
  lengthM: number;
  speed: number;
  delayS: number;
  /** Null while the light is still being timed. */
  greenS: number | null;
}

/** Where the person waits, back from the kerb edge, in units. */
const WAIT = 0.17;

export class Picture {
  readonly el: SVGSVGElement;
  private scene: Scene = { lengthM: 20, speed: 0.77, delayS: 0, greenS: null };
  private t: Strings;
  private w = 0;
  private height = 0;
  private frame = 0;
  private now = { t: 0, light: 'red' as Light, ended: false, text: '' };
  private parts: Parts | null = null;
  private readonly watcher: ResizeObserver;
  private readonly images = new Map<string, SVGImageElement>();
  private readonly walker = makeWalker();
  private readonly signal = makeSignal();

  constructor(
    t: Strings,
    private readonly compact = false,
  ) {
    this.t = t;
    preload();
    this.el = svg('svg', { class: compact ? 'picture picture-compact' : 'picture', role: 'img' });
    this.watcher = new ResizeObserver(() => this.measure());
    this.watcher.observe(this.el);
  }

  setStrings(t: Strings): void {
    this.t = t;
  }

  set(scene: Scene): void {
    this.scene = scene;
    this.draw();
  }

  /** Shows one instant. `text` is the clock beside the signal. */
  show(t: number, light: Light, text = '', ended = false): void {
    this.now = { t, light, ended, text };
    this.paint();
  }

  /** Shows the end state at once: red light, person wherever they got to. */
  finish(): void {
    this.stop();
    const g = this.scene.greenS ?? 0;
    this.show(g, 'red', this.t.sec(g), true);
  }

  play(onEnd?: () => void): void {
    this.stop();
    const g = this.scene.greenS;
    if (g === null || calm()) {
      this.finish();
      onEnd?.();
      return;
    }
    const p = this.parts;
    const walked = p ? (assess({ ...this.scene, greenS: g }).reachedM * p.perM) / p.unit : 0;
    const rate = Math.max(1, g / playSeconds(walked));
    const began = performance.now();
    const step = () => {
      const t = ((performance.now() - began) / 1000) * rate;
      if (t >= g) {
        this.finish();
        onEnd?.();
        return;
      }
      this.show(t, 'green', this.t.sec(t));
      this.frame = requestAnimationFrame(step);
    };
    step();
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
  }

  destroy(): void {
    this.stop();
    this.watcher.disconnect();
  }

  private measure(): void {
    const box = this.el.getBoundingClientRect();
    if (box.width === this.w && box.height === this.height) return;
    this.w = box.width;
    this.height = box.height;
    this.draw();
  }

  /** The same image element each time, so a redraw does not blink while it loads again. */
  private image(key: string, piece: Piece, unit: number, x: number, y: number): SVGImageElement {
    let el = this.images.get(key);
    if (!el) {
      el = svg('image', { href: piece.href, preserveAspectRatio: 'none' });
      this.images.set(key, el);
    }
    place(el, piece, unit, x, y);
    return el;
  }

  private draw(): void {
    const { w, height: hgt, scene, compact } = this;
    if (w < 40 || hgt < 40) return;
    const unit = compact ? hgt * 0.51 : hgt / 3;
    const feet = hgt * (compact ? 0.42 : 0.72);
    // Wide enough for the kerb, one row of blocks and the signal; never wider than the sidewalk picture.
    const side = Math.min(150, unit * 2.4, Math.max(compact ? 26 : unit * 0.64, w * (compact ? 0.07 : 0.12)));
    const top = feet - BAND.top * unit;
    const bottom = feet - BAND.bottom * unit;
    // Leaning everything about the feet line keeps the scale true where the person walks.
    const left = side;
    const right = w - side;
    const perM = (right - left) / scene.lengthM;
    const lean = `matrix(1 0 ${-LEAN} 1 ${LEAN * feet} 0)`;
    const id = compact ? 'c' : 'p';

    const barEvery = perM < 6 ? 2 : 1;
    const bars = () => {
      const all: SVGRectElement[] = [];
      for (let m = 0; m < scene.lengthM; m += barEvery) {
        const x = left + (m + 0.22 * barEvery) * perM;
        const width = Math.min(0.56 * barEvery * perM, right - x);
        if (width > 0.5) all.push(svg('rect', { x, y: top, width, height: bottom - top, transform: lean }));
      }
      return all;
    };

    const doneClip = svg('rect', { x: left, y: 0, width: right - left, height: hgt, transform: lean });
    const leftClip = svg('rect', { x: right, y: top, width: 0, height: bottom - top, transform: lean });

    const surface = (piece: Piece, name: string) => {
      const tiles: SVGImageElement[] = [];
      // Half a pixel of overlap hides the joins at odd sizes.
      for (let i = 0, x = 0; x < w; i++, x += piece.w * unit - 0.5) tiles.push(this.image(`${name}${i}`, piece, unit, x, feet));
      return tiles;
    };

    const tickEvery = [1, 2, 5, 10, 20].find((n) => n * perM >= 56) ?? 40;
    const ticks = svg('g', { class: 'ticks' });
    const tickY = bottom + (compact ? 24 : 26);
    const lengthText = `${scene.lengthM.toFixed(1)} m`;
    const tickX = (m: number) => left + m * perM - LEAN * (tickY - feet);
    ticks.append(svg('text', { x: tickX(0) + 8, y: tickY }, '0'));
    // Stop early enough to leave room for the full length at the far kerb.
    for (let m = tickEvery; tickX(m) < tickX(scene.lengthM) - 92; m += tickEvery) {
      ticks.append(svg('text', { x: tickX(m), y: tickY, 'text-anchor': 'middle' }, String(m)));
    }
    ticks.append(svg('text', { class: 'total', x: tickX(scene.lengthM) - 8, y: tickY, 'text-anchor': 'end' }, lengthText));

    const signalX = Math.min(w - 0.23 * unit, right + Math.max(0.46 * unit, side * 0.62));
    if (!compact) this.signal.place(unit, signalX, feet - SIGNAL_UP * unit);
    const clockY = hgt * 0.17;
    const clockX = Math.min(signalX - 0.24 * unit - 12, right + LEAN * (feet - clockY) - 14);
    const clock = compact ? null : svg('text', { class: 'clock', x: clockX, y: clockY, 'text-anchor': 'end' });
    const gapLine = svg('path', { class: 'gap-line' });
    const gapText = svg('text', { class: 'gap-text', 'text-anchor': 'middle' });

    this.el.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
    this.el.replaceChildren(
      svg(
        'defs',
        {},
        svg('clipPath', { id: `${id}-bars` }, ...bars()),
        svg('clipPath', { id: `${id}-done` }, doneClip),
        svg('clipPath', { id: `${id}-left` }, leftClip),
        svg(
          'pattern',
          { id: `${id}-hatch`, width: 14, height: 14, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
          svg('rect', { width: 7, height: 14, class: 'hatch-line' }),
        ),
      ),
      svg('rect', { class: 'road', width: w, height: hgt }),
      ...surface(PIECES.road, 'road'),
      svg(
        'g',
        { 'clip-path': `url(#${id}-done)` },
        svg('g', { class: 'bar-edges', transform: 'translate(1 1.5)' }, ...bars()),
        svg('g', { 'clip-path': `url(#${id}-bars)` }, svg('rect', { class: 'bars', width: w, height: hgt }), ...surface(PIECES.paint, 'done')),
      ),
      svg(
        'g',
        { class: 'missing', 'clip-path': `url(#${id}-left)` },
        ...surface(PIECES.paint, 'left'),
        svg('rect', { class: 'hatch', width: w, height: hgt, fill: `url(#${id}-hatch)` }),
      ),
      this.image('sidewalk-left', PIECES.left, unit, left, feet),
      this.image('sidewalk-right', PIECES.right, unit, right, feet),
      ticks,
      ...(compact ? [] : [this.signal.el]),
      ...(clock ? [clock] : []),
      gapLine,
      gapText,
      ...(compact ? [] : [this.walker.el]),
    );
    this.parts = { left, right, perM, unit, feet, doneClip, leftClip, clock, gapLine, gapText, gapY: hgt * 0.36 };
    this.label();
    this.paint();
  }

  private label(): void {
    const { scene, t } = this;
    if (this.compact || scene.greenS === null) {
      this.el.setAttribute('aria-label', `${scene.lengthM.toFixed(1)} m`);
      return;
    }
    const r = assess({ ...scene, greenS: scene.greenS });
    this.el.setAttribute('aria-label', t.result.pictureLabel(r.lengthM, r.reachedM, r.remainingM));
  }

  private paint(): void {
    const p = this.parts;
    if (!p) return;
    const { t, light, ended, text } = this.now;
    const { scene } = this;
    let metres = Math.min(scene.lengthM, Math.max(0, t - scene.delayS) * scene.speed);
    let remaining = 0;
    if (ended && scene.greenS !== null) {
      // Use the rounded result, so the picture and the printed numbers agree.
      const r = assess({ ...scene, greenS: scene.greenS });
      metres = r.reachedM;
      remaining = r.remainingM;
    }
    const x = p.left + metres * p.perM;
    if (!this.compact) {
      // Before setting off and after arriving, the person stands on the sidewalk, not in the
      // road. They ease between that spot and the true one over the first and last half unit.
      const near = (px: number) => Math.max(0, 1 - px / (p.unit * 0.5)) * WAIT * p.unit;
      const short = ended && remaining > 0;
      const offset = short && metres > 0 ? 0 : near(p.right - x) - near(x - p.left);
      this.walker.pose(p.unit, x + offset, p.feet, (x + offset - p.left) / p.unit, !ended && metres > 0 && metres < scene.lengthM);
      this.signal.set(light);
    }
    if (p.clock) p.clock.textContent = text;

    const short = remaining > 0;
    p.doneClip.setAttribute('width', String(short ? Math.max(0, x - p.left) : p.right - p.left));
    p.leftClip.setAttribute('x', String(x));
    p.leftClip.setAttribute('width', String(short ? p.right - x : 0));
    if (short && !this.compact) {
      const from = x + p.unit * 0.26;
      const to = p.right + LEAN * (p.feet - p.gapY) * 0.4;
      p.gapLine.setAttribute('d', to - from > 12 ? `M${from} ${p.gapY + 9}v-9H${to}v9` : '');
      p.gapText.textContent = this.t.result.toGo(remaining);
      const half = p.gapText.getComputedTextLength() / 2;
      // Beside the person when the gap is too narrow to hold the words.
      const fits = to - from > half * 2;
      const beside = x - p.unit * 0.3 - half;
      p.gapText.setAttribute('x', String(fits || beside < half ? Math.min(this.w - half - 8, (from + to) / 2) : beside));
      p.gapText.setAttribute('y', String(fits ? p.gapY - 10 : p.gapY + 8));
    } else {
      p.gapLine.setAttribute('d', '');
      p.gapText.textContent = '';
    }
  }
}

interface Parts {
  left: number;
  right: number;
  perM: number;
  unit: number;
  feet: number;
  doneClip: SVGRectElement;
  leftClip: SVGRectElement;
  clock: SVGTextElement | null;
  gapLine: SVGPathElement;
  gapText: SVGTextElement;
  gapY: number;
}

function place(el: SVGElement, piece: Piece, unit: number, x: number, y: number): void {
  el.setAttribute('x', (x + piece.x * unit).toFixed(2));
  el.setAttribute('y', (y - piece.top * unit).toFixed(2));
  el.setAttribute('width', (piece.w * unit).toFixed(2));
  el.setAttribute('height', (piece.h * unit).toFixed(2));
}

/** The person, shown one frame at a time through a window onto the sheet of frames. */
function makeWalker() {
  const piece = PIECES.walker;
  const sheet = svg('image', { href: piece.href, width: WALK.cols, height: WALK.rows, preserveAspectRatio: 'none' });
  const el = svg('svg', { class: 'walker', preserveAspectRatio: 'none' }, sheet);
  let shown = -1;
  return {
    el,
    /** `along` is the distance walked in units; it picks the frame. */
    pose(unit: number, x: number, y: number, along: number, walking: boolean) {
      place(el, piece, unit, x, y);
      const frame = walking ? frameAt(along) : WALK.frames;
      if (frame === shown) return;
      shown = frame;
      el.setAttribute('viewBox', `${frame % WALK.cols} ${Math.floor(frame / WALK.cols)} 1 1`);
    },
  };
}

function makeSignal() {
  const lamps: [Piece, SVGImageElement][] = [
    [PIECES.signalOff, svg('image', { class: 'lamp-off', href: PIECES.signalOff.href })],
    [PIECES.signalRed, svg('image', { class: 'lamp-red', href: PIECES.signalRed.href })],
    [PIECES.signalGreen, svg('image', { class: 'lamp-green', href: PIECES.signalGreen.href })],
  ];
  const el = svg('g', { class: 'signal' }, ...lamps.map(([, image]) => image));
  return {
    el,
    place(unit: number, x: number, y: number) {
      for (const [piece, image] of lamps) place(image, piece, unit, x, y);
    },
    set(light: Light) {
      el.setAttribute('data-light', light);
    },
  };
}
