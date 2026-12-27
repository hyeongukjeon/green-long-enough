/**
 * Fetches crossings for the part of the map on screen.
 * The public Overpass servers are shared by everyone, so: ask only after the map
 * has stopped, ask by square, and never ask for the same square twice in a week.
 */
import { crossingQuery, parseCrossings, squareOf, squaresFor, type Box, type Crosswalk, type OsmReply } from '../core/osm';
import { read, write } from '../store';

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const KEEP_SQUARES = 30;
const MAX_SQUARES_PER_VIEW = 6;
const WAIT_MS = 15_000;

interface Saved {
  at: number;
  found: Crosswalk[];
}

const memory = new Map<string, Saved>(Object.entries(read<Record<string, Saved>>('squares', {})));

export class TooWide extends Error {}

export async function crossingsIn(view: Box, signal: AbortSignal): Promise<Crosswalk[]> {
  const squares = squaresFor(view);
  if (squares.length > MAX_SQUARES_PER_VIEW) throw new TooWide();
  const fresh = (key: string) => {
    const hit = memory.get(key);
    return hit && Date.now() - hit.at < KEEP_MS ? hit : null;
  };

  const missing = squares.filter((s) => !fresh(s.key));
  if (missing.length > 0) {
    // One request for everything missing, then file the answer by square.
    const boxes = missing.map((s) => s.box);
    const around: Box = {
      south: Math.min(...boxes.map((b) => b.south)),
      west: Math.min(...boxes.map((b) => b.west)),
      north: Math.max(...boxes.map((b) => b.north)),
      east: Math.max(...boxes.map((b) => b.east)),
    };
    const found = parseCrossings(await ask(crossingQuery(around), signal));
    const at = Date.now();
    for (const { key } of missing) memory.set(key, { at, found: found.filter((c) => squareOf(c.ends) === key) });
    remember();
  }

  const byId = new Map<string, Crosswalk>();
  for (const square of squares) for (const c of fresh(square.key)?.found ?? []) byId.set(c.id, c);
  return [...byId.values()];
}

function remember(): void {
  const newest = [...memory.entries()].sort((a, b) => b[1].at - a[1].at).slice(0, KEEP_SQUARES);
  write('squares', Object.fromEntries(newest));
}

async function ask(query: string, signal: AbortSignal): Promise<OsmReply> {
  let last: unknown;
  for (const server of SERVERS) {
    try {
      const res = await fetch(server, {
        method: 'POST',
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)]),
      });
      if (!res.ok) throw new Error(`Overpass answered ${res.status}`);
      const reply = (await res.json()) as OsmReply;
      // A query that ran out of time still answers 200, with a remark and missing data.
      if (reply.remark && /error|timed out/i.test(reply.remark)) throw new Error(reply.remark);
      return reply;
    } catch (error) {
      if (signal.aborted) throw error;
      last = error;
    }
  }
  throw last;
}

/** One search per press of the button, as the Nominatim usage policy asks. */
export async function findPlace(text: string, lang: string): Promise<{ lng: number; lat: number } | null> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.search = new URLSearchParams({ q: text, format: 'jsonv2', limit: '1', 'accept-language': lang }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(WAIT_MS) });
  if (!res.ok) throw new Error(`Nominatim answered ${res.status}`);
  const [hit] = (await res.json()) as { lat: string; lon: string }[];
  return hit ? { lng: Number(hit.lon), lat: Number(hit.lat) } : null;
}
