import * as THREE from 'three';

/**
 * Vice City-style glowing red vertical mission pillar + pulsing ground ring.
 */
export function createGoalBeacon(game) {
  const group = new THREE.Group();
  group.name = 'SeoulGoalBeacon';
  group.visible = false;

  const pillarMat = new THREE.MeshBasicMaterial({
    color: '#ff2b4a',
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ff4d6d',
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 16, 28, 1, true), pillarMat);
  pillar.position.y = 8;

  const innerCore = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 16, 20, 1, true), ringMat);
  innerCore.position.y = 8;

  const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.55, 32), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;

  group.add(pillar, innerCore, ring);

  let currentWorld = null;
  let phase = 0;

  function ensureAttached() {
    if (game.world && game.world !== currentWorld) {
      if (group.parent) group.parent.remove(group);
      currentWorld = game.world;
      currentWorld.city.add(group);
    }
  }

  return {
    setTarget(x, z) {
      ensureAttached();
      if (!game.world || !Number.isFinite(x) || !Number.isFinite(z)) return;
      const y = game.world.surface.heightAt(x, z);
      group.position.set(x, y, z);
      group.visible = true;
    },
    hide() {
      group.visible = false;
    },
    update(dt = 0.016) {
      ensureAttached();
      if (!group.visible) return;
      phase += dt * 3.2;
      const pulse = 0.88 + Math.sin(phase) * 0.12;
      ring.scale.setScalar(pulse);
      pillarMat.opacity = 0.28 + Math.sin(phase) * 0.1;
      ringMat.opacity = 0.72 + Math.sin(phase) * 0.18;
      pillar.rotation.y += dt * 0.8;
    },
    get visible() {
      return group.visible;
    },
    getTarget() {
      return group.visible ? { x: group.position.x, z: group.position.z } : null;
    }
  };
}
