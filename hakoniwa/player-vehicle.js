import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { C } from './src/surface.js';
import { createLocalCoordinates } from './geo-engine.js';
import { stepVehiclePhysics } from './vehicle-physics.js';
import './vehicle-hud.css';

export { stepVehiclePhysics };

export const VEHICLE_MODELS = {
  sedan: { file: 'sedan.glb', label: '중형 세단', maxSpeed: 16.5 },
  taxi: { file: 'taxi.glb', label: '서울 택시', maxSpeed: 17.0 },
  suv: { file: 'suv.glb', label: '패밀리 SUV', maxSpeed: 16.0 },
  hatchback: { file: 'hatchback.glb', label: '소형 해치백', maxSpeed: 15.8 },
  crossover: { file: 'crossover.glb', label: '크로스오버', maxSpeed: 16.2 },
  van: { file: 'van.glb', label: '소형 승합차', maxSpeed: 14.5 },
  bus: { file: 'bus.glb', label: '시내버스', maxSpeed: 13.0 }
};

export const VEHICLE_CAMERA_MODES = ['chase', 'near', 'hood', 'quarter', 'orbit'];
const CAMERA_LABELS = {
  chase: '후방 3인칭',
  near: '가까운 후방',
  hood: '운전석 1인칭',
  quarter: '쿼터뷰',
  orbit: '자유 카메라'
};

