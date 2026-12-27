import { describe, expect, it } from 'vitest';
import { crossingQuery, metresBetween, parseCrossings, squareOf, squaresFor, type OsmReply } from './osm';

const road = (tags: Record<string, string>): OsmReply => ({
  elements: [
    { type: 'node', id: 2, lat: 37.5, lon: 127, tags: { highway: 'crossing', crossing: 'traffic_signals' } },
    {
      type: 'way',
      id: 9,
      nodes: [1, 2, 3],
      geometry: [
        { lat: 37.499, lon: 127 },
        { lat: 37.5, lon: 127 },
        { lat: 37.501, lon: 127 },
      ],
      tags: { highway: 'primary', ...tags },
    },
  ],
});
const lengthOf = (reply: OsmReply) => {
  const c = parseCrossings(reply)[0]!;
  return metresBetween(...c.ends);
};

describe('crossings from OpenStreetMap', () => {
  it('uses the drawn line as it is', () => {
    const [c] = parseCrossings({
      elements: [
        {
          type: 'way',
          id: 5,
          nodes: [10, 11],
          geometry: [
            { lat: 40.7592821, lon: -73.9884887 },
            { lat: 40.7591571, lon: -73.9883 },
          ],
          tags: { footway: 'crossing', 'crossing:signals': 'yes' },
        },
      ],
    });
    expect(c).toMatchObject({ id: 'w5', signal: true, widthFrom: 'line' });
    expect(c!.ends[0]).toEqual([-73.9884887, 40.7592821]);
  });

  it('puts the ends of a point square to the road, one road width apart', () => {
    const [c] = parseCrossings(road({ width: '21' }));
    expect(c).toMatchObject({ id: 'n2', signal: true, widthFrom: 'width' });
    expect(metresBetween(...c!.ends)).toBeCloseTo(21, 1);
    // The road runs north to south, so both ends share its latitude.
    expect(c!.ends[0][1]).toBeCloseTo(37.5, 5);
    expect(c!.ends[1][1]).toBeCloseTo(37.5, 5);
  });

  it('falls back to lanes, then to the road type', () => {
    expect(lengthOf(road({ lanes: '6' }))).toBeCloseTo(19.8, 1);
    expect(lengthOf(road({}))).toBeCloseTo(16, 1);
    expect(parseCrossings(road({}))[0]!.widthFrom).toBe('typical');
  });

  it('does not misread a width given in feet', () => {
    expect(parseCrossings(road({ width: "40'" }))[0]!.widthFrom).toBe('typical');
  });

  it('shows a crossing once when it is mapped as both a line and a point', () => {
    const reply = road({ lanes: '2' });
    reply.elements.push({
      type: 'way',
      id: 7,
      nodes: [20, 2, 21],
      geometry: [
        { lat: 37.5, lon: 126.9999 },
        { lat: 37.5, lon: 127 },
        { lat: 37.5, lon: 127.0001 },
      ],
      tags: { footway: 'crossing' },
    });
    const found = parseCrossings(reply);
    expect(found.map((c) => c.id)).toEqual(['w7']);
    // The signal was only tagged on the point; it must not get lost.
    expect(found[0]!.signal).toBe(true);
  });

  it('survives points without a road and roads without geometry', () => {
    expect(
      parseCrossings({
        elements: [
          { type: 'node', id: 1, lat: 1, lon: 1, tags: { highway: 'crossing' } },
          { type: 'way', id: 2, tags: { footway: 'crossing' } },
        ],
      }),
    ).toEqual([]);
  });

  it('covers a view with map squares that contain it', () => {
    const view = { south: 40.757, west: -73.99, north: 40.76, east: -73.985 };
    const squares = squaresFor(view);
    expect(squares.length).toBeLessThanOrEqual(4);
    expect(Math.min(...squares.map((s) => s.box.south))).toBeLessThanOrEqual(view.south);
    expect(Math.max(...squares.map((s) => s.box.north))).toBeGreaterThanOrEqual(view.north);
    expect(Math.min(...squares.map((s) => s.box.west))).toBeLessThanOrEqual(view.west);
    expect(Math.max(...squares.map((s) => s.box.east))).toBeGreaterThanOrEqual(view.east);
    expect(crossingQuery(squares[0]!.box)).toContain('[bbox:40.');
    // A crossing inside the view must be filed under one of those squares, or it would vanish.
    const inside: [number, number] = [-73.9885, 40.7592];
    expect(squares.map((s) => s.key)).toContain(squareOf([inside, inside]));
  });
});
