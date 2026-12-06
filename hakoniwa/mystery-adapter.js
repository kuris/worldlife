import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchPackedGlb } from '../src/packed-glb.js';
import { createLocalCoordinates } from './geo-engine.js';

/**
 * Runs data-driven JSON mystery test scenarios (e.g. Lost Letter) using WGS84 coordinates
 * and exposes interactive actors/clues for InteractionSystem.
 */
export function createMysteryAdapter(game, defaultScenario, { onCue, beacon, eraEngine } = {}) {
  let scenarioData = defaultScenario;
  let active = false;
  let completed = false;
  let stepIndex = 0;
  let world = null;
  let resolvedSteps = [];
  let propGroup = null;
  let npcMesh = null;
  let npcMixer = null;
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

    // Spawn scenario NPC ("민준") using Quaternius CC0 GLB & dropped letter prop
    const npcStep = resolvedSteps.find(s => s.kind === 'interact');
    if (npcStep) {
      npcMesh = new THREE.Group();
      npcMesh.position.set(npcStep.x, npcStep.y, npcStep.z);
      propGroup.add(npcMesh);
      const loader = new GLTFLoader();
      const root = `${import.meta.env.BASE_URL}assets/people/`;
      Promise.all([
        fetchPackedGlb(`${root}M_Casual_2.glb.gz`).then(b => loader.parseAsync(b, '')),
        fetchPackedGlb(`${root}anims.glb.gz`).then(b => loader.parseAsync(b, ''))
      ]).then(([charGltf, animGltf]) => {
        if (!npcMesh || game.world !== world) return;
        const box = new THREE.Box3().setFromObject(charGltf.scene);
        const scale = 1.7 / Math.max(0.1, box.max.y - box.min.y);
        charGltf.scene.scale.setScalar(scale);
        charGltf.scene.position.y = -box.min.y * scale;
        charGltf.scene.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
        npcMesh.add(charGltf.scene);
        const idle = animGltf.animations.find(c => /idle/i.test(c.name)) || animGltf.animations[0];
        if (idle) {
          npcMixer = new THREE.AnimationMixer(charGltf.scene);
          npcMixer.clipAction(idle).play();
        }
      }).catch(() => {});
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
    if (active && !completed && step) beacon?.setTarget(step.x, step.z);
    else if (active && completed) beacon?.hide();
    if (letterMesh) letterMesh.visible = active && !completed && step?.kind === 'clue' && (!step.era || step.era === eraEngine?.getEraId?.());
    if (message) el.querySelector('[data-m-msg]').textContent = message;
  }

  function start(customScenario = null) {
    if (customScenario) {
      scenarioData = customScenario;
      buildProps(game.world);
    } else if (game.world !== world) {
      buildProps(game.world);
    }
    active = true;
    completed = false;
    stepIndex = 0;
    renderBanner('첫 번째 목표 지점으로 이동하세요.');
  }

  function stop() {
    active = false;
    beacon?.hide();
    renderBanner();
  }

  function update(dt = 0.016) {
    if (game.world !== world) buildProps(game.world);
    npcMixer?.update(dt);
    if (!active || completed || !resolvedSteps.length) return;
    const step = resolvedSteps[stepIndex];
    if (!step) return;
    if (letterMesh) {
      letterMesh.visible = step.kind === 'clue' && (!step.era || step.era === eraEngine?.getEraId?.());
    }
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
    } else if (step.kind === 'era') {
      if (eraEngine?.getEraId?.() === step.targetEra) {
        onCue?.('clue');
        stepIndex++;
        renderBanner(step.message || '');
      }
    }
  }

  function getInteractables() {
    if (!active || completed) return [];
    const step = resolvedSteps[stepIndex];
    if (!step || (step.kind !== 'interact' && step.kind !== 'clue')) return [];
    if (step.era && eraEngine?.getEraId?.() !== step.era) return [];
    return [{
      id: `mystery-${step.id}`,
      type: step.kind === 'clue' ? 'clue' : 'npc',
      name: step.actorName || '조사하기',
      x: step.x, y: step.y, z: step.z,
      detail: step.dialogue,
      voice: step.voice || null,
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
