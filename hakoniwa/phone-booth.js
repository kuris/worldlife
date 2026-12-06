import * as THREE from 'three';
import { C } from './src/surface.js';
import { createLocalCoordinates } from './geo-engine.js';
import { DEFAULT_SUPPORTED_YEARS, resolveDialedYear } from './phone-booth-logic.js';
import './phone-booth.css';

function makeSignTexture(label = '공중전화') {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#18543d';
  ctx.fillRect(0, 0, 192, 64);
  ctx.strokeStyle = '#d9efe4';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 184, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 96, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBoothMesh() {
  const group = new THREE.Group();
  group.name = 'SeoulTimeMachineBooth';

  const frameMat = new THREE.MeshStandardMaterial({ color: '#1d5c43', roughness: 0.55, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#c4e4de', transparent: true, opacity: 0.35, roughness: 0.15 });
  const phoneMat = new THREE.MeshStandardMaterial({ color: '#2b3236', roughness: 0.5, metalness: 0.3 });
  const signMat = new THREE.MeshStandardMaterial({ map: makeSignTexture(), emissive: '#1e5c44', emissiveIntensity: 0.35 });

  // Base
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 1.18), frameMat);
  base.position.y = 0.05;
  base.receiveShadow = true;
  group.add(base);

  // 4 corner pillars
  const postGeo = new THREE.BoxGeometry(0.08, 2.25, 0.08);
  for (const px of [-0.52, 0.52]) {
    for (const pz of [-0.52, 0.52]) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(px, 1.18, pz);
      post.castShadow = true;
      group.add(post);
    }
  }

  // Side/back glass panes (front +Z open for entry)
  const backPane = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.1, 0.03), glassMat);
  backPane.position.set(0, 1.15, -0.52);
  const leftPane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.1, 0.96), glassMat);
  leftPane.position.set(-0.52, 1.15, 0);
  const rightPane = leftPane.clone();
  rightPane.position.x = 0.52;
  group.add(backPane, leftPane, rightPane);

  // Roof + glowing "공중전화" header
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.28, 1.26), frameMat);
  roof.position.y = 2.42;
  roof.castShadow = true;
  const headerSign = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.24, 0.04), signMat);
  headerSign.position.set(0, 2.42, 0.63);
  group.add(roof, headerSign);

  // Payphone box & handset inside
  const unit = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.54, 0.22), phoneMat);
  unit.position.set(0, 1.38, -0.36);
  const handset = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.08), frameMat);
  handset.position.set(-0.22, 1.4, -0.32);
  group.add(unit, handset);

  // Interior warm lamp (glows softly at night and flickers on warp)
  const lamp = new THREE.PointLight('#ffe0a3', 0.25, 7, 1.5);
  lamp.position.set(0, 2.1, 0);
  group.add(lamp);

  return { group, lamp, signMat };
}

/**
 * Installs a 3D Korean payphone booth time machine in the world and connects it to EraEngine.
 */
