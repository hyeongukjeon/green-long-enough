/**
 * Turns raw OpenStreetMap data into crossings with two suggested ends.
 *
 * Mappers record a crossing in one of two ways: as a line drawn across the road
 * (its ends are used as they are), or as a single point on the road. For a point
 * the ends are placed square to the road, half a road width to each side.
 */
import bearing from '@turf/bearing';
import destination from '@turf/destination';
import distance from '@turf/distance';
import type { LngLat } from './draft';

export type WidthFrom = 'line' | 'width' | 'lanes' | 'typical';

export interface Crosswalk {
  id: string;
  ends: [LngLat, LngLat];
  signal: boolean;
  widthFrom: WidthFrom;
}

export interface Box {
  south: number;
  west: number;
  north: number;
  east: number;
}

interface OsmPoint {
  lat: number;
  lon: number;
}
interface OsmNode extends OsmPoint {
  type: 'node';
  id: number;
  tags?: Record<string, string>;
}
interface OsmWay {
  type: 'way';
  id: number;
  nodes?: number[];
  geometry?: (OsmPoint | null)[];
  tags?: Record<string, string>;
}
export interface OsmReply {
  elements: (OsmNode | OsmWay)[];
  /** Overpass answers 200 with a remark when a query ran out of time. */
  remark?: string;
}

const LANE_M = 3.3;
/** Rough kerb to kerb widths, used only when the map has neither width nor lanes. */
const TYPICAL_M: Record<string, number> = {
  trunk: 18,
  primary: 16,
  secondary: 13,
  tertiary: 10,
  unclassified: 8,
  residential: 8,
  living_street: 6,
  service: 6,
};

export function crossingQuery(box: Box): string {
  const b = [box.south, box.west, box.north, box.east].map((n) => n.toFixed(5)).join(',');
  return [
    `[out:json][timeout:20][bbox:${b}];`,
    'way["footway"="crossing"];out geom;',
    'node["highway"="crossing"]->.n;.n out;',
    'way(bn.n)["highway"]["highway"!~"^(footway|path|cycleway|pedestrian|steps|construction|proposed)$"];out geom;',
  ].join('');
}

export function metresBetween(a: LngLat, b: LngLat): number {
  return distance(a, b, { units: 'meters' });
}

export function moved(from: LngLat, metres: number, towards: number): LngLat {
  return destination(from, metres, towards, { units: 'meters' }).geometry.coordinates as LngLat;
}

export function parseCrossings(reply: OsmReply): Crosswalk[] {
  const out: Crosswalk[] = [];
  const lines: OsmWay[] = [];
  const roads: OsmWay[] = [];
  const nodes: OsmNode[] = [];
  for (const el of reply.elements) {
    if (el.type === 'node') nodes.push(el);
    else if (el.tags?.footway === 'crossing') lines.push(el);
    else roads.push(el);
  }

  const drawn = new Set<number>();
  const signalNodes = new Set(nodes.filter((n) => hasSignal(n.tags)).map((n) => n.id));
  for (const way of lines) {
    const pts = points(way);
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (!first || !last) continue;
    const m = metresBetween(first, last);
    if (m < 2 || m > 80) continue;
    way.nodes?.forEach((id) => drawn.add(id));
    out.push({
      id: `w${way.id}`,
      ends: [first, last],
      signal: hasSignal(way.tags) || (way.nodes ?? []).some((id) => signalNodes.has(id)),
      widthFrom: 'line',
    });
  }

  for (const node of nodes) {
    if (drawn.has(node.id)) continue;
    const road = roads.find((r) => r.nodes?.includes(node.id));
    if (!road) continue;
    const heading = headingAt(road, node.id);
    if (heading === null) continue;
    const { metres, from } = roadWidth(road.tags ?? {});
    const centre: LngLat = [node.lon, node.lat];
    out.push({
      id: `n${node.id}`,
      ends: [moved(centre, metres / 2, heading - 90), moved(centre, metres / 2, heading + 90)],
      signal: hasSignal(node.tags),
      widthFrom: from,
    });
  }
  return out;
}

function hasSignal(tags: Record<string, string> | undefined): boolean {
  if (!tags) return false;
  return tags.crossing === 'traffic_signals' || (tags['crossing:signals'] !== undefined && tags['crossing:signals'] !== 'no');
}

function points(way: OsmWay): LngLat[] {
  return (way.geometry ?? []).filter((p): p is OsmPoint => p !== null).map((p) => [p.lon, p.lat]);
}

/** Direction of the road where the crossing sits, from the neighbours on either side. */
function headingAt(road: OsmWay, nodeId: number): number | null {
  const i = road.nodes?.indexOf(nodeId) ?? -1;
  const g = road.geometry ?? [];
  if (i < 0 || !g[i]) return null;
  const before = g[i - 1] ?? g[i];
  const after = g[i + 1] ?? g[i];
  if (!before || !after || before === after) return null;
  return bearing([before.lon, before.lat], [after.lon, after.lat]);
}

function roadWidth(tags: Record<string, string>): { metres: number; from: WidthFrom } {
  const width = Number.parseFloat(tags.width ?? '');
  // Feet and inches also turn up in this tag; skip those instead of misreading them.
  if (width >= 2 && width <= 80 && !/['"]|ft/.test(tags.width ?? '')) return { metres: width, from: 'width' };
  const lanes = Number.parseInt(tags.lanes ?? '', 10);
  if (lanes >= 1 && lanes <= 16) return { metres: lanes * LANE_M, from: 'lanes' };
  return { metres: TYPICAL_M[(tags.highway ?? '').replace('_link', '')] ?? 8, from: 'typical' };
}

const column = (lng: number, n: number) => Math.floor(((lng + 180) / 360) * n);
const row = (lat: number, n: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);

/** The square a crossing belongs to, judged by its midpoint. */
export function squareOf(ends: [LngLat, LngLat], zoom = 16): string {
  const n = 2 ** zoom;
  return `${zoom}/${column((ends[0][0] + ends[1][0]) / 2, n)}/${row((ends[0][1] + ends[1][1]) / 2, n)}`;
}

/** Map squares (Web Mercator, zoom 16) that cover a box. Fetching by square lets answers be reused. */
export function squaresFor(box: Box, zoom = 16): { key: string; box: Box }[] {
  const n = 2 ** zoom;
  const lng = (x: number) => (x / n) * 360 - 180;
  const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const out: { key: string; box: Box }[] = [];
  for (let x = column(box.west, n); x <= column(box.east, n); x++) {
    for (let y = row(box.north, n); y <= row(box.south, n); y++) {
      out.push({ key: `${zoom}/${x}/${y}`, box: { west: lng(x), east: lng(x + 1), north: lat(y), south: lat(y + 1) } });
    }
  }
  return out;
}
