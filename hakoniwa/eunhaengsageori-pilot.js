import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { fetchPackedGlb } from '../src/packed-glb.js';
import {
  createAsphaltPBR,
  createSidewalkPaverPBR,
  createTactilePavingTexture,
  createKoreanSignTexture,
  createRoadDirectionSignTexture,
  createStoneFacadeTextures,
  createCommercialWindowsTexture,
} from './eunhaengsageori-textures.js';

const JX = -219.3;
const JZ = -117.6;
const PILOT_RADIUS = 165;

function createSoftGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Generates a procedural HDR-like night/day city environment map for PBR wet reflections.
 */
function buildCityEnvTexture(renderer, isNight, isRain) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const bg = isNight ? (isRain ? 0x101522 : 0x090d1a) : 0x8aa8c8;
  envScene.background = new THREE.Color(bg);

  // Add bright emissive strips representing city signs, streetlamps, and horizon glow
  const strips = isNight
    ? [
        { pos: [0, 8, -20], scale: [18, 3, 1], color: 0xffd28a, intensity: 3.5 },
        { pos: [18, 6, 8], scale: [2, 10, 14], color: 0x6ba8ff, intensity: 3.2 },
        { pos: [-18, 5, 10], scale: [2, 8, 12], color: 0xff4040, intensity: 2.8 },
        { pos: [0, 14, 18], scale: [24, 2, 2], color: 0xffe6b8, intensity: 2.6 },
        { pos: [10, 2, -14], scale: [8, 2, 2], color: 0x2a7fff, intensity: 3.0 },
      ]
    : [
        { pos: [0, 20, 0], scale: [40, 2, 40], color: 0xffffff, intensity: 2.0 },
        { pos: [15, 8, -15], scale: [12, 8, 2], color: 0xdfe9f5, intensity: 1.5 },
      ];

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

/**
 * Creates the Eunhaengsageori high-detail 100-200m pilot zone system.
 */
