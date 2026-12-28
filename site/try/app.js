// The demo page. Everything it needs is in the page: no request is made after
// load, and nothing a visitor opens or types leaves the device.
const D = JSON.parse(document.getElementById('try-data').textContent);
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const NAME = new Map(D.names.map((m) => [m.id, m]));
const full = (id) => { const m = NAME.get(id); return `${m.name}${m.alsoCalled ? ` (also called ${m.alsoCalled})` : ''}, ${m.island}`; };
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const STEPS = ['s1', 's2', 's3', 's4', 's5'];
let S = null, pending = null;

function problem(msg) { $('problem').textContent = msg; $('problem').hidden = !msg; }
function go(id) {
  STEPS.forEach((s, i) => { if (i <= STEPS.indexOf(id)) $(s).hidden = false; });
  if (id === 's3') drawRecord();
  if (id === 's4') drawSummary();
  if (id === 's5') drawSignup();
  $(id).focus({ preventScroll: true });
  $(id).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// --- 1 · choose ---------------------------------------------------------------
const list = (a) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
const labels = (ms) => list(ms.map((m) => m.name + (m.alsoCalled ? ` (also called ${m.alsoCalled})` : '')));
const reachNow = () => reachOf(S.reach, placed().map(([id]) => id), D.names, S.area ?? []);
const reachName = () => S.reach === 'all' ? 'All the main Hawaiian Islands' : S.reach === 'islands' ? `All of ${list(reachNow().islands)}` : 'Only the moku where it was collected';
// Later steps already on screen follow a change made further up.
function refresh() {
  if (!$('s3').hidden) drawRecord();
  if (!$('s4').hidden) drawSummary();
  if (!$('s5').hidden) drawSignup();
}
function begin(state) {
  S = { reach: 'moku', ...state };
  $('columns').hidden = true;
  STEPS.slice(1).forEach((s) => { $(s).hidden = true; });
  ['q0', 'q1', 'q2', 'q3'].forEach((q) => { $(q).value = ''; });
  draw();
  go('s2');
}
function load({ rows, c, title, practice = false, single = false }) {
  problem('');
  const points = rows.slice(1).map((r) => {
    const lat = coordinate(r[c.lat]), lng = coordinate(r[c.lng]);
    return { lat, lng, ...placePoint(lat, lng, D.map.features), ok: null };
  });
  if (!points.length) return problem('That file has a header but no rows.');
  if (points.every((p) => p.how === 'none')) {
    return problem('None of those locations are in Hawaiʻi. The demo needs latitude and longitude in decimal degrees, such as 21.3073 and -157.8573.');
  }
  begin({ rows, c, points, title, practice, single });
  $('try-status').textContent = `${count(points.length, 'location')} read.`;
}
function loadText(text, title, practice) {
  const rows = parseCsv(text);
  if (rows.length < 2) return problem('That file could not be read as a table. Save the sheet as CSV and try again.');
  const c = guessColumns(rows[0]);
  if (c.lat >= 0 && c.lng >= 0) return load({ rows, c, title, practice });
  problem('');
  pending = { rows, title };
  for (const id of ['colLat', 'colLng']) $(id).replaceChildren(...rows[0].map((h, i) => el('option', { value: i, textContent: h || `Column ${i + 1}` })));
  $('columns').hidden = false; $('colLat').focus();
}
const loadPoint = (lat, lng, title) => load({ rows: [['latitude', 'longitude'], [String(lat), String(lng)]], c: { lat: 0, lng: 1 }, title, single: true });

document.querySelectorAll('[data-practice]').forEach((b) => b.addEventListener('click', () =>
  loadText(D.practice[b.dataset.practice], b.dataset.practice === 'stream' ? 'Practice stream survey' : 'Practice reef survey', true)));
$('file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (!/\.(csv|txt)$/i.test(f.name)) return problem('The demo reads CSV files. In Excel or Google Sheets, save or download the sheet as CSV.');
  if (f.size > 5e6) return problem('That file is over 5 MB, which is too much for a phone demo. Try a smaller sample of it.');
  loadText(await f.text(), f.name.replace(/\.[^.]+$/, ''), false);
});
$('useCols').addEventListener('click', () => load({ ...pending, c: { lat: +$('colLat').value, lng: +$('colLng').value } }));
$('coords').addEventListener('submit', (e) => { e.preventDefault(); loadPoint($('lat').value, $('lng').value, 'One location'); });
const ISLANDS = [...new Set(D.names.map((m) => m.island))];
$('areaPick').replaceChildren(...ISLANDS.map((i) => el('option', { value: i, textContent: `All of ${i}` })), el('option', { value: 'all', textContent: 'All the main Hawaiian Islands' }));
$('area').addEventListener('submit', (e) => {
  e.preventDefault(); problem('');
  const v = $('areaPick').value;
  begin({ rows: null, points: [], practice: false, area: v === 'all' ? ISLANDS : [v], reach: v === 'all' ? 'all' : 'islands', title: v === 'all' ? 'Research across the main Hawaiian Islands' : `Research across ${v}` });
});
$('here').addEventListener('click', () => {
  if (!navigator.geolocation) return problem('This browser cannot share a location. Type one in, or use the practice data.');
  $('try-status').textContent = 'Finding your location.';
  navigator.geolocation.getCurrentPosition((p) => loadPoint(p.coords.latitude.toFixed(5), p.coords.longitude.toFixed(5), 'Where I am now'),
    () => problem('Your location was not shared. Type one in, or use the practice data.'), { timeout: 10000 });
});

