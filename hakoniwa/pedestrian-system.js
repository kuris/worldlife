import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { fetchPackedGlb } from '../src/packed-glb.js';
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
  { id: 'student', label: '학원생', model: 'M_Casual_2.glb.gz', anims: 'm', speed: 1.55, voice: 'assets/audio/voices/npc-student.mp3', dialogues: ['오늘 수학 학원 숙제가 많아서 빨리 가야 해요.', '은행사거리 쪽에 스터디카페가 새로 생겼대요.'] },
  { id: 'worker_m', label: '직장인', model: 'M_Suit.glb.gz', anims: 'm', speed: 1.6, voice: 'assets/audio/voices/npc-worker.mp3', dialogues: ['퇴근길에 동네 마트 들렀다 가는 길이에요.', '오늘 바람이 제법 선선하네요.'] },
  { id: 'worker_w', label: '직장인', model: 'W_Suit.glb.gz', anims: 'w', speed: 1.55, voice: 'assets/audio/voices/npc-worker.mp3', dialogues: ['저녁 시간이라 학원가 쪽에 사람이 많네요.', '버스 정류장이 가까워서 편해요.'] },
  { id: 'resident_w', label: '동네 주민', model: 'W_Casual.glb.gz', anims: 'w', speed: 1.3, voice: 'assets/audio/voices/npc-resident.mp3', dialogues: ['진로대림아파트 앞 산책로가 걷기 좋아요.', '중계동은 학원가가 가까워서 저녁에도 활기가 있어요.'] },
  { id: 'resident_m', label: '동네 주민', model: 'M_Casual_2.glb.gz', anims: 'm', speed: 1.35, voice: 'assets/audio/voices/npc-resident.mp3', dialogues: ['동네 한 바퀴 산책하는 중입니다.', '예전보다 가로수가 많이 자랐네요.'] },
  { id: 'delivery', label: '배달 기사', model: 'M_Worker.glb.gz', anims: 'm', speed: 2.0, voice: 'assets/audio/voices/npc-worker.mp3', dialogues: ['주문 배달이 밀려서 바쁘게 움직이고 있습니다!', '비 오는 날엔 골목길 조심하셔야 해요.'] },
  { id: 'staff_w', label: '상점 직원', model: 'W_Worker.glb.gz', anims: 'w', speed: 1.45, voice: 'assets/audio/voices/npc-resident.mp3', dialogues: ['오늘도 손님이 많네요. 어서 오세요!', '근처에 분식집이랑 카페가 잘 되어 있어요.'] }
];

function findClip(clips, pattern) {
  return clips.find(c => pattern.test(c.name)) || clips[0] || null;
}

/**
 * Spawns and animates Quaternius CC0 1.0 GLB pedestrian NPCs along real walkable paths.
 */
