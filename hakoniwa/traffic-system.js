import * as THREE from 'three';
import { C } from './src/surface.js';

function createRng(seed = 900114) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VEHICLE_SPECS = {
  sedan: { length: 4.3, width: 1.78, height: 1.42, colors: ['#e8ecef', '#2f3a45', '#8c97a3', '#1f3652', '#4c5259'], speed: 10.5 },
  suv: { length: 4.6, width: 1.88, height: 1.68, colors: ['#1f2429', '#d8dde2', '#525b63', '#2e473b'], speed: 10.0 },
  taxi: { length: 4.3, width: 1.78, height: 1.44, colors: ['#f28c28', '#cfd6dc'], speed: 11.0 },
  van: { length: 4.4, width: 1.75, height: 1.92, colors: ['#f4f6f7', '#3f699c'], speed: 9.0 },
  bus: { length: 8.8, width: 2.35, height: 2.95, colors: ['#295ea8', '#3c8c5c'], speed: 8.2 }
};

function buildVehicleMesh(type, color, headMat, tailMat, glassMat, wheelMat) {
  const spec = VEHICLE_SPECS[type];
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.25 });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(spec.width, spec.height * 0.45, spec.length), bodyMat);
  lower.position.y = 0.28 + spec.height * 0.225;
  lower.castShadow = true;
  lower.receiveShadow = true;
  group.add(lower);

  const cabinLen = type === 'bus' ? spec.length * 0.94 : type === 'van' ? spec.length * 0.72 : spec.length * 0.54;
  const cabinZ = type === 'bus' ? 0 : -spec.length * 0.04;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.9, spec.height * 0.44, cabinLen), bodyMat);
  cabin.position.set(0, 0.28 + spec.height * 0.64, cabinZ);
  cabin.castShadow = true;
  group.add(cabin);

  const wind = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.92, spec.height * 0.28, cabinLen * 0.88), glassMat);
  wind.position.set(0, 0.28 + spec.height * 0.64, cabinZ);
  group.add(wind);

  if (type === 'taxi') {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.22), headMat);
    cap.position.set(0, 0.28 + spec.height * 0.9, 0.1);
    group.add(cap);
  }

  const wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const wx of [-spec.width * 0.46, spec.width * 0.46]) {
    for (const wz of [-spec.length * 0.3, spec.length * 0.3]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(wx, 0.3, wz);
      group.add(wheel);
    }
  }

  const lightGeo = new THREE.BoxGeometry(0.28, 0.12, 0.06);
  for (const lx of [-spec.width * 0.34, spec.width * 0.34]) {
    const head = new THREE.Mesh(lightGeo, headMat);
    head.position.set(lx, 0.48, spec.length / 2 + 0.01);
    const tail = new THREE.Mesh(lightGeo, tailMat);
    tail.position.set(lx, 0.5, -spec.length / 2 - 0.01);
    group.add(head, tail);
  }
  return group;
}

/**
 * Manages Korean right-hand-traffic moving vehicles and deterministic parked cars
 * on real road segments without modifying HakoniwaCity's core renderer.
 */
