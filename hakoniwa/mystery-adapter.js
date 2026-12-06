import * as THREE from 'three';
import { createLocalCoordinates } from './geo-engine.js';

/**
 * Runs data-driven JSON mystery test scenarios (e.g. Lost Letter) using WGS84 coordinates
 * and exposes interactive actors/clues for InteractionSystem.
 */
export function createMysteryAdapter(game, scenarioData, { onCue } = {}) {
  let active = false;
  let completed = false;
  let stepIndex = 0;
  let world = null;
  let resolvedSteps = [];
  let propGroup = null;
  let npcMesh = null;
  let letterMesh = null;
  let banner = null;

  function ensureBanner() {
    if (banner) return banner;
    banner = document.createElement('aside');
    banner.className = 'seoul-mystery-banner';
    banner.hidden = true;
    banner.innerHTML = `<strong data-m-title></strong><span data-m-step></span><small data-m-msg></small>`;
    document.body.append(banner);
    return banner;
  }

  function buildProps(currentWorld) {
    if (propGroup && propGroup.parent) propGroup.parent.remove(propGroup);
    propGroup = null;
    npcMesh = null;
    letterMesh = null;
    resolvedSteps = [];
    world = currentWorld;
    if (!world?.scene || !scenarioData?.steps?.length) return;
    const coords = createLocalCoordinates(world.scene);
    if (!coords) return;

    propGroup = new THREE.Group();
    propGroup.name = 'SeoulMysteryProps';

    resolvedSteps = scenarioData.steps.map(step => {
      const pt = coords.toWorld(step.lat, step.lon);
      const x = pt?.x ?? 0, z = pt?.z ?? 0;
      const y = world.surface.heightAt(x, z);
      return { ...step, x, y, z };
    });

    // Spawn scenario NPC ("민준") & dropped letter prop
    const npcStep = resolvedSteps.find(s => s.kind === 'interact');
    if (npcStep) {
      npcMesh = new THREE.Group();
      const topMat = new THREE.MeshStandardMaterial({ color: '#d97724', roughness: 0.8 });
      const pantsMat = new THREE.MeshStandardMaterial({ color: '#262b33', roughness: 0.9 });
      const skinMat = new THREE.MeshStandardMaterial({ color: '#f0cbb1', roughness: 0.8 });
      const hairMat = new THREE.MeshStandardMaterial({ color: '#1e1c1a', roughness: 0.9 });
      const legGeo = new THREE.BoxGeometry(0.14, 0.68, 0.16);
      const legL = new THREE.Mesh(legGeo, pantsMat);
      legL.position.set(-0.11, 0.42, 0);
      const legR = new THREE.Mesh(legGeo, pantsMat);
      legR.position.set(0.11, 0.42, 0);
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.56, 0.22), topMat);
      torso.position.y = 1.02;
      const armGeo = new THREE.BoxGeometry(0.11, 0.52, 0.12);
      const armL = new THREE.Mesh(armGeo, topMat);
      armL.position.set(-0.24, 1.02, 0);
      const armR = new THREE.Mesh(armGeo, topMat);
      armR.position.set(0.24, 1.02, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), skinMat);
      head.position.y = 1.48;
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.148, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
      hair.position.set(0, 1.54, -0.02);
      npcMesh.add(legL, legR, torso, armL, armR, head, hair);
      npcMesh.position.set(npcStep.x, npcStep.y, npcStep.z);
      propGroup.add(npcMesh);
    }

    const clueStep = resolvedSteps.find(s => s.kind === 'clue');
    if (clueStep) {
      letterMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.04, 0.22),
        new THREE.MeshStandardMaterial({ color: '#f7f1dc', emissive: '#ffe999', emissiveIntensity: 0.45 })
      );
      letterMesh.position.set(clueStep.x, clueStep.y + 0.05, clueStep.z);
      letterMesh.rotation.y = 0.4;
      propGroup.add(letterMesh);
    }

    world.city.add(propGroup);
  }

  function renderBanner(message = '') {
    const el = ensureBanner();
    el.hidden = !active;
    if (!active) return;
    el.querySelector('[data-m-title]').textContent = scenarioData.title;
    const step = resolvedSteps[stepIndex];
    el.querySelector('[data-m-step]').textContent = completed
      ? '완료됨 — 자유롭게 동네를 계속 탐험할 수 있습니다.'
      : (step?.label || '');
    if (message) el.querySelector('[data-m-msg]').textContent = message;
  }

  function start() {
    if (game.world !== world) buildProps(game.world);
    active = true;
    completed = false;
    stepIndex = 0;
    if (letterMesh) letterMesh.visible = true;
    renderBanner('첫 번째 목표 지점으로 이동하세요.');
  }

  function stop() {
    active = false;
    renderBanner();
  }

  function update() {
    if (game.world !== world) buildProps(game.world);
    if (!active || completed || !resolvedSteps.length) return;
    const step = resolvedSteps[stepIndex];
    if (!step) return;
    if (step.kind === 'proximity') {
      const p = game.player.position;
      if (Math.hypot(p.x - step.x, p.z - step.z) <= (step.radius || 18)) {
        onCue?.('clue');
        if (stepIndex === resolvedSteps.length - 1) {
          completed = true;
          renderBanner(step.message || '완료!');
        } else {
          stepIndex++;
          renderBanner(step.message || '');
        }
      }
    }
  }

  function getInteractables() {
    if (!active || completed) return [];
    const step = resolvedSteps[stepIndex];
    if (!step || (step.kind !== 'interact' && step.kind !== 'clue')) return [];
    return [{
      id: `mystery-${step.id}`,
      type: step.kind === 'clue' ? 'clue' : 'npc',
      name: step.actorName || '조사하기',
      x: step.x, y: step.y, z: step.z,
      detail: step.dialogue,
      onInteract() {
        onCue?.('clue');
        if (step.kind === 'clue' && letterMesh) letterMesh.visible = false;
        if (stepIndex < resolvedSteps.length - 1) {
          stepIndex++;
          renderBanner(step.clueItem ? `단서 획득: ${step.clueItem}` : '');
        } else {
          completed = true;
          renderBanner('테스트 이벤트 완료!');
        }
      }
    }];
  }

  function getState() {
    return {
      active,
      completed,
      stepIndex,
      currentStep: resolvedSteps[stepIndex] || null
    };
  }

  return {
    start,
    stop,
    update,
    getInteractables,
    getState
  };
}
