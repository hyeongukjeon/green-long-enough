/** Everything that touches MapLibre. Loaded only when a map is needed. */
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { LngLat } from '../core/draft';
import { moved, type Box, type Crosswalk } from '../core/osm';
import { h } from './dom';

maplibregl.setWorkerUrl(workerUrl);

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
export const CROSSING_ZOOM = 16;

export interface View {
  center: LngLat;
  zoom: number;
}

function open(container: HTMLElement, view: View, label: string): maplibregl.Map {
  const map = new maplibregl.Map({
    container,
    style: STYLE,
    center: view.center,
    zoom: view.zoom,
    maxZoom: 21,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.getCanvas().setAttribute('aria-label', label);
  return map;
}

export interface PickerEvents {
  settled(view: View, box: Box): void;
  picked(crosswalk: Crosswalk): void;
  pressed(at: LngLat): void;
  endsMoved(ends: [LngLat, LngLat]): void;
}

export class PickerMap {
  readonly map: maplibregl.Map;
  private crosswalks: Crosswalk[] = [];
  private markers: maplibregl.Marker[] = [];
  private ends: [LngLat, LngLat] | null = null;
  private marking = false;
  private readonly loaded: Promise<void>;

  constructor(
    container: HTMLElement,
    view: View,
    label: string,
    private readonly endLabels: [string, string],
    private readonly on: PickerEvents,
  ) {
    const map = open(container, view, label);
    this.map = map;
    this.loaded = new Promise((resolve) => map.once('load', () => resolve()));
    void this.loaded.then(() => {
      const none: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
      map.addSource('crossings', { type: 'geojson', data: none });
      map.addSource('chosen', { type: 'geojson', data: none });
      map.addLayer({
        id: 'crossing-edge',
        type: 'line',
        source: 'crossings',
        paint: { 'line-color': '#2f3437', 'line-width': ['interpolate', ['linear'], ['zoom'], 16, 7, 20, 30] },
      });
      map.addLayer({
        id: 'crossing-bars',
        type: 'line',
        source: 'crossings',
        paint: {
          'line-color': ['case', ['get', 'signal'], '#ffffff', '#9aa3a6'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 16, 4, 20, 22],
          'line-dasharray': [0.35, 0.3],
        },
      });
      map.addLayer({ id: 'chosen-edge', type: 'line', source: 'chosen', paint: { 'line-color': '#1f2428', 'line-width': 12 } });
      map.addLayer({ id: 'chosen-line', type: 'line', source: 'chosen', paint: { 'line-color': '#ffc20e', 'line-width': 7 } });
      this.paintCrosswalks();
      this.paintEnds();
      this.settle();
    });
    map.on('moveend', () => this.settle());
    map.on('click', (e) => {
      if (this.marking) {
        this.on.pressed([e.lngLat.lng, e.lngLat.lat]);
        return;
      }
      // Fingers are wide: accept anything within 22 px and take the nearest.
      const hit = this.nearest(e.point, 22);
      if (hit) this.on.picked(hit);
    });
  }

  goTo(center: LngLat, zoom = 18): void {
    this.map.jumpTo({ center, zoom });
  }

  setCrosswalks(list: Crosswalk[]): void {
    this.crosswalks = list;
    this.paintCrosswalks();
  }

  setMarking(on: boolean): void {
    this.marking = on;
    this.map.getCanvas().style.cursor = on ? 'crosshair' : '';
  }

  /** Shows a single point while the second kerb is still to come. */
  setFirst(at: LngLat | null): void {
    this.clearMarkers();
    this.ends = null;
    this.paintEnds();
    if (at) this.markers = [new maplibregl.Marker({ element: h('div', { class: 'end' }) }).setLngLat(at).addTo(this.map)];
  }

  setEnds(ends: [LngLat, LngLat] | null, zoomIn = false): void {
    this.clearMarkers();
    this.ends = ends;
    this.paintEnds();
    if (!ends) return;
    this.markers = ends.map((at, i) => this.endMarker(at, i as 0 | 1));
    if (zoomIn) {
      const bounds = new maplibregl.LngLatBounds(ends[0], ends[0]).extend(ends[1]);
      this.map.fitBounds(bounds, { padding: 80, maxZoom: 20, duration: 0 });
    }
  }

  destroy(): void {
    this.map.remove();
  }

  private endMarker(at: LngLat, i: 0 | 1): maplibregl.Marker {
    const element = h('div', { class: 'end', tabindex: 0, role: 'button', 'aria-label': this.endLabels[i] });
    const marker = new maplibregl.Marker({ element, draggable: true }).setLngLat(at).addTo(this.map);
    // MapLibre writes its own label on markers; keep the one that says what to do.
    element.setAttribute('aria-label', this.endLabels[i]);
    const report = (to: LngLat) => {
      if (!this.ends) return;
      this.ends = i === 0 ? [to, this.ends[1]] : [this.ends[0], to];
      this.paintEnds();
      this.on.endsMoved(this.ends);
    };
    marker.on('drag', () => {
      const p = marker.getLngLat();
      report([p.lng, p.lat]);
    });
    element.addEventListener('keydown', (e) => {
      const towards = { ArrowUp: 0, ArrowRight: 90, ArrowDown: 180, ArrowLeft: 270 }[e.key];
      if (towards === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      const p = marker.getLngLat();
      const to = moved([p.lng, p.lat], e.shiftKey ? 1 : 0.2, towards);
      marker.setLngLat(to);
      report(to);
    });
    return marker;
  }

  private clearMarkers(): void {
    this.markers.forEach((m) => m.remove());
    this.markers = [];
  }

  private settle(): void {
    const c = this.map.getCenter();
    const b = this.map.getBounds();
    this.on.settled(
      { center: [c.lng, c.lat], zoom: this.map.getZoom() },
      { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() },
    );
  }

  private nearest(p: { x: number; y: number }, within: number): Crosswalk | null {
    let best: Crosswalk | null = null;
    let bestD = within;
    for (const c of this.crosswalks) {
      const a = this.map.project(c.ends[0]);
      const b = this.map.project(c.ends[1]);
      const d = toSegment(p, a, b);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private paintCrosswalks(): void {
    const source = this.map.getSource<maplibregl.GeoJSONSource>('crossings');
    source?.setData({
      type: 'FeatureCollection',
      features: this.crosswalks.map((c) => ({
        type: 'Feature',
        properties: { signal: c.signal },
        geometry: { type: 'LineString', coordinates: c.ends },
      })),
    });
  }

  private paintEnds(): void {
    const source = this.map.getSource<maplibregl.GeoJSONSource>('chosen');
    source?.setData({
      type: 'FeatureCollection',
      features: this.ends ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: this.ends } }] : [],
    });
  }
}

function toSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const u = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
}

export interface Flag {
  at: LngLat;
  text: string;
  verdict: 'short' | 'exact' | 'enough';
  open(): void;
}

/** Map of saved crossings. Each flag says its result in words, so colour is never the only sign. */
export function flagMap(container: HTMLElement, flags: Flag[], label: string): () => void {
  const bounds = new maplibregl.LngLatBounds();
  flags.forEach((f) => bounds.extend(f.at));
  const map = open(container, { center: flags[0]!.at, zoom: 16 }, label);
  for (const f of flags) {
    const element = h('button', { type: 'button', class: `flag flag-${f.verdict}`, onclick: f.open }, f.text);
    // Where flags overlap, the crossings that need attention stay on top.
    if (f.verdict === 'short') element.style.zIndex = '2';
    new maplibregl.Marker({ element, anchor: 'bottom' }).setLngLat(f.at).addTo(map);
    element.setAttribute('aria-label', f.text);
  }
  map.fitBounds(bounds, { padding: 90, maxZoom: 17, duration: 0 });
  return () => map.remove();
}