// --- 2 · its moku -------------------------------------------------------------
const KX = Math.cos((20.8 * Math.PI) / 180), X = (lng) => (lng + 158) * KX * 100, Y = (lat) => (21 - lat) * 100;
const mokuOf = (p) => (p.how === 'inside' || (p.how === 'nearest' && p.ok) ? p.id : null);
const placed = () => {
  const m = new Map();
  for (const p of S.points) { const id = mokuOf(p); if (id) m.set(id, (m.get(id) ?? 0) + 1); }
  return [...m].sort((a, b) => b[1] - a[1]);
};
function draw() {
  $('what').replaceChildren(el('strong', { textContent: S.title }), S.practice ? ' ' : '', S.practice ? el('span', { className: 'sample-chip', textContent: 'Practice data' }) : '');
  drawMap(); drawConfirm(); drawCounts(); drawReach(); refresh();
}
function drawMap() {
  const shown = S.points.filter((p) => p.how !== 'none'), on = new Set(placed().map(([id]) => id));
  const R = reachNow(), reach = new Set(R.without.map((m) => m.id));
  const islands = new Set([...shown.map((p) => NAME.get(p.id).island), ...R.islands]);
  const xs = [], ys = [], centre = new Map();
  let paths = '';
  for (const f of D.map.features) {
    const id = f.properties.id, mine = islands.has(NAME.get(id).island);
    let d = '', big = null;
    for (const rings of polygonsOf(f.geometry)) for (const [i, ring] of rings.entries()) {
      d += 'M' + ring.map(([a, b]) => `${X(a).toFixed(2)} ${Y(b).toFixed(2)}`).join('L') + 'Z';
      if (i === 0 && (!big || ring.length > big.length)) big = ring;
      if (mine) for (const [a, b] of ring) { xs.push(X(a)); ys.push(Y(b)); }
    }
    const bx = big.map(([a]) => X(a)), by = big.map(([, b]) => Y(b));
    centre.set(id, [(Math.min(...bx) + Math.max(...bx)) / 2, (Math.min(...by) + Math.max(...by)) / 2]);
    paths += `<path d="${d}" fill-rule="evenodd"${on.has(id) ? ' class="on"' : reach.has(id) ? ' class="reach"' : ''}/>`;
  }
  for (const p of shown) { xs.push(X(p.lng)); ys.push(Y(p.lat)); }
  const min = (a) => a.reduce((m, v) => Math.min(m, v), Infinity), max = (a) => a.reduce((m, v) => Math.max(m, v), -Infinity);
  const x0 = min(xs), y0 = min(ys), w = max(xs) - x0, h = max(ys) - y0, pad = Math.max(w, h) * 0.05, size = Math.max(w, h);
  const dots = shown.map((p) => `<circle cx="${X(p.lng).toFixed(2)}" cy="${Y(p.lat).toFixed(2)}" r="${size * 0.013}"${mokuOf(p) ? '' : ' class="maybe"'}/>`).join('');
  const tags = [...on].map((id) => `<text x="${centre.get(id)[0]}" y="${centre.get(id)[1]}" font-size="${size * 0.045}">${NAME.get(id).name}</text>`).join('');
  $('map').innerHTML = `<svg viewBox="${x0 - pad} ${y0 - pad} ${w + 2 * pad} ${h + 2 * pad}" role="img" aria-label="Map of ${[...islands].join(', ')} showing its moku and any locations. The same information is in the text below.">${paths}${tags}${dots}</svg>`;
}
function drawConfirm() {
  const groups = new Map();
  S.points.forEach((p) => { if (p.how === 'nearest' && p.ok === null) groups.set(p.id, [...(groups.get(p.id) ?? []), p]); });
  $('confirm').replaceChildren(...[...groups].map(([id, ps]) => {
    const answer = (ok) => () => { ps.forEach((p) => { p.ok = ok; }); draw(); $('counts').focus(); };
    const km = Math.max(...ps.map((p) => p.km));
    return el('div', { className: 'ask' },
      el('p', {}, `${ps.length === 1 ? '1 location is' : `${ps.length} locations are`} outside the mapped boundaries, by up to ${km < 0.1 ? 'less than 0.1' : km.toFixed(1)} km. The nearest moku is `, el('strong', { textContent: full(id) }), '. Does that fit?'),
      el('div', { className: 'row' }, el('button', { type: 'button', className: 'btn', textContent: 'Yes, place there', onclick: answer(true) }),
        el('button', { type: 'button', className: 'btn ghost', textContent: 'No, leave unplaced', onclick: answer(false) })));
  }));
}
function drawCounts() {
  if (!S.points.length) return $('counts').replaceChildren();
  const rows = placed().map(([id, n]) => [full(id), n]);
  const wait = S.points.filter((p) => p.how === 'nearest' && p.ok === null).length;
  const none = S.points.filter((p) => p.how === 'none' || p.ok === false).length;
  if (wait) rows.push(['Waiting for you to confirm', wait]);
  if (none) rows.push(['Not placed', none]);
  $('counts').tabIndex = -1;
  $('counts').replaceChildren(el('table', {}, el('caption', { textContent: 'Locations in each moku' }),
    el('thead', {}, el('tr', {}, el('th', { scope: 'col', textContent: 'Moku' }), el('th', { scope: 'col', textContent: 'Locations' }))),
    el('tbody', {}, ...rows.map(([a, b]) => el('tr', {}, el('td', { textContent: a }), el('td', { textContent: b }))))));
}

