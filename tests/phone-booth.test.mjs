import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveDialedYear } from '../hakoniwa/phone-booth-logic.js';

test('resolveDialedYear validates 4-digit years and rejects unsupported eras', () => {
  assert.deepEqual(resolveDialedYear('1900'), { ok: true, year: '1900' });
  assert.deepEqual(resolveDialedYear('1988'), { ok: true, year: '1988' });
  assert.deepEqual(resolveDialedYear('2026'), { ok: true, year: '2026' });

  const unsupported = resolveDialedYear('2050');
  assert.equal(unsupported.ok, false);
  assert.equal(unsupported.reason, 'unsupported');

  const short = resolveDialedYear('19');
  assert.equal(short.ok, false);
  assert.equal(short.reason, 'invalid');
});

test('junggye region config includes payphone time machine coordinates', () => {
  const region = JSON.parse(fs.readFileSync(new URL('../data/nowon/junggye/region.json', import.meta.url), 'utf8'));
  assert.equal(region.payphone.fictional, true);
  assert.ok(Number.isFinite(region.payphone.lat) && Number.isFinite(region.payphone.lon));
  assert.deepEqual(region.payphone.supportedYears, ['1900', '1988', '2026']);
});

test('1988 era-transition scenario has 5 valid steps including era switches and 1988 clue', () => {
  const scenario = JSON.parse(fs.readFileSync(new URL('../data/nowon/junggye/scenario-1988-call.json', import.meta.url), 'utf8'));
  assert.equal(scenario.format, 'seoul-life-scenario-v1');
  assert.equal(scenario.steps.length, 5);
  assert.equal(scenario.steps[1].kind, 'era');
  assert.equal(scenario.steps[1].targetEra, '1988');
  assert.equal(scenario.steps[2].era, '1988');
  assert.equal(scenario.steps[3].targetEra, '2026');
});
