import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function addJunctionVehicles(world, road, junction, base) {
  if (!road) return 0;
  const index = road.points.findIndex(([x,z])=>Math.hypot(x-junction[0],z-junction[1])<.01);
  if (index<1 || index>=road.points.length-1) return 0;
  const loader = new GLTFLoader();
  const placements = [
    {point:road.points[index-1],name:'sedan'},
    {point:road.points[index+1],name:'hatchback'}
  ];
  let count=0;
  await Promise.all(placements.map(async ({point:[x,z],name})=>{
    const dx=x-junction[0],dz=z-junction[1],length=Math.hypot(dx,dz);
    if(length<8) return;
    const forwardX=-dx/length,forwardZ=-dz/length;
    const distance=Math.min(length*.82,21), laneOffset=Math.min(road.width/4,2.2);
    const {scene:model}=await loader.loadAsync(`${base}assets/vehicles/${name}.glb`);
    const bounds=new THREE.Box3().setFromObject(model);
    model.name=`Worldhood ${name}`;
    model.position.set(
      junction[0]+dx/length*distance+forwardZ*laneOffset,
      .056-bounds.min.y,
      junction[1]+dz/length*distance-forwardX*laneOffset
    );
    model.rotation.y=Math.atan2(forwardX,forwardZ);
    model.traverse(object=>{if(object.isMesh)object.castShadow=object.receiveShadow=true;});
    world.add(model);
    count++;
  }));
  return count;
}
