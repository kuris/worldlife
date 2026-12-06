import * as THREE from 'three';
import { C } from './src/surface.js';

function createRng(seed = 20261206) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBenchMesh(woodMat, metalMat) {
  const group = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.48), woodMat);
  seat.position.y = 0.44;
  seat.castShadow = true;
  seat.receiveShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.38, 0.07), woodMat);
  back.position.set(0, 0.68, -0.2);
  back.rotation.x = -0.14;
  back.castShadow = true;
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.44), metalMat);
  legL.position.set(-0.62, 0.22, 0);
  const legR = legL.clone();
  legR.position.x = 0.62;
  group.add(seat, back, legL, legR);
  return group;
}

function buildPlanterMesh(stoneMat, leafMat) {
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 0.52), stoneMat);
  box.position.y = 0.21;
  box.castShadow = true;
  box.receiveShadow = true;
  const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), leafMat);
  shrub.position.set(-0.18, 0.56, 0);
  shrub.scale.set(1.1, 0.85, 0.9);
  const shrub2 = shrub.clone();
  shrub2.position.set(0.2, 0.52, 0.03);
  shrub2.scale.set(0.9, 0.75, 0.85);
  group.add(box, shrub, shrub2);
  return group;
}

function buildAFrameSignMesh(frameMat, faceMat) {
  const group = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.88, 0.06), frameMat);
  board.position.y = 0.44;
  board.castShadow = true;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.72), faceMat);
  face.position.set(0, 0.46, 0.032);
  const backFace = face.clone();
  backFace.position.z = -0.032;
  backFace.rotation.y = Math.PI;
  group.add(board, face, backFace);
  return group;
}

function buildBollardMesh(orangeMat, whiteMat) {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.26), orangeMat);
  base.position.y = 0.04;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.72, 10), orangeMat);
  post.position.y = 0.4;
  post.castShadow = true;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.078, 0.14, 10), whiteMat);
  band.position.y = 0.56;
  group.add(base, post, band);
  return group;
}

function buildCafeUmbrellaMesh(metalMat, canopyMat, woodMat) {
  const group = new THREE.Group();
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 12), woodMat);
  table.position.y = 0.72;
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.72, 8), metalMat);
  leg.position.y = 0.36;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.15, 8), metalMat);
  pole.position.y = 1.1;
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.42, 10), canopyMat);
  canopy.position.y = 2.25;
  canopy.castShadow = true;
  group.add(table, leg, pole, canopy);
  return group;
}

function createNoParkingSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c92a2a';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#183b7a';
  ctx.beginPath();
  ctx.arc(64, 64, 40, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c92a2a';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(28, 28);
  ctx.lineTo(100, 100);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('주정차금지', 64, 66);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildNoParkingSignMesh(metalMat, signMat) {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.35, 8), metalMat);
  pole.position.y = 1.175;
  pole.castShadow = true;
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 18), signMat);
  disc.rotation.x = Math.PI / 2;
  disc.position.y = 2.25;
  group.add(pole, disc);
  return group;
}

/**
 * Places deterministic Korean neighborhood props (benches, planters, shop A-frames)
 * safely outside buildings and driving lanes, and exposes interactive spots.
 */
