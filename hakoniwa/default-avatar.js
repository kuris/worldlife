import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchPackedGlb } from '../src/packed-glb.js';

export async function loadDefaultAvatar(game) {
  const root = `${import.meta.env.BASE_URL}assets/people/`;
  const [model, motions] = await Promise.all([
    fetchPackedGlb(`${root}M_Casual_Hoodie.glb.gz`),
    fetchPackedGlb(`${root}anims.glb.gz`)
      .then(buffer => new GLTFLoader().parseAsync(buffer, ''))
  ]);
  return game.loadAvatar(model, {
    animations: motions.animations,
    credit: 'Quaternius · CC0 1.0'
  });
}
