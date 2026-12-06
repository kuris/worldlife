import { mkdir, writeFile } from 'node:fs/promises';

const bbox = '37.646,127.073,37.654,127.084';
const landOnly = process.argv.includes('--land-use');
const crossingsOnly = process.argv.includes('--road-features');
const selections = crossingsOnly
  ? `node["highway"~"^(crossing|traffic_signals|stop|bus_stop)$"](${bbox});way["footway"="crossing"](${bbox});`
  : landOnly
  ? `way["amenity"="parking"](${bbox});way["leisure"~"^(park|garden|playground|pitch)$"](${bbox});way["landuse"~"^(grass|forest|recreation_ground)$"](${bbox});way["natural"~"^(wood|scrub)$"](${bbox});`
  : `way["highway"](${bbox});way["building"](${bbox});node["highway"="traffic_signals"](${bbox});`;
const query = `[out:json][timeout:40];(${selections});out geom;`;
const endpoints = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
let payload;
let lastError;
for (const endpoint of endpoints) {
  try {
    const response = await fetch(endpoint + '?data=' + encodeURIComponent(query), {
      headers: { 'user-agent': 'seoullife-map-builder/0.1' },
      signal: AbortSignal.timeout(45000)
    });
    if (!response.ok) throw new Error(`${response.status}`);
    const text = await response.text();
    if (!text.trim().startsWith('{')) throw new Error(`non-JSON response: ${text.slice(0, 80)}`);
    const result = JSON.parse(text);
    if (!Array.isArray(result.elements) || result.remark) throw new Error(result.remark || 'Missing Overpass elements');
    payload = result;
    break;
  } catch (error) { lastError = error; }
}
if (!payload) throw new Error(`Overpass request failed on all endpoints: ${lastError}`);
await mkdir('data/nowon/junggye/raw', { recursive: true });
const dataFile = crossingsOnly ? 'road-features' : landOnly ? 'land-use' : 'overpass';
await writeFile(`data/nowon/junggye/raw/${dataFile}.json`, JSON.stringify(payload, null, 2));
await writeFile(`data/nowon/junggye/raw/${dataFile==='overpass' ? 'metadata' : dataFile+'-metadata'}.json`, JSON.stringify({
  source: 'OpenStreetMap Overpass API', retrievedAt: new Date().toISOString(), bbox, licence: 'ODbL 1.0',
  note: crossingsOnly ? 'Separate crossing, signal, stop and bus stop source data.' : landOnly ? 'Separate land-use layer, closed OSM ways only at render time.' : 'Road and building source data for the reviewed vertical-slice route.json.'
}, null, 2));
console.log(`Saved ${payload.elements?.length ?? 0} OSM elements to data/nowon/junggye/raw/`);