export function createPlayerVehicleSystem(game, { goalProvider, obstaclesProvider, onEvent, onDriveAudio } = {}) {
  const loader = new GLTFLoader();
  const cache = new Map();
  let currentWorld = null;
  let vehicles = [];
  let scatterCars = [];
  let active = null;
  let cameraMode = 'chase';
  let statusNotice = '';
  let eraId = '2026';
  let virtualBrake = false;
  const driveKeys = new Set();

  const headMat = new THREE.MeshStandardMaterial({ color: '#fff4cf', emissive: '#ffe79e', emissiveIntensity: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#a81c1c', emissive: '#ff2b2b', emissiveIntensity: 0.2 });
  const revMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#e8f4ff', emissiveIntensity: 0 });

  const hud = document.createElement('aside');
  hud.className = 'seoul-vehicle-hud';
  hud.hidden = true;
  hud.innerHTML = `
    <div class="seoul-vehicle-hud-top">
      <span class="seoul-vehicle-speed"><span data-v-kmh>0</span><small>km/h</small></span>
      <span class="seoul-vehicle-gear" data-v-gear>P</span>
    </div>
    <div class="seoul-vehicle-meta" data-v-meta></div>
    <div class="seoul-vehicle-controls">[W/S] 가속·후진 · [A/D] 조향 · [Space] 브레이크 · [V] 시점 · [R] 복구 · [E] 하차</div>`;
  document.body.append(hud);

  const PLAYER_PAINT = {
    sedan: '#2a3340', hatchback: '#2d4b73', crossover: '#3b4a3f',
    suv: '#1b1f26', taxi: '#eb6819', van: '#dce1e8', bus: '#1b4f9c'
  };
  const pvTireMat = new THREE.MeshStandardMaterial({ color: '#181b20', roughness: 0.82 });
  const pvRimMat = new THREE.MeshStandardMaterial({ color: '#b4bcc6', roughness: 0.3, metalness: 0.65 });

  async function loadModel(type) {
    const spec = VEHICLE_MODELS[type] || VEHICLE_MODELS.sedan;
    const key = `${type}:${spec.file}`;
    if (cache.has(key)) return cache.get(key);
    const { scene } = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/vehicles/${spec.file}`);
    const paintHex = PLAYER_PAINT[type] || '#2a3340';
    scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const next = mats.map(m => {
          const n = (m.name || '').toLowerCase();
          const c = m.clone();
          if (n.includes('glass')) { c.color.set('#182433'); c.roughness = 0.14; c.metalness = 0.2; }
          else if (n.includes('black')) { c.color.set('#1a1d22'); c.roughness = 0.78; }
          else if (n.includes('white')) { c.color.set('#edf1f5'); c.roughness = 0.42; }
          else if (n.includes('roof')) { c.color.set('#d4dae2'); c.roughness = 0.5; }
          else if (n.includes('paint') || type === 'bus') { c.color.set(paintHex); c.roughness = 0.34; c.metalness = 0.15; }
          c.needsUpdate = true;
          return c;
        });
        o.material = Array.isArray(o.material) ? next : next[0];
      }
    });
    const box = new THREE.Box3().setFromObject(scene);
    const tpl = { scene, minY: box.min.y, size: box.getSize(new THREE.Vector3()) };
    cache.set(key, tpl);
    return tpl;
  }

  async function spawnVehicle(type = 'sedan', x, z, heading = 0, status = 'Available', { exact = false } = {}) {
    const world = game.world;
    if (!world) return null;
    const tpl = await loadModel(type);
    if (game.world !== world) return null;

    const spec = VEHICLE_MODELS[type] || VEHICLE_MODELS.sedan;
    const notBuilding = world.surface.classAt(x, z) !== C.BUILDING;
    const safePt = (exact && notBuilding) || (notBuilding && world.surface.canWalk(x, z, world.surface.heightAt(x, z), 'free'))
      ? [x, z]
      : (world.surface.nearestFree(x, z, 'free', 24) || [x, z]);

    const group = new THREE.Group();
    const model = tpl.scene.clone(true);
    model.position.y = tpl.minY > 0.18 ? 0.02 : -tpl.minY + 0.02;
    group.add(model);
    const r = type === 'bus' ? 0.42 : 0.33;
    const wWheel = type === 'bus' ? 0.26 : 0.20;
    const trackX = Math.max(0.62, tpl.size.x * 0.43);
    const tireGeo = new THREE.CylinderGeometry(r, r, wWheel, 14);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(r * 0.58, r * 0.58, wWheel + 0.02, 12);
    rimGeo.rotateZ(Math.PI / 2);
    for (const wx of [-trackX, trackX]) {
      for (const wz of [tpl.size.z * 0.31, -tpl.size.z * 0.31]) {
        const tire = new THREE.Mesh(tireGeo, pvTireMat);
        tire.position.set(wx, r, wz);
        tire.frustumCulled = false;
        const rim = new THREE.Mesh(rimGeo, pvRimMat);
        rim.position.set(wx, r, wz);
        rim.frustumCulled = false;
        group.add(tire, rim);
      }
    }

    const w = tpl.size.x * 0.34, halfLen = tpl.size.z * 0.5;
    const lightGeo = new THREE.BoxGeometry(0.24, 0.1, 0.05);
    for (const lx of [-w, w]) {
      const head = new THREE.Mesh(lightGeo, headMat);
      head.position.set(lx, 0.52, -halfLen - 0.02);
      const tail = new THREE.Mesh(lightGeo, tailMat);
      tail.position.set(lx, 0.55, halfLen + 0.02);
      group.add(head, tail);
    }
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.05), revMat);
    rev.position.set(0, 0.48, halfLen + 0.02);
    group.add(rev);

    const y = world.surface.heightAt(safePt[0], safePt[1]);
    group.position.set(safePt[0], y, safePt[1]);
    group.rotation.y = heading;
    world.city.add(group);

    const vehicle = {
      id: `pv-${vehicles.length + 1}`,
      type,
      label: spec.label,
      maxSpeed: spec.maxSpeed,
      status,
      mesh: group,
      x: safePt[0],
      y,
      z: safePt[1],
      heading,
      speed: 0
    };
    vehicles.push(vehicle);
    return vehicle;
  }

  function isBlocked(world, x, z) {
    const half = world.scene.size / 2 - 3;
    if (Math.abs(x) > half || Math.abs(z) > half) return true;
    const cls = world.surface.classAt(x, z);
    if (cls === C.BUILDING || cls === C.WATER) return true;
    for (const [ox, oz] of [[1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]]) {
      if (world.surface.classAt(x + ox, z + oz) === C.BUILDING) return true;
    }
    for (const obs of obstaclesProvider?.() || []) {
      if (Math.hypot(x - obs.x, z - obs.z) < (obs.radius || 2.2) + 1.4) return true;
    }
    return false;
  }

  function board(vehicle) {
    if (!vehicle || vehicle.status === 'Disabled' || active) return false;
    active = vehicle;
    active.status = 'PlayerDriving';
    game.setInputEnabled(false);
    game.player.visible = false;
    hud.hidden = false;
    onDriveAudio?.({ driving: true, speedRatio: 0, event: 'start' });
    onEvent?.('vehicle-enter', active);
    return true;
  }

  function exit() {
    if (!active) return false;
    if (Math.abs(active.speed) > 1.8) {
      statusNotice = '속도를 줄인 뒤 하차하세요.';
      return false;
    }
    const world = game.world;
    const lx = -Math.cos(active.heading), lz = Math.sin(active.heading);
    const candidates = [
      [active.x + lx * 2.1, active.z + lz * 2.1],
      [active.x - lx * 2.1, active.z - lz * 2.1],
      [active.x + Math.sin(active.heading) * 3.0, active.z + Math.cos(active.heading) * 3.0]
    ];
    let exitPt = candidates.find(([cx, cz]) => !isBlocked(world, cx, cz) && world.surface.canWalk(cx, cz, null, 'free'));
    if (!exitPt) exitPt = world.surface.nearestFree(active.x, active.z, 'free', 16) || [active.x, active.z];

    const exited = active;
    exited.speed = 0;
    exited.status = 'Available';
    active = null;
    virtualBrake = false;
    driveKeys.clear();
    hud.hidden = true;
    game.player.visible = true;
    game.setInputEnabled(true);
    game.goTo(exitPt[0], exitPt[1]);
    onDriveAudio?.({ driving: false, speedRatio: 0, event: 'door' });
    onEvent?.('vehicle-exit', exited);
    return true;
  }

  function recover() {
    if (!active || !game.world) return false;
    const pt = game.world.surface.nearestFree(active.x, active.z, 'free', 24);
    if (!pt) return false;
    active.x = pt[0];
    active.z = pt[1];
    active.y = game.world.surface.heightAt(pt[0], pt[1]);
    active.speed = 0;
    active.mesh.position.set(active.x, active.y, active.z);
    statusNotice = '차량을 안전한 위치로 복구했습니다.';
    return true;
  }

  function updateVehicleCamera(dt) {
    if (!active || !game.world) return;
    if (cameraMode === 'orbit') {
      game.controls.enablePan = true;
      game.controls.update();
      return;
    }
    game.controls.enablePan = false;
    const fx = -Math.sin(active.heading), fz = -Math.cos(active.heading);
    const target = new THREE.Vector3(active.x, active.y + (cameraMode === 'hood' ? 1.35 : 1.1), active.z);
    let desired;
    if (cameraMode === 'hood') {
      desired = new THREE.Vector3(active.x + fx * 0.2, active.y + 1.4, active.z + fz * 0.2);
      target.set(active.x + fx * 12, active.y + 1.25, active.z + fz * 12);
    } else if (cameraMode === 'near') {
      desired = new THREE.Vector3(active.x - fx * 4.8, active.y + 2.2, active.z - fz * 4.8);
    } else if (cameraMode === 'quarter') {
      desired = new THREE.Vector3(active.x + 14, active.y + 18, active.z + 14);
    } else {
      desired = new THREE.Vector3(active.x - fx * 7.6, active.y + 3.1, active.z - fz * 7.6);
    }
    const floor = game.world.surface.heightAt(desired.x, desired.z) + 0.65;
    if (desired.y < floor) desired.y = floor;
    const alpha = Math.min(1, dt * 8);
    game.controls.target.lerp(target, alpha);
    game.camera.position.lerp(desired, alpha);
    game.controls.update();
  }

  function collectScatterCars(world) {
    scatterCars = [];
    if (!world?.city) return;
    const meshes = {};
    world.city.traverse(obj => {
      if (obj.isInstancedMesh && /^Cars (sedan|kei)( glass)?$/.test(obj.name)) {
        meshes[obj.name] = obj;
      }
    });
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    for (const [bodyName, glassName, vType] of [
      ['Cars sedan', 'Cars sedan glass', 'sedan'],
      ['Cars kei', 'Cars kei glass', 'hatchback']
    ]) {
      const body = meshes[bodyName];
      if (!body) continue;
      const glass = meshes[glassName] || null;
      for (let i = 0; i < body.count; i++) {
        body.getMatrixAt(i, m);
        m.decompose(pos, quat, scl);
        if (scl.x < 0.05) continue;
        euler.setFromQuaternion(quat, 'YXZ');
        scatterCars.push({
          id: `scatter-${vType}-${i}`,
          type: vType,
          label: VEHICLE_MODELS[vType]?.label || '승용차',
          index: i,
          body,
          glass,
          x: pos.x,
          y: pos.y,
          z: pos.z,
          heading: euler.y,
          claimed: false
        });
      }
    }
  }

  function update(dt) {
    const world = game.world;
    if (world && world !== currentWorld) {
      currentWorld = world;
      vehicles = [];
      active = null;
      hud.hidden = true;
      collectScatterCars(world);
      // Spawn default tutorial / free-roam car near player start
      const px = game.player.position.x + 6;
      const pz = game.player.position.z - 5;
      spawnVehicle('sedan', px, pz, 0.4, 'Available');
    }
    if (!world) return;

    const night = world.look === 'night' || world.look === 'sunset';
    for (const v of vehicles) {
      if (v !== active) v.mesh.visible = eraId !== '1900';
    }
    headMat.emissiveIntensity = (active || night) ? 2.2 : 0.2;
    tailMat.emissiveIntensity = (active && (driveKeys.has('Space') || driveKeys.has('KeyS') || virtualBrake)) ? 3.0 : (night ? 1.6 : 0.2);
    revMat.emissiveIntensity = (active && active.speed < -0.2) ? 2.5 : 0;

    if (!active) return;

    const vInput = game.getMoveInput?.() || { mx: 0, mz: 0 };
    const keyThrottle = (driveKeys.has('KeyW') || driveKeys.has('ArrowUp') ? 1 : 0)
      - (driveKeys.has('KeyS') || driveKeys.has('ArrowDown') ? 1 : 0);
    const keySteer = (driveKeys.has('KeyD') || driveKeys.has('ArrowRight') ? 1 : 0)
      - (driveKeys.has('KeyA') || driveKeys.has('ArrowLeft') ? 1 : 0);
    const throttle = Math.max(-1, Math.min(1, keyThrottle + (vInput.mz || 0)));
    const steer = Math.max(-1, Math.min(1, keySteer + (vInput.mx || 0)));
    const brake = driveKeys.has('Space') || virtualBrake;

    const next = stepVehiclePhysics(active, { throttle, steer, brake }, dt);
    if (!isBlocked(world, next.x, next.z)) {
      active.x = next.x;
      active.z = next.z;
      active.speed = next.speed;
    } else {
      active.speed = -active.speed * 0.25;
      onEvent?.('vehicle-bump', active);
    }
    active.heading = next.heading;
    active.y = world.surface.heightAt(active.x, active.z);
    active.mesh.position.set(active.x, active.y, active.z);
    active.mesh.rotation.y = active.heading;
    game.player.position.set(active.x, active.y, active.z);

    updateVehicleCamera(dt);
    onDriveAudio?.({ driving: true, speedRatio: Math.min(1, Math.abs(active.speed) / active.maxSpeed) });

    const kmh = Math.round(Math.abs(active.speed) * 3.6);
    hud.querySelector('[data-v-kmh]').textContent = String(kmh);
    hud.querySelector('[data-v-gear]').textContent = active.speed > 0.3 ? 'D' : active.speed < -0.2 ? 'R' : 'P';
    const goal = goalProvider?.();
    const distText = goal ? ` · 목적지 ${Math.round(Math.hypot(active.x - goal.x, active.z - goal.z))}m` : '';
    const notice = statusNotice ? ` · ${statusNotice}` : '';
    hud.querySelector('[data-v-meta]').textContent = `${active.label} · ${CAMERA_LABELS[cameraMode]}${distText}${notice}`;
  }

  window.addEventListener('keydown', event => {
    if (!active) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Space)$/.test(event.code)) {
      event.preventDefault();
      driveKeys.add(event.code);
    } else if (event.code === 'KeyE' && !event.repeat) {
      event.preventDefault();
      event.stopImmediatePropagation();
      exit();
    } else if (event.code === 'KeyV' && !event.repeat) {
      event.preventDefault();
      event.stopImmediatePropagation();
      cameraMode = VEHICLE_CAMERA_MODES[(VEHICLE_CAMERA_MODES.indexOf(cameraMode) + 1) % VEHICLE_CAMERA_MODES.length];
    } else if (event.code === 'KeyR' && !event.repeat) {
      event.preventDefault();
      recover();
    } else if (event.code === 'KeyG' && !event.repeat) {
      onDriveAudio?.({ driving: true, speedRatio: 0, event: 'horn' });
    }
  }, true);

  window.addEventListener('keyup', event => {
    driveKeys.delete(event.code);
  });

  function getInteractables() {
    if (active || eraId === '1900') return [];
    const own = vehicles
      .filter(v => v.status === 'Available' || v.status === 'Parked')
      .map(v => ({
        id: v.id,
        type: 'vehicle',
        name: `${v.label} 탑승`,
        x: v.x,
        y: v.y,
        z: v.z,
        detail: `${v.label}에 탑승했습니다. [W/S] 가속·후진, [A/D] 조향, [E] 하차`,
        onInteract() { board(v); }
      }));
    const hiddenMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const scattered = scatterCars
      .filter(c => !c.claimed)
      .map(c => ({
        id: c.id,
        type: 'vehicle',
        name: `${c.label} 탑승`,
        x: c.x,
        y: c.y,
        z: c.z,
        detail: `${c.label}에 탑승했습니다. [W/S] 가속·후진, [A/D] 조향, [E] 하차`,
        async onInteract() {
          if (c.claimed || active) return;
          c.claimed = true;
          c.body.setMatrixAt(c.index, hiddenMat);
          c.body.instanceMatrix.needsUpdate = true;
          if (c.glass) {
            c.glass.setMatrixAt(c.index, hiddenMat);
            c.glass.instanceMatrix.needsUpdate = true;
          }
          const v = await spawnVehicle(c.type, c.x, c.z, c.heading, 'Available', { exact: true });
          if (v) board(v);
        }
      }));
    return [...own, ...scattered];
  }

  return {
    update,
    setEra(nextEra) {
      eraId = nextEra || '2026';
      for (const v of vehicles) {
        if (v !== active) v.mesh.visible = eraId !== '1900';
      }
    },
    board,
    async boardFromTraffic(claimed) {
      if (!claimed || active) return false;
      const v = await spawnVehicle(claimed.type || 'sedan', claimed.x, claimed.z, claimed.heading || 0, 'Available');
      return v ? board(v) : false;
    },
    exit,
    recover,
    spawnVehicle,
    removeActive() {
      const target = active || vehicles[vehicles.length - 1];
      if (!target) return false;
      if (target === active) exit();
      if (target.mesh.parent) target.mesh.parent.remove(target.mesh);
      vehicles = vehicles.filter(v => v !== target);
      return true;
    },
    teleportTo(lat, lon) {
      const target = active || vehicles[0];
      const coords = createLocalCoordinates(game.world?.scene);
      if (!target || !coords) return false;
      const pt = coords.toWorld(lat, lon);
      if (!pt) return false;
      target.x = pt.x;
      target.z = pt.z;
      target.y = game.world.surface.heightAt(pt.x, pt.z);
      target.speed = 0;
      target.mesh.position.set(target.x, target.y, target.z);
      return true;
    },
    exportVehicles() {
      const coords = createLocalCoordinates(game.world?.scene);
      return vehicles.map(v => ({
        id: v.id,
        type: v.type,
        status: v.status,
        heading: v.heading,
        ...(coords ? coords.toWgs84(v.x, v.z) : { x: v.x, z: v.z })
      }));
    },
    getDrivingVehicle: () => active,
    setVirtualBrake(on) { virtualBrake = Boolean(on); },
    getVehicles: () => vehicles,
    getCameraMode: () => cameraMode,
    getInteractables
  };
}
