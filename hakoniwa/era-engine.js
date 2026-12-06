import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import era2026 from '../eras/2026/era.json' with { type: 'json' };
import era1995 from '../eras/1995/era.json' with { type: 'json' };
import era1988 from '../eras/1988/era.json' with { type: 'json' };
import era1900 from '../eras/1900/era.json' with { type: 'json' };

export const ERAS = {
  '2026': era2026,
  '1995': era1995,
  '1988': era1988,
  '1900': era1900
};

const STORAGE_KEY = 'seoul-life-era-v1';

/**
 * Manages Era Experience presets (2026, 1988, 1995), visual filters,
 * era-specific signage overlays, and Time Machine switching while preserving player position.
 */
export function createEraEngine(game, { onEraChange } = {}) {
  let currentId = '2026';
  let filterEnabled = true;

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved?.id && ERAS[saved.id]) currentId = saved.id;
    if (typeof saved?.filterEnabled === 'boolean') filterEnabled = saved.filterEnabled;
  } catch {}

  let signGroup = null;
  let currentWorld = null;
  let eraWalkers = [];
  let eraAssetsPromise = null;

  function loadEra1900Assets() {
    if (eraAssetsPromise) return eraAssetsPromise;
    const loader = new GLTFLoader();
    const base = `${import.meta.env.BASE_URL}assets/era1900/`;
    eraAssetsPromise = Promise.all([
      loader.loadAsync(`${base}horse.glb`).then(g => g.scene),
      loader.loadAsync(`${base}coach.glb`).then(g => g.scene)
    ]).then(([horse, coach]) => {
      for (const s of [horse, coach]) {
        s.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      }
      return { horse, coach };
    }).catch(() => null);
    return eraAssetsPromise;
  }

  function buildOxMesh() {
    const ox = new THREE.Group();
    const hideMat = new THREE.MeshStandardMaterial({ color: '#9c6234', roughness: 0.9 });
    const hornMat = new THREE.MeshStandardMaterial({ color: '#e6dcc5', roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.72, 1.55), hideMat);
    body.position.y = 0.85;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.52), hideMat);
    head.position.set(0, 1.05, -0.92);
    const hornGeo = new THREE.ConeGeometry(0.05, 0.34, 6);
    for (const sx of [-0.22, 0.22]) {
      const horn = new THREE.Mesh(hornGeo, hornMat);
      horn.position.set(sx, 1.32, -0.95);
      horn.rotation.z = sx < 0 ? 0.5 : -0.5;
      ox.add(horn);
    }
    const legGeo = new THREE.BoxGeometry(0.16, 0.55, 0.16);
    for (const lx of [-0.24, 0.24]) {
      for (const lz of [-0.52, 0.52]) {
        const leg = new THREE.Mesh(legGeo, hideMat);
        leg.position.set(lx, 0.28, lz);
        ox.add(leg);
      }
    }
    ox.add(body, head);
    return ox;
  }

  function applyVisualFilter() {
    const era = ERAS[currentId] || ERAS['2026'];
    if (game?.canvas) {
      game.canvas.style.filter = filterEnabled && era.filter !== 'none' ? era.filter : '';
    }
  }

  function makeSignTexture(text, eraId) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    const bg = eraId === '1988' ? '#d9caa7' : eraId === '1995' ? '#1f4e78' : '#1b3644';
    const fg = eraId === '1988' ? '#2c1e16' : '#ffffff';
    const border = eraId === '1988' ? '#8c4a27' : eraId === '1995' ? '#f5d042' : '#7ac7e3';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 246, 86);
    ctx.fillStyle = fg;
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 48, 226);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function rebuildEraOverlay(world) {
    if (signGroup && signGroup.parent) signGroup.parent.remove(signGroup);
    signGroup = null;
    eraWalkers = [];
    currentWorld = world;
    if (!world?.scene || currentId === '2026') return;

    const era = ERAS[currentId];
    signGroup = new THREE.Group();
    signGroup.name = `SeoulEraSigns_${currentId}`;
    let count = 0;

    const thatchMat = new THREE.MeshStandardMaterial({ color: '#c4a46a', roughness: 0.96 });
    for (const b of world.scene.buildings || []) {
      const ring = b.rings?.[0];
      if (!ring || ring.length < 3) continue;

      // In 1900 era, place thatched straw roofs (초가집) on low-rise buildings
      if (currentId === '1900' && (b.levels || 1) <= 3 && count < 45) {
        let cx = 0, cz = 0;
        for (const [rx, rz] of ring) { cx += rx; cz += rz; }
        cx /= ring.length; cz /= ring.length;
        const r = Math.min(9.5, Math.max(4.5, Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]) * 0.72));
        const roof = new THREE.Mesh(new THREE.ConeGeometry(r, 2.5, 8), thatchMat);
        roof.position.set(cx, world.surface.heightAt(cx, cz) + (b.height || 4) + 1.1, cz);
        roof.castShadow = true;
        signGroup.add(roof);
      }

      if (count >= 28) continue;
      if (!['commercial', 'retail'].includes(b.osmUse)) continue;
      const [ax, az] = ring[0], [bx, bz] = ring[1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 4) continue;
      const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      const words = b.levels >= 3 ? era.signs.academy : era.signs.street;
      const label = words[count % words.length];
      const mat = new THREE.MeshStandardMaterial({
        map: makeSignTexture(label, currentId),
        roughness: 0.55,
        emissive: currentId === '1988' || currentId === '1900' ? '#331d0c' : '#10283d',
        emissiveIntensity: 0.35
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.14), mat);
      const y = world.surface.heightAt(mx, mz) + (b.levels >= 3 ? 4.4 : 2.9);
      board.position.set(mx + nx * 0.18, y, mz + nz * 0.18);
      board.rotation.y = Math.atan2(nx, nz);
      signGroup.add(board);
      count++;
    }

    if (currentId === '1900') {
      const segs = [];
      for (const road of world.scene.roads || []) {
        if (road.kind !== 'arterial' && road.kind !== 'street') continue;
        for (let i = 1; i < road.points.length; i++) {
          const [ax, az] = road.points[i - 1], [bx, bz] = road.points[i];
          const len = Math.hypot(bx - ax, bz - az);
          if (len >= 16) segs.push({ ax, az, bx, bz, dx: (bx - ax) / len, dz: (bz - az) / len, len });
        }
      }
      loadEra1900Assets().then(assets => {
        if (currentId !== '1900' || !signGroup || !segs.length) return;
        for (let i = 0; i < Math.min(18, segs.length); i++) {
          const seg = segs[(i * 3) % segs.length];
          const kind = i % 3;
          let mesh;
          if (kind === 0 && assets?.horse) mesh = assets.horse.clone(true);
          else if (kind === 1 && assets?.coach) mesh = assets.coach.clone(true);
          else mesh = buildOxMesh();
          const t = (i * 0.37) % 1;
          const x = seg.ax + (seg.bx - seg.ax) * t;
          const z = seg.az + (seg.bz - seg.az) * t;
          mesh.position.set(x, world.surface.heightAt(x, z), z);
          mesh.rotation.y = Math.atan2(-seg.dx, -seg.dz);
          signGroup.add(mesh);
          eraWalkers.push({ mesh, seg, t, speed: kind === 2 ? 1.4 : 2.6 });
        }
      });
    }

    world.city.add(signGroup);
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ id: currentId, filterEnabled })); } catch {}
  }

  function setEra(id) {
    if (!ERAS[id]) return currentId;
    currentId = id;
    save();
    applyVisualFilter();
    if (game?.world) rebuildEraOverlay(game.world);
    window.dispatchEvent(new CustomEvent('seoul-era-change', { detail: ERAS[currentId] }));
    onEraChange?.(ERAS[currentId]);
    return currentId;
  }

  function setFilterEnabled(enabled) {
    filterEnabled = Boolean(enabled);
    save();
    applyVisualFilter();
  }

  function update(dt = 0.016) {
    if (game?.world && game.world !== currentWorld) {
      applyVisualFilter();
      rebuildEraOverlay(game.world);
    }
    if (game?.world && currentId === '1900') {
      for (const w of eraWalkers) {
        w.t = (w.t + (w.speed * dt) / w.seg.len) % 1;
        const nx = w.seg.ax + (w.seg.bx - w.seg.ax) * w.t;
        const nz = w.seg.az + (w.seg.bz - w.seg.az) * w.t;
        w.mesh.position.set(nx, game.world.surface.heightAt(nx, nz), nz);
      }
    }
  }

  applyVisualFilter();

  return {
    getCurrentEra: () => ERAS[currentId],
    getEraId: () => currentId,
    isFilterEnabled: () => filterEnabled,
    listEras: () => Object.values(ERAS),
    setEra,
    setFilterEnabled,
    update
  };
}
