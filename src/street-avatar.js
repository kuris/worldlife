import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchPackedGlb } from './packed-glb.js';

export async function loadStreetAvatar(baseUrl) {
  const loader = new GLTFLoader();
  const root = `${baseUrl}assets/people/`;
  const [character, motions] = await Promise.all([
    fetchPackedGlb(`${root}M_Casual_Hoodie.glb.gz`).then(buffer => loader.parseAsync(buffer, '')),
    fetchPackedGlb(`${root}anims.glb.gz`).then(buffer => loader.parseAsync(buffer, ''))
  ]);
  const model = new THREE.Group();
  const bounds = new THREE.Box3().setFromObject(character.scene,true);
  const height = bounds.max.y-bounds.min.y;
  if (!Number.isFinite(height) || height <= 0) throw new Error('Invalid avatar height');
  const center = bounds.getCenter(new THREE.Vector3());
  model.scale.setScalar(1.7/height);
  character.scene.position.sub(new THREE.Vector3(center.x,bounds.min.y,center.z));
  character.scene.traverse(node => {
    if (node.isMesh) {
      node.castShadow = true;
      node.frustumCulled = false;
    }
  });
  model.add(character.scene);
  const mixer = new THREE.AnimationMixer(character.scene);
  const actions = Object.fromEntries(['Idle','Walk','Run'].map(name => {
    const clip = motions.animations.find(animation => animation.name === name);
    if (!clip) throw new Error(`Missing avatar animation ${name}`);
    return [name,mixer.clipAction(clip)];
  }));
  let active = actions.Idle.play();
  return {model,update(dt,speed) {
    const next = actions[speed > 7 ? 'Run' : speed > .05 ? 'Walk' : 'Idle'];
    if (next !== active) {
      next.reset().play().crossFadeFrom(active,.18,false);
      active = next;
    }
    mixer.update(dt);
  }};
}