export function createStreetFurnitureSystem(game) {
  let group = null;
  let currentWorld = null;
  let interactables = [];
  const materials = [
    new THREE.MeshStandardMaterial({ color: '#9c6b43', roughness: 0.85 }),
    new THREE.MeshStandardMaterial({ color: '#333b42', roughness: 0.6, metalness: 0.4 }),
    new THREE.MeshStandardMaterial({ color: '#8f969c', roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: '#467043', roughness: 0.88 }),
    new THREE.MeshStandardMaterial({ color: '#2b3d4f', roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: '#f3efe2', roughness: 0.65 }),
    new THREE.MeshStandardMaterial({ color: '#e85a24', roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: '#f4f6f8', roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ color: '#a82d2d', roughness: 0.75 }),
    new THREE.MeshStandardMaterial({ map: createNoParkingSignTexture(), roughness: 0.5 })
  ];
  const [woodMat, metalMat, stoneMat, leafMat, frameMat, faceMat, orangeMat, whiteMat, canopyMat, noParkingMat] = materials;

  function isSafeSpot(world, x, z) {
    const half = world.scene.size / 2 - 4;
    if (Math.abs(x) > half || Math.abs(z) > half) return false;
    const cls = world.surface.classAt(x, z);
    if (cls === C.BUILDING || cls === C.WATER || cls === C.ARTERIAL || cls === C.STREET) return false;
    return world.surface.canWalk(x, z, world.surface.heightAt(x, z), 'free');
  }

  function populate(world) {
    dispose();
    currentWorld = world;
    if (!world?.scene) return;
    group = new THREE.Group();
    group.name = 'SeoulStreetFurniture';
    const rng = createRng(13922002);
    const placed = [];
    const tooClose = (x, z, minD = 4.5) => placed.some(p => Math.hypot(p.x - x, p.z - z) < minD);

    // 1. Bus stops -> bench + bus stop interactable
    for (const poi of world.scene.pois || []) {
      if (poi.kind !== 'bus_stop' && poi.kind !== 'bus-stop') continue;
      const y = world.surface.heightAt(poi.x, poi.z);
      interactables.push({
        id: `bus-${poi.x.toFixed(1)}-${poi.z.toFixed(1)}`,
        type: 'bus_stop',
        name: poi.name || '마을버스 정류장',
        x: poi.x, y, z: poi.z,
        detail: `${poi.name || '버스정류장'} · 중계동 순환 노선 안내 (가상 배차: 8분 간격)`
      });
      for (const [ox, oz] of [[1.8, 0.8], [-1.8, -0.8], [0.8, -1.8]]) {
        const bx = poi.x + ox, bz = poi.z + oz;
        if (isSafeSpot(world, bx, bz) && !tooClose(bx, bz, 2.5)) {
          const bench = buildBenchMesh(woodMat, metalMat);
          bench.position.set(bx, world.surface.heightAt(bx, bz), bz);
          bench.rotation.y = rng() * Math.PI * 2;
          group.add(bench);
          placed.push({ x: bx, z: bz });
          interactables.push({
            id: `bench-${bx.toFixed(1)}-${bz.toFixed(1)}`,
            type: 'bench',
            name: '정류장 벤치',
            x: bx, y: bench.position.y, z: bz,
            detail: '잠시 앉아 버스를 기다릴 수 있는 벤치입니다.'
          });
          break;
        }
      }
    }

    // 2. Commercial / retail buildings -> planters & A-frame signs near street edge
    let shopProps = 0;
    for (const b of world.scene.buildings || []) {
      if (shopProps >= 55) break;
      if (!['commercial', 'retail', 'apartments'].includes(b.osmUse) && b.kind !== 'commercial') continue;
      const ring = b.rings?.[0];
      if (!ring || ring.length < 3) continue;
      const [ax, az] = ring[0], [bx, bz] = ring[1];
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (const side of [1.6, -1.6]) {
        const px = mx + nx * side, pz = mz + nz * side;
        if (!isSafeSpot(world, px, pz) || tooClose(px, pz, 5.5)) continue;
        const y = world.surface.heightAt(px, pz);
        const isCommercial = b.osmUse === 'commercial' || b.osmUse === 'retail';
        const roll = rng();
        const mesh = isCommercial && roll > 0.68
          ? buildCafeUmbrellaMesh(metalMat, canopyMat, woodMat)
          : isCommercial && roll > 0.4
            ? buildAFrameSignMesh(frameMat, faceMat)
            : isCommercial && roll > 0.22
              ? buildBollardMesh(orangeMat, whiteMat)
              : buildPlanterMesh(stoneMat, leafMat);
        mesh.position.set(px, y, pz);
        mesh.rotation.y = Math.atan2(nx * side, nz * side);
        group.add(mesh);
        placed.push({ x: px, z: pz });
        shopProps++;
        if (isCommercial) {
          interactables.push({
            id: `shop-${px.toFixed(1)}-${pz.toFixed(1)}`,
            type: 'shop',
            name: '상가 입간판',
            x: px, y, z: pz,
            detail: `${b.levels || 2}층 상가 건물 앞 입간판입니다. 영업시간과 동네 소식이 적혀 있습니다.`
          });
        }
        break;
      }
    }

    // 3. Parks / open grass -> deterministic benches
    let parkBenches = 0;
    for (let i = 0; i < 160 && parkBenches < 16; i++) {
      const rx = (rng() - 0.5) * (world.scene.size - 40);
      const rz = (rng() - 0.5) * (world.scene.size - 40);
      const cls = world.surface.classAt(rx, rz);
      if (cls !== C.GRASS && cls !== C.PLAY && cls !== C.FOOTPATH) continue;
      if (!isSafeSpot(world, rx, rz) || tooClose(rx, rz, 16)) continue;
      const bench = buildBenchMesh(woodMat, metalMat);
      bench.position.set(rx, world.surface.heightAt(rx, rz), rz);
      bench.rotation.y = rng() * Math.PI * 2;
      group.add(bench);
      placed.push({ x: rx, z: rz });
      parkBenches++;
      interactables.push({
        id: `park-bench-${rx.toFixed(1)}-${rz.toFixed(1)}`,
        type: 'bench',
        name: '산책로 벤치',
        x: rx, y: bench.position.y, z: rz,
        detail: '동네 산책로 옆에 놓인 나무 벤치입니다.'
      });
    }

    // 4. Korean no-parking signs & bollards along arterial sidewalks
    let roadSigns = 0;
    for (const road of world.scene.roads || []) {
      if (roadSigns >= 14) break;
      if (road.kind !== 'arterial' && road.kind !== 'street') continue;
      for (let i = 1; i < road.points.length && roadSigns < 14; i++) {
        if (rng() > 0.35) continue;
        const [ax, az] = road.points[i - 1], [bx, bz] = road.points[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 16) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        const off = road.kind === 'arterial' ? 4.8 : 3.4;
        const sx = (ax + bx) * 0.5 - dz * off, sz = (az + bz) * 0.5 + dx * off;
        if (!isSafeSpot(world, sx, sz) || tooClose(sx, sz, 10)) continue;
        const sign = roadSigns % 2 === 0 ? buildNoParkingSignMesh(metalMat, noParkingMat) : buildBollardMesh(orangeMat, whiteMat);
        sign.position.set(sx, world.surface.heightAt(sx, sz), sz);
        sign.rotation.y = Math.atan2(dx, dz);
        group.add(sign);
        placed.push({ x: sx, z: sz });
        roadSigns++;
      }
    }

    world.city.add(group);
  }

  function update() {
    if (game.world !== currentWorld) populate(game.world);
  }

  function dispose() {
    if (group && group.parent) group.parent.remove(group);
    group = null;
    interactables = [];
    currentWorld = null;
  }

  return {
    update,
    dispose,
    getInteractables: () => interactables
  };
}