export function createEunhaengsageoriPilot(game) {
  let root = null;
  let envTarget = null;
  let lastWorld = null;
  let quality = 'high';
  let signalTimer = 2.0;

  // Dynamic refs updated each frame
  const floorLedStrips = []; // { mesh, mat, light, glowMat, axis: 'ns' | 'ew' }
  const trafficHeads = [];   // { redMat, greenMat, axis: 'ns' | 'ew' }
  const wetReflPlanes = [];  // additive wet reflection streaks
  const puddleRipples = { mesh: null, data: [] };
  const pointLights = [];
  const pedMixers = [];
  let pedAssetsPromise = null;
  let asphaltMat = null;
  let asphaltMaps = null;

  function loadPilotPedAssets() {
    if (pedAssetsPromise) return pedAssetsPromise;
    const loader = new GLTFLoader();
    const base = `${import.meta.env.BASE_URL}assets/characters/`;
    const loadGlb = url => fetchPackedGlb(url).then(buf => loader.parseAsync(buf, ''));
    pedAssetsPromise = Promise.all([
      loadGlb(`${base}M_Casual_2.glb.gz`),
      loadGlb(`${base}W_Casual.glb.gz`),
      loadGlb(`${base}anims/Idle_M.glb.gz`).catch(() => null),
      loadGlb(`${base}anims/Idle_F.glb.gz`).catch(() => null),
    ]).then(([mGltf, wGltf, idleM, idleW]) => ({
      m: { scene: mGltf?.scene, idle: idleM?.animations?.[0] || mGltf?.animations?.[0] || null },
      w: { scene: wGltf?.scene, idle: idleW?.animations?.[0] || wGltf?.animations?.[0] || null },
    })).catch(() => null);
    return pedAssetsPromise;
  }

  function clear() {
    if (root && root.parent) root.parent.remove(root);
    root = null;
    if (envTarget) {
      envTarget.dispose();
      envTarget = null;
    }
    floorLedStrips.length = 0;
    trafficHeads.length = 0;
    wetReflPlanes.length = 0;
    pointLights.length = 0;
    puddleRipples.mesh = null;
    puddleRipples.data = [];
    pedMixers.length = 0;
    asphaltMat = null;
  }

  function applyQualityToPilot() {
    if (!root) return;
    const isUltra = quality === 'ultra';
    const isHigh = quality === 'high' || isUltra;
    const isMed = quality === 'medium' || isHigh;

    for (const pl of pointLights) {
      pl.visible = isHigh && (isUltra || pl.userData.priority === 'high');
    }
    for (const r of wetReflPlanes) {
      r.visible = isMed;
    }
    if (puddleRipples.mesh) {
      puddleRipples.mesh.visible = isMed;
    }
  }

  function build(world) {
    clear();
    if (!world?.scene || !world?.surface) return;
    const center = world.scene.center || [0, 0];
    if (Math.hypot(center[0] - 37.6495966, center[1] - 127.07922755) > 0.015) return;
    const { scene, surface, preset } = world;
    const cond = preset.conditions || {};
    const isNight = Boolean(preset.mood?.night);
    const isRain = cond.weather === 'rain';
    const isWet = Boolean(preset.mood?.wet || isRain || cond.weather === 'after');
    const isDusk = !isNight && (cond.time === 'evening' || isRain);
    const lightsOn = isNight || isDusk;

    // Environment reflections for wet PBR
    if (game?.renderer) {
      envTarget = buildCityEnvTexture(game.renderer, isNight, isRain);
      world.scene3Ref?.environment && (world.scene3Ref.environment = envTarget.texture);
      // Also attach to parent scene3 via city.parent
      if (world.city?.parent) {
        world.city.parent.environment = envTarget.texture;
      }
    }

    root = new THREE.Group();
    root.name = 'EunhaengsageoriPilot';

    const groundY = (x, z) => surface.heightAt(x, z);

    // Suppress generic grass blades & white guardrails inside the Eunhaengsageori intersection core
    const nearGrass = world.environment?.getObjectByName('Near grass');
    if (nearGrass) nearGrass.visible = false;
    if (world.fog && isNight && isRain) {
      world.fog.color.set('#0b101c');
    }
    if (world.city) {
      world.city.traverse(obj => {
        if (!obj.isMesh && !obj.isInstancedMesh) return;
        const n = (obj.name || '').toLowerCase();
        if (n.includes('fence') || n.includes('guard')) {
          obj.updateWorldMatrix(true, false);
          const wp = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
          if (Math.hypot(wp.x - JX, wp.z - JZ) < 42) obj.visible = false;
        }
      });
    }

    // ------------------------------------------------------------
    // 1. WET ASPHALT INTERSECTION + MARKINGS + YELLOW CROSSWALKS
    // ------------------------------------------------------------
    asphaltMaps = createAsphaltPBR(11, 11);
    asphaltMat = new THREE.MeshStandardMaterial({
      map: asphaltMaps.map,
      normalMap: asphaltMaps.normalMap,
      normalScale: new THREE.Vector2(isWet ? 0.65 : 0.9, isWet ? 0.65 : 0.9),
      roughnessMap: isWet ? asphaltMaps.roughnessMapWet : asphaltMaps.roughnessMapDry,
      roughness: isWet ? 0.92 : 0.98,
      metalness: isWet ? 0.14 : 0.02,
      envMapIntensity: isWet ? (isNight ? 2.2 : 1.35) : 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const roadGeo = new THREE.PlaneGeometry(86, 86, 40, 40);
    roadGeo.rotateX(-Math.PI / 2);
    const pos = roadGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = JX + pos.getX(i);
      const wz = JZ + pos.getZ(i);
      pos.setY(i, groundY(wx, wz) + 0.012);
    }
    roadGeo.computeVertexNormals();
    const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
    roadMesh.position.set(JX, 0, JZ);
    roadMesh.receiveShadow = true;
    root.add(roadMesh);

    // Helper to lay a flat painted marking conformed to terrain height
    function addRoadMarking(x, z, w, l, rotY, color, opacity = 0.88) {
      const geo = new THREE.PlaneGeometry(w, l);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: isWet ? 0.24 : 0.72,
        metalness: isWet ? 0.08 : 0.0,
        transparent: opacity < 1,
        opacity,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, groundY(x, z) + 0.020, z);
      m.rotation.y = rotY;
      m.receiveShadow = true;
      root.add(m);
      return m;
    }

    // 4 Yellow Crosswalks (노란색 횡단보도) around the intersection
    const cwOffset = 13.8;
    const stripeCount = 11;
    const stripeStep = 1.65;
    // North & South crosswalks (stripes oriented N-S)
    for (const sgn of [-1, 1]) {
      const cz = JZ + sgn * cwOffset;
      for (let i = 0; i < stripeCount; i++) {
        const sx = JX + (i - (stripeCount - 1) / 2) * stripeStep;
        addRoadMarking(sx, cz, 0.78, 4.2, 0, '#e5b217', 0.92);
      }
      // Stop line behind crosswalk
      addRoadMarking(JX, cz + sgn * 3.8, 17.5, 0.42, 0, '#e6ebf0', 0.85);
    }
    // East & West crosswalks (stripes oriented E-W)
    for (const sgn of [-1, 1]) {
      const cx = JX + sgn * cwOffset;
      for (let i = 0; i < stripeCount; i++) {
        const sz = JZ + (i - (stripeCount - 1) / 2) * stripeStep;
        addRoadMarking(cx, sz, 4.2, 0.78, 0, '#e5b217', 0.92);
      }
      addRoadMarking(cx + sgn * 3.8, JZ, 0.42, 17.5, 0, '#e6ebf0', 0.85);
    }

    // White lane dashes & yellow centerlines on all 4 arms
    for (const sgn of [-1, 1]) {
      for (let d = 21; d <= 39; d += 5) {
        addRoadMarking(JX, JZ + sgn * d, 0.16, 2.4, 0, '#e2e6eb', 0.8);
        addRoadMarking(JX - 4.2, JZ + sgn * d, 0.14, 2.2, 0, '#e2e6eb', 0.7);
        addRoadMarking(JX + 4.2, JZ + sgn * d, 0.14, 2.2, 0, '#e2e6eb', 0.7);

        addRoadMarking(JX + sgn * d, JZ, 2.4, 0.16, 0, '#e2e6eb', 0.8);
        addRoadMarking(JX + sgn * d, JZ - 4.2, 2.2, 0.14, 0, '#e2e6eb', 0.7);
        addRoadMarking(JX + sgn * d, JZ + 4.2, 2.2, 0.14, 0, '#e2e6eb', 0.7);
      }
    }

    // ------------------------------------------------------------
    // 2. CURVED SIDEWALK CORNERS + TACTILE BLOCKS + MANHOLES
    // ------------------------------------------------------------
    const paverMaps = createSidewalkPaverPBR(8, 8);
    const paverMat = new THREE.MeshStandardMaterial({
      map: paverMaps.map,
      normalMap: paverMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: paverMaps.roughnessMap,
      roughness: isWet ? 0.55 : 0.9,
      metalness: isWet ? 0.08 : 0.0,
      envMapIntensity: isWet ? 1.5 : 0.2,
    });
    const tactileMat = new THREE.MeshStandardMaterial({
      map: createTactilePavingTexture(14, 1),
      roughness: isWet ? 0.35 : 0.8,
      metalness: isWet ? 0.06 : 0,
    });
    const curbMat = new THREE.MeshStandardMaterial({ color: '#585d65', roughness: 0.75 });
    const manholeMat = new THREE.MeshStandardMaterial({ color: '#24272c', roughness: 0.35, metalness: 0.75 });

    const corners = [
      { id: 'SW', sx: -1, sz: 1 },
      { id: 'SE', sx: 1, sz: 1 },
      { id: 'NE', sx: 1, sz: -1 },
      { id: 'NW', sx: -1, sz: -1 },
    ];

    const cornerDist = 11.5;
    const cornerSize = 24;
    const softGlowTex = createSoftGlowTexture();

    for (const c of corners) {
      // Terrain-conformed sidewalk slab (no floating edges or ground clipping)
      const cx = JX + c.sx * cornerDist;
      const cz = JZ + c.sz * cornerDist;
      const swGeo = new THREE.PlaneGeometry(cornerSize, cornerSize, 16, 16);
      swGeo.rotateX(-Math.PI / 2);
      const swPos = swGeo.attributes.position;
      const centerX = cx + c.sx * (cornerSize / 2);
      const centerZ = cz + c.sz * (cornerSize / 2);
      for (let i = 0; i < swPos.count; i++) {
        const wx = centerX + swPos.getX(i);
        const wz = centerZ + swPos.getZ(i);
        swPos.setY(i, groundY(wx, wz) + 0.16);
      }
      swGeo.computeVertexNormals();
      const mesh = new THREE.Mesh(swGeo, paverMat);
      mesh.position.set(centerX, 0, centerZ);
      mesh.receiveShadow = true;
      root.add(mesh);

      // Yellow tactile paving strips along both crosswalk edges of the corner
      const t1 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.025, 0.65), tactileMat);
      t1.position.set(cx + c.sx * 6.5, groundY(cx + c.sx * 6.5, cz + c.sz * 0.9) + 0.172, cz + c.sz * 0.9);
      root.add(t1);

      const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.025, 10.5), tactileMat);
      t2.position.set(cx + c.sx * 0.9, groundY(cx + c.sx * 0.9, cz + c.sz * 6.5) + 0.172, cz + c.sz * 6.5);
      root.add(t2);

      // Circular manhole cover near corner
      const mh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.025, 18), manholeMat);
      const mx = cx + c.sx * 3.2, mz = cz + c.sz * 3.4;
      mh.position.set(mx, groundY(mx, mz) + 0.172, mz);
      root.add(mh);

      // ------------------------------------------------------------
      // 3. FLOOR PEDESTRIAN SIGNALS (바닥형 보행 신호등)
      // ------------------------------------------------------------
      // Two curved/straight segmented LED strips per corner (facing NS & EW crosswalks)
      const stripSpecs = [
        { axis: 'ns', px: cx + c.sx * 4.8, pz: cz + c.sz * 0.28, rotY: 0 },
        { axis: 'ew', px: cx + c.sx * 0.28, pz: cz + c.sz * 4.8, rotY: Math.PI / 2 },
      ];
      for (const sp of stripSpecs) {
        const ledMat = new THREE.MeshStandardMaterial({
          color: '#ff1a24',
          emissive: '#ff1a24',
          emissiveIntensity: lightsOn ? 3.0 : 1.0,
          roughness: 0.2,
        });
        const segCount = 10;
        const stripGroup = new THREE.Group();
        stripGroup.position.set(sp.px, groundY(sp.px, sp.pz) + 0.176, sp.pz);
        stripGroup.rotation.y = sp.rotY;

        // Dark housing base
        const base = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.025, 0.18), curbMat);
        stripGroup.add(base);

        // Individual LED segments visible up close
        const segGeo = new THREE.BoxGeometry(0.62, 0.032, 0.11);
        for (let i = 0; i < segCount; i++) {
          const seg = new THREE.Mesh(segGeo, ledMat);
          seg.position.set((i - (segCount - 1) / 2) * 0.70, 0.008, 0);
          stripGroup.add(seg);
        }
        root.add(stripGroup);

        // Soft feathered wet ground additive reflection pool under & in front of the floor LED
        const glowGeo = new THREE.PlaneGeometry(8.6, 3.6);
        glowGeo.rotateX(-Math.PI / 2);
        const glowMat = new THREE.MeshBasicMaterial({
          map: softGlowTex,
          color: '#ff1a24',
          transparent: true,
          opacity: isWet ? (lightsOn ? 0.55 : 0.12) : 0.12,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const glowPlane = new THREE.Mesh(glowGeo, glowMat);
        glowPlane.position.set(sp.px, groundY(sp.px, sp.pz) + 0.182, sp.pz - c.sz * (sp.axis === 'ns' ? 0.55 : 0));
        glowPlane.rotation.y = sp.rotY;
        root.add(glowPlane);
        wetReflPlanes.push(glowPlane);

        let pl = null;
        if (c.id === 'SW' || c.id === 'SE') {
          pl = new THREE.PointLight('#ff1a24', lightsOn ? 2.6 : 0.5, 9, 1.8);
          pl.position.set(sp.px, groundY(sp.px, sp.pz) + 0.65, sp.pz);
          pl.userData.priority = 'high';
          root.add(pl);
          pointLights.push(pl);
        }

        floorLedStrips.push({ mat: ledMat, glowMat, light: pl, axis: sp.axis });
      }

      // Pedestrian safety fence along the sidewalk edge (matching photo)
      const fenceMat = new THREE.MeshStandardMaterial({ color: '#22262c', roughness: 0.45, metalness: 0.6 });
      const fx = cx + c.sx * 11.2, fz = cz + c.sz * 1.4;
      for (let i = 0; i < 4; i++) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.88, 8), fenceMat);
        post.position.set(fx + c.sx * i * 1.6, groundY(fx, fz) + 0.6, fz);
        root.add(post);
      }
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.06, 0.06), fenceMat);
      railTop.position.set(fx + c.sx * 2.4, groundY(fx, fz) + 0.98, fz);
      const railMid = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.04, 0.04), fenceMat);
      railMid.position.set(fx + c.sx * 2.4, groundY(fx, fz) + 0.62, fz);
      root.add(railTop, railMid);
    }

    // ------------------------------------------------------------
    // 4. TRAFFIC SIGNAL MAST ARMS + GREEN ROAD SIGN + STREETLAMPS
    // ------------------------------------------------------------
    const poleMat = new THREE.MeshStandardMaterial({ color: '#2a2f36', roughness: 0.45, metalness: 0.7 });
    const signalYellowMat = new THREE.MeshStandardMaterial({ color: '#d89b14', roughness: 0.4 });
    const roadSignTex = createRoadDirectionSignTexture();

    const mastSpecs = [
      { x: JX - 12.2, z: JZ + 12.2, rotY: Math.PI * 0.25, axis: 'ns', hasRoadSign: true },
      { x: JX + 12.2, z: JZ - 12.2, rotY: -Math.PI * 0.75, axis: 'ew', hasRoadSign: false },
    ];
    for (const ms of mastSpecs) {
      const g = new THREE.Group();
      const baseY = groundY(ms.x, ms.z) + 0.16;
      g.position.set(ms.x, baseY, ms.z);
      g.rotation.y = ms.rotY;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.4, 10), poleMat);
      pole.position.y = 3.2;
      g.add(pole);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 7.5, 8), poleMat);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(3.7, 6.0, 0);
      g.add(arm);

      // Signal housing + Red/Green lenses
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.48, 0.32), signalYellowMat);
      box.position.set(5.2, 5.8, 0);
      g.add(box);

      const rMat = new THREE.MeshStandardMaterial({ color: '#ff2424', emissive: '#ff2424', emissiveIntensity: 3.0 });
      const gMat = new THREE.MeshStandardMaterial({ color: '#00e676', emissive: '#00e676', emissiveIntensity: 0.15 });
      const redLens = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), rMat);
      redLens.position.set(4.8, 5.8, 0.17);
      const greenLens = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), gMat);
      greenLens.position.set(5.6, 5.8, 0.17);
      g.add(redLens, greenLens);
      trafficHeads.push({ redMat: rMat, greenMat: gMat, axis: ms.axis });

      if (ms.hasRoadSign) {
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 1.5, 0.08),
          new THREE.MeshStandardMaterial({ map: roadSignTex, emissiveMap: roadSignTex, emissive: '#ffffff', emissiveIntensity: lightsOn ? 0.35 : 0.05 })
        );
        sign.position.set(2.8, 5.9, 0.16);
        g.add(sign);
      }
      root.add(g);
    }

    // Warm streetlamps at the 4 corners + wet road reflection streaks
    const lampPositions = [
      [JX - 13.5, JZ + 16.5],
      [JX + 13.5, JZ + 16.5],
      [JX + 13.5, JZ - 16.5],
      [JX - 13.5, JZ - 16.5],
    ];
    const lampGlowMat = new THREE.MeshBasicMaterial({ color: '#ffcf70' });
    for (const [lx, lz] of lampPositions) {
      const ly = groundY(lx, lz) + 0.16;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 7.6, 8), poleMat);
      pole.position.set(lx, ly + 3.8, lz);
      root.add(pole);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lampGlowMat);
      head.position.set(lx, ly + 7.6, lz);
      root.add(head);

      if (lightsOn) {
        const pl = new THREE.PointLight('#ffd27a', 4.5, 24, 1.6);
        pl.position.set(lx, ly + 7.2, lz);
        pl.userData.priority = 'high';
        root.add(pl);
        pointLights.push(pl);
      }

      // Elongated warm wet-asphalt reflection streak toward intersection center
      if (isWet) {
        const streakGeo = new THREE.PlaneGeometry(3.2, 13.0);
        streakGeo.rotateX(-Math.PI / 2);
        const streakMat = new THREE.MeshBasicMaterial({
          map: softGlowTex,
          color: lightsOn ? '#ffcf7a' : '#cfd8e3',
          transparent: true,
          opacity: lightsOn ? 0.35 : 0.1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const streak = new THREE.Mesh(streakGeo, streakMat);
        const midX = (lx + JX) * 0.5;
        const midZ = (lz + JZ) * 0.5;
        streak.position.set(midX, groundY(midX, midZ) + 0.025, midZ);
        streak.rotation.y = Math.atan2(JX - lx, JZ - lz);
        root.add(streak);
        wetReflPlanes.push(streak);
      }
    }

    // ------------------------------------------------------------
    // 5. PHASE 2: KB BANK LANDMARK & 9F ACADEMY TOWER + SIGNAGE
    // ------------------------------------------------------------
    // A) KB국민은행 Landmark at NE corner (-201.7..-164.8, -174.8..-125.1)
    {
      const stone = createStoneFacadeTextures();
      const kbMat = new THREE.MeshStandardMaterial({ map: stone.map, roughness: 0.72, metalness: 0.04 });
      const kbGroup = new THREE.Group();
      const bx = -183.2, bz = -149.9, bw = 36.8, bd = 49.6, bh = 21.0;
      const by = groundY(bx, bz);
      kbGroup.position.set(bx, by, bz);

      // Stone cladding shell over OSM footprint
      const shell = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), kbMat);
      shell.position.y = bh / 2;
      shell.castShadow = true;
      shell.receiveShadow = true;
      kbGroup.add(shell);

      // Triangular gable pediment on West face (facing intersection) & South face
      const pedShape = new THREE.Shape();
      pedShape.moveTo(-10, 0);
      pedShape.lineTo(10, 0);
      pedShape.lineTo(0, 3.6);
      pedShape.closePath();
      const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 0.8, bevelEnabled: false });

      const pedWest = new THREE.Mesh(pedGeo, kbMat);
      pedWest.rotation.y = -Math.PI / 2;
      pedWest.position.set(-bw / 2 - 0.1, bh - 0.5, 6);
      kbGroup.add(pedWest);

      const pedSouth = new THREE.Mesh(pedGeo, kbMat);
      pedSouth.position.set(-4, bh - 0.5, bd / 2 - 0.2);
      kbGroup.add(pedSouth);

      // Vertical stone pilasters on West & South faces
      for (let i = -3; i <= 3; i++) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.65, bh - 3.6, 0.75), kbMat);
        pil.position.set(-bw / 2 - 0.2, (bh - 3.6) / 2 + 3.6, i * 6.2);
        kbGroup.add(pil);
      }

      // Upper floor recessed dark windows with subtle warm interior glow
      const kbWin = createCommercialWindowsTexture(2, 6, 42);
      const kbWinMat = new THREE.MeshStandardMaterial({
        map: kbWin.map,
        emissiveMap: kbWin.emissiveMap,
        emissive: '#ffdca8',
        emissiveIntensity: lightsOn ? 0.55 : 0.05,
        roughness: 0.25,
      });
      const winPanelW = new THREE.Mesh(new THREE.PlaneGeometry(bd - 6, 7.2), kbWinMat);
      winPanelW.rotation.y = -Math.PI / 2;
      winPanelW.position.set(-bw / 2 - 0.08, 8.2, 0);
      kbGroup.add(winPanelW);

      const winPanelS = new THREE.Mesh(new THREE.PlaneGeometry(bw - 6, 7.2), kbWinMat);
      winPanelS.position.set(0, 8.2, bd / 2 + 0.08);
      kbGroup.add(winPanelS);

      // 1F Illuminated Framed Glass Lobby + Canopy Fascia ("KB국민은행")
      const lobbyTex = createCommercialWindowsTexture(1, 5, 99);
      const lobbyMat = new THREE.MeshStandardMaterial({
        map: lobbyTex.map,
        emissiveMap: lobbyTex.emissiveMap,
        emissive: '#ffe4ad',
        emissiveIntensity: lightsOn ? 0.52 : 0.08,
        roughness: 0.18,
      });
      const lobbyW = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.4), lobbyMat);
      lobbyW.rotation.y = -Math.PI / 2;
      lobbyW.position.set(-bw / 2 - 0.12, 1.8, 12);
      kbGroup.add(lobbyW);

      const kbSignTex = createKoreanSignTexture({
        text: '★ KB국민은행',
        subtext: '중계동지점',
        bg: '#3b3328',
        fg: '#fff8e1',
        accent: '#ffcc00',
        align: 'left',
      });
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.9, 15.5),
        new THREE.MeshStandardMaterial({
          map: kbSignTex,
          emissiveMap: kbSignTex,
          emissive: '#ffe082',
          emissiveIntensity: lightsOn ? 1.25 : 0.2,
        })
      );
      canopy.position.set(-bw / 2 - 0.65, 3.85, 12);
      kbGroup.add(canopy);

      root.add(kbGroup);
    }

    // B) 9F Academy/Commercial Tower at SE corner (-205.2..-175.2, -104.5..-68.7, h=32m)
    {
      const acGroup = new THREE.Group();
      const bx = -190.2, bz = -86.6, bw = 30.0, bd = 35.8, bh = 32.0;
      const by = groundY(bx, bz);
      acGroup.position.set(bx, by, bz);

      const winTex = createCommercialWindowsTexture(9, 8, 7);
      const facadeMat = new THREE.MeshStandardMaterial({
        map: winTex.map,
        emissiveMap: winTex.emissiveMap,
        emissive: '#fff0d4',
        emissiveIntensity: lightsOn ? 0.95 : 0.08,
        roughness: 0.35,
        metalness: 0.1,
      });

      const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), facadeMat);
      body.position.y = bh / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      acGroup.add(body);

      // Rooftop mechanical penthouse + HVAC units
      const roofMat = new THREE.MeshStandardMaterial({ color: '#383d45', roughness: 0.8 });
      const penthouse = new THREE.Mesh(new THREE.BoxGeometry(10, 3.2, 12), roofMat);
      penthouse.position.set(2, bh + 1.6, 2);
      acGroup.add(penthouse);

      // Floor-by-floor Korean backlit signboards on the West & North faces (facing intersection)
      const signs = [
        { text: '해냄수학학원', y: 24.5, bg: '#1e3a5f', fg: '#ffffff', accent: '#64b5f6', em: 0.72 },
        { text: '최선어학원 934-7094 6F', y: 21.0, bg: '#182848', fg: '#ffffff', accent: '#ef5350', em: 0.82 },
        { text: '대치메이드학원 중계점', y: 17.5, bg: '#f5f7fa', fg: '#161b22', accent: '#c62828', em: 0.72 },
        { text: '예랑통증의학과', y: 14.0, bg: '#2c2416', fg: '#ffd54f', accent: '#ffb300', em: 0.65 },
        { text: '의정부부대찌개', y: 10.6, bg: '#260606', fg: '#ff2b2b', accent: '#ff5252', em: 1.05, neon: true },
        { text: 'PAPA JOHNS', subtext: 'PIZZA', y: 7.2, bg: '#1b3622', fg: '#ffe0b2', accent: '#e53935', em: 0.75 },
        { text: 'kt', subtext: '공식인증대리점', y: 3.6, bg: '#ffffff', fg: '#e60012', accent: '#e60012', em: 0.68 },
      ];

      for (const s of signs) {
        const tex = createKoreanSignTexture({
          text: s.text,
          subtext: s.subtext || '',
          bg: s.bg,
          fg: s.fg,
          accent: s.accent,
          neon: Boolean(s.neon),
          align: 'left',
        });
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: '#ffffff',
          emissiveIntensity: lightsOn ? s.em : 0.1,
          roughness: 0.25,
        });
        // West face (facing SW camera corner)
        const sw = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.3, 18.5), mat);
        sw.position.set(-bw / 2 - 0.14, s.y, -4.5);
        acGroup.add(sw);

        // North face (facing intersection)
        const sn = new THREE.Mesh(new THREE.BoxGeometry(16.0, 2.3, 0.18), mat);
        sn.position.set(-3.5, s.y, -bd / 2 - 0.14);
        acGroup.add(sn);
      }

      // Protruding vertical Korean signs ("약천사", "치과")
      const vSign1Tex = createKoreanSignTexture({ text: '약 천 사', bg: '#f2f4f7', fg: '#1a1e24', accent: '#1565c0', width: 128, height: 320 });
      const vSign1 = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 2.8, 0.9),
        new THREE.MeshStandardMaterial({ map: vSign1Tex, emissiveMap: vSign1Tex, emissive: '#ffffff', emissiveIntensity: lightsOn ? 0.65 : 0.1 })
      );
      vSign1.position.set(-bw / 2 - 0.55, 13.8, -14.5);
      acGroup.add(vSign1);

      // 1F framed glass storefront light spill (not blown-out solid white)
      const gfTex = createCommercialWindowsTexture(1, 6, 77);
      const storeGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(18, 2.8),
        new THREE.MeshStandardMaterial({
          map: gfTex.map,
          emissiveMap: gfTex.emissiveMap,
          emissive: '#ffe8c2',
          emissiveIntensity: lightsOn ? 0.45 : 0.05,
          roughness: 0.2,
        })
      );
      storeGlow.rotation.y = -Math.PI / 2;
      storeGlow.position.set(-bw / 2 - 0.1, 1.5, -5);
      acGroup.add(storeGlow);

      // Street-level Blue LED Digital Billboard ("2027 러셀중계 윈터스쿨")
      const ledTex = createKoreanSignTexture({
        text: '2027 러셀중계 윈터스쿨',
        subtext: '고1 · 고2 · 고3 모집중',
        bg: '#0d47ff',
        fg: '#ffffff',
        accent: '#64d8ff',
      });
      const billboard = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 1.6, 4.4),
        new THREE.MeshStandardMaterial({
          map: ledTex,
          emissiveMap: ledTex,
          emissive: '#ffffff',
          emissiveIntensity: lightsOn ? 1.85 : 0.35,
        })
      );
      billboard.position.set(-bw / 2 - 1.6, 1.15, -14.5);
      acGroup.add(billboard);

      if (lightsOn) {
        const bluePl = new THREE.PointLight('#2a7fff', 3.2, 12, 1.8);
        bluePl.position.set(-bw / 2 - 2.4, 1.4, -14.5);
        acGroup.add(bluePl);
        pointLights.push(bluePl);
      }

      // Vertical pillar sign ("노원문화예술회관")
      const pillarTex = createKoreanSignTexture({
        text: '노원문화예술회관 →',
        bg: '#37474f',
        fg: '#ffffff',
        accent: '#ffd54f',
      });
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 5.2, 0.55),
        new THREE.MeshStandardMaterial({ map: pillarTex, emissiveMap: pillarTex, emissive: '#ffffff', emissiveIntensity: lightsOn ? 0.65 : 0.1 })
      );
      pillar.position.set(-bw / 2 - 1.4, 2.6, -17.5);
      acGroup.add(pillar);

      root.add(acGroup);
    }

    // C) SW & W Commercial Buildings (475801086 & 1475944459) enhanced facades
    {
      const extraFacades = [
        { cx: -255.4, cz: -84.8, w: 30, d: 32, h: 18, seed: 11, sign: '올림피아드수학 · GS25' },
        { cx: -285.3, cz: -101.0, w: 24, d: 16, h: 35, seed: 23, sign: '김지민영어 · 메가커피' },
      ];
      for (const ef of extraFacades) {
        const wt = createCommercialWindowsTexture(Math.round(ef.h / 3.4), 7, ef.seed);
        const fm = new THREE.MeshStandardMaterial({
          map: wt.map,
          emissiveMap: wt.emissiveMap,
          emissive: '#dceeff',
          emissiveIntensity: lightsOn ? 0.85 : 0.08,
          roughness: 0.3,
        });
        const m = new THREE.Mesh(new THREE.BoxGeometry(ef.w, ef.h, ef.d), fm);
        m.position.set(ef.cx, groundY(ef.cx, ef.cz) + ef.h / 2, ef.cz);
        root.add(m);

        const st = createKoreanSignTexture({ text: ef.sign, bg: '#162438', fg: '#ffffff', accent: '#4fc3f7' });
        const sm = new THREE.Mesh(
          new THREE.BoxGeometry(10, 1.6, 0.2),
          new THREE.MeshStandardMaterial({ map: st, emissiveMap: st, emissive: '#ffffff', emissiveIntensity: lightsOn ? 1.1 : 0.15 })
        );
        sm.position.set(ef.cx, groundY(ef.cx, ef.cz) + 4.5, ef.cz - ef.d / 2 - 0.15);
        root.add(sm);
      }
    }

    // ------------------------------------------------------------
    // 6. LIVING DETAILS: UMBRELLA PEDESTRIANS & PARKED E-BIKES
    // ------------------------------------------------------------
    if (isRain) {
      const pedSpecs = [
        { x: JX - 16.5, z: JZ + 12.2, kind: 'm', umbColor: '#15181e', rotY: 0.6 },
        { x: JX - 14.8, z: JZ + 16.2, kind: 'w', umbColor: '#edf2f7', rotY: -0.9 },
        { x: JX + 12.8, z: JZ + 12.8, kind: 'm', umbColor: '#1b2230', rotY: 2.3 },
      ];
      loadPilotPedAssets().then(assets => {
        if (!assets || !root) return;
        for (const p of pedSpecs) {
          const spec = assets[p.kind] || assets.m;
          if (!spec?.scene) continue;
          const clone = SkeletonUtils.clone(spec.scene);
          clone.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          const py = groundY(p.x, p.z) + 0.16;
          const g = new THREE.Group();
          g.position.set(p.x, py, p.z);
          g.rotation.y = p.rotY;
          g.add(clone);

          const stick = new THREE.Mesh(
            new THREE.CylinderGeometry(0.015, 0.015, 0.85, 6),
            new THREE.MeshStandardMaterial({ color: '#22262c', roughness: 0.6 })
          );
          stick.position.set(0.22, 1.45, 0.15);
          g.add(stick);

          const umb = new THREE.Mesh(
            new THREE.ConeGeometry(0.62, 0.24, 10, 1, false),
            new THREE.MeshStandardMaterial({
              color: p.umbColor,
              roughness: 0.25,
              transparent: p.umbColor === '#edf2f7',
              opacity: p.umbColor === '#edf2f7' ? 0.82 : 1.0,
              side: THREE.DoubleSide,
            })
          );
          umb.position.set(0.22, 1.88, 0.15);
          g.add(umb);

          if (spec.idle) {
            const mixer = new THREE.AnimationMixer(clone);
            mixer.clipAction(spec.idle).play();
            pedMixers.push(mixer);
          }
          root.add(g);
        }
      });

      // Raindrop puddle ripples on wet intersection
      const rippleCount = 48;
      const rGeo = new THREE.RingGeometry(0.08, 0.13, 16);
      rGeo.rotateX(-Math.PI / 2);
      const rMat = new THREE.MeshBasicMaterial({
        color: '#a8c6e8',
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const rMesh = new THREE.InstancedMesh(rGeo, rMat, rippleCount);
      rMesh.frustumCulled = false;
      for (let i = 0; i < rippleCount; i++) {
        const rx = JX + (Math.random() - 0.5) * 44;
        const rz = JZ + (Math.random() - 0.5) * 44;
        puddleRipples.data.push({
          x: rx,
          y: groundY(rx, rz) + 0.018,
          z: rz,
          phase: Math.random(),
          speed: 0.9 + Math.random() * 0.7,
        });
      }
      puddleRipples.mesh = rMesh;
      root.add(rMesh);
    }

    // Parked shared e-bikes near SE corner fence
    {
      const bikeMat = new THREE.MeshStandardMaterial({ color: '#9be066', roughness: 0.35, metalness: 0.3 });
      const wheelMat = new THREE.MeshStandardMaterial({ color: '#1c1f24', roughness: 0.7 });
      for (let i = 0; i < 4; i++) {
        const bx = JX + 15.2 + i * 0.72;
        const bz = JZ + 12.6;
        const by = groundY(bx, bz) + 0.17;
        const bg = new THREE.Group();
        bg.position.set(bx, by, bz);
        bg.rotation.y = 0.25;

        const w1 = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 6, 12), wheelMat);
        w1.position.set(0, 0.26, -0.35);
        w1.rotation.y = Math.PI / 2;
        const w2 = w1.clone();
        w2.position.z = 0.35;
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.75), bikeMat);
        frame.position.y = 0.52;
        bg.add(w1, w2, frame);
        root.add(bg);
      }
    }

    if (world.city) {
      world.city.add(root);
    }
    applyQualityToPilot();
  }

  const dummyObj = new THREE.Object3D();

  function update(dt) {
    if (game?.world && game.world !== lastWorld) {
      lastWorld = game.world;
      build(game.world);
    }
    if (!root) return;

    // 1. Update Traffic Signal & Floor Pedestrian Signal cycle (16s period)
    signalTimer = (signalTimer + dt) % 16;
    const nsWalkGreen = signalTimer < 7;

    for (const s of floorLedStrips) {
      const isGreen = (s.axis === 'ns' && nsWalkGreen) || (s.axis === 'ew' && !nsWalkGreen);
      const col = isGreen ? '#00e676' : '#ff1a24';
      s.mat.color.set(col);
      s.mat.emissive.set(col);
      s.glowMat.color.set(col);
      if (s.light) s.light.color.set(col);
    }
    for (const th of trafficHeads) {
      const carGreen = (th.axis === 'ns' && !nsWalkGreen) || (th.axis === 'ew' && nsWalkGreen);
      th.redMat.emissiveIntensity = carGreen ? 0.15 : 3.0;
      th.greenMat.emissiveIntensity = carGreen ? 3.0 : 0.15;
    }

    // 2. Hide Near life grass inside the paved Eunhaengsageori intersection core
    const nearLife = lastWorld?.environment?.getObjectByName('Near life');
    if (nearLife && game?.player) {
      nearLife.visible = Math.hypot(game.player.position.x - JX, game.player.position.z - JZ) > 36;
    }

    // 3. Animate raindrop puddle ripples & pedestrian GLB mixers
    for (const mx of pedMixers) mx.update(dt);
    if (puddleRipples.mesh && puddleRipples.mesh.visible) {
      const { mesh, data } = puddleRipples;
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        d.phase = (d.phase + dt * d.speed) % 1;
        const sc = 0.4 + d.phase * 2.4;
        dummyObj.position.set(d.x, d.y, d.z);
        dummyObj.scale.set(sc, 1, sc);
        dummyObj.updateMatrix();
        mesh.setMatrixAt(i, dummyObj.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function setQuality(level) {
    quality = level || 'high';
    applyQualityToPilot();
  }

  return {
    update,
    setQuality,
    rebuild: () => { lastWorld = null; if (game?.world) { lastWorld = game.world; build(game.world); } },
    getStats: () => ({
      active: Boolean(root),
      center: [JX, JZ],
      pilotRadius: PILOT_RADIUS,
      floorSignals: floorLedStrips.length,
      pointLights: pointLights.filter(p => p.visible).length,
      quality,
    }),
  };
}
