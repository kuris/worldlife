import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseImportedMarkers } from '../hakoniwa/marker-parser.js';
import { createLocalCoordinates } from '../hakoniwa/geo-engine.js';

test('parseImportedMarkers validates seoul-life-markers-v1 payloads and preserves metadata', () => {
  const imported = parseImportedMarkers({
    format: 'seoul-life-markers-v1',
    markers: [
      { name: '정류장 앞', type: 'npc', lat: 37.6491, lon: 127.0811, note: '민준 위치', time: '18:30', weather: 'rain' },
      { name: '', lat: 37.65, lon: 127.08 }
    ]
  });
  assert.equal(imported.length, 1);
  assert.equal(imported[0].type, 'npc');
  assert.equal(imported[0].time, '18:30');
  assert.equal(imported[0].weather, 'rain');
  assert.throws(() => parseImportedMarkers({ invalid: true }));
});

test('lost letter test scenario has valid WGS84 coordinates within Junggye bounds', () => {
  const scenario = JSON.parse(fs.readFileSync(new URL('../data/nowon/junggye/scenario-lost-letter.json', import.meta.url), 'utf8'));
  assert.equal(scenario.format, 'seoul-life-scenario-v1');
  assert.equal(scenario.steps.length, 4);
  const coords = createLocalCoordinates({ center: [37.6495966, 127.07922755] });
  for (const step of scenario.steps) {
    const pt = coords.toWorld(step.lat, step.lon);
    assert.ok(pt && Math.abs(pt.x) < 460 && Math.abs(pt.z) < 460, `${step.id} should be inside 920m Junggye bounds`);
  }
});
