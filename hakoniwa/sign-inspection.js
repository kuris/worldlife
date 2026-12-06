import { Raycaster } from 'three';

export function visibleSignView(world,candidates) {
  const raycaster=new Raycaster();
  world.city.updateMatrixWorld(true);
  for(const candidate of candidates) {
    const direction=candidate.target.clone().sub(candidate.eye);
    raycaster.far=direction.length()+.15;
    raycaster.set(candidate.eye,direction.normalize());
    const hits=raycaster.intersectObject(world.city,true).filter(hit=>hit.object.visible);
    if(hits[0]?.object===candidate.mesh) return candidate;
  }
  return null;
}
