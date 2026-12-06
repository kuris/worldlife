import { placeOf } from './src/landmarks.js';
import { C } from './src/surface.js';

export function createLocalCoordinates(scene) {
  const center=scene?.center;
  const lat=Array.isArray(center)?center[0]:center?.lat;
  const lon=Array.isArray(center)?center[1]:center?.lon??center?.lng;
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>=90) return null;
  const [xPerDegree,zPerDegree]=placeOf(scene,lat+1,lon+1);
  return {
    toWorld(latitude,longitude) {
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180) return null;
      const [x,z]=placeOf(scene,latitude,longitude);
      return {x,z};
    },
    toWgs84(x,z) {
      return {lat:lat+z/zPerDegree,lon:lon+x/xPerDegree};
    }
  };
}

export function safeTeleport(game,latitude,longitude,policy='free') {
  const world=game.world;
  const coordinates=createLocalCoordinates(world?.scene);
  if(!coordinates) return {ok:false,reason:'no-world'};
  const target=coordinates.toWorld(latitude,longitude);
  if(!target) return {ok:false,reason:'invalid'};
  const {x,z}=target;
  const {surface}=world;
  const edge=world.scene.size/2-1;
  if(Math.abs(x)>edge||Math.abs(z)>edge) return {ok:false,reason:'out-of-bounds'};
  const valid=(x,z)=>surface.classAt(x,z)!==C.BUILDING && surface.canWalk(x,z,surface.groundAt(x,z,null),policy);
  const point=valid(x,z)?[x,z]:surface.nearestFree(x,z,policy,22);
  if(!point||!valid(...point)) return {ok:false,reason:'blocked'};
  if(!game.goTo(...point)) return {ok:false,reason:'blocked'};
  return {ok:true,offset:Math.hypot(point[0]-x,point[1]-z),...coordinates.toWgs84(...point)};
}
