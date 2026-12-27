import { newDraft, resultOf, sampleDraft, type Draft } from './core/draft';
import type { RuleId } from './core/rules';
import { STRINGS, type Lang, type Strings } from './i18n';
import { home } from './screens/home';
import { length } from './screens/length';
import { letter } from './screens/letter';
import { list } from './screens/list';
import { result } from './screens/result';
import { time } from './screens/time';
import { isDraft, read, write } from './store';
import { fill, h, svg } from './ui/dom';
import { Picture } from './ui/picture';

export type Route = 'home' | 'length' | 'time' | 'result' | 'letter' | 'list';

export interface Screen {
  node: HTMLElement;
  /** Called once the node is on the page. */
  ready?(): void;
  leave?(): void;
}

export interface App {
  readonly t: Strings;
  readonly lang: Lang;
  readonly draft: Draft;
  readonly saved: readonly Draft[];
  readonly picture: Picture;
  /** Remembered while the page is open; the name is never stored. */
  readonly letterOptions: { name: string; rule: RuleId | 'none' };
  update(change: Partial<Draft>): void;
  go(route: Route): void;
  startNew(): void;
  startSample(): void;
  open(draft: Draft): void;
  keep(): boolean;
  forget(id: string): void;
  say(text: string): void;
}

const SCREENS: Record<Route, (app: App) => Screen> = { home, length, time, result, letter, list };
const WITH_PICTURE: readonly Route[] = ['home', 'time', 'result'];
const STEPS = ['length', 'time', 'result', 'letter'] as const;

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function start(root: HTMLElement): void {
  let lang: Lang = read<unknown>('lang', 'en') === 'ko' ? 'ko' : 'en';
  const stored = read<unknown>('draft', null);
  let draft: Draft = isDraft(stored) ? stored : newDraft(newId());
  let saved: Draft[] = read<unknown[]>('saved', []).filter(isDraft);
  let screen: Screen | null = null;
  let shown: Route | null = null;

  const picture = new Picture(STRINGS[lang]);
  const letterOptions: App['letterOptions'] = { name: '', rule: 'none' };

  const live = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });
  const header = h('header', { class: 'top' });
  const band = h('div', { class: 'band' }, picture.el);
  const steps = h('nav', { class: 'steps' });
  const main = h('main', { id: 'main', tabindex: -1 });
  const footer = h('footer', { class: 'foot' });
  root.replaceChildren(header, band, steps, main, footer, live);

  const app: App = {
    get t() {
      return STRINGS[lang];
    },
    get lang() {
      return lang;
    },
    get draft() {
      return draft;
    },
    get saved() {
      return saved;
    },
    picture,
    letterOptions,
    update(change) {
      draft = { ...draft, ...change };
      write('draft', draft);
      drawSteps();
    },
    go(route) {
      const hash = `#/${route === 'home' ? '' : route}`;
      if (location.hash === hash) show(false);
      else location.hash = hash;
    },
    startNew() {
      draft = newDraft(newId());
      write('draft', draft);
      app.go('length');
    },
    startSample() {
      draft = sampleDraft(newId());
      write('draft', draft);
      app.go('result');
    },
    open(next) {
      draft = next;
      write('draft', draft);
      app.go('result');
    },
    keep() {
      saved = [draft, ...saved.filter((d) => d.id !== draft.id)];
      return write('saved', saved);
    },
    forget(id) {
      saved = saved.filter((d) => d.id !== id);
      write('saved', saved);
    },
    say(text) {
      // Clearing first makes screen readers repeat the same sentence when it comes up twice.
      live.textContent = '';
      requestAnimationFrame(() => (live.textContent = text));
    },
  };

  function drawFrame(): void {
    const t = app.t;
    document.documentElement.lang = lang;
    document.title = `${t.appName}: ${t.tagline}`;
    fill(
      header,
      h('a', { class: 'skip', href: '#main', onclick: (e: Event) => (e.preventDefault(), main.focus()) }, t.skip),
      h('a', { class: 'brand', href: '#/' }, logo(), t.appName),
      h(
        'div',
        { class: 'top-links' },
        h('a', { href: '#/list' }, t.mine),
        h(
          'button',
          {
            type: 'button',
            class: 'plain',
            lang: lang === 'en' ? 'ko' : 'en',
            'aria-label': t.switchLangLabel,
            onclick: () => {
              lang = lang === 'en' ? 'ko' : 'en';
              write('lang', lang);
              picture.setStrings(app.t);
              drawFrame();
              show(true);
            },
          },
          t.switchLang,
        ),
      ),
    );
    steps.setAttribute('aria-label', t.steps);
    fill(footer, h('p', {}, t.credits));
  }

  function drawSteps(): void {
    const here = STEPS.indexOf(shown as (typeof STEPS)[number]);
    steps.hidden = here < 0;
    if (here < 0) return;
    const r = resultOf(draft);
    const open = { length: true, time: true, result: r !== null, letter: r?.verdict === 'short' };
    fill(
      steps,
      h(
        'ol',
        {},
        ...STEPS.map((id, i) =>
          h(
            'li',
            { class: i === here ? 'now' : undefined },
            open[id] || i === here
              ? h('a', { href: `#/${id}`, 'aria-current': i === here ? 'step' : undefined }, h('b', {}, String(i + 1)), app.t.step[id])
              : h('span', {}, h('b', {}, String(i + 1)), app.t.step[id]),
          ),
        ),
      ),
    );
  }

  function show(keepPlace: boolean): void {
    const name = location.hash.replace(/^#\/?/, '') || 'home';
    const route: Route = name in SCREENS ? (name as Route) : 'home';
    screen?.leave?.();
    picture.stop();
    shown = route;
    band.hidden = !WITH_PICTURE.includes(route);
    document.body.dataset.route = route;
    screen = SCREENS[route](app);
    fill(main, screen.node);
    drawSteps();
    screen.ready?.();
    if (!keepPlace) {
      scrollTo(0, 0);
      const title = main.querySelector<HTMLElement>('h1');
      title?.setAttribute('tabindex', '-1');
      title?.focus({ preventScroll: true });
    }
  }

  addEventListener('hashchange', () => show(false));
  drawFrame();
  show(true);
}

function logo(): SVGSVGElement {
  return svg(
    'svg',
    { class: 'logo', viewBox: '0 0 34 26', 'aria-hidden': 'true' },
    svg('rect', { class: 'logo-road', width: 34, height: 26, rx: 5 }),
    ...[5, 12, 19].map((x) => svg('rect', { class: 'logo-bar', x, y: 5, width: 4, height: 16 })),
    svg('rect', { class: 'logo-left', x: 26, y: 5, width: 4, height: 16 }),
  );
}