export function createPedestrianSystem(game) {
  let group = null;
  let currentWorld = null;
  let npcs = [];
  let density = 1;
  let assetsPromise = null;

  const stickGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.85, 6);
  const canopyGeo = new THREE.ConeGeometry(0.56, 0.22, 10);
  const darkMat = new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.7 });
  const umbrellaMat = new THREE.MeshStandardMaterial({ color: '#395b7a', roughness: 0.55 });

  async function loadAssets() {
    if (assetsPromise) return assetsPromise;
    const loader = new GLTFLoader();
    const root = `${import.meta.env.BASE_URL}assets/people/`;
    const parseGlb = async file => {
      const buffer = await fetchPackedGlb(`${root}${file}`);
      return loader.parseAsync(buffer, '');
    };
    assetsPromise = (async () => {
      const [animM, animW] = await Promise.all([parseGlb('anims.glb.gz'), parseGlb('anims_w.glb.gz')]);
      const clips = {
        m: { idle: findClip(animM.animations, /idle/i), walk: findClip(animM.animations, /walk/i) },
        w: { idle: findClip(animW.animations, /idle/i), walk: findClip(animW.animations, /walk/i) }
      };
      const uniqueModels = [...new Set(ROLES.map(r => r.model))];
      const models = Object.fromEntries(await Promise.all(uniqueModels.map(async file => {
        const gltf = await parseGlb(file);
        gltf.scene.traverse(obj => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const h = Math.max(0.1, box.max.y - box.min.y);
        const scale = 1.7 / h;
        return [file, { scene: gltf.scene, scale, offsetY: -box.min.y * scale }];
      })));
      return { clips, models };
    })();
    return assetsPromise;
  }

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

  async function populate(world) {
    dispose();
    currentWorld = world;
    if (!world?.scene) return;
    let assets;
    try {
      assets = await loadAssets();
    } catch (error) {
      console.warn('Pedestrian GLB load failed:', error);
      return;
    }
    if (game.world !== world) return;

    group = new THREE.Group();
    group.name = 'SeoulPedestrianSystem';
    const rng = createRng(37649596);
    const segs = collectWalkSegments(world);
    const targetCount = Math.min(40, Math.max(12, Math.floor(segs.length * 0.35)));

    for (let i = 0; i < targetCount && segs.length > 0; i++) {
      const role = ROLES[Math.floor(rng() * ROLES.length)];
      const seg = segs[Math.floor(rng() * segs.length)];
      const dir = rng() > 0.5 ? 1 : -1;
      const t = rng();
      const tpl = assets.models[role.model];
      const clipSet = assets.clips[role.anims];

      const holder = new THREE.Group();
      const model = SkeletonUtils.clone(tpl.scene);
      model.scale.setScalar(tpl.scale);
      model.position.y = tpl.offsetY;
      holder.add(model);

      const umbrella = new THREE.Group();
      const stick = new THREE.Mesh(stickGeo, darkMat);
      stick.position.set(0.28, 1.48, 0.14);
      const canopy = new THREE.Mesh(canopyGeo, umbrellaMat);
      canopy.position.set(0.28, 1.92, 0.14);
      umbrella.add(stick, canopy);
      umbrella.visible = false;
      holder.add(umbrella);

      const mixer = new THREE.AnimationMixer(model);
      const walkAction = clipSet.walk ? mixer.clipAction(clipSet.walk) : null;
      const idleAction = clipSet.idle ? mixer.clipAction(clipSet.idle) : null;
      walkAction?.play();

      const x = seg.sx + (seg.ex - seg.sx) * t;
      const z = seg.sz + (seg.ez - seg.sz) * t;
      holder.position.set(x, world.surface.heightAt(x, z), z);
      holder.rotation.y = Math.atan2(seg.dx * dir, seg.dz * dir);
      group.add(holder);

      npcs.push({
        id: `npc-${i + 1}`,
        role,
        name: `${role.label} ${i + 1}`,
        dialogue: role.dialogues[i % role.dialogues.length],
        group: holder,
        umbrella,
        mixer,
        walkAction,
        idleAction,
        state: 'walk',
        seg,
        t,
        dir,
        pauseTimer: rng() > 0.85 ? 1 + rng() * 2.5 : 0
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

  function setAnimState(npc, nextState) {
    if (npc.state === nextState) return;
    npc.state = nextState;
    if (nextState === 'idle' && npc.idleAction) {
      npc.idleAction.reset().play();
      npc.walkAction?.crossFadeTo(npc.idleAction, 0.25, true);
    } else if (nextState === 'walk' && npc.walkAction) {
      npc.walkAction.reset().play();
      npc.idleAction?.crossFadeTo(npc.walkAction, 0.25, true);
    }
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
      const nightAllowed = !isNight || npc.role.id.startsWith('resident') || npc.role.id === 'delivery';
      npc.group.visible = i < activeLimit && nightAllowed;
      if (!npc.group.visible) continue;

      npc.umbrella.visible = isRain;

      if (npc.pauseTimer > 0) {
        npc.pauseTimer -= dt;
        setAnimState(npc, 'idle');
      } else {
        setAnimState(npc, 'walk');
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
      }

      const distToPlayer = Math.hypot(playerPos.x - npc.group.position.x, playerPos.z - npc.group.position.z);
      if (distToPlayer < 85) npc.mixer.update(dt);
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
      detail: n.dialogue,
      voice: n.role.voice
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
