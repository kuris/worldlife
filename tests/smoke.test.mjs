import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import route from '../data/nowon/junggye/route.json' with { type: 'json' };
test('route has a real start, destination and walkable path',()=>{ assert.equal(route.start.lat,37.6485385); assert.equal(route.destination.name,'은행사거리'); assert.ok(route.path.length >= 5); });
test('vertical slice contains Korean city landmarks',()=>{ assert.ok(route.buildings.some(b=>b.name.includes('진로대림'))); assert.ok(route.roads.some(r=>r.name==='중계로14가길')); });
test('raw OSM evidence is packaged locally',async()=>{ const raw=JSON.parse(await readFile(new URL('../data/nowon/junggye/raw/overpass.json',import.meta.url))); assert.ok(raw.elements.length > 100); assert.match(raw.osm3s.copyright,/openstreetmap\.org/i); });
test('world validation proves route and landmark geometry are plausible',async()=>{ const report=JSON.parse(await readFile(new URL('../data/nowon/junggye/validation.json',import.meta.url))); assert.equal(report.routeConnected,true); assert.ok(report.startRoadDistanceMeters < 30); assert.ok(report.destinationRoadDistanceMeters < 30); assert.deepEqual(report.invalidBuildings,[]); });