function drawReach() {
  const ids = placed().map(([id]) => id), isl = reachOf('islands', ids, D.names).islands;
  if (!S.area && !ids.length) S.reach = 'moku';
  $('reach').hidden = !!S.area || !ids.length;
  $('reachPick').replaceChildren(...[['moku', 'Only the moku where it was collected'], ['islands', `All of ${list(isl)}`], ['all', 'All the main Hawaiian Islands']]
    .map(([v, words]) => el('label', {}, el('input', { type: 'radio', name: 'reach', value: v, checked: S.reach === v, onchange: () => { S.reach = v; drawMap(); drawReachSays(); refresh(); } }), words)));
  drawReachSays();
}
function drawReachSays() {
  const R = reachNow(), n = R.covered.length, out = [];
  if (S.area) {
    out.push(n === 1 ? 'On the State\'s map this island is one moku.' : `This covers ${n} moku. Each has its own people to ask.`);
    out.push(...R.islands.map((i) => `${i}: ${labels(R.covered.filter((m) => m.island === i))}.`));
  } else if (S.reach !== 'moku') {
    out.push(`Collected in ${R.collected.length} of the ${n} moku it would speak for.`);
    if (R.without.length) out.push('No data from:', ...R.islands.map((i) => [i, R.without.filter((m) => m.island === i)]).filter(([, w]) => w.length).map(([i, w]) => `${i}: ${labels(w)}.`));
  }
  if (S.reach === 'all') out.push('The map covers the main islands. Papahānaumokuākea, to the northwest, is not on it.');
  $('reachSays').replaceChildren(...(out.length ? [el('div', { className: 'ask' }, ...out.map((s) => el('p', { textContent: s })))] : []));
}

// --- 3 · context --------------------------------------------------------------
function drawRecord() {
  const R = reachNow(), ids = R.covered.map((m) => m.id);
  $('q0wrap').hidden = !!S.area || !R.without.length;
  if (!ids.length) return $('record').replaceChildren(el('p', { textContent: 'No location is placed in a moku yet. You can still answer the questions below.' }));
  const link = (w) => el('a', { href: `../projects/${w.slug}/index.html`, textContent: w.project });
  const note = 'These are State-funded projects. Their places are read from their names, not yet confirmed.';
  const young = 'Our record is young. A blank does not mean no one is caring for a place.';
  const busy = R.covered.filter((m) => D.onRecord[m.id]), quiet = R.covered.filter((m) => !D.onRecord[m.id]);
  const body = [
    ...(busy.length ? [el('ul', {}, ...busy.map((m) => el('li', {}, el('strong', { textContent: `${full(m.id)}: ` }), ...D.onRecord[m.id].flatMap((w, k) => k ? ['; ', link(w)] : [link(w)])))), el('p', { className: 'small', textContent: note })] : []),
    ...(quiet.length ? [el('p', {}, el('strong', { textContent: 'Nothing recorded yet: ' }), R.islands.map((i) => [i, quiet.filter((m) => m.island === i)]).filter(([, q]) => q.length).map(([i, q]) => `${labels(q)} (${i})`).join('; ') + `. ${young}`)] : []),
  ];
  const head = `Work on record in ${ids.length === 1 ? full(ids[0]) : `these ${ids.length} moku`}`;
  // Past one island's worth, keep the questions within reach of a thumb.
  $('record').replaceChildren(...(ids.length > 6 ? [el('details', {}, el('summary', { textContent: head }), ...body)] : [el('h3', { textContent: head }), ...body]));
}

