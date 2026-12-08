import * as THREE from 'three';
import { findJunctions } from './src/junctions.js';
import { C, isRoad } from './src/surface.js';
import {
  createKoreanSignTexture,
  createCommercialWindowsTexture,
} from './eunhaengsageori-textures.js';

const PILOT_JX = -219.3;
const PILOT_JZ = -117.6;

function seededHash(a, b, c = 0) {
  const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function makeSoftGlowTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Generates a dynamic green Korean overhead road direction sign from verified road names.
 */
function makeDynamicRoadSignTexture({ straight = '직진 방향', left = '좌회전', right = '우회전', subtitle = '' }) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0f6b43';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 40px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  ctx.fillText(`↑  ${straight}`, 256, 72, 460);

  ctx.font = '700 28px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  ctx.fillText(`← ${left}      ${right} →`, 256, 148, 460);

  if (subtitle) {
    ctx.font = '600 22px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#ffd54f';
    ctx.fillText(subtitle, 256, 206, 460);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Classifies a building or coordinate into a Korean urban zone using real map attributes.
 */
export function classifyBuildingZone(b, scene, surface) {
  const ring = b.rings?.[0];
  if (!ring || !ring.length) return 'alley_residential';
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const use = (b.osmUse || b.overtureUse || b.kind || '').toLowerCase();
  const h = b.height || 10;

  if (use.includes('school') || use.includes('university') || use.includes('college')) {
    return 'school_zone';
  }
  if (use.includes('apart') || h >= 28) {
    return 'apartment_complex';
  }
  if (use.includes('commercial') || use.includes('retail') || use.includes('office') || h >= 14) {
    // Check if near an arterial road
    const nearArterial = (scene.roads || []).some(r =>
      ['primary', 'secondary', 'tertiary'].includes(r.class) &&
      r.points.some(([rx, rz]) => Math.hypot(rx - cx, rz - cz) < 38)
    );
    return nearArterial ? 'academy_commercial' : 'alley_residential';
  }
  return 'alley_residential';
}

/**
 * Map-wide Korean 3D City Engine:
 * Generalizes zone-aware signage, storefronts, green road direction signs,
 * arterial floor pedestrian signals, urban props, and wet puddle ripples across the entire map.
 */
export function createKoreanCityEngine(game) {
  let root = null;
  let envTarget = null;
  let lastWorld = null;
  let quality = 'high';
  let signalTimer = 2.0;

  const floorLedMats = [];
  const globalRipples = { mesh: null, data: [] };
  const dummy = new THREE.Object3D();

  // Cached reusable signage material pool (avoids GPU memory bloat across 239+ buildings)
  let signPool = null;
  function getSignPool() {
    if (signPool) return signPool;
    const makeMat = (opts, em = 0.72) => {
      const tex = createKoreanSignTexture({ align: 'left', ...opts });
      return new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: '#ffffff',
        emissiveIntensity: em,
        roughness: 0.28,
      });
    };
    signPool = {
      academy: [
        makeMat({ text: '수학 · 과학 전문학원', bg: '#1b3358', fg: '#ffffff', accent: '#64b5f6' }, 0.75),
        makeMat({ text: '종합 어학원 · 영어', bg: '#202b46', fg: '#ffffff', accent: '#ef5350' }, 0.78),
        makeMat({ text: '내과 · 소아청소년과', bg: '#f4f6f9', fg: '#182028', accent: '#2e7d32' }, 0.65),
        makeMat({ text: '치과의원 · 임플란트', bg: '#153b44', fg: '#e0f7fa', accent: '#4dd0e1' }, 0.72),
        makeMat({ text: '온누리 약국', bg: '#183a24', fg: '#b9f6ca', accent: '#00e676' }, 0.75),
        makeMat({ text: '베이커리 · 카페', bg: '#332218', fg: '#ffe0b2', accent: '#ffb74d' }, 0.68),
      ],
      alley: [
        makeMat({ text: '동네마트 · 편의점', bg: '#1b365d', fg: '#ffffff', accent: '#ffca28' }, 0.62),
        makeMat({ text: '분식 · 한식', bg: '#3a1616', fg: '#ffd54f', accent: '#ff5252' }, 0.65),
        makeMat({ text: '세탁소 · 수선', bg: '#22333b', fg: '#e0f2f1', accent: '#80cbc4' }, 0.55),
        makeMat({ text: '커피 · 디저트', bg: '#2c221e', fg: '#ffe8d6', accent: '#d4a373' }, 0.58),
      ],
      school: makeMat({ text: '어린이 보호구역 · 서행', bg: '#d4a017', fg: '#1a1a1a', accent: '#c62828' }, 0.55),
      apt: makeMat({ text: '아파트 단지 출입구', bg: '#243447', fg: '#ffffff', accent: '#90caf9' }, 0.55),
    };
    return signPool;
  }

  function clear() {
    if (root && root.parent) root.parent.remove(root);
    root = null;
    if (envTarget) { envTarget.dispose(); envTarget = null; }
    floorLedMats.length = 0;
    globalRipples.mesh = null;
    globalRipples.data = [];
  }

  function buildCityEnv(renderer, isNight, isRain) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(isNight ? (isRain ? 0x101522 : 0x090d1a) : 0x8aa8c8);
    const strips = isNight
      ? [
          { pos: [0, 8, -20], scale: [18, 3, 1], color: 0xffd28a, intensity: 3.2 },
          { pos: [18, 6, 8], scale: [2, 10, 14], color: 0x6ba8ff, intensity: 2.8 },
          { pos: [-18, 5, 10], scale: [2, 8, 12], color: 0xff4040, intensity: 2.5 },
          { pos: [0, 14, 18], scale: [24, 2, 2], color: 0xffe6b8, intensity: 2.4 },
        ]
      : [{ pos: [0, 20, 0], scale: [40, 2, 40], color: 0xffffff, intensity: 1.8 }];
    for (const s of strips) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(...s.scale),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(s.color).multiplyScalar(s.intensity) })
      );
      m.position.set(...s.pos);
      envScene.add(m);
    }
    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt;
  }

  function build(world) {
    clear();
    if (!world?.scene || !world?.surface) return;
    const { scene, surface, preset } = world;
    const cond = preset.conditions || {};
    const isNight = Boolean(preset.mood?.night);
    const isRain = cond.weather === 'rain';
    const isWet = Boolean(preset.mood?.wet || isRain || cond.weather === 'after');
    const isDusk = !isNight && (cond.time === 'evening' || isRain);
    const lightsOn = isNight || isDusk;

    if (game?.renderer && world.city?.parent) {
      envTarget = buildCityEnv(game.renderer, isNight, isRain);
      world.city.parent.environment = envTarget.texture;
    }

    root = new THREE.Group();
    root.name = 'KoreanCityEngine';

    const pool = getSignPool();
    // Update emissive intensity based on time of day
    for (const mat of [...pool.academy, ...pool.alley, pool.school, pool.apt]) {
      mat.emissiveIntensity = lightsOn ? (isNight ? 0.78 : 0.4) : 0.08;
    }

    const groundY = (x, z) => surface.heightAt(x, z);
    const nearZebra = (x, z, r = 3.5) => (surface.zebraBands || []).some(([ax, az, bx, bz]) => {
      const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
      return Math.hypot(x - ax - ex * t, z - az - ez * t) < r;
    });

    // ------------------------------------------------------------
    // 1. MAP-WIDE ZONE-AWARE KOREAN BUILDINGS & SIGNAGE
    // ------------------------------------------------------------
    const gfTex = createCommercialWindowsTexture(1, 5, 31);
    const gfMat = new THREE.MeshStandardMaterial({
      map: gfTex.map,
      emissiveMap: gfTex.emissiveMap,
      emissive: '#ffe4b5',
      emissiveIntensity: lightsOn ? 0.45 : 0.06,
      roughness: 0.22,
    });

    const signMeshes = [];
    for (let i = 0; i < (scene.buildings || []).length; i++) {
      const b = scene.buildings[i];
      // Skip custom Eunhaengsageori pilot landmarks (handled by eunhaengsageori-pilot.js)
      if (b.osmId === 475801088 || b.osmId === 475801082) continue;
      const ring = b.rings?.[0];
      if (!ring || ring.length < 3) continue;

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [px, pz] of ring) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const bw = maxX - minX;
      const bd = maxZ - minZ;
      if (bw < 4 || bd < 4) continue;

      const zone = classifyBuildingZone(b, scene, surface);
      const h = seededHash(cx, cz, i);
      const baseY = groundY(cx, cz);

      // Find nearest road direction to orient signage toward the street
      let bestRoad = null, bestD = Infinity;
      for (const r of scene.roads || []) {
        if (r.kind === 'rail') continue;
        for (const [rx, rz] of r.points) {
          const d = Math.hypot(rx - cx, rz - cz);
          if (d < bestD) { bestD = d; bestRoad = [rx, rz]; }
        }
      }
      if (!bestRoad || bestD > 50) continue;

      // Determine which face (N/S/E/W) faces the nearest road
      const dx = bestRoad[0] - cx, dz = bestRoad[1] - cz;
      const faceX = Math.abs(dx) > Math.abs(dz);
      const sgn = faceX ? Math.sign(dx) : Math.sign(dz);
      const sx = faceX ? cx + sgn * (bw * 0.5 + 0.2) : cx;
      const sz = faceX ? cz : cz + sgn * (bd * 0.5 + 0.2);
      const rotY = faceX ? (sgn > 0 ? Math.PI / 2 : -Math.PI / 2) : (sgn > 0 ? 0 : Math.PI);
      const faceSpan = Math.min(12, (faceX ? bd : bw) * 0.72);

      if (zone === 'academy_commercial') {
        const floors = Math.min(5, Math.max(2, Math.floor((b.height || 14) / 3.5)));
        const count = Math.min(3, 1 + Math.floor(h * 3));
        for (let k = 0; k < count; k++) {
          const mat = pool.academy[Math.floor(seededHash(i, k, 9) * pool.academy.length)];
          const sy = baseY + 3.6 + k * 3.3;
          if (sy > baseY + (b.height || 14) - 1.5) break;
          const m = new THREE.Mesh(new THREE.BoxGeometry(faceSpan, 1.5, 0.16), mat);
          m.position.set(sx, sy, sz);
          m.rotation.y = rotY;
          root.add(m);
          signMeshes.push(m);
        }
        // 1F framed storefront
        const sf = new THREE.Mesh(new THREE.PlaneGeometry(faceSpan * 0.9, 2.4), gfMat);
        sf.position.set(sx, baseY + 1.4, sz);
        sf.rotation.y = rotY;
        root.add(sf);
      } else if (zone === 'alley_residential' && h > 0.58) {
        const mat = pool.alley[Math.floor(seededHash(i, 3, 7) * pool.alley.length)];
        const m = new THREE.Mesh(new THREE.BoxGeometry(Math.min(5.5, faceSpan), 1.1, 0.14), mat);
        m.position.set(sx, baseY + 3.2, sz);
        m.rotation.y = rotY;
        root.add(m);
        signMeshes.push(m);
      } else if (zone === 'apartment_complex') {
        // Warm 1F apartment lobby canopy light
        const m = new THREE.Mesh(new THREE.BoxGeometry(Math.min(6, faceSpan), 0.7, 0.4), pool.apt);
        m.position.set(sx, baseY + 3.1, sz);
        m.rotation.y = rotY;
        root.add(m);
        signMeshes.push(m);
      } else if (zone === 'school_zone') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(Math.min(5, faceSpan), 1.0, 0.14), pool.school);
        m.position.set(sx, baseY + 3.0, sz);
        m.rotation.y = rotY;
        root.add(m);
        signMeshes.push(m);
      }
    }

    // ------------------------------------------------------------
    // 2. MAP-WIDE KOREAN OVERHEAD ROAD SIGNS & ARTERIAL FLOOR SIGNALS
    // ------------------------------------------------------------
    const junctions = findJunctions(scene);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#2b3038', roughness: 0.45, metalness: 0.7 });
    const softGlowTex = makeSoftGlowTex();
    const roadSignCache = new Map();

    for (const j of junctions.list) {
      // Skip Eunhaengsageori center (already has custom detailed 4-corner setup)
      if (Math.hypot(j.x - PILOT_JX, j.z - PILOT_JZ) < 28) continue;

      const arterial = [...j.kinds].some(k => ['primary', 'secondary', 'tertiary'].includes(k));
      if (!arterial) continue;

      // Find verified road names meeting at this junction
      const meetingRoads = (scene.roads || []).filter(r =>
        ['primary', 'secondary', 'tertiary'].includes(r.class) &&
        r.points.some(([rx, rz]) => Math.hypot(rx - j.x, rz - j.z) < 16)
      );
      const names = [...new Set(meetingRoads.map(r => r.name).filter(Boolean))];
      const straightName = names[0] || '대로변';
      const crossName = names[1] || '교차로';
      const key = `${straightName}|${crossName}`;
      if (!roadSignCache.has(key)) {
        roadSignCache.set(key, makeDynamicRoadSignTexture({
          straight: straightName,
          left: crossName,
          right: crossName,
          subtitle: '안전운전 · 서행',
        }));
      }
      const signTex = roadSignCache.get(key);

      // Overhead green Korean road sign mast
      const mx = j.x - (j.carriage * 0.5 + 2.5);
      const mz = j.z + (j.carriage * 0.5 + 2.5);
      if (!isRoad(surface.classAt(mx, mz)) && !nearZebra(mx, mz, 2.5)) {
        const my = groundY(mx, mz);
        const g = new THREE.Group();
        g.position.set(mx, my, mz);
        g.rotation.y = Math.PI * 0.25;

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.2, 8), poleMat);
        pole.position.y = 3.1;
        g.add(pole);

        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6.0, 8), poleMat);
        arm.rotation.z = Math.PI / 2;
        arm.position.set(3.0, 5.8, 0);
        g.add(arm);

        const signScale = Math.max(0.8, Math.min(1.25, (j.carriage || 12) / 14));
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(2.8 * signScale, 1.35 * signScale, 0.08),
          new THREE.MeshStandardMaterial({
            map: signTex,
            emissiveMap: signTex,
            emissive: '#ffffff',
            emissiveIntensity: lightsOn ? 0.35 : 0.05,
          })
        );
        sign.position.set(3.2, 5.8, 0.14);
        g.add(sign);
        root.add(g);
      }

      // Arterial Floor Pedestrian Signals (바닥형 보행 신호등) on 2 opposite corners
      const off = (j.carriage || 12) * 0.5 + 1.4;
      for (const [sx, sz] of [[-1, 1], [1, -1]]) {
        const fx = j.x + sx * off;
        const fz = j.z + sz * off;
        if (isRoad(surface.classAt(fx, fz))) continue;
        const fy = groundY(fx, fz) + 0.06;
        const ledMat = new THREE.MeshStandardMaterial({
          color: '#ff1a24',
          emissive: '#ff1a24',
          emissiveIntensity: lightsOn ? 2.4 : 0.8,
          roughness: 0.25,
        });
        const bar = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.03, 0.14), ledMat);
        bar.position.set(fx, fy, fz);
        root.add(bar);
        floorLedMats.push({ mat: ledMat, axis: sx > 0 ? 'ns' : 'ew' });

        if (isWet && lightsOn) {
          const gp = new THREE.Mesh(
            new THREE.PlaneGeometry(5.6, 2.2).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({
              map: softGlowTex,
              color: '#ff1a24',
              transparent: true,
              opacity: 0.35,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          );
          gp.position.set(fx, fy + 0.01, fz);
          root.add(gp);
        }
      }
    }

    // ------------------------------------------------------------
    // 3. MAP-WIDE INSTANCED URBAN LIFE PROPS (MANHOLES, BENCHES)
    // ------------------------------------------------------------
    const manholePts = [];
    for (const r of scene.roads || []) {
      if (!['primary', 'secondary', 'tertiary', 'minor'].includes(r.class)) continue;
      for (let i = 0; i < r.points.length; i += 2) {
        const [px, pz] = r.points[i];
        if (Math.hypot(px - PILOT_JX, pz - PILOT_JZ) < 28) continue;
        if (seededHash(px, pz, i) > 0.45) manholePts.push([px + 1.4, pz + 1.2]);
      }
    }
    if (manholePts.length) {
      const mhMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.38, 0.38, 0.02, 14),
        new THREE.MeshStandardMaterial({ color: '#262a30', roughness: 0.38, metalness: 0.72 }),
        manholePts.length
      );
      manholePts.forEach(([mx, mz], idx) => {
        dummy.position.set(mx, groundY(mx, mz) + 0.015, mz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mhMesh.setMatrixAt(idx, dummy.matrix);
      });
      mhMesh.instanceMatrix.needsUpdate = true;
      root.add(mhMesh);
    }

    // ------------------------------------------------------------
    // 4. GLOBAL CAMERA-FOLLOWING RAIN PUDDLE RIPPLES
    // ------------------------------------------------------------
    if (isRain) {
      const count = 44;
      const rGeo = new THREE.RingGeometry(0.08, 0.13, 14);
      rGeo.rotateX(-Math.PI / 2);
      const rMesh = new THREE.InstancedMesh(
        rGeo,
        new THREE.MeshBasicMaterial({ color: '#a8c6e8', transparent: true, opacity: 0.42, depthWrite: false }),
        count
      );
      rMesh.frustumCulled = false;
      for (let i = 0; i < count; i++) {
        globalRipples.data.push({
          ox: (Math.random() - 0.5) * 46,
          oz: (Math.random() - 0.5) * 46,
          phase: Math.random(),
          speed: 0.9 + Math.random() * 0.7,
        });
      }
      globalRipples.mesh = rMesh;
      root.add(rMesh);
    }

    if (world.city) {
      world.city.add(root);
    }
  }

  function update(dt) {
    if (game?.world && game.world !== lastWorld) {
      lastWorld = game.world;
      build(game.world);
    }
    if (!root) return;

    signalTimer = (signalTimer + dt) % 16;
    const nsWalkGreen = signalTimer < 7;
    for (const item of floorLedMats) {
      const isGreen = (item.axis === 'ns' && nsWalkGreen) || (item.axis === 'ew' && !nsWalkGreen);
      const col = isGreen ? '#00e676' : '#ff1a24';
      item.mat.color.set(col);
      item.mat.emissive.set(col);
    }

    // Update camera-following rain puddle ripples anywhere on the 920m map
    if (globalRipples.mesh && lastWorld?.surface && game?.player) {
      const { mesh, data } = globalRipples;
      mesh.visible = quality !== 'low';
      if (mesh.visible) {
        const px = game.player.position.x;
        const pz = game.player.position.z;
        // Skip inside Eunhaengsageori center (pilot module already draws ripples there)
        const inPilot = Math.hypot(px - PILOT_JX, pz - PILOT_JZ) < 25;
        if (inPilot) {
          mesh.visible = false;
        } else {
          for (let i = 0; i < data.length; i++) {
            const d = data[i];
            d.phase = (d.phase + dt * d.speed) % 1;
            const wx = px + d.ox;
            const wz = pz + d.oz;
            const wy = lastWorld.surface.heightAt(wx, wz) + 0.02;
            const sc = 0.4 + d.phase * 2.2;
            dummy.position.set(wx, wy, wz);
            dummy.scale.set(sc, 1, sc);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
          }
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
    }
  }

  return {
    update,
    setQuality: q => { quality = q || 'high'; },
    getStats: () => ({
      active: Boolean(root),
      arterialFloorSignals: floorLedMats.length,
      quality,
    }),
  };
}