export function createTrafficSystem(game) {
  let group = null;
  let currentWorld = null;
  let vehicles = [];
  let parked = [];
  let density = 1;

  const glassMat = new THREE.MeshStandardMaterial({ color: '#1b2833', roughness: 0.15, metalness: 0.6 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#1e2124', roughness: 0.9 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#fff4cf', emissive: '#ffe79e', emissiveIntensity: 0.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#a81c1c', emissive: '#ff2b2b', emissiveIntensity: 0.1 });

  function extractDriveSegments(world) {
    const segments = [];
    for (const road of world.scene.roads || []) {
      if (road.kind !== 'arterial' && road.kind !== 'street') continue;
      for (let i = 1; i < road.points.length; i++) {
        const [ax, az] = road.points[i - 1];
        const [bx, bz] = road.points[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 16) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        // Right-hand traffic: offset to right of travel direction (-dz, dx)
        const laneOffset = road.kind === 'arterial' ? 2.1 : 1.55;
        for (const dir of [1, -1]) {
          const tdx = dx * dir, tdz = dz * dir;
          const rx = -tdz * laneOffset, rz = tdx * laneOffset;
          const sx = (dir > 0 ? ax : bx) + rx, sz = (dir > 0 ? az : bz) + rz;
          const ex = (dir > 0 ? bx : ax) + rx, ez = (dir > 0 ? bz : az) + rz;
          segments.push({ kind: road.kind, sx, sz, ex, ez, dx: tdx, dz: tdz, len });
        }
      }
    }
    return segments;
  }

  function populate(world) {
    dispose();
    currentWorld = world;
    if (!world?.scene) return;
    group = new THREE.Group();
    group.name = 'SeoulTrafficSystem';
    const rng = createRng(436842535);
    const segments = extractDriveSegments(world);
    const types = ['sedan', 'sedan', 'suv', 'taxi', 'van', 'bus'];

    // Moving vehicles
    const maxVehicles = Math.min(36, Math.max(8, Math.floor(segments.length * 0.35)));
    for (let i = 0; i < maxVehicles && segments.length > 0; i++) {
      const seg = segments[Math.floor(rng() * segments.length)];
      const type = seg.kind === 'arterial' ? types[Math.floor(rng() * types.length)] : types[Math.floor(rng() * 5)];
      const spec = VEHICLE_SPECS[type];
      const color = spec.colors[Math.floor(rng() * spec.colors.length)];
      const mesh = buildVehicleMesh(type, color, headMat, tailMat, glassMat, wheelMat);
      const t = rng();
      const x = seg.sx + (seg.ex - seg.sx) * t;
      const z = seg.sz + (seg.ez - seg.sz) * t;
      mesh.position.set(x, world.surface.heightAt(x, z), z);
      mesh.rotation.y = Math.atan2(seg.dx, seg.dz);
      group.add(mesh);
      vehicles.push({
        mesh, type, seg, t,
        speed: spec.speed * (0.85 + rng() * 0.25),
        currentSpeed: spec.speed * 0.7
      });
    }

    // Static parked vehicles on side streets/lots
    let parkedCount = 0;
    for (const road of world.scene.roads || []) {
      if (parkedCount >= 24) break;
      if (road.kind !== 'lane' && road.kind !== 'street') continue;
      for (let i = 1; i < road.points.length && parkedCount < 24; i++) {
        if (rng() > 0.45) continue;
        const [ax, az] = road.points[i - 1], [bx, bz] = road.points[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 14) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        const px = (ax + bx) * 0.5 - dz * 3.1;
        const pz = (az + bz) * 0.5 + dx * 3.1;
        if (world.surface.classAt(px, pz) === C.BUILDING) continue;
        const type = rng() > 0.3 ? 'sedan' : 'suv';
        const spec = VEHICLE_SPECS[type];
        const color = spec.colors[Math.floor(rng() * spec.colors.length)];
        const mesh = buildVehicleMesh(type, color, headMat, tailMat, glassMat, wheelMat);
        mesh.position.set(px, world.surface.heightAt(px, pz), pz);
        mesh.rotation.y = Math.atan2(dx, dz);
        group.add(mesh);
        parked.push(mesh);
        parkedCount++;
      }
    }

    world.city.add(group);
  }

  function isNightMode(world) {
    const cond = world.preset?.conditions;
    return world.look === 'night' || world.look === 'sunset' || cond?.time === 'night' || cond?.time === 'sunset';
  }

  function update(dt) {
    if (game.world !== currentWorld) populate(game.world);
    const world = game.world;
    if (!world || !group) return;

    const night = isNightMode(world);
    headMat.emissiveIntensity = night ? 2.4 : 0.1;
    tailMat.emissiveIntensity = night ? 1.8 : 0.1;

    const activeCount = Math.round(vehicles.length * Math.min(1, density));
    const signals = world.signals?.() || [];
    const playerPos = game.player.position;

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      v.mesh.visible = i < activeCount;
      if (!v.mesh.visible) continue;

      let targetSpeed = v.speed;
      const distRemaining = (1 - v.t) * v.seg.len;

      // Slow at red/yellow traffic signals near segment end
      if (distRemaining < 16) {
        for (const sig of signals) {
          if (Math.hypot(sig.x - v.seg.ex, sig.z - v.seg.ez) < 14) {
            const red = sig.approaches?.some(a => a.car === 'red' || a.car === 'yellow');
            if (red) targetSpeed = 0;
            break;
          }
        }
      }

      // Maintain gap from player or lead vehicle
      const mx = v.mesh.position.x, mz = v.mesh.position.z;
      if (Math.hypot(playerPos.x - mx, playerPos.z - mz) < 6.5) targetSpeed = 0;
      for (let j = 0; j < activeCount; j++) {
        if (i === j) continue;
        const other = vehicles[j];
        if (other.seg === v.seg && other.t > v.t && (other.t - v.t) * v.seg.len < 9.5) {
          targetSpeed = 0;
          break;
        }
      }

      v.currentSpeed += (targetSpeed - v.currentSpeed) * Math.min(1, dt * 4);
      v.t += (v.currentSpeed * dt) / v.seg.len;
      if (v.t >= 1) {
        v.t -= 1;
      }

      const nx = v.seg.sx + (v.seg.ex - v.seg.sx) * v.t;
      const nz = v.seg.sz + (v.seg.ez - v.seg.sz) * v.t;
      v.mesh.position.set(nx, world.surface.heightAt(nx, nz), nz);
    }
  }

  function getNearestVehicleDistance(x, z) {
    let best = Infinity;
    for (const v of vehicles) {
      if (!v.mesh.visible) continue;
      const d = Math.hypot(v.mesh.position.x - x, v.mesh.position.z - z);
      if (d < best) best = d;
    }
    return best;
  }

  function dispose() {
    if (group && group.parent) group.parent.remove(group);
    group = null;
    vehicles = [];
    parked = [];
    currentWorld = null;
  }

  return {
    update,
    dispose,
    setDensity(value) { density = Math.max(0, Math.min(1.5, Number(value) || 0)); },
    getDensity: () => density,
    getNearestVehicleDistance,
    getActiveCount: () => vehicles.filter(v => v.mesh.visible).length + parked.length
  };
}