// --- 4 · take it with you -----------------------------------------------------
const answers = () => [['Who could use it', 'q1'], ['What they agreed to share', 'q2'], ['What comes back to them', 'q3']].map(([k, q]) => [k, $(q).value.trim() || 'Not answered yet']);
function lines() {
  const R = reachNow(), wide = S.area || S.reach !== 'moku';
  const where = placed().map(([id, n]) => `${full(id)} (${n})`).join('; ') || (S.area ? 'no locations given' : 'not placed yet');
  const loose = S.points.length - S.points.filter(mokuOf).length;
  return [
    ['Dataset', S.title + (S.practice ? ' (practice data, made up)' : '')],
    ['Collected in', where + (loose ? `; ${loose} not placed` : '')],
    ['Finding reaches', reachName() + (S.area ? ` (${R.covered.length} moku)` : wide ? ` (${R.covered.length} moku, ${R.without.length} with no data from this study)` : '')],
    ...(wide && !S.area && R.without.length ? [['Why it holds where nothing was collected', $('q0').value.trim() || 'Not answered yet']] : []),
    ...answers(),
    ['Suggested citation', S.practice ? 'None. This is practice data and should not be cited.'
      : `[Your name]. [Year]. ${S.title}. [Your repository and its DOI or link]. ${S.area ? `Covers: ${reachName()}` : `Collected in: ${placed().map(([id]) => full(id)).join('; ') || 'not placed'}`}.`],
    ['Moku boundaries', `${D.map.credit}. Read ${D.map.read}, simplified. Not a legal boundary.`],
  ];
}
function drawSummary() { $('dlData').hidden = !S.rows; $('summary').replaceChildren(...lines().map(([k, v]) => el('p', {}, el('strong', { textContent: k + ': ' }), v))); }
function save(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const base = () => (S.practice ? 'PRACTICE-' : '') + (S.title.replace(/^Practice /, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'dataset');
$('dlData').addEventListener('click', () => {
  const how = (p) => p.how === 'inside' ? 'inside boundary' : p.how === 'none' ? 'not placed' : p.ok ? 'nearest, confirmed' : p.ok === false ? 'nearest, declined' : 'nearest, not confirmed';
  const width = S.rows[0].length;
  const out = S.rows.map((r, i) => {
    const kept = [...r, ...Array(Math.max(0, width - r.length)).fill('')];
    if (!i) return [...kept, 'added_moku_id', 'added_moku', 'added_island', 'added_how_placed'];
    const p = S.points[i - 1], m = NAME.get(mokuOf(p));
    return [...kept, m?.id ?? '', m?.name ?? '', m?.island ?? '', how(p)];
  });
  save(`${base()}-with-moku.csv`, '\uFEFF' + toCsv(out), 'text/csv;charset=utf-8');
});
$('dlNote').addEventListener('click', () => save(`${base()}-read-me.txt`, [
  ...lines().map(([k, v]) => `${k}: ${v}`), '',
  ...(S.rows ? ['Four columns whose names start with "added_" were added to a copy of the data. They say where each row was collected, not how far the finding reaches. The original file was not changed.'] : []),
  'Prepared by you with the demo at kuleana.ainadesign.org/try. Not submitted, not reviewed, not published.', '',
].join('\r\n'), 'text/plain;charset=utf-8'));

// --- 5 · try one of yours -------------------------------------------------------
function drawSignup() {
  const moku = S.practice ? '' : S.area ? reachName() : placed().map(([id]) => full(id)).join('; ');
  $('signup').replaceChildren(D.signup
    ? el('p', {}, el('a', { className: 'btn', href: D.signup.replace('{moku}', encodeURIComponent(moku)), rel: 'external', textContent: 'Tell us about one dataset' }), el('br'),
      el('span', { className: 'small', textContent: moku ? `Opens a Google Form with the moku filled in: ${moku}. Your data and answers above are not sent.` : 'Opens a Google Form. Nothing from this page is sent.' }))
    : el('p', { className: 'ask', textContent: 'Sign-up is not open yet. At Research Day, leave your name with us at the poster.' }));
}
['q0', 'q1', 'q2', 'q3'].forEach((q) => $(q).addEventListener('input', () => { if (!$('s4').hidden) drawSummary(); }));
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
$('again').addEventListener('click', () => { STEPS.slice(1).forEach((s) => { $(s).hidden = true; }); S = null; go('s1'); });
$('credit').textContent = `Moku boundaries: ${D.map.credit}. Read ${D.map.read}, simplified for display. Not a legal boundary.${D.reviewed ? '' : ' Moku names are being reviewed.'}`;
