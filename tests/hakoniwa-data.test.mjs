import test from 'node:test';
import assert from 'node:assert/strict';
import route from '../data/nowon/junggye/route.json' with {type:'json'};
import map from '../data/nowon/junggye/raw/overpass.json' with {type:'json'};
import land from '../data/nowon/junggye/raw/land-use.json' with {type:'json'};
import original from '../public/hakoniwa/presets/japan-city.json' with {type:'json'};
import korean from '../public/hakoniwa/presets/korean-city.json' with {type:'json'};
import {createJunggyeRaw} from '../hakoniwa/junggye-data.js';
import {buildScene,sceneSummary} from '../hakoniwa/src/spec.js';
import {mergePreset} from '../hakoniwa/src/merge.js';
import {placeOf} from '../hakoniwa/src/landmarks.js';
import {pointInPolygon} from '../hakoniwa/src/geo.js';
import {academyFacadeAt,regionalSignWords} from '../hakoniwa/korean-signs.js';
import {createLocalCoordinates,safeTeleport} from '../hakoniwa/geo-engine.js';
import {C} from '../hakoniwa/src/surface.js';
import {parseRegionPreset,REGION_FORMAT} from '../hakoniwa/region-presets.js';
import {buildingAtHit} from '../hakoniwa/building-inspector.js';
import {findJunctions} from '../hakoniwa/src/junctions.js';

test('building selection resolves wall hits and rejects ground and unrelated points',()=>{
  const building={osmId:17,height:9,rings:[[[0,0],[5,0],[5,5],[0,5]]]};
  assert.equal(buildingAtHit([building],{x:-.2,y:3,z:2},0)?.osmId,17);
  assert.equal(buildingAtHit([building],{x:2,y:.1,z:2},0),null);
  assert.equal(buildingAtHit([building],{x:20,y:5,z:20},0),null);
});

test('region files round-trip and reject unsupported dimensions or centers',()=>{
  const value={format:REGION_FORMAT,name:'은행사거리',center:{lat:37.6506547,lon:127.0767397},size:500,theme:'korean-city'};
  assert.deepEqual(parseRegionPreset(JSON.parse(JSON.stringify(value))),value);
  assert.throws(()=>parseRegionPreset({...value,size:2000}));
  assert.throws(()=>parseRegionPreset({...value,center:{lat:100,lon:0}}));
});

test('local coordinates round-trip with original Hakoniwa axes and reject invalid inputs',()=>{
  const scene={center:[37.65,127.078]};
  const coords=createLocalCoordinates(scene);
  const {lat,lon}=route.start;
  const point=coords.toWorld(lat,lon);
  assert.deepEqual([point.x,point.z],placeOf(scene,lat,lon));
  assert.ok(point.x>0 && point.z>0);
  assert.ok(Math.abs(coords.toWgs84(point.x,point.z).lat-lat)<1e-10);
  assert.ok(Math.abs(coords.toWgs84(point.x,point.z).lon-lon)<1e-10);
  assert.equal(coords.toWorld(91,lon),null);
});

test('teleport rejects locations outside the town and uses a safe nearby spot for buildings',()=>{
  const scene={center:[37.65,127.078],size:500};
  const moves=[];
  const game={world:{scene,surface:{
    classAt:x=>x===0?C.BUILDING:C.STREET,
    canWalk:()=>true,groundAt:()=>0,nearestFree:()=>[4,0]
  }},goTo:(...point)=>{moves.push(point);return true;}};
  assert.equal(safeTeleport(game,37.66,127.078).reason,'out-of-bounds');
  assert.deepEqual(moves,[]);
  assert.equal(safeTeleport(game,37.65,127.078).offset,4);
  assert.deepEqual(moves,[[4,0]]);
});