export function createPhoneBoothSystem(game, {
  eraEngine,
  initialCoords = { lat: 37.64928, lon: 127.08088 },
  supportedYears = DEFAULT_SUPPORTED_YEARS,
  onAudioCue,
  onTimeTravel
} = {}) {
  const { group, lamp, signMat } = buildBoothMesh();
  let currentWorld = null;
  let coordsSpec = { ...initialCoords };
  let worldPos = { x: 0, y: 0, z: 0 };
  let warping = false;
  let dialed = '';
  let skipAnimation = false;

  const modal = document.createElement('section');
  modal.className = 'seoul-payphone-modal';
  modal.hidden = true;
  modal.setAttribute('aria-label', '공중전화 타임머신');
  modal.innerHTML = `
    <div class="seoul-payphone-card">
      <header><h2>공중전화 타임머신 (가상 시설)</h2><button type="button" data-close>내려놓기</button></header>
      <div class="seoul-payphone-display">
        <small data-current-era></small>
        <strong data-dial-text>----</strong>
      </div>
      <div class="seoul-payphone-presets">
        <button type="button" data-preset="1988">1988년</button>
        <button type="button" data-preset="2026">2026년</button>
      </div>
      <div class="seoul-payphone-keypad">
        ${['1','2','3','4','5','6','7','8','9','←','0','C'].map(k => `<button type="button" data-key="${k}">${k}</button>`).join('')}
      </div>
      <label style="display:flex;gap:6px;align-items:center;font-size:12px;color:#bde0ec">
        <input type="checkbox" data-skip-warp> 시간여행 연출 건너뛰기
      </label>
      <div class="seoul-payphone-actions">
        <button type="button" data-dial-connect>연결</button>
        <button type="button" data-dial-cancel>취소</button>
      </div>
      <small class="seoul-payphone-status" data-dial-status role="status"></small>
    </div>`;
  document.body.append(modal);

  const fade = document.createElement('div');
  fade.className = 'seoul-timewarp-fade';
  document.body.append(fade);

  const dialText = modal.querySelector('[data-dial-text]');
  const currentEraEl = modal.querySelector('[data-current-era]');
  const statusEl = modal.querySelector('[data-dial-status]');

  function refreshUI() {
    const era = eraEngine.getCurrentEra();
    currentEraEl.textContent = `현재 시대: ${era.year}년 (${era.name})`;
    dialText.textContent = dialed.padEnd(4, '-');
  }

  function isSidewalkSpot(world, x, z) {
    const cls = world.surface.classAt(x, z);
    return cls !== C.BUILDING && cls !== C.WATER && cls !== C.ARTERIAL && cls !== C.STREET
      && world.surface.canWalk(x, z, null, 'free');
  }

  function placeInWorld(world) {
    if (group.parent) group.parent.remove(group);
    currentWorld = world;
    if (!world?.scene) return;
    const coords = createLocalCoordinates(world.scene);
    const rawPt = coords?.toWorld(coordsSpec.lat, coordsSpec.lon) || { x: 18, z: -12 };
    let pt = isSidewalkSpot(world, rawPt.x, rawPt.z) ? [rawPt.x, rawPt.z] : null;
    if (!pt) {
      outer: for (let r = 1.5; r <= 14; r += 1.5) {
        for (let a = 0; a < 12; a++) {
          const cx = rawPt.x + Math.cos((a / 12) * Math.PI * 2) * r;
          const cz = rawPt.z + Math.sin((a / 12) * Math.PI * 2) * r;
          if (isSidewalkSpot(world, cx, cz)) { pt = [cx, cz]; break outer; }
        }
      }
    }
    if (!pt) pt = world.surface.nearestFree(rawPt.x, rawPt.z, 'free', 24) || [rawPt.x, rawPt.z];
    const y = world.surface.heightAt(pt[0], pt[1]);
    worldPos = { x: pt[0], y, z: pt[1] };
    group.position.set(pt[0], y, pt[1]);
    world.city.add(group);
  }

  function open() {
    if (warping) return;
    dialed = '';
    statusEl.textContent = `연결 가능 연도: ${supportedYears.join(', ')}`;
    refreshUI();
    modal.hidden = false;
    game.setInputEnabled?.(false);
    onAudioCue?.('pickup');
  }

  function close() {
    modal.hidden = true;
    game.setInputEnabled?.(true);
    game.canvas.focus();
  }

  function pressDigit(key) {
    if (key === 'C') dialed = '';
    else if (key === '←') dialed = dialed.slice(0, -1);
    else if (/^\d$/.test(key) && dialed.length < 4) {
      dialed += key;
      onAudioCue?.('dtmf');
    }
    refreshUI();
  }

  async function connect() {
    if (warping) return;
    const result = resolveDialedYear(dialed, supportedYears);
    if (!result.ok) {
      statusEl.textContent = result.message;
      return;
    }
    const fromYear = eraEngine.getEraId();
    const toYear = result.year;
    if (fromYear === toYear) {
      statusEl.textContent = `이미 ${toYear}년에 있습니다.`;
      return;
    }

    warping = true;
    statusEl.textContent = `${toYear}년으로 연결 중…`;
    onAudioCue?.('ring');

    if (!skipAnimation) {
      for (let i = 0; i < 4; i++) {
        lamp.intensity = i % 2 === 0 ? 3.5 : 0.2;
        await new Promise(r => setTimeout(r, 140));
      }
      fade.classList.add('active');
      await new Promise(r => setTimeout(r, 420));
    }

    // Preserve player coordinates and camera direction
    const pos = game.player.position.clone();
    const camPos = game.camera.position.clone();
    const camTarget = game.controls.target.clone();

    try {
      eraEngine.setEra(toYear);
      // Verify current spot is still walkable after era change
      if (game.world && game.world.surface.classAt(pos.x, pos.z) === C.BUILDING) {
        const safe = game.world.surface.nearestFree(pos.x, pos.z, 'free', 12);
        if (safe) game.goTo(safe[0], safe[1]);
      } else {
        game.camera.position.copy(camPos);
        game.controls.target.copy(camTarget);
      }
      window.dispatchEvent(new CustomEvent('seoul-time-travel', {
        detail: { fromYear, toYear, lat: coordsSpec.lat, lon: coordsSpec.lon }
      }));
      onTimeTravel?.({ fromYear, toYear });
      statusEl.textContent = `${toYear}년으로 이동했습니다 (시대 체험 모드).`;
      refreshUI();
    } catch {
      eraEngine.setEra(fromYear);
      statusEl.textContent = '시대 전환에 실패하여 이전 시대로 복원했습니다.';
    }

    if (!skipAnimation) {
      await new Promise(r => setTimeout(r, 200));
      fade.classList.remove('active');
    }
    warping = false;
  }

  modal.querySelector('[data-close]').onclick = close;
  modal.querySelector('[data-dial-cancel]').onclick = close;
  modal.querySelector('[data-dial-connect]').onclick = connect;
  modal.querySelector('[data-skip-warp]').onchange = e => { skipAnimation = e.target.checked; };
  for (const btn of modal.querySelectorAll('[data-key]')) {
    btn.onclick = () => pressDigit(btn.dataset.key);
  }
  for (const btn of modal.querySelectorAll('[data-preset]')) {
    btn.onclick = () => {
      dialed = btn.dataset.preset;
      onAudioCue?.('dtmf');
      refreshUI();
    };
  }

  window.addEventListener('keydown', event => {
    if (modal.hidden) return;
    if (/^\d$/.test(event.key)) { event.preventDefault(); pressDigit(event.key); }
    else if (event.key === 'Backspace') { event.preventDefault(); pressDigit('←'); }
    else if (event.key === 'Enter') { event.preventDefault(); connect(); }
    else if (event.key === 'Escape') { event.preventDefault(); close(); }
  });

  function update() {
    if (game.world && game.world !== currentWorld) {
      placeInWorld(game.world);
    }
    if (!game.world || warping) return;
    const isNight = game.world.look === 'night' || game.world.look === 'sunset';
    lamp.intensity = isNight ? 1.8 : 0.2;
    signMat.emissiveIntensity = isNight ? 1.1 : 0.35;
  }

  function moveBoothTo(lat, lon) {
    coordsSpec = { lat, lon };
    if (game.world) placeInWorld(game.world);
  }

  function getInteractables() {
    if (!game.world || !modal.hidden) return [];
    return [{
      id: 'time-machine-payphone',
      type: 'payphone',
      name: '수화기 들기',
      x: worldPos.x,
      y: worldPos.y,
      z: worldPos.z,
      detail: '공중전화 타임머신을 엽니다.',
      onInteract() { open(); }
    }];
  }

  return {
    update,
    open,
    close,
    moveBoothTo,
    getCoords: () => ({ ...coordsSpec }),
    getWorldPosition: () => ({ ...worldPos }),
    getSupportedYears: () => [...supportedYears],
    getInteractables
  };
}
