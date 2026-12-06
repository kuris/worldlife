import * as THREE from 'three';
import era2026 from '../eras/2026/era.json' with { type: 'json' };
import era1988 from '../eras/1988/era.json' with { type: 'json' };
import era1995 from '../eras/1995/era.json' with { type: 'json' };

export const ERAS = {
  '2026': era2026,
  '1988': era1988,
  '1995': era1995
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
    currentWorld = world;
    if (!world?.scene || currentId === '2026') return;

    const era = ERAS[currentId];
    signGroup = new THREE.Group();
    signGroup.name = `SeoulEraSigns_${currentId}`;
    let count = 0;

    for (const b of world.scene.buildings || []) {
      if (count >= 28) break;
      if (!['commercial', 'retail'].includes(b.osmUse)) continue;
      const ring = b.rings?.[0];
      if (!ring || ring.length < 3) continue;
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
        emissive: currentId === '1988' ? '#331d0c' : '#10283d',
        emissiveIntensity: 0.35
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 0.14), mat);
      const y = world.surface.heightAt(mx, mz) + (b.levels >= 3 ? 4.4 : 2.9);
      board.position.set(mx + nx * 0.18, y, mz + nz * 0.18);
      board.rotation.y = Math.atan2(nx, nz);
      signGroup.add(board);
      count++;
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

  function update() {
    if (game?.world && game.world !== currentWorld) {
      applyVisualFilter();
      rebuildEraOverlay(game.world);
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
