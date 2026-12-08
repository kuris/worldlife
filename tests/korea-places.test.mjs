import test from 'node:test';
import assert from 'node:assert/strict';
import placesData from '../data/korea-places.json' with { type: 'json' };

test('korea-places.json contains >=40 verified places across all Korean regions', () => {
  const places = placesData.places;
  assert.ok(Array.isArray(places) && places.length >= 40, `Expected >=40 places, got ${places?.length}`);

  const requiredRegions = ['서울', '경기·인천', '충청', '경상', '전라', '강원', '제주'];
  for (const reg of requiredRegions) {
    assert.ok(places.some(p => p.region === reg), `Missing region: ${reg}`);
  }

  const ids = new Set();
  for (const p of places) {
    assert.ok(p.id && !ids.has(p.id), `Duplicate or empty id: ${p.id}`);
    ids.add(p.id);
    assert.ok(typeof p.nameKo === 'string' && p.nameKo.length > 0);
    assert.ok(typeof p.nameEn === 'string' && p.nameEn.length > 0);
    assert.ok(Number.isFinite(p.lat) && p.lat > 32 && p.lat < 39, `Invalid Korea lat for ${p.id}: ${p.lat}`);
    assert.ok(Number.isFinite(p.lon) && p.lon > 124 && p.lon < 132, `Invalid Korea lon for ${p.id}: ${p.lon}`);
    assert.ok(Number.isInteger(p.size) && p.size >= 400 && p.size <= 1000);
  }
});
