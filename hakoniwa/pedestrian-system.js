import * as THREE from 'three';
import { C } from './src/surface.js';

function createRng(seed = 771030) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROLES = [
  { id: 'student', label: '학원생', speed: 1.55, tops: ['#2b4c7e', '#e6e8eb', '#3b5249', '#5a4a78'], dialogues: ['오늘 수학 학원 숙제가 많아서 빨리 가야 해요.', '은행사거리 쪽에 스터디카페가 새로 생겼대요.'] },
  { id: 'worker', label: '직장인', speed: 1.6, tops: ['#2e3440', '#4c566a', '#5e6b7a', '#3d342c'], dialogues: ['퇴근길에 동네 마트 들렀다 가는 길이에요.', '오늘 바람이 제법 선선하네요.'] },
  { id: 'resident', label: '동네 주민', speed: 1.25, tops: ['#c97b63', '#6b8e78', '#d4a373', '#7d8fa3'], dialogues: ['진로대림아파트 앞 산책로가 걷기 좋아요.', '중계동은 학원가가 가까워서 저녁에도 활기가 있어요.'] },
  { id: 'delivery', label: '배달 기사', speed: 2.1, tops: ['#1f7a8c', '#d97724'], dialogues: ['주문 배달이 밀려서 바쁘게 움직이고 있습니다!', '비 오는 날엔 골목길 조심하셔야 해요.'] },
  { id: 'senior', label: '어르신', speed: 1.0, tops: ['#7c6d63', '#5c6b73', '#8c7a6b'], dialogues: ['예전보다 동네 가로수가 많이 자랐구먼.', '천천히 걸으면 동네 구석구석이 다 보이지.'] },
  { id: 'jogger', label: '운동하는 주민', speed: 2.35, tops: ['#2a9d8f', '#e76f51', '#3d5a80'], dialogues: ['저녁마다 중계로 따라 한 바퀴씩 뛰고 있어요.', '운동하기 딱 좋은 날씨네요!'] }
];

function buildPedestrianMesh(role, rng, shared) {
  const group = new THREE.Group();
  const topColor = role.tops[Math.floor(rng() * role.tops.length)];
  const pantsColor = rng() > 0.5 ? '#262b33' : '#3a4654';
  const skinMat = shared.skinMat;
  const topMat = new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.9 });

  const legL = new THREE.Mesh(shared.legGeo, pantsMat);
  legL.position.set(-0.11, 0.42, 0);
  const legR = new THREE.Mesh(shared.legGeo, pantsMat);
  legR.position.set(0.11, 0.42, 0);

  const torso = new THREE.Mesh(shared.torsoGeo, topMat);
  torso.position.set(0, 1.02, 0);
  torso.castShadow = true;

  const head = new THREE.Mesh(shared.headGeo, skinMat);
  head.position.set(0, 1.48, 0);
  head.castShadow = true;

  const hair = new THREE.Mesh(shared.hairGeo, shared.hairMat);
  hair.position.set(0, 1.54, -0.02);

  const armL = new THREE.Mesh(shared.armGeo, topMat);
  armL.position.set(-0.24, 1.02, 0);
  const armR = new THREE.Mesh(shared.armGeo, topMat);
  armR.position.set(0.24, 1.02, 0);

  // Umbrella prop (toggled visible in rain)
  const umbrella = new THREE.Group();
  const stick = new THREE.Mesh(shared.stickGeo, shared.darkMat);
  stick.position.set(0.26, 1.48, 0.12);
  const canopy = new THREE.Mesh(shared.canopyGeo, shared.umbrellaMat);
  canopy.position.set(0.26, 1.92, 0.12);
  umbrella.add(stick, canopy);
  umbrella.visible = false;

  const scale = role.id === 'student' ? 0.94 + rng() * 0.06 : 0.96 + rng() * 0.1;
  group.scale.setScalar(scale);
  group.add(legL, legR, torso, head, hair, armL, armR, umbrella);
  return { group, legL, legR, armL, armR, umbrella };
}

/**
 * Spawns and animates virtual pedestrian NPCs along real walkable roads and footpaths.
 */
