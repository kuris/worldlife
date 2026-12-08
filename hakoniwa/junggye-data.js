import { placeOf } from './src/landmarks.js';
import { clipLineRect,clipPolygonRect } from './src/geo.js';
import { junggyeBounds } from './junggye-bounds.js';
import { parseOsmTags } from './src/fetch.js';
import terrain from '../data/nowon/junggye/terrain.json' with {type:'json'};
import roadFeatures from '../data/nowon/junggye/raw/road-features.json' with {type:'json'};
import supplement from '../data/nowon/junggye/buildings-supplement.json' with {type:'json'};

const ROAD_CLASSES = {
  motorway:'motorway',trunk:'trunk',primary:'primary',secondary:'secondary',tertiary:'tertiary',
  residential:'minor',unclassified:'minor',living_street:'minor',service:'service',track:'track',
  footway:'path',pedestrian:'path',cycleway:'path',path:'path',steps:'path'
};
export function createJunggyeRaw(route, map, land, {includeSupplement=true}={}) {
  const boundsSpec=junggyeBounds(route);
  const {center,size}=boundsSpec;
  const sameExtent=terrain.size===size && center.every((value,index)=>value===terrain.center[index]);
  const raw={
    format:'hakoniwa-raw-v1',name:'SEOUL LIFE · 중계동',...boundsSpec,
    credits:[{text:'© OpenStreetMap contributors · ODbL',link:'https://www.openstreetmap.org/copyright'}],
    buildings:[],roads:[],rails:[],water:[],waterways:[],areas:[],pois:[],trees:[]
  };
  if(sameExtent) {
    raw.terrain=terrain;
    raw.horizon=terrain.horizon;
    raw.credits.push({text:terrain.source,link:terrain.link});
  }
  const half=size/2,bounds=[-half,-half,half,half];
  const contains=(x,z)=>Math.abs(x)<half && Math.abs(z)<half;
  raw.osm=parseOsmTags({elements:[...map.elements,...roadFeatures.elements]},...center);
  raw.osm.nodes=raw.osm.nodes.filter(node=>contains(node.x,node.z));
  for(const element of roadFeatures.elements) {
    if(element.type!=='node' || element.tags?.highway!=='bus_stop') continue;
    const [x,z]=placeOf(raw,element.lat,element.lon);
    if(contains(x,z)) raw.pois.push({
      x,z,class:'bus',osmId:element.id,name:element.tags['name:ko']||element.tags.name,
      shelter:element.tags.shelter==='yes'
    });
  }
  const roadNodes=new Map();
  for(const way of [...map.elements,...land.elements]) {
    const {tags,geometry,nodes}=way;
    if(way.type!=='way'||!tags||!geometry?.length) continue;
    const points=geometry.map(({lat,lon})=>placeOf(raw,lat,lon));
    const roadClass=ROAD_CLASSES[tags.highway];
    if(roadClass && tags.area!=='yes') {
      const brunnel=tags.bridge && tags.bridge!=='no'?'bridge':tags.tunnel && tags.tunnel!=='no'?'tunnel':'';
      const oneway=tags.oneway==='yes'||tags.oneway==='-1';
      if(tags.oneway==='-1') points.reverse();
      for(const part of clipLineRect(points,...bounds)) raw.roads.push({
        points:part,class:roadClass,subclass:tags.highway,layer:Number(tags.layer)||0,osmId:way.id,
        name:tags['name:ko']||tags.name||'',brunnel,oneway,service:tags.service||'',surface:tags.surface||''
      });
      if(nodes && !brunnel && !Number(tags.layer) && !['path','track'].includes(roadClass)) {
        for(const [i,id] of nodes.entries()) {
          const {lat,lon}=geometry[i];
          const [x,z]=placeOf(raw,lat,lon);
          if(!contains(x,z)) continue;
          if(!roadNodes.has(id)) roadNodes.set(id,{x,z,ways:new Set()});
          roadNodes.get(id).ways.add(way.id);
        }
      }
      continue;
    }
    if(!nodes || nodes[0]!==nodes.at(-1) || points.length<4) continue;
    const rings=clipPolygonRect([points],...bounds);
    if(!rings) continue;
    if(tags.building && tags.building!=='no') {
      const height=Number.parseFloat(tags.height)||Number.parseFloat(tags['building:levels'])*3;
      raw.buildings.push({
        rings,height:height>0?height:null,minHeight:Number.parseFloat(tags.min_height)||0,
        osmUse:tags.building,osmId:way.id,osmLevels:Number.parseInt(tags['building:levels'],10)||null
      });
    } else if(tags.leisure||tags.landuse||tags.natural) {
      raw.areas.push({rings,class:tags.leisure||tags.landuse||tags.natural,layer:'landuse'});
    }
  }
  raw.mappedJunctions=[...roadNodes.values()]
    .filter(node=>node.ways.size>=2)
    .map(({x,z,ways})=>({x,z,ways:[...ways]}));
  if(sameExtent && includeSupplement) {
    for(const item of supplement.buildings) {
      raw.buildings.push({
        rings:item.rings.map(ring=>ring.map(([lon,lat])=>placeOf(raw,lat,lon))),
        height:item.height>0?item.height:item.num_floors>0?item.num_floors*3:null,
        overtureId:item.id, overtureUse:item.class, overtureLevels:item.num_floors
      });
    }
    raw.credits.push(
      {text:'Overture Maps · ODbL',link:'https://docs.overturemaps.org/guides/buildings/'},
      {text:'East Asian Buildings · Shi et al. · CC BY 4.0',link:'https://zenodo.org/records/8174931'}
    );
  }
  return raw;
}
