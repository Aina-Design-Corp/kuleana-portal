#!/usr/bin/env node
// Refresh site/data/moku.geojson from the State's Moku layer.
//   node scripts/snapshot-moku.mjs            fetch and write
//   node scripts/snapshot-moku.mjs file.json  use an already downloaded response
// Fails unless it finds exactly the 33 moku listed in site/data/moku-names.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { mokuId } from '../site/try/moku.js';

const LAYER = 'https://geodata.hawaii.gov/arcgis/rest/services/HistoricCultural/MapServer/3';
const QUERY = `${LAYER}/query?where=1%3D1&outFields=moku,mokupuni&outSR=4326&geometryPrecision=4&maxAllowableOffset=0.001&f=geojson`;
const at = (p) => new URL(`../site/data/${p}`, import.meta.url);

const raw = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : await (await fetch(QUERY)).json();
const names = JSON.parse(readFileSync(at('moku-names.json'), 'utf8')).moku;
const features = raw.features.map((f) => {
  // The layer labels Honuaʻula, on south Maui, with the islet Molokini.
  const island = f.properties.mokupuni === 'Molokini' ? 'Maui' : f.properties.mokupuni;
  return { type: 'Feature', properties: { id: mokuId(island, f.properties.moku) }, geometry: f.geometry };
});
const got = features.map((f) => f.properties.id).sort().join(), want = names.map((n) => n.id).sort().join();
if (got !== want) { console.error(`moku ids do not match moku-names.json\n got: ${got}\nwant: ${want}`); process.exit(1); }

writeFileSync(at('moku.geojson'), JSON.stringify({
  type: 'FeatureCollection',
  source: LAYER,
  credit: 'Hawaiʻi State Historic Preservation Division; Office of Hawaiian Affairs; Hawaiʻi Statewide GIS Program',
  read: new Date().toISOString().slice(0, 10),
  note: 'Simplified for display. Not a legal boundary. Not covered by this repository\'s CC BY 4.0 licence.',
  features,
}) + '\n');
console.log(`wrote ${features.length} moku`);
