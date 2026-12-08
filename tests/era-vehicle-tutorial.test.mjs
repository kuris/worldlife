import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stepVehiclePhysics } from '../hakoniwa/vehicle-physics.js';
import { buildSurface, C } from '../hakoniwa/src/surface.js';

test('era presets 2026, 1988, 1995, 1900 follow seoul-life-era-v1 schema', () => {
  for (const year of ['2026', '1988', '1995', '1900']) {
    const era = JSON.parse(fs.readFileSync(new URL(`../eras/${year}/era.json`, import.meta.url), 'utf8'));
    assert.equal(era.format, 'seoul-life-era-v1');
    assert.equal(era.id, year);
    assert.equal(era.mode, 'era-experience');
    assert.ok(Array.isArray(era.signs.academy) && era.signs.academy.length >= 5);
    assert.ok(Array.isArray(era.signs.street) && era.signs.street.length >= 5);
  }
});

test('arcade vehicle physics accelerates, steers only while moving, brakes, and reverses along -Z', () => {
  const initial = { x: 0, z: 0, heading: 0, speed: 0, maxSpeed: 16.5 };

  // Stationary steering should not spin the car in place
  const noSpin = stepVehiclePhysics(initial, { throttle: 0, steer: 1, brake: false }, 0.1);
  assert.equal(noSpin.heading, 0);

  // Throttle accelerates forward along -Z
  const accel = stepVehiclePhysics(initial, { throttle: 1, steer: 0, brake: false }, 0.5);
  assert.ok(accel.speed > 0);
  assert.ok(accel.z < 0);

  // Steering while moving turns heading
  const steered = stepVehiclePhysics(accel, { throttle: 1, steer: 1, brake: false }, 0.2);
  assert.notEqual(steered.heading, 0);

  // Handbrake decelerates
  const braked = stepVehiclePhysics(steered, { throttle: 0, steer: 0, brake: true }, 0.2);
  assert.ok(braked.speed < steered.speed);
});

test('surface.setBuildingFootprints shrinks collision to 1900 house footprints and restores modern buildings', () => {
  const scene = {
    size: 60,
    areas: [],
    roads: [],
    water: [],
    streams: [],
    bridges: [],
    buildings: [
      { rings: [[[-10, -10], [10, -10], [10, 10], [-10, 10]]], height: 12 }
    ]
  };
  const surface = buildSurface(scene, { water: { drop: 0.4, depth: 1.5 } });

  assert.equal(surface.classAt(8, 8), C.BUILDING);
  assert.equal(surface.canWalk(8, 8, null, 'free'), false);

  surface.setBuildingFootprints([[[-2, -2], [2, -2], [2, 2], [-2, 2]]]);
  assert.equal(surface.classAt(0, 0), C.BUILDING);
  assert.equal(surface.canWalk(0, 0, null, 'free'), false);
  assert.notEqual(surface.classAt(8, 8), C.BUILDING);
  assert.equal(surface.canWalk(8, 8, null, 'free'), true);

  surface.setBuildingFootprints(null);
  assert.equal(surface.classAt(8, 8), C.BUILDING);
  assert.equal(surface.canWalk(8, 8, null, 'free'), false);
});
