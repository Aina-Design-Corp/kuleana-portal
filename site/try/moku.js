// Pure functions behind the moku demo. No page or file access here, so the
// same code runs in the browser (inlined by scripts/build.mjs) and in
// tests/moku.test.mjs. Ray casting ported from kuleana-app src/utils/geo.ts;
// the CSV reader from scripts/intake.mjs.

const KM_PER_DEG = 111.32;
const NEAREST_LIMIT_KM = 20; // beyond this a point is open ocean or a typing slip

export function mokuId(island, name) {
  const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[ʻʼ'‘’`]/g, '').trim().toLowerCase().replace(/\s+/g, '-');
  return `${plain(island)}-${plain(name)}`;
}

export function polygonsOf(geometry) {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

export function pointInRing(lat, lng, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inGeometry(lat, lng, geometry) {
  return polygonsOf(geometry).some(([outer, ...holes]) =>
    pointInRing(lat, lng, outer) && !holes.some((h) => pointInRing(lat, lng, h)));
}

function kmToGeometry(lat, lng, geometry) {
  const kx = KM_PER_DEG * Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const rings of polygonsOf(geometry)) for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const ax = (ring[i - 1][0] - lng) * kx, ay = (ring[i - 1][1] - lat) * KM_PER_DEG;
      const bx = (ring[i][0] - lng) * kx, by = (ring[i][1] - lat) * KM_PER_DEG;
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}

/** { how: 'inside' | 'nearest' | 'none', id, km }. 'nearest' is only ever a suggestion. */
export function placePoint(lat, lng, features) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { how: 'none', id: null, km: null };
  const hit = features.find((f) => inGeometry(lat, lng, f.geometry));
  if (hit) return { how: 'inside', id: hit.properties.id, km: 0 };
  let id = null, km = Infinity;
  for (const f of features) {
    const d = kmToGeometry(lat, lng, f.geometry);
    if (d < km) { km = d; id = f.properties.id; }
  }
  return km <= NEAREST_LIMIT_KM ? { how: 'nearest', id, km } : { how: 'none', id: null, km: null };
}

export function parseCsv(input) {
  const text = input.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '');
  const sep = [',', ';', '\t'].reduce((a, b) => first.split(b).length > first.split(a).length ? b : a);
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

export function toCsv(rows) {
  return rows.map((r) => r.map((v) => /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join(',')).join('\r\n') + '\r\n';
}

/** Column positions for latitude and longitude, or -1 where the header does not say. */
export function guessColumns(header) {
  const h = header.map((s) => s.trim().toLowerCase().replace(/[^a-z]+/g, ' ').trim());
  const find = (words) => h.findIndex((s) => words.some((w) => s === w || s.split(' ').includes(w)));
  return { lat: find(['lat', 'latitude', 'decimallatitude', 'y']), lng: find(['lng', 'lon', 'long', 'longitude', 'decimallongitude', 'x']) };
}

/** A number from a coordinate cell; blank or unreadable is NaN, never zero. */
export function coordinate(cell) {
  const s = String(cell ?? '').trim().replace(/°$/, '');
  return s === '' ? NaN : Number(s);
}

/**
 * How far a study reaches, kept apart from where its data was collected.
 * reach: 'moku' (only where collected), 'islands' (all of those islands), 'all'.
 * Returns the moku covered, split into those with data and those without.
 */
export function reachOf(reach, collectedIds, names, islands = []) {
  const got = new Set(collectedIds);
  const on = new Set([...islands, ...names.filter((m) => got.has(m.id)).map((m) => m.island)]);
  const covered = names.filter((m) => reach === 'all' || (reach === 'islands' ? on.has(m.island) : got.has(m.id)));
  return {
    islands: [...new Set(covered.map((m) => m.island))],
    covered,
    collected: covered.filter((m) => got.has(m.id)),
    without: covered.filter((m) => !got.has(m.id)),
  };
}