export function createPedestrianSystem(game) {
  let group = null;
  let currentWorld = null;
  let npcs = [];
  let density = 1;

  const shared = {
    legGeo: new THREE.BoxGeometry(0.14, 0.68, 0.16),
    torsoGeo: new THREE.BoxGeometry(0.38, 0.56, 0.22),
    headGeo: new THREE.SphereGeometry(0.14, 10, 10),
    hairGeo: new THREE.SphereGeometry(0.148, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
    armGeo: new THREE.BoxGeometry(0.11, 0.52, 0.12),
    stickGeo: new THREE.CylinderGeometry(0.015, 0.015, 0.85, 6),
    canopyGeo: new THREE.ConeGeometry(0.56, 0.22, 10),
    skinMat: new THREE.MeshStandardMaterial({ color: '#f0cbb1', roughness: 0.8 }),
    hairMat: new THREE.MeshStandardMaterial({ color: '#1e1c1a', roughness: 0.9 }),
    darkMat: new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.7 }),
    umbrellaMat: new THREE.MeshStandardMaterial({ color: '#395b7a', roughness: 0.55 })
  };

  function collectWalkSegments(world) {
    const segs = [];
    for (const road of world.scene.roads || []) {
      const offset = road.kind === 'arterial' ? 4.4 : road.kind === 'street' ? 3.2 : 0;
      for (let i = 1; i < road.points.length; i++) {
        const [ax, az] = road.points[i - 1], [bx, bz] = road.points[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 10) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        for (const side of (offset ? [-1, 1] : [0])) {
          const sx = ax - dz * offset * side, sz = az + dx * offset * side;
          const ex = bx - dz * offset * side, ez = bz + dx * offset * side;
          const mx = (sx + ex) * 0.5, mz = (sz + ez) * 0.5;
          if (world.surface.classAt(mx, mz) === C.BUILDING) continue;
          segs.push({ sx, sz, ex, ez, dx, dz, len });
        }
      }
    }
    return segs;
  }

  function populate(world) {
    dispose();
    currentWorld = world;
    if (!world?.scene) return;
    group = new THREE.Group();
    group.name = 'SeoulPedestrianSystem';
    const rng = createRng(37649596);
    const segs = collectWalkSegments(world);
    const targetCount = Math.min(48, Math.max(12, Math.floor(segs.length * 0.45)));

    for (let i = 0; i < targetCount && segs.length > 0; i++) {
      const role = ROLES[Math.floor(rng() * ROLES.length)];
      const seg = segs[Math.floor(rng() * segs.length)];
      const dir = rng() > 0.5 ? 1 : -1;
      const t = rng();
      const parts = buildPedestrianMesh(role, rng, shared);
      const x = seg.sx + (seg.ex - seg.sx) * t;
      const z = seg.sz + (seg.ez - seg.sz) * t;
      parts.group.position.set(x, world.surface.heightAt(x, z), z);
      parts.group.rotation.y = Math.atan2(seg.dx * dir, seg.dz * dir);
      group.add(parts.group);
      npcs.push({
        id: `npc-${i + 1}`,
        role,
        name: `${role.label} ${i + 1}`,
        dialogue: role.dialogues[i % role.dialogues.length],
        ...parts,
        seg,
        t,
        dir,
        phase: rng() * Math.PI * 2,
        pauseTimer: rng() > 0.8 ? 1 + rng() * 3 : 0
      });
    }

    world.city.add(group);
  }

  function timeFactor(world) {
    const cond = world.preset?.conditions;
    const isRain = cond?.weather === 'rain';
    const isNight = world.look === 'night' || cond?.time === 'night';
    let factor = isNight ? 0.35 : 1.0;
    if (isRain) factor *= 0.6;
    return { factor, isRain, isNight };
  }

  function update(dt) {
    if (game.world !== currentWorld) populate(game.world);
    const world = game.world;
    if (!world || !group) return;

    const { factor, isRain, isNight } = timeFactor(world);
    const activeLimit = Math.round(npcs.length * Math.min(1.5, density) * factor);
    const playerPos = game.player.position;

    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      const nightAllowed = !isNight || npc.role.id === 'resident' || npc.role.id === 'delivery';
      npc.group.visible = i < activeLimit && nightAllowed;
      if (!npc.group.visible) continue;

      npc.umbrella.visible = isRain;

      if (npc.pauseTimer > 0) {
        npc.pauseTimer -= dt;
        npc.legL.rotation.x *= 0.85;
        npc.legR.rotation.x *= 0.85;
        npc.armL.rotation.x *= 0.85;
        npc.armR.rotation.x *= 0.85;
        continue;
      }

      const step = (npc.role.speed * dt) / npc.seg.len;
      let nextT = npc.t + step * npc.dir;
      if (nextT >= 1 || nextT <= 0) {
        npc.dir *= -1;
        nextT = Math.max(0, Math.min(1, nextT));
        npc.pauseTimer = 0.8 + (i % 3) * 0.7;
      }

      const nx = npc.seg.sx + (npc.seg.ex - npc.seg.sx) * nextT;
      const nz = npc.seg.sz + (npc.seg.ez - npc.seg.sz) * nextT;
      if (world.surface.classAt(nx, nz) !== C.BUILDING) {
        npc.t = nextT;
        npc.group.position.set(nx, world.surface.heightAt(nx, nz), nz);
      } else {
        npc.dir *= -1;
      }
      npc.group.rotation.y = Math.atan2(npc.seg.dx * npc.dir, npc.seg.dz * npc.dir);

      // Distance-based animation culling
      const distToPlayer = Math.hypot(playerPos.x - nx, playerPos.z - nz);
      if (distToPlayer < 85) {
        npc.phase += dt * npc.role.speed * 4.5;
        const swing = Math.sin(npc.phase) * 0.55;
        npc.legL.rotation.x = swing;
        npc.legR.rotation.x = -swing;
        npc.armL.rotation.x = -swing * 0.75;
        npc.armR.rotation.x = isRain ? -0.8 : swing * 0.75;
      }
    }
  }

  function getInteractables() {
    return npcs.filter(n => n.group.visible).map(n => ({
      id: n.id,
      type: 'npc',
      name: n.role.label,
      x: n.group.position.x,
      y: n.group.position.y,
      z: n.group.position.z,
      detail: n.dialogue
    }));
  }

  function dispose() {
    if (group && group.parent) group.parent.remove(group);
    group = null;
    npcs = [];
    currentWorld = null;
  }

  return {
    update,
    dispose,
    setDensity(value) { density = Math.max(0, Math.min(1.5, Number(value) || 0)); },
    getDensity: () => density,
    getActiveCount: () => npcs.filter(n => n.group.visible).length,
    getInteractables
  };
}
