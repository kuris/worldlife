import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIO_FORMAT, markersToScenario, resolveScenarioTriggers, findActiveTriggers } from '../hakoniwa/mystery-contract.js';
import { createLocalCoordinates } from '../hakoniwa/geo-engine.js';
import { DEFAULT_REGION_PRESET, parseRegionPreset } from '../hakoniwa/region-presets.js';

test('mystery contract converts place markers to WGS84 scenario triggers and checks proximity', () => {
  const markersDoc = {
    format: 'seoul-life-markers-v1',
    markers: [
      { id: 'm1', type: 'clue', name: '오래된 우편함', lat: 37.6486, lon: 127.0815, note: '편지 발견' },
      { id: 'm2', type: 'npc', name: '문방구 주인', lat: 37.6505, lon: 127.0769, timeOfDay: 'night' },
      { id: 'm3', type: 'landmark', name: '안내판', lat: 37.6490, lon: 127.0800 }
    ]
  };
  const scenario = markersToScenario('nowon-junggye', markersDoc);
  assert.equal(scenario.format, SCENARIO_FORMAT);
  assert.equal(scenario.triggers.length, 2);

  const coords = createLocalCoordinates({ center: [37.6495966, 127.07922755] });
  const resolved = resolveScenarioTriggers(scenario, coords);
  assert.equal(resolved.length, 2);

  const atClue = resolved[0];
  const dayHits = findActiveTriggers(resolved, { x: atClue.x + 2, z: atClue.z - 2 }, { timeOfDay: 'day' });
  assert.equal(dayHits.length, 1);
  assert.equal(dayHits[0].id, 'm1');

  const atNpc = resolved[1];
  assert.equal(findActiveTriggers(resolved, { x: atNpc.x, z: atNpc.z }, { timeOfDay: 'day' }).length, 0);
  assert.equal(findActiveTriggers(resolved, { x: atNpc.x, z: atNpc.z }, { timeOfDay: 'night' }).length, 1);
});

test('official nowon-junggye region preset parses with episode metadata', () => {
  const parsed = parseRegionPreset(DEFAULT_REGION_PRESET);
  assert.equal(parsed.id, 'nowon-junggye');
  assert.equal(parsed.name, '서울 노원구 중계동');
  assert.equal(parsed.episode, '중계동 산책');
  assert.equal(parsed.size, 920);
});
