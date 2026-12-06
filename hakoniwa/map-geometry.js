export const mapPath=(points,close=false)=>points.map(([x,z],index)=>`${index?'L':'M'}${x},${z}`).join(' ')+(close?' Z':'');

export function sceneMapPaths(scene) {
  return {
    roads:scene.roads.map(road=>mapPath(road.points)).join(' '),
    buildings:scene.buildings.flatMap(building=>building.rings.map(ring=>mapPath(ring,true))).join(' ')
  };
}
