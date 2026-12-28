import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mokuId, placePoint, parseCsv, toCsv, guessColumns, coordinate, reachOf } from '../site/try/moku.js';

const read = (p) => readFileSync(new URL(`../site/data/${p}`, import.meta.url), 'utf8');
const { features } = JSON.parse(read('moku.geojson'));
const { moku } = JSON.parse(read('moku-names.json'));

test('33 moku: the names, the ids and the map agree', () => {
  assert.equal(moku.length, 33);
  for (const m of moku) assert.equal(mokuId(m.island, m.name), m.id);
  assert.deepEqual(features.map((f) => f.properties.id).sort(), moku.map((m) => m.id).sort());
});
test('known places fall in their moku', () => {
  for (const [where, lat, lng, id] of [
    ['State Capitol', 21.3073, -157.8573, 'oahu-kona'], ['Maunalua', 21.29, -157.70, 'oahu-kona'],
    ['UH Mānoa', 21.2989, -157.8170, 'oahu-kona'], ['Kailua', 21.395, -157.75, 'oahu-koolaupoko'],
    ['Hilo', 19.705, -155.09, 'hawaii-hilo'], ['Wailuku town', 20.889, -156.505, 'maui-puali-komohana'],
    ['Līhuʻe', 21.975, -159.37, 'kauai-puna'], ['Lānaʻi City', 20.828, -156.92, 'lanai-lahaina'],
  ]) assert.deepEqual([where, placePoint(lat, lng, features).how, placePoint(lat, lng, features).id], [where, 'inside', id]);
});
test('offshore is only a suggestion; far away and blank are not placed', () => {
  const bay = placePoint(21.455, -157.79, features);
  assert.equal(bay.how, 'nearest'); assert.equal(bay.id, 'oahu-koolaupoko'); assert.ok(bay.km > 0 && bay.km < 10);
  assert.equal(placePoint(0, 0, features).how, 'none');
  assert.equal(placePoint(-157.8, 21.3, features).how, 'none');
  assert.equal(placePoint(coordinate(''), coordinate('-157'), features).how, 'none');
});
test('CSV: byte-order mark, semicolons, quotes, line endings, round trip', () => {
  assert.deepEqual(parseCsv('\uFEFF"site","lat"\r\n"a, b","21.3"\r\n'), [['site', 'lat'], ['a, b', '21.3']]);
  assert.deepEqual(parseCsv('site;lat\na;21.3'), [['site', 'lat'], ['a', '21.3']]);
  const rows = [['n', 'say'], ['1', 'he said "hi",\nthen left']];
  assert.deepEqual(parseCsv(toCsv(rows)), rows);
});
test('columns are guessed only when the header says so', () => {
  assert.deepEqual(guessColumns(['Site', 'Latitude (WGS84)', 'Long.']), { lat: 1, lng: 2 });
  assert.deepEqual(guessColumns(['Site', 'Platform', 'Value']), { lat: -1, lng: -1 });
});
test('practice data is labelled in every row and every row gets a suggestion', () => {
  for (const f of ['practice-stream-survey.csv', 'practice-reef-survey.csv']) {
    const [header, ...rows] = parseCsv(read(f)), c = guessColumns(header);
    for (const r of rows) {
      assert.match(r.join(), /Practice .*Made-up/);
      assert.notEqual(placePoint(coordinate(r[c.lat]), coordinate(r[c.lng]), features).how, 'none');
    }
  }
});
test('reach is kept apart from where data was collected', () => {
  const got = ['oahu-kona', 'oahu-koolaupoko'], n = (r) => [r.covered.length, r.collected.length, r.without.length];
  assert.deepEqual(n(reachOf('moku', got, moku)), [2, 2, 0]);
  assert.deepEqual(n(reachOf('islands', got, moku)), [6, 2, 4]);
  assert.deepEqual(n(reachOf('islands', [...got, 'lanai-lahaina'], moku)), [7, 3, 4]);
  assert.deepEqual(n(reachOf('all', got, moku)), [33, 2, 31]);
  assert.deepEqual(n(reachOf('islands', [], moku, ['Maui'])), [12, 0, 12]);
  assert.deepEqual(n(reachOf('moku', [], moku)), [0, 0, 0]);
});
