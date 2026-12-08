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

  function normalizeGroundAndScale(obj, targetHeight) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const h = box.max.y - box.min.y;
    if (h > 0.01 && targetHeight) {
      const s = targetHeight / h;
      obj.scale.multiplyScalar(s);
      obj.updateMatrixWorld(true);
      box.setFromObject(obj);
    }
    obj.position.y -= box.min.y;
    const wrap = new THREE.Group();
    wrap.add(obj);
    wrap.userData.footprint = {
      minX: box.min.x,
      maxX: box.max.x,
      minZ: box.min.z,
      maxZ: box.max.z
    };
    return wrap;
  }

  function makeRotatedFootprint(cx, cz, yaw, bounds) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const corners = [
      [bounds.minX, bounds.minZ],
      [bounds.maxX, bounds.minZ],
      [bounds.maxX, bounds.maxZ],
      [bounds.minX, bounds.maxZ]
    ];
    return corners.map(([lx, lz]) => [
      cx + lx * c + lz * s,
      cz - lx * s + lz * c
    ]);
  }

  function loadEra1900Assets() {
    if (eraAssetsPromise) return eraAssetsPromise;
    const loader = new GLTFLoader();
    const base = `${import.meta.env.BASE_URL}assets/era1900/`;
    eraAssetsPromise = Promise.all([
      loader.loadAsync(`${base}horse.glb`).then(g => g.scene),
      loader.loadAsync(`${base}coach.glb`).then(g => g.scene),
      loader.loadAsync(`${base}ox.glb`).then(g => g.scene),
      loader.loadAsync(`${base}house1.glb`).then(g => g.scene),
      loader.loadAsync(`${base}house2.glb`).then(g => g.scene),
      loader.loadAsync(`${base}stable.glb`).then(g => g.scene)
    ]).then(([horse, coach, ox, house1, house2, stable]) => {
      for (const s of [horse, coach, ox, house1, house2, stable]) {
        s.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      }
      return {
        horse: normalizeGroundAndScale(horse, 1.5),
        coach,
        ox: normalizeGroundAndScale(ox, 1.35),
        houses: [
          normalizeGroundAndScale(house1, 4.8),
          normalizeGroundAndScale(house2, 5.2),
          normalizeGroundAndScale(stable, 4.6)
        ]
      };
    }).catch(() => null);
    return eraAssetsPromise;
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

  function syncModernCityVisibility(world) {
    if (!world?.city) return;
    const is1900 = currentId === '1900';
    for (const child of world.city.children) {
      if (child.name === 'Buildings' || child.name === 'Props' || child.name === 'SeoulStreetFurniture') {
        child.visible = !is1900;
      }
    }
  }

  function buildChogaHouse(w, d, isGiwa, materials) {
    const house = new THREE.Group();
    const { mudMat, woodMat, thatchMat, giwaMat, doorMat } = materials;
    const h = isGiwa ? 2.8 : 2.3;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mudMat);
    walls.position.y = h / 2;
    walls.castShadow = true;
    walls.receiveShadow = true;

    // Corner wooden pillars
    const postGeo = new THREE.BoxGeometry(0.18, h, 0.18);
    for (const px of [-w * 0.48, w * 0.48]) {
      for (const pz of [-d * 0.48, d * 0.48]) {
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(px, h / 2, pz);
        house.add(post);
      }
    }

    // Wooden lattice door
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.65, 0.08), doorMat);
    door.position.set(0, 0.85, d * 0.5 + 0.03);

    // Thatched straw roof (초가) or dark tile roof (기와)
    const radius = Math.max(w, d) * 0.78;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(radius, isGiwa ? 1.85 : 2.1, isGiwa ? 4 : 10),
      isGiwa ? giwaMat : thatchMat
    );
    roof.position.y = h + (isGiwa ? 0.9 : 1.0);
    if (isGiwa) roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    roof.receiveShadow = true;

    house.add(walls, door, roof);
    return house;
  }

  function rebuildEraOverlay(world) {
    if (signGroup && signGroup.parent) signGroup.parent.remove(signGroup);
    signGroup = null;
    eraWalkers = [];
    currentWorld = world;
    syncModernCityVisibility(world);
    if (currentId !== '1900') {
      world?.surface?.setBuildingFootprints?.(null);
    }
    if (!world?.scene || currentId === '2026') return;

    const era = ERAS[currentId];
    signGroup = new THREE.Group();
    signGroup.name = `SeoulEraSigns_${currentId}`;
    let count = 0;

    const materials1900 = {
      mudMat: new THREE.MeshStandardMaterial({ color: '#d8c7a8', roughness: 0.94 }),
      woodMat: new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.88 }),
      thatchMat: new THREE.MeshStandardMaterial({ color: '#c4a46a', roughness: 0.97 }),
      giwaMat: new THREE.MeshStandardMaterial({ color: '#3b4248', roughness: 0.82 }),
      doorMat: new THREE.MeshStandardMaterial({ color: '#6b472b', roughness: 0.85 })
    };

    const buildingsSorted = currentId === '1900'
      ? [...(world.scene.buildings || [])].sort((a, b) => {
          const [ax, az] = a.rings?.[0]?.[0] || [0, 0];
          const [bx, bz] = b.rings?.[0]?.[0] || [0, 0];
          return Math.hypot(ax, az) - Math.hypot(bx, bz);
        })
      : (world.scene.buildings || []);

    const houseSpots = [];
    for (const b of buildingsSorted) {
      const ring = b.rings?.[0];
      if (!ring || ring.length < 3) continue;

      // In 1900 era, replace modern buildings with open-source traditional houses (fallback to Choga)
      if (currentId === '1900' && count < 150) {
        let cx = 0, cz = 0;
        for (const [rx, rz] of ring) { cx += rx; cz += rz; }
        cx /= ring.length; cz /= ring.length;
        const w = Math.min(9.5, Math.max(4.5, Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]) * 0.65));
        const d = Math.min(7.5, Math.max(4.0, w * 0.72));
        const yaw = Math.atan2(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]);
        houseSpots.push({ cx, cz, w, d, yaw, idx: count });
        count++;
        if (!['commercial', 'retail'].includes(b.osmUse)) continue;
      }

      if (count >= 36 && currentId !== '1900') break;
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
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.85, 0.14), mat);
      const y = world.surface.heightAt(mx, mz) + (currentId === '1900' ? 2.4 : (b.levels >= 3 ? 4.4 : 2.9));
      board.position.set(mx + nx * 0.18, y, mz + nz * 0.18);
      board.rotation.y = Math.atan2(nx, nz);
      signGroup.add(board);
      count++;
    }

    if (currentId === '1900') {
      const fallbackFootprints = houseSpots.map(spot => makeRotatedFootprint(
        spot.cx,
        spot.cz,
        spot.yaw,
        { minX: -spot.w / 2, maxX: spot.w / 2, minZ: -spot.d / 2, maxZ: spot.d / 2 }
      ));
      world.surface?.setBuildingFootprints?.(fallbackFootprints);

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
        if (currentId !== '1900' || !signGroup) return;
        const actualFootprints = [];
        for (const spot of houseSpots) {
          const template = assets?.houses?.length
            ? assets.houses[spot.idx % assets.houses.length]
            : null;
          const house = template
            ? template.clone(true)
            : buildChogaHouse(spot.w, spot.d, spot.idx % 4 === 0, materials1900);
          house.position.set(spot.cx, world.surface.heightAt(spot.cx, spot.cz), spot.cz);
          house.rotation.y = spot.yaw;
          signGroup.add(house);
          const bounds = template?.userData?.footprint || {
            minX: -spot.w / 2,
            maxX: spot.w / 2,
            minZ: -spot.d / 2,
            maxZ: spot.d / 2
          };
          actualFootprints.push(makeRotatedFootprint(spot.cx, spot.cz, spot.yaw, bounds));
        }
        world.surface?.setBuildingFootprints?.(actualFootprints);
        if (!segs.length) return;
        for (let i = 0; i < Math.min(18, segs.length); i++) {
          const seg = segs[(i * 3) % segs.length];
          const kind = i % 3;
          let mesh;
          if (kind === 0 && assets?.horse) mesh = assets.horse.clone(true);
          else if (kind === 1 && assets?.coach) mesh = assets.coach.clone(true);
          else if (assets?.ox) mesh = assets.ox.clone(true);
          if (!mesh) continue;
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
    if (game?.world) syncModernCityVisibility(game.world);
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
