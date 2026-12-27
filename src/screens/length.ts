import type { App, Screen } from '../app';
import { LIMITS, round1 } from '../core/calc';
import type { LngLat } from '../core/draft';
import { metresBetween, type Box, type Crosswalk } from '../core/osm';
import { read, write } from '../store';
import { crossingsIn, findPlace, TooWide } from '../ui/crossings';
import { fill, h, numberFrom, uid } from '../ui/dom';
import type { PickerMap, View } from '../ui/map';
import { Picture } from '../ui/picture';

/** Well-mapped places to open on when we know nothing else: 8th Avenue in New York, and Seoul Plaza. */
const FIRST_VIEW: Record<'en' | 'ko', View> = {
  en: { center: [-73.98846, 40.75927], zoom: 17.6 },
  ko: { center: [126.9772, 37.5659], zoom: 17.3 },
};
const SETTLE_MS = 700;

export function length(app: App): Screen {
  const t = app.t.length;
  const { min, max } = LIMITS.lengthM;
  let map: PickerMap | null = null;
  let closed = false;
  let marking: { first: LngLat | null } | null = null;
  let box: Box | null = null;
  let timer = 0;
  let request: AbortController | null = null;

  const holder = h('div', { class: 'map' }, h('p', { class: 'map-wait' }, app.t.loadingMap));
  const status = h('p', { class: 'map-status', role: 'status' });
  /** Sits on top of the map, next to the thing it talks about. */
  const hint = h('p', { class: 'hint', role: 'status' });
  const readout = h('p', { class: 'readout', 'aria-live': 'polite' });
  const accuracy = h('p', { class: 'small' }, t.accuracy);
  const ruler = new Picture(app.t, true);
  const rulerBox = h('div', { class: 'ruler' }, ruler.el);
  const typedId = uid('length');
  const typedError = h('p', { class: 'error', id: `${typedId}-error`, hidden: true });
  const typed = h('input', {
    id: typedId,
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    value: app.draft.lengthFrom === 'typed' && app.draft.lengthM !== null ? app.draft.lengthM : '',
    'aria-describedby': `${typedId}-hint ${typedId}-error`,
    oninput: () => useTyped(),
  });
  const next = h('button', { type: 'button', class: 'main', onclick: () => app.go('time') }, t.next);
  /** On a phone this sits at the bottom of the screen, so the length is visible while dragging. */
  const confirm = h('div', { class: 'confirm' }, readout, next);
  const mark = h(
    'button',
    {
      type: 'button',
      onclick: () => {
        setMarking(marking ? null : { first: null });
        if (marking) holder.scrollIntoView({ block: 'center' });
      },
    },
    t.mark,
  );

  const search = h('input', { id: uid('find'), type: 'search', autocomplete: 'off', enterkeyhint: 'search' });
  const form = h(
    'form',
    {
      class: 'find',
      role: 'search',
      onsubmit: async (e: Event) => {
        e.preventDefault();
        const text = search.value.trim();
        if (!text) return;
        try {
          const place = await findPlace(text, app.lang);
          if (place) map?.goTo([place.lng, place.lat]);
          else status.textContent = t.findNothing;
        } catch {
          status.textContent = t.findFailed;
        }
      },
    },
    h('label', { for: search.id }, t.find),
    h('div', { class: 'find-row' }, search, h('button', { type: 'submit' }, t.findButton)),
  );
  const here = h(
    'button',
    {
      type: 'button',
      onclick: () => {
        if (!navigator.geolocation) {
          status.textContent = t.hereFailed;
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (p) => map?.goTo([p.coords.longitude, p.coords.latitude], 18.5),
          () => (status.textContent = t.hereFailed),
          { enableHighAccuracy: true, timeout: 10_000 },
        );
      },
    },
    t.here,
  );

  function setLength(metres: number, from: 'map' | 'typed', ends: [LngLat, LngLat] | null): void {
    const lengthM = round1(Math.min(max, Math.max(min, metres)));
    app.update({ lengthM, lengthFrom: from, ends, ...(app.draft.origin === 'sample' ? { origin: 'measured', runs: [] } : {}) });
    showLength();
  }

  function showLength(): void {
    const { lengthM, lengthFrom } = app.draft;
    next.disabled = lengthM === null;
    rulerBox.hidden = lengthM === null;
    confirm.classList.toggle('has-length', lengthM !== null);
    accuracy.hidden = lengthM === null || lengthFrom !== 'map';
    fill(readout, lengthM === null ? t.none : h('strong', {}, `${lengthM.toFixed(1)} m`));
    if (lengthM !== null) ruler.set({ lengthM, speed: app.draft.speed, delayS: 0, greenS: null });
  }

  function useTyped(): void {
    const value = numberFrom(typed.value);
    const ok = value >= min && value <= max;
    const wrong = typed.value.trim() !== '' && !ok;
    typedError.hidden = !wrong;
    typedError.textContent = wrong ? t.typedError(min, max) : '';
    typed.setAttribute('aria-invalid', String(wrong));
    if (ok) {
      // Keep the place on the map if one was chosen; only the length is overruled.
      setLength(value, 'typed', app.draft.ends);
      hint.textContent = '';
    }
  }

  function pick(c: Crosswalk): void {
    setMarking(null);
    typed.value = '';
    map?.setEnds(c.ends, true);
    setLength(metresBetween(...c.ends), 'map', c.ends);
    hint.textContent = [c.widthFrom === 'typical' ? t.guess : t.adjust, c.signal ? '' : t.unsignalled].filter(Boolean).join(' ');
  }

  function setMarking(to: { first: LngLat | null } | null): void {
    marking = to;
    map?.setMarking(to !== null);
    mark.textContent = to ? t.markCancel : t.mark;
    if (to) {
      map?.setFirst(to.first);
      hint.textContent = to.first ? t.markSecond : t.markFirst;
    } else {
      map?.setEnds(app.draft.ends);
      hint.textContent = '';
    }
  }

  function press(at: LngLat): void {
    if (!marking) return;
    if (!marking.first) {
      setMarking({ first: at });
      return;
    }
    const ends: [LngLat, LngLat] = [marking.first, at];
    typed.value = '';
    setLength(metresBetween(...ends), 'map', ends);
    setMarking(null);
    hint.textContent = t.adjust;
  }

  async function lookUp(): Promise<void> {
    if (!box) return;
    request?.abort();
    const mine = (request = new AbortController());
    status.textContent = t.loading;
    try {
      const found = await crossingsIn(box, mine.signal);
      if (closed || mine.signal.aborted) return;
      map?.setCrosswalks(found);
      const b = box;
      const seen = found.filter((c) => c.ends.some(([x, y]) => x >= b.west && x <= b.east && y >= b.south && y <= b.north)).length;
      status.textContent = seen > 0 ? t.found(seen) : t.foundNone;
    } catch (error) {
      if (closed || mine.signal.aborted) return;
      if (error instanceof TooWide) status.textContent = t.zoomIn;
      else fill(status, t.failed, ' ', h('button', { type: 'button', class: 'plain', onclick: () => void lookUp() }, t.retry));
    }
  }

  const node = h(
    'div',
    { class: 'length' },
    h('h1', {}, t.title),
    h('p', { class: 'lead' }, t.lead),
    h(
      'div',
      { class: 'split split-map' },
      h('div', { class: 'map-side' }, h('div', { class: 'map-wrap' }, holder, hint), status),
      h(
        'div',
        { class: 'panel' },
        confirm,
        rulerBox,
        accuracy,
        h('div', { class: 'stack' }, form, here, mark),
        h(
          'div',
          { class: 'field' },
          h('label', { for: typedId }, t.typed),
          typed,
          h('p', { class: 'small', id: `${typedId}-hint` }, t.typedHint),
          typedError,
        ),
      ),
    ),
  );

  return {
    node,
    ready() {
      showLength();
      const ends = app.draft.ends;
      const view = read<View | null>('view', null) ?? FIRST_VIEW[app.lang];
      import('../ui/map')
        .then(({ PickerMap, CROSSING_ZOOM }) => {
          if (closed) return;
          holder.replaceChildren();
          map = new PickerMap(holder, view, t.mapLabel, [t.endA, t.endB], {
            settled(v, b) {
              write('view', v);
              box = b;
              clearTimeout(timer);
              if (v.zoom < CROSSING_ZOOM) {
                request?.abort();
                map?.setCrosswalks([]);
                status.textContent = t.zoomIn;
                return;
              }
              timer = window.setTimeout(() => void lookUp(), SETTLE_MS);
            },
            picked: pick,
            pressed: press,
            endsMoved(moved) {
              typed.value = '';
              setLength(metresBetween(...moved), 'map', moved);
            },
          });
          if (ends) map.setEnds(ends, true);
        })
        .catch(() => {
          holder.replaceChildren(h('p', { class: 'map-wait' }, t.mapFailed));
          mark.disabled = here.disabled = true;
        });
    },
    leave() {
      closed = true;
      clearTimeout(timer);
      request?.abort();
      ruler.destroy();
      map?.destroy();
    },
  };
}