test('only marked commercial buildings near the junction use academy vocabulary',()=>{
  const scene={center:[route.destination.lat,route.destination.lon]};
  const signs=korean.signs;
  const commercial={osmUse:'commercial',levels:3,seed:4};
  assert.equal(regionalSignWords(scene,signs,commercial,0,0,'upper'),signs.academyDistrict.academy);
  assert.equal(regionalSignWords(scene,signs,commercial,0,0,'street'),signs.academyDistrict.street);
  assert.equal(regionalSignWords(scene,signs,commercial,150,0,'upper'),signs.texts);
  assert.equal(regionalSignWords(scene,signs,{osmUse:'apartments',levels:8},0,0,'upper'),signs.texts);
  assert.equal(regionalSignWords(scene,original.signs,commercial,0,0,'upper'),original.signs.texts);
  assert.equal(academyFacadeAt(scene,signs,commercial,0,0),signs.academyDistrict.facades[1]);
  assert.equal(academyFacadeAt(scene,signs,commercial,150,0),null);
  assert.equal(academyFacadeAt(scene,signs,{...commercial,osmUse:'apartments'},0,0),null);
});

test('Hakoniwa builds the same real map under either visual preset',()=>{
  const raw=createJunggyeRaw(route,map,land);
  const baseline=buildScene(raw,original);
  const koreanScene=buildScene(raw,mergePreset(original,korean));
  assert.ok(baseline.buildings.length>100);
  assert.ok(baseline.buildings.some(building=>building.osmId===670473540));
  assert.ok(sceneSummary(baseline).roadLength>8000);
  assert.deepEqual(koreanScene.buildings,baseline.buildings);
  assert.deepEqual(koreanScene.roads,baseline.roads);
  const junction=findJunctions(koreanScene).at(placeOf(koreanScene,route.destination.lat,route.destination.lon));
  assert.equal(junction?.arms,4);
  assert.deepEqual([...junction.through].map(index=>koreanScene.roads[index].osmId).sort((a,b)=>a-b),[668807296,1067908512]);
  assert.ok(koreanScene.pois.some(poi=>poi.osmId===357866896&&poi.name==='은행사거리'));
  assert.equal(koreanScene.terrain.heights.length,33*33);
  assert.ok(koreanScene.terrain.maxElevation-koreanScene.terrain.minElevation>50);
  assert.deepEqual(koreanScene.terrain,baseline.terrain);
  assert.equal(koreanScene.horizon.tan.length,360/koreanScene.horizon.step);
  assert.ok(koreanScene.horizon.tan.every(value=>Number.isFinite(value) && value>=0));
  assert.ok(Math.max(...koreanScene.horizon.tan)>.08);
  assert.deepEqual(koreanScene.horizon,baseline.horizon);
  for(const {lat,lon} of [route.start,route.destination]) {
    assert.ok(placeOf(raw,lat,lon).every(value=>Math.abs(value)<raw.size/2));
  }
});

test('the apartment address plaque identifies the mapped Jinro Daelim footprint',()=>{
  const [[id,plaque]]=Object.entries(korean.signs.addressPlaques);
  const footprint=map.elements.find(element=>element.type==='way' && String(element.id)===id);
  assert.equal(footprint?.tags.building,'apartments');
  assert.equal(footprint.tags.name,plaque.name);
  assert.ok(route.start.address.endsWith(plaque.address));
  assert.equal(original.signs.addressPlaques,undefined);
});

test('the Overture supplement adds sourced footprints and preserves the OSM route and buildings',()=>{
  const originalRaw=createJunggyeRaw(route,map,land,{includeSupplement:false});
  const enrichedRaw=createJunggyeRaw(route,map,land);
  assert.deepEqual(enrichedRaw.roads,originalRaw.roads);
  assert.deepEqual(enrichedRaw.buildings.slice(0,originalRaw.buildings.length),originalRaw.buildings);
  const added=enrichedRaw.buildings.slice(originalRaw.buildings.length);
  assert.ok(added.length>=100);
  assert.equal(new Set(added.map(building=>building.overtureId)).size,added.length);
  for(const [lat,lon] of route.path) {
    const [x,z]=placeOf(enrichedRaw,lat,lon);
    assert.ok(added.every(building=>!pointInPolygon(x,z,building.rings)));
  }
});
