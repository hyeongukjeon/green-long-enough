import type { App, Screen } from '../app';
import { middleOf, resultOf, type Draft } from '../core/draft';
import type { CrossingResult } from '../core/calc';
import { h } from '../ui/dom';

export function list(app: App): Screen {
  const t = app.t.list;
  let closeMap: (() => void) | null = null;
  let closed = false;

  const entries = app.saved.map((d) => ({ d, r: resultOf(d) })).filter((e): e is { d: Draft; r: CrossingResult } => e.r !== null);
  const words = (r: CrossingResult) => (r.verdict === 'short' ? t.short(r.gapS) : r.verdict === 'exact' ? t.exact : t.enough(-r.gapS));
  const placed = entries.filter((e) => e.d.ends !== null);
  const holder = h('div', { class: 'map map-small' }, h('p', { class: 'map-wait' }, app.t.loadingMap));

  const row = ({ d, r }: { d: Draft; r: CrossingResult }) => {
    let sure = false;
    const remove = h(
      'button',
      {
        type: 'button',
        class: 'plain',
        onclick: () => {
          if (!sure) {
            sure = true;
            remove.textContent = t.removeSure;
            return;
          }
          app.forget(d.id);
          app.go('list');
        },
        onblur: () => {
          sure = false;
          remove.textContent = t.remove;
        },
      },
      t.remove,
    );
    const label = d.origin === 'sample' ? t.sample : d.origin === 'practice' ? t.practice : null;
    return h(
      'li',
      {},
      h('span', { class: `chip chip-${r.verdict}` }, words(r)),
      h(
        'div',
        { class: 'row-text' },
        h('b', {}, d.place || t.noPlace),
        h('span', {}, `${r.lengthM.toFixed(1)} m, ${app.t.sec(r.greenS)}, ${t.at(r.speed)}`),
        label && h('span', { class: 'note' }, label),
      ),
      h('div', { class: 'row-actions' }, h('button', { type: 'button', onclick: () => app.open(d) }, t.open), remove),
    );
  };

  return {
    node: h(
      'div',
      { class: 'list' },
      h('h1', {}, t.title),
      h('p', { class: 'lead' }, entries.length === 0 ? t.empty : t.lead),
      placed.length > 0 && holder,
      entries.length > 0 && h('ul', { class: 'rows' }, ...entries.map(row)),
      h('button', { type: 'button', class: 'main', onclick: app.startNew }, t.add),
    ),
    ready() {
      if (placed.length === 0) return;
      import('../ui/map')
        .then(({ flagMap }) => {
          if (closed) return;
          holder.replaceChildren();
          closeMap = flagMap(
            holder,
            placed.map(({ d, r }) => ({ at: middleOf(d.ends!), text: words(r), verdict: r.verdict, open: () => app.open(d) })),
            t.mapLabel,
          );
        })
        .catch(() => holder.remove());
    },
    leave() {
      closed = true;
      closeMap?.();
    },
  };
}
