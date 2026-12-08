import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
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

const VEHICLE_TYPES = {
  sedan: { file: 'sedan.glb', length: 4.3, speed: 10.5 },
  hatchback: { file: 'hatchback.glb', length: 4.0, speed: 10.5 },
  crossover: { file: 'crossover.glb', length: 4.4, speed: 10.2 },
  suv: { file: 'suv.glb', length: 4.7, speed: 10.0 },
  taxi: { file: 'taxi.glb', length: 4.4, speed: 11.0 },
  van: { file: 'van.glb', length: 4.5, speed: 9.0 },
  bus: { file: 'bus.glb', length: 9.2, speed: 8.2 }
};

/**
 * Manages Korean right-hand-traffic moving vehicles and deterministic parked cars
 * using open-source CC0 GLB vehicle models.
 */
export function createTrafficSystem(game) {
  let group = null;
  let currentWorld = null;
  let vehicles = [];
  let parked = [];
  let density = 1;
  let eraId = '2026';
  let templatesPromise = null;
  let onBoardCallback = null;

  const headMat = new THREE.MeshStandardMaterial({ color: '#fff4cf', emissive: '#ffe79e', emissiveIntensity: 0.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#a81c1c', emissive: '#ff2b2b', emissiveIntensity: 0.1 });

  const VEHICLE_PALETTE = {
    sedan: ['#2a3340', '#d8dde4', '#1c2026', '#4a5564', '#6b2026'],
    hatchback: ['#e5e9ef', '#2d4b73', '#3c424b', '#8c332b'],
    crossover: ['#28303a', '#cfd5dc', '#3b4a3f', '#545b66'],
    suv: ['#1b1f26', '#3a4048', '#d5dae0', '#2b3e52'],
    taxi: ['#eb6819'],
    van: ['#dce1e8', '#333b47', '#264366'],
    bus: ['#1b4f9c', '#2e7d32'],
  };

  function applyVehicleMaterials(scene, type, seed = 0) {
    const palette = VEHICLE_PALETTE[type] || ['#3a424d'];
    const paintHex = palette[Math.abs(seed) % palette.length];
    scene.traverse(obj => {
      if (!obj.isMesh || !obj.material) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = mats.map(m => {
        const name = (m.name || '').toLowerCase();
        const cloned = m.clone();
        if (name.includes('glass') || name.includes('window')) {
          cloned.color.set('#182433');
          cloned.roughness = 0.14;
          cloned.metalness = 0.2;
        } else if (name.includes('black') || name.includes('tire') || name.includes('wheel')) {
          cloned.color.set('#1a1d22');
          cloned.roughness = 0.78;
        } else if (name.includes('white')) {
          cloned.color.set('#edf1f5');
          cloned.roughness = 0.42;
        } else if (name.includes('roof')) {
          cloned.color.set('#d4dae2');
          cloned.roughness = 0.5;
        } else if (name.includes('paint') || type === 'bus') {
          cloned.color.set(paintHex);
          cloned.roughness = 0.34;
          cloned.metalness = 0.15;
        }
        cloned.needsUpdate = true;
        return cloned;
      });
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    });
  }

  const tireMat = new THREE.MeshStandardMaterial({ color: '#181b20', roughness: 0.82 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#b4bcc6', roughness: 0.3, metalness: 0.65 });

  function attachWheels(wrapper, type, size) {
    const r = type === 'bus' ? 0.42 : 0.33;
    const w = type === 'bus' ? 0.26 : 0.20;
    const trackX = Math.max(0.62, size.x * 0.43);
    const frontZ = size.z * 0.31;
    const rearZ = -size.z * 0.31;
    const tireGeo = new THREE.CylinderGeometry(r, r, w, 14);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.02, 12);
    rimGeo.rotateZ(Math.PI / 2);
    for (const wx of [-trackX, trackX]) {
      for (const wz of [frontZ, rearZ]) {
        const tire = new THREE.Mesh(tireGeo, tireMat);
        tire.position.set(wx, r, wz);
        tire.frustumCulled = false;
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.set(wx, r, wz);
        rim.frustumCulled = false;
        wrapper.add(tire, rim);
      }
    }
  }

  async function loadTemplates() {
    if (templatesPromise) return templatesPromise;
    const loader = new GLTFLoader();
    const base = `${import.meta.env.BASE_URL}assets/vehicles/`;
    templatesPromise = Promise.all(
      Object.entries(VEHICLE_TYPES).map(async ([type, spec]) => {
        const { scene } = await loader.loadAsync(`${base}${spec.file}`);
        applyVehicleMaterials(scene, type, 0);
        const box = new THREE.Box3().setFromObject(scene);
        return [type, { scene, minY: box.min.y, size: box.getSize(new THREE.Vector3()) }];
      })
    ).then(Object.fromEntries);
    return templatesPromise;
  }

  function cloneVehicle(templates, type, seed = 0) {
    const tpl = templates[type] || templates.sedan;
    const wrapper = new THREE.Group();
    const model = tpl.scene.clone(true);
    applyVehicleMaterials(model, type, seed);
    // Vehicle GLBs have chassis minY at ~0.33-0.35m (wheel clearance); keep y=0 as tire contact plane
    model.position.y = tpl.minY > 0.18 ? 0.02 : -tpl.minY + 0.02;
    wrapper.add(model);
    attachWheels(wrapper, type, tpl.size);

    const w = tpl.size.x * 0.34;
    const halfLen = tpl.size.z * 0.5;
    const lightGeo = new THREE.BoxGeometry(0.24, 0.1, 0.05);
    for (const lx of [-w, w]) {
      const head = new THREE.Mesh(lightGeo, headMat);
      head.position.set(lx, 0.52, -halfLen - 0.02);
      const tail = new THREE.Mesh(lightGeo, tailMat);
      tail.position.set(lx, 0.55, halfLen + 0.02);
      wrapper.add(head, tail);
    }
    return wrapper;
  }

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
        const laneOffset = road.kind === 'arterial' ? 2.1 : 1.55;
        for (const dir of [1, -1]) {
          const tdx = dx * dir, tdz = dz * dir;
          const rx = -tdz * laneOffset, rz = tdx * laneOffset;
          const sx = (dir > 0 ? ax : bx) + rx, sz = (dir > 0 ? az : bz) + rz;
          const ex = (dir > 0 ? bx : ax) + rx, ez = (dir > 0 ? bz : az) + rz;
          segments.push({ kind: road.kind, sx, sz, ex, ez, dx: tdx, dz: tdz, len, next: [], reverse: null });
        }
      }
    }
    // Link opposite lanes for dead-end U-turns and link connected forward segments
    for (let i = 0; i < segments.length; i += 2) {
      if (segments[i + 1]) {
        segments[i].reverse = segments[i + 1];
        segments[i + 1].reverse = segments[i];
      }
    }
    for (const seg of segments) {
      for (const cand of segments) {
        if (cand === seg || cand === seg.reverse) continue;
        const dist = Math.hypot(cand.sx - seg.ex, cand.sz - seg.ez);
        const dot = seg.dx * cand.dx + seg.dz * cand.dz;
        if (dist < 11 && dot > 0.2) {
          seg.next.push(cand);
        }
      }
      if (!seg.next.length) {
        for (const cand of segments) {
          if (cand === seg || cand === seg.reverse) continue;
          const dist = Math.hypot(cand.sx - seg.ex, cand.sz - seg.ez);
          const dot = seg.dx * cand.dx + seg.dz * cand.dz;
          if (dist < 12 && dot > -0.25) seg.next.push(cand);
        }
      }
    }
    return segments;
  }

  async function populate(world) {
    dispose();
    currentWorld = world;
    if (!world?.scene) return;
    let templates;
    try {
      templates = await loadTemplates();
    } catch (error) {
      console.warn('Vehicle GLB load failed:', error);
      return;
    }
    if (game.world !== world) return;

    group = new THREE.Group();
    group.name = 'SeoulTrafficSystem';
    const rng = createRng(436842535);
    const segments = extractDriveSegments(world);
    const arterialTypes = ['sedan', 'hatchback', 'crossover', 'suv', 'taxi', 'van', 'bus'];
    const streetTypes = ['sedan', 'hatchback', 'crossover', 'suv', 'taxi', 'van'];

    const maxVehicles = Math.min(36, Math.max(8, Math.floor(segments.length * 0.35)));
    for (let i = 0; i < maxVehicles && segments.length > 0; i++) {
      const seg = segments[Math.floor(rng() * segments.length)];
      const pool = seg.kind === 'arterial' ? arterialTypes : streetTypes;
      const type = pool[Math.floor(rng() * pool.length)];
      const spec = VEHICLE_TYPES[type];
      const mesh = cloneVehicle(templates, type, i);
      const t = rng();
      const x = seg.sx + (seg.ex - seg.sx) * t;
      const z = seg.sz + (seg.ez - seg.sz) * t;
      mesh.position.set(x, world.surface.heightAt(x, z), z);
      mesh.rotation.y = Math.atan2(-seg.dx, -seg.dz);
      group.add(mesh);
      vehicles.push({
        mesh, type, seg, t,
        speed: spec.speed * (0.85 + rng() * 0.25),
        currentSpeed: spec.speed * 0.7
      });
    }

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
        const type = streetTypes[Math.floor(rng() * streetTypes.length)];
        const mesh = cloneVehicle(templates, type, parkedCount);
        const py = world.surface.heightAt(px, pz);
        const pHeading = Math.atan2(-dx, -dz);
        mesh.position.set(px, py, pz);
        mesh.rotation.y = pHeading;
        group.add(mesh);
        parked.push({ id: `parked-${parkedCount + 1}`, mesh, type, x: px, y: py, z: pz, heading: pHeading, claimed: false });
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
    const eraHideMotor = eraId === '1900';
    group.visible = !eraHideMotor;
    if (eraHideMotor) return;

    for (const p of parked) {
      p.mesh.visible = !p.claimed && !eraHideMotor && !(eraId === '1988' && (p.type === 'suv' || p.type === 'crossover'));
    }

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const eraAllowed = !eraHideMotor && !(eraId === '1988' && (v.type === 'suv' || v.type === 'crossover'));
      v.mesh.visible = !v.claimed && eraAllowed && i < activeCount;
      if (!v.mesh.visible) continue;

      let targetSpeed = v.speed;
      const distRemaining = (1 - v.t) * v.seg.len;

      if (distRemaining < 16) {
        for (const sig of signals) {
          if (Math.hypot(sig.x - v.seg.ex, sig.z - v.seg.ez) < 14) {
            const red = sig.approaches?.some(a => a.car === 'red' || a.car === 'yellow');
            if (red) targetSpeed = 0;
            break;
          }
        }
      }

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
        const overflow = (v.t - 1) * v.seg.len;
        if (v.seg.next && v.seg.next.length > 0) {
          const nextSeg = v.seg.next[(i + Math.floor(v.seg.len)) % v.seg.next.length];
          v.seg = nextSeg;
          v.t = Math.min(0.95, overflow / nextSeg.len);
        } else if (v.seg.reverse) {
          v.seg = v.seg.reverse;
          v.t = Math.min(0.95, overflow / v.seg.len);
        } else {
          v.t -= 1;
        }
      }

      const nx = v.seg.sx + (v.seg.ex - v.seg.sx) * v.t;
      const nz = v.seg.sz + (v.seg.ez - v.seg.sz) * v.t;
      v.mesh.position.set(nx, world.surface.heightAt(nx, nz) + 0.015, nz);
      const targetYaw = Math.atan2(-v.seg.dx, -v.seg.dz);
      let diff = targetYaw - v.mesh.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.mesh.rotation.y += diff * Math.min(1, dt * 8);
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

  function getObstacles() {
    const out = [];
    for (const v of vehicles) {
      if (v.mesh.visible) out.push({ x: v.mesh.position.x, z: v.mesh.position.z, radius: v.type === 'bus' ? 3.8 : 2.2 });
    }
    for (const p of parked) {
      if (p.mesh.visible) out.push({ x: p.x, z: p.z, radius: 2.2 });
    }
    return out;
  }

  function claimVehicle(id) {
    const moving = vehicles.find((v, i) => `npc-car-${i + 1}` === id && !v.claimed);
    if (moving) {
      moving.claimed = true;
      moving.mesh.visible = false;
      return {
        type: moving.type,
        x: moving.mesh.position.x,
        z: moving.mesh.position.z,
        heading: moving.mesh.rotation.y
      };
    }
    const p = parked.find(item => item.id === id && !item.claimed);
    if (p) {
      p.claimed = true;
      p.mesh.visible = false;
      return { type: p.type, x: p.x, z: p.z, heading: p.heading };
    }
    return null;
  }

  function getInteractables() {
    if (!group || eraId === '1900') return [];
    const items = [];
    for (const p of parked) {
      if (!p.mesh.visible) continue;
      items.push({
        id: p.id,
        type: 'vehicle',
        name: `${p.type} 차량 탑승`,
        x: p.x,
        y: p.y,
        z: p.z,
        detail: '주차된 차량에 탑승했습니다. [W/S] 가속·후진, [A/D] 조향, [E] 하차',
        onInteract() {
          const claimed = claimVehicle(p.id);
          if (claimed) onBoardCallback?.(claimed);
        }
      });
    }
    vehicles.forEach((v, i) => {
      if (!v.mesh.visible) return;
      const vid = `npc-car-${i + 1}`;
      items.push({
        id: vid,
        type: 'vehicle',
        name: `${v.type} 차량 탑승`,
        x: v.mesh.position.x,
        y: v.mesh.position.y,
        z: v.mesh.position.z,
        detail: '도로 위 차량에 탑승했습니다. [W/S] 가속·후진, [A/D] 조향, [E] 하차',
        onInteract() {
          const claimed = claimVehicle(vid);
          if (claimed) onBoardCallback?.(claimed);
        }
      });
    });
    return items;
  }

  return {
    update,
    dispose,
    setEra(nextEra) { eraId = nextEra || '2026'; },
    setOnBoard(cb) { onBoardCallback = cb; },
    setDensity(value) { density = Math.max(0, Math.min(1.5, Number(value) || 0)); },
    getDensity: () => density,
    getNearestVehicleDistance,
    getObstacles,
    claimVehicle,
    getInteractables,
    getActiveCount: () => (!group?.visible ? 0 : vehicles.filter(v => v.mesh.visible).length + parked.filter(p => p.mesh.visible).length)
  };
}
