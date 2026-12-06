import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { createSky } from './vendor/worldhood/sky.js';
import { apartmentMesh, addMappedBuildings } from './urban-buildings.js';
import osm from '../data/nowon/junggye/raw/overpass.json';
import { mappedRoads, crossingSegments, nearRoadSurface, splitAtDriveways } from './osm-roads.js';
import { addMappedLandUse } from './land-use.js';
import { addJunctionVehicles } from './street-vehicles.js';
import { createFollowRig } from './vendor/hakoniwa/follow-rig.mjs';
import { PROTOS, buildPrototype } from './vendor/seoultrain/vegetation/treegen.js';
import { createFoliageAtlas } from './vendor/seoultrain/vegetation/textures.js';
import { loadStreetAvatar } from './street-avatar.js';
import route from '../data/nowon/junggye/route.json';
import { checkRouteClearance } from './route-clearance.js';
import './style.css';

const app = document.querySelector('#app');
const autoStart = new URLSearchParams(location.search).get('autostart') === '1';
const qualityParam = new URLSearchParams(location.search).get('quality');
const quality = qualityParam || 'high';
const lowQuality = quality === 'low';
const highQuality = quality === 'high';
const world = new THREE.Group();
const scene = new THREE.Scene();
scene.background = new THREE.Color('#89aebf');
scene.fog = new THREE.Fog('#b8c4cf', 90, 360);
scene.add(world);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 600);
async function createRenderer(){
  if(!lowQuality && navigator.gpu){
    try{
      const gpuRenderer=new WebGPURenderer({antialias:false,powerPreference:'high-performance'});
      await gpuRenderer.init();
      gpuRenderer.isWebGPU=gpuRenderer.backend?.isWebGPUBackend === true;
      if (gpuRenderer.isWebGPU) return gpuRenderer;
      gpuRenderer.dispose();
    }catch(error){ console.warn('WebGPU unavailable; falling back to WebGL2',error); }
  }
  const webglRenderer=new THREE.WebGLRenderer({ antialias: !lowQuality, powerPreference: 'high-performance' });
  webglRenderer.isWebGPU=false;
  return webglRenderer;
}
const renderer = await createRenderer();
renderer.setPixelRatio(Math.min(devicePixelRatio, lowQuality ? 1 : highQuality ? 1.6 : 1.3)); renderer.shadowMap.enabled = !lowQuality; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
app.append(renderer.domElement);
const daylightSky = renderer.isWebGPU ? null : createSky({scene,camera});
const gpuSky = renderer.isWebGPU ? new SkyMesh() : null;
if (gpuSky) {
  gpuSky.scale.setScalar(450);
  gpuSky.frustumCulled = false;
  gpuSky.sunPosition.value.set(40,80,30);
  scene.add(gpuSky);
}
daylightSky?.setSun(new THREE.Vector3(40,80,30));
let audioContext;
function startAmbience(){
  if(audioContext) return;
  audioContext=new AudioContext();
  const master=audioContext.createGain(); master.gain.value=.035; master.connect(audioContext.destination);
  const noise=audioContext.createBuffer(1,audioContext.sampleRate*2,audioContext.sampleRate), data=noise.getChannelData(0);
  for(let i=0;i<data.length;i++) data[i]=(Math.random()*2-1)*.32;
  const source=audioContext.createBufferSource(); source.buffer=noise; source.loop=true;
  const filter=audioContext.createBiquadFilter(); filter.type='lowpass'; filter.frequency.value=850; source.connect(filter).connect(master); source.start();
  const hum=audioContext.createOscillator(), humGain=audioContext.createGain(); hum.type='sine'; hum.frequency.value=92; humGain.gain.value=.12; hum.connect(humGain).connect(master); hum.start();
}

const hemi = new THREE.HemisphereLight('#dceaff', '#52625e', 1.9); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff0cc', 3.2); sun.castShadow = !lowQuality; sun.shadow.mapSize.set(lowQuality ? 512 : highQuality ? 1536 : 1024, lowQuality ? 512 : highQuality ? 1536 : 1024); sun.shadow.camera.left=-100; sun.shadow.camera.right=100; sun.shadow.camera.top=100; sun.shadow.camera.bottom=-100; scene.add(sun);
const moon = new THREE.DirectionalLight('#9bbbe0', 0); moon.position.set(-30,60,20); scene.add(moon);
scene.add(sun.target);
const sunOffset = new THREE.Vector3(40,80,30);
const streetLamps=[], streetPoints=[], nightMaterials=[];
const mats = {};
const mat = (name, color, rough=0.8) => mats[name] ||= new THREE.MeshStandardMaterial({color, roughness:rough, metalness:0.02});
const surfaceMats = {};
function surface(kind){
  if(surfaceMats[kind]) return surfaceMats[kind];
  const S=512,c=document.createElement('canvas');c.width=c.height=S;const ctx=c.getContext('2d');
  ctx.fillStyle=kind==='asphalt'?'#454b52':kind==='sidewalk'?'#bdbab0':'#aab8a8';ctx.fillRect(0,0,S,S);
  if(kind==='asphalt'){
    for(let i=0;i<380;i++){ctx.fillStyle=i%3?'rgba(255,255,255,.035)':'rgba(0,0,0,.08)';ctx.fillRect((i*73)%S,(i*151)%S,2+(i%4),1+(i%2));}
  } else if(kind==='sidewalk'){
    ctx.strokeStyle='rgba(70,72,72,.18)';ctx.lineWidth=3;for(let x=0;x<=S;x+=48){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,S);ctx.stroke();}for(let y=0;y<=S;y+=32){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(S,y);ctx.stroke();}
    for(let i=0;i<80;i++){ctx.fillStyle=i%2?'rgba(255,255,255,.08)':'rgba(0,0,0,.05)';ctx.fillRect((i*61)%S,(i*113)%S,18,5);}
  } else {for(let i=0;i<160;i++){ctx.fillStyle=i%2?'rgba(255,255,255,.06)':'rgba(52,72,57,.07)';ctx.beginPath();ctx.arc((i*41)%S,(i*97)%S,3+i%4,0,Math.PI*2);ctx.fill();}}
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(kind==='sidewalk'?5:kind==='asphalt'?8:12,kind==='sidewalk'?5:kind==='asphalt'?8:12);tex.anisotropy=8;
  surfaceMats[kind]=new THREE.MeshStandardMaterial({map:tex,color:'#ffffff',roughness:kind==='asphalt'?.9:.82,side:THREE.DoubleSide});return surfaceMats[kind];
}
const facadeMats = {};
function facadeMat(kind, base){
  const key=`${kind}-${base}`; if(facadeMats[key]) return facadeMats[key];
  // HakoniwaCity reference: draw a high-resolution one-bay/one-floor tile
  // in Canvas2D, then repeat it over the box instead of stretching one
  // picture over an entire building. This keeps windows and sign bands crisp
  // while remaining a single lightweight material per facade family.
  const K=2, S=256, c=document.createElement('canvas'); c.width=S*K; c.height=S*K; const x=c.getContext('2d'); x.scale(K,K);
  const wallGrad=x.createLinearGradient(0,0,0,S); wallGrad.addColorStop(0,base); wallGrad.addColorStop(1,kind==='apartment'?'#a9aca8':'#6f7877'); x.fillStyle=wallGrad; x.fillRect(0,0,S,S);
  for(let i=0;i<46;i++){const px=(i*71)%S, py=(i*43)%S; x.fillStyle=i%2?'rgba(255,255,255,.035)':'rgba(0,0,0,.04)'; x.fillRect(px,py,1+(i%3),1+(i%2));}
  if(kind==='academy' || kind==='shop'){
    x.fillStyle='#202b30'; for(let y=10;y<S;y+=66){x.fillRect(0,y, S,42);x.fillStyle='#8e5f4a';x.fillRect(0,y+43,S,5);x.fillStyle='#202b30';}
    x.fillStyle='rgba(230,218,195,.55)';
    for(let y=52;y<S;y+=66) x.fillRect(0,y,S,3);
    x.fillStyle='rgba(22,32,36,.8)'; for(let xx=18;xx<S;xx+=52){x.fillRect(xx,0,3,S);}
  } else {
    x.fillStyle='#eef0e9'; for(let y=22;y<S;y+=58){for(let xx=18;xx<S;xx+=48){x.fillStyle='#334b55';x.fillRect(xx,y,28,28);x.fillStyle='#d8d9d0';x.fillRect(xx+28,y,7,28);x.fillStyle='rgba(255,255,255,.18)';x.fillRect(xx+2,y+2,22,3);}}
    x.fillStyle='#b8bbb5';x.fillRect(0,0,S,12);x.fillRect(0,S-12,S,12);
  }
  const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace; tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.repeat.set(kind==='apartment'?2.5:1.8,kind==='apartment'?2.2:1.6); tex.anisotropy=8;
  facadeMats[key]=new THREE.MeshStandardMaterial({map:tex,color:'#ffffff',roughness:kind==='shop'?.58:.72}); return facadeMats[key];
}
const box = (w,h,d,m,x,y,z, parent=world) => { const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m); o.position.set(x,y+h/2,z); o.castShadow=true; o.receiveShadow=true; parent.add(o); return o; };
const origin = {lat:37.6508, lon:127.078}; const scale=95000;
const xy = (lat,lon) => [(lon-origin.lon)*scale*Math.cos(origin.lat*Math.PI/180), (lat-origin.lat)*scale];
const routePoints = route.path.map(([lat,lon])=>xy(lat,lon));

function roadStrip(points, width, material, y=0.05) {
  const g=new THREE.BufferGeometry(); const verts=[],uv=[]; let distance=0;
  points.forEach((p,i)=>{ const a=points[Math.max(0,i-1)], b=points[Math.min(points.length-1,i+1)]; const dx=b[0]-a[0], dz=b[1]-a[1], l=Math.hypot(dx,dz)||1; if(i) distance+=Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]); const nx=-dz/l*width/2, nz=dx/l*width/2; verts.push(p[0]+nx,y,p[1]+nz,p[0]-nx,y,p[1]-nz); const u=distance/10; uv.push(u,0,u,1); });
  const idx=[]; for(let i=0;i<points.length-1;i++) idx.push(i*2,i*2+2,i*2+1,i*2+1,i*2+2,i*2+3); g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); g.setIndex(idx); g.computeVertexNormals(); const mesh=new THREE.Mesh(g,material); mesh.receiveShadow=true; world.add(mesh); return mesh;
}
function offsetRoad(points, offset){
  return points.map((p,i)=>{const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;return [p[0]-dz/l*offset,p[1]+dx/l*offset];});
}
function line(points, color, width=0.18, y=.12) { const g=new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(p[0],y,p[1]))); const l=new THREE.Line(g,new THREE.LineBasicMaterial({color,linewidth:width})); world.add(l); }

const ground=box(2100,.4,2100,surface('ground'),0,-.4,0); ground.castShadow=false;
const landLayers = import.meta.glob('../data/nowon/junggye/raw/land-use.json',{eager:true,import:'default'});
const mappedLandUse=addMappedLandUse(world,Object.values(landLayers)[0]?.elements??[],xy);
const roadPaint = mat('roadPaint','#d8b657');
const shoulderPaint = mat('shoulderPaint','#e4dfd1');
const kerbMaterial = mat('kerb','#a6a199');
const osmRoadNetwork = mappedRoads(osm.elements,xy);
const roadCrossings = crossingSegments(osmRoadNetwork);
function roadsideStrip(points,offset,width,material,height) {
  const centerline = offsetRoad(points,offset);
  for (const run of splitAtDriveways(centerline,roadCrossings,width/2)) {
    roadStrip(run,width,material,height);
  }
}
for (const road of osmRoadNetwork) {
  const pavement = road.footpath ? surface('sidewalk') : surface('asphalt');
  roadStrip(road.points,road.width,pavement,road.footpath?.038:.044);
}
for (const road of route.roads) {
  const points = road.points.map(([lat,lon]) => xy(lat,lon));
  const width = road.kind==='arterial'?12:road.kind==='footpath'?3.4:7;
  roadStrip(points,width,surface('asphalt'));
  if (road.kind==='footpath') {
    roadStrip(points,2.2,surface('sidewalk'),.09);
    continue;
  }
  for (const side of [-1,1]) {
    roadsideStrip(points,side*(width/2+1.25),2.4,surface('sidewalk'),.09);
    roadsideStrip(points,side*(width/2+.08),.17,kerbMaterial,.105);
  }
  if (road.kind==='arterial') {
    roadsideStrip(points,.14,.12,roadPaint,.075);
    roadsideStrip(points,-.14,.12,roadPaint,.075);
    roadsideStrip(points,width/2-.38,.13,shoulderPaint,.074);
    roadsideStrip(points,-width/2+.38,.13,shoulderPaint,.074);
  }
}
// The verified start coordinate is an apartment entrance at the end of the
// mapped way. Extend only the visible approach by 24 m so the first camera
// frame contains the entrance-side pavement and carriageway, not an empty map
// boundary; this does not invent a new named road or change the route data.
{const p0=routePoints[0],p1=routePoints[1],dx=p1[0]-p0[0],dz=p1[1]-p0[1],l=Math.hypot(dx,dz)||1,approach=[[p0[0]-dx/l*24,p0[1]-dz/l*24],p0];roadStrip(approach,7,surface('asphalt'));roadsideStrip(approach,4.75,2.4,surface('sidewalk'),.09);roadsideStrip(approach,-4.75,2.4,surface('sidewalk'),.09);}
function crosswalk([x,z]) {
  for(let i=-4;i<=4;i++) {
    const stripeX=x+i*1.28;
    roadStrip([[stripeX,z-1.65],[stripeX,z+1.65]],.79,shoulderPaint,.08);
  }
}
const crossing=xy(route.destination.lat,route.destination.lon);
crosswalk([crossing[0],crossing[1]-8]);

let windowAtlasMaterials;
function windowAtlas(){
  if(windowAtlasMaterials) return windowAtlasMaterials;
  const W=1024,H=512,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');
  const rooms=[['#23323b','#e4b86b'],['#5a6470','#d8d5c7'],['#283a35','#f4d98e'],['#473b42','#c2d7db'],['#1e2930','#f6c978'],['#6d6357','#d4dce0'],['#31453f','#f1dfa0'],['#34313d','#d7c2a2']];
  rooms.forEach((room,i)=>{const col=i%4,row=Math.floor(i/4),ox=col*256,oy=row*256;x.fillStyle=room[0];x.fillRect(ox,oy,256,256);x.fillStyle='rgba(255,255,255,.08)';x.fillRect(ox,oy,256,22);x.fillStyle='rgba(0,0,0,.22)';x.fillRect(ox,oy+218,256,38);
    if(i%3===0){x.fillStyle='#d7c7b0';x.fillRect(ox+26,oy+30,48,188);x.fillRect(ox+182,oy+30,48,188);for(let q=0;q<7;q++){x.fillStyle='rgba(0,0,0,.16)';x.fillRect(ox+35+q*5,oy+35,2,178);x.fillRect(ox+191+q*5,oy+35,2,178);}}
    else if(i%3===1){x.fillStyle='#765d47';x.fillRect(ox+36,oy+156,184,62);x.fillStyle='#9a8367';x.fillRect(ox+36,oy+150,184,8);x.fillStyle=room[1];x.beginPath();x.arc(ox+128,oy+92,32,0,Math.PI*2);x.fill();x.fillStyle='#5c493a';x.fillRect(ox+124,oy+108,8,48);}
    else{x.fillStyle='#c8d1c7';x.fillRect(ox+30,oy+34,196,132);x.fillStyle='#7c9568';x.fillRect(ox+34,oy+164,188,8);for(let q=0;q<7;q++){x.strokeStyle=q%2?'#5a824d':'#94af63';x.lineWidth=7;x.beginPath();x.moveTo(ox+128,oy+164);x.quadraticCurveTo(ox+70+q*18,oy+90,ox+38+q*27,oy+60+q*5);x.stroke();}}
    x.fillStyle=room[1];x.beginPath();x.arc(ox+208,oy+44,13,0,Math.PI*2);x.fill();x.fillStyle='rgba(255,236,160,.18)';x.fillRect(ox,oy,256,256);
  });
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;windowAtlasMaterials=[];
  for(let i=0;i<8;i++){const m=new THREE.MeshBasicMaterial({map:t.clone(),side:THREE.DoubleSide});m.map.repeat.set(.25,.5);m.map.offset.set((i%4)*.25,1-(Math.floor(i/4)+1)*.5);m.map.needsUpdate=true;windowAtlasMaterials.push(m);}return windowAtlasMaterials;
}
function windows(w,d,h,levels,px,pz,parent){ const panels=windowAtlas(); for(let row=0,y=3;y<h-1;y+=h/levels,row++){ for(let col=0,x=-w/2+2;x<w/2-1;x+=4,col++){ const pane=new THREE.Mesh(new THREE.PlaneGeometry(1.65,.95),panels[(row+col)%panels.length]);pane.position.set(px+x,y+.5,pz-d/2-.11);pane.castShadow=false;pane.receiveShadow=false;parent.add(pane); } } }
const glassMaterial=new THREE.MeshStandardMaterial({color:'#244957',roughness:.2,metalness:.25,transparent:true,opacity:.84});
const frameMaterial=mat('facadeFrame','#d7d0c5',.55);
function apartment(b){
  const [x,z] = xy(b.lat,b.lon);
  const model = apartmentMesh(b);
  model.position.set(x,.02,z);
  model.castShadow = model.receiveShadow = true;
  world.add(model);
}
function academy(b){ const p=xy(b.lat,b.lon); const o=new THREE.Group(); world.add(o); box(b.w,b.h,b.d,facadeMat('academy',b.accent),p[0],.1,p[1],o); for(let y=4;y<b.h-1;y+=4.2){ box(b.w-.8,1.7,.08,glassMaterial,p[0],y,p[1]-b.d/2-.05,o); box(b.w-.8,.08,.12,frameMaterial,p[0],y-1.1,p[1]-b.d/2-.12,o); for(let x=-b.w/2+3;x<b.w/2-1;x+=4.5) box(.07,1.7,.12,frameMaterial,p[0]+x,y,p[1]-b.d/2-.14,o); } const sign=box(b.w-.8,2.4,.25,mat('sign','#f5efe2'),p[0],b.h*.42,p[1]-b.d/2-.2,o); sign.userData.label=b.name; box(b.w+.5,.35,b.d+.5,mat('roof','#3e464a'),p[0],b.h+.1,p[1],o); return o; }
function shop(b){ const p=xy(b.lat,b.lon); const o=new THREE.Group(); world.add(o); box(b.w,b.h,b.d,facadeMat('shop',b.accent),p[0],.1,p[1],o); const bays=Math.max(2,Math.floor(b.w/5)); for(let i=0;i<bays;i++){const x=p[0]-b.w/2+(i+.5)*b.w/bays;box(b.w/bays-0.25,2.7,.12,glassMaterial,x,1.9,p[1]-b.d/2-.14,o);box(.1,2.9,.18,frameMaterial,p[0]-b.w/2+i*b.w/bays,1.8,p[1]-b.d/2-.22,o);} box(.7,2.8,.18,frameMaterial,p[0],1.8,p[1]-b.d/2-.23,o); box(b.w-.8,.18,.35,mat('awning','#e9e1d2'),p[0],4.9,p[1]-b.d/2-.3,o); box(b.w+.5,.35,b.d+.5,mat('roof','#3e464a'),p[0],b.h+.1,p[1],o); return o; }
route.buildings.forEach(b=>b.kind==='apartment'?apartment(b):b.kind==='shop'?shop(b):academy(b));

const mappedBuildingCount = addMappedBuildings({world,elements:osm.elements,project:xy,landmarks:route.buildings,nightMaterials,goal:crossing});

const foliageAtlas = createFoliageAtlas();
// Seoultrain packs luminance in red. Standard materials use neutral RGB
// luminance and preserve the authored alpha coverage at every mip level.
for (const {data} of [foliageAtlas.image, ...foliageAtlas.mipmaps]) {
  for (let i=0;i<data.length;i+=4) data[i+1]=data[i+2]=data[i];
}
const oak = buildPrototype(PROTOS.find(proto => proto.name === 'oak'));
const treeBark = new THREE.MeshStandardMaterial({color:'#655043',roughness:.95});
const crownMaterials = new Map();
function tree(x,z,s=1,color='#4d7259') {
  if (!crownMaterials.has(color)) {
    crownMaterials.set(color,new THREE.MeshStandardMaterial({
      map:foliageAtlas,color,alphaTest:.45,side:THREE.DoubleSide,roughness:.88
    }));
  }
  const group = new THREE.Group();
  group.position.set(x,0,z);
  group.rotation.y = (x+z)*.27;
  group.scale.setScalar(4.8*s/oak.height);
  for (const [geometry,material] of [[oak.geometries.wood,treeBark],[oak.geometries.leaf,crownMaterials.get(color)]]) {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  world.add(group);
  return group;
}
mappedLandUse.parkSites.forEach(([x,z],index)=>tree(x,z,.75+(index%4)*.14));
function planter(x,z){const o=new THREE.Group();world.add(o);box(1.5,.55,1.1,mat('planter','#b9a28a'),x,.05,z,o);const bush=new THREE.Mesh(new THREE.IcosahedronGeometry(.9,1),mat('planterLeaf','#65845b'));bush.position.set(x,.8,z);bush.castShadow=true;o.add(bush);}
const streetsWithVerge = route.roads.filter(road=>road.kind!=='footpath').map(road=>({
  points:road.points.map(([lat,lon])=>xy(lat,lon)),
  width:road.kind==='arterial'?12:7
}));
const vergeBlockers = crossingSegments([
  ...streetsWithVerge,
  ...osmRoadNetwork.map(road=>({...road,footpath:false}))
]);
const placedVerge = [];
const buildingBoxes = route.buildings.map(building=>({building,center:xy(building.lat,building.lon)}));
let vergeIndex=0;
for(const {points,width} of streetsWithVerge) {
  for(let i=1;i<points.length;i++) {
    const [x,z]=points[i-1],[endX,endZ]=points[i];
    const dx=endX-x,dz=endZ-z,length=Math.hypot(dx,dz);
    for(let d=8;d<length-5;d+=16) {
      for(const side of [-1,1]) {
        const offset=side*(width/2+2.9);
        const px=x+(dx*d-dz*offset)/length,pz=z+(dz*d+dx*offset)/length;
        if(nearRoadSurface(px,pz,vergeBlockers,1)) continue;
        if(placedVerge.some(([a,b])=>Math.hypot(px-a,pz-b)<9)) continue;
        if(buildingBoxes.some(({building:b,center:[a,c]})=>Math.abs(px-a)<b.w/2+1 && Math.abs(pz-c)<b.d/2+1)) continue;
        placedVerge.push([px,pz]);
        if(++vergeIndex%5===0) planter(px,pz);
        else tree(px,pz,.83+(vergeIndex%4)*.1,Math.hypot(px-crossing[0],pz-crossing[1])<48?'#e8a9b7':undefined);
      }
    }
  }
}
let junctionVehicleCount = 0;
addJunctionVehicles(world,osmRoadNetwork.find(road=>road.id===1067908512),crossing,import.meta.env.BASE_URL)
  .then(count=>{junctionVehicleCount=count;})
  .catch(error=>console.warn('Junction vehicle assets:',error));
const lampMaterial=new THREE.MeshStandardMaterial({color:'#ffe7a1',emissive:'#ff9c43',emissiveIntensity:0,roughness:.4});
function streetLight(x,z){ const o=new THREE.Group();world.add(o); box(.18,5,.18,mat('pole','#4c5052'),x,0,z,o); box(1.8,.12,.22,mat('pole','#4c5052'),x+.7,5,z,o); const bulb=new THREE.Mesh(new THREE.SphereGeometry(.22,8,8),lampMaterial); bulb.position.set(x+1.5,4.8,z);o.add(bulb);const point=new THREE.PointLight('#ffb36b',0,12,2);point.position.copy(bulb.position);o.add(point);streetLamps.push(bulb);streetPoints.push(point); }
for(let i=1;i<routePoints.length-1;i++){const p=routePoints[i];streetLight(p[0]+4,p[1]+3);streetLight(p[0]-4,p[1]-3);}
function trafficSignal(x,z){const o=new THREE.Group();world.add(o);box(.22,5.8,.22,mat('signalPole','#3e4749'),x,0,z,o);box(2.4,.18,.18,mat('signalPole','#3e4749'),x+1.05,5.7,z,o);const housing=box(.55,1.8,.42,mat('signalHousing','#22292a'),x+2.15,4.1,z,o);for(let i=0;i<3;i++){const lamp=new THREE.Mesh(new THREE.SphereGeometry(.13,8,8),mat(`signal-${i}`,['#ef6b60','#e6bd66','#78c788'][i]));lamp.position.set(x+2.15,4.45-i*.52,z-.24);o.add(lamp);}}
trafficSignal(crossing[0]+8,crossing[1]+5);trafficSignal(crossing[0]-8,crossing[1]-5);
function utilityWire(a,b,height){const mid=new THREE.Vector3((a[0]+b[0])/2,height-2,(a[1]+b[1])/2);const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(a[0],height,a[1]),mid,new THREE.Vector3(b[0],height,b[1])]);const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,12,.035,5,false),mat('wire','#252b2e'));mesh.castShadow=false;world.add(mesh);}
for(let i=0;i<routePoints.length-1;i++){const a=routePoints[i],b=routePoints[i+1];utilityWire([a[0]+4,a[1]+3],[b[0]+4,b[1]+3],7.2);utilityWire([a[0]-4,a[1]-3],[b[0]-4,b[1]-3],7.8);}
function signBoard(text,x,z,color='#156b85'){const c=document.createElement('canvas');c.width=512;c.height=128;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#fff';ctx.font='bold 42px sans-serif';ctx.textAlign='center';ctx.fillText(text,c.width/2,78);const t=new THREE.CanvasTexture(c);const m=new THREE.MeshBasicMaterial({map:t,transparent:true});const s=new THREE.Mesh(new THREE.PlaneGeometry(8,2),m);s.position.set(x,4,z);s.rotation.y=Math.PI;world.add(s);}
function facadeSign(text,x,y,z,color,width=6){const c=document.createElement('canvas');c.width=1024;c.height=224;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height);const g=ctx.createLinearGradient(0,0,0,c.height);g.addColorStop(0,'rgba(255,255,255,.18)');g.addColorStop(1,'rgba(0,0,0,.18)');ctx.fillStyle=g;ctx.fillRect(0,0,c.width,c.height);ctx.strokeStyle='#ffffffaa';ctx.lineWidth=8;ctx.strokeRect(10,10,c.width-20,c.height-20);ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 68px "Hiragino Sans","Yu Gothic","Noto Sans CJK KR",sans-serif';ctx.lineJoin='round';ctx.strokeStyle='rgba(0,0,0,.5)';ctx.lineWidth=6;ctx.strokeText(text,c.width/2,c.height/2+3,c.width-40);ctx.fillStyle='#fff';ctx.fillText(text,c.width/2,c.height/2+3,c.width-40);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;const m=new THREE.MeshStandardMaterial({map:t,emissiveMap:t,emissive:'#fff4d1',emissiveIntensity:0,side:THREE.DoubleSide});const s=new THREE.Mesh(new THREE.PlaneGeometry(width,1.35),m);s.position.set(x,y,z);s.rotation.y=Math.PI;world.add(s);nightMaterials.push(m);}
function busStop(x,z,angle=0){const o=new THREE.Group();o.position.set(x,0,z);o.rotation.y=angle;world.add(o);box(4.8,.12,1.8,mat('busRoof','#657579'),0,4.2,0,o);box(.12,4.2,.12,mat('busPole','#4d5657'),-2.2,0,-.7,o);box(.12,4.2,.12,mat('busPole','#4d5657'),2.2,0,-.7,o);box(4.1,.65,.5,mat('busBench','#8b6d55'),0,.55,.25,o);box(.08,1.55,.08,mat('busBenchLeg','#454b4a'),-1.5,0,.25,o);box(.08,1.55,.08,mat('busBenchLeg','#454b4a'),1.5,0,.25,o);const sign=box(.7,1.1,.12,mat('busSign','#1f7190'),-2.45,3.2,.05,o);sign.userData.label='버스 정류장';}
const end=crossing;
signBoard('진로대림아파트',xy(route.start.lat,route.start.lon)[0],xy(route.start.lat,route.start.lon)[1]);
{const p=routePoints[5],a=routePoints[4],b=routePoints[6],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;busStop(p[0]-dz/l*7,p[1]+dx/l*7,Math.atan2(dx,dz));}
const signWords=['중계 수학관','은행사거리 학원','공인중개사','오늘도 따뜻한','서울내과','동네 세탁소','입시·보습','생활 반찬'];route.buildings.filter(b=>b.kind==='academy'||b.kind==='shop').forEach((b,bi)=>{const p=xy(b.lat,b.lon);for(let i=0;i<3;i++)facadeSign(signWords[(bi*2+i)%signWords.length],p[0]+(i-1)*(b.w/3),4.5+i*4,p[1]-b.d/2-.18,['#1c7890','#d64f43','#e5a524','#4e8c55'][i%4],Math.min(8,b.w/2.2));});

// Map-backed frontage replaces the former route-spaced demonstration shells.

// Character: lightweight stylized Korean daily-walk avatar.
const player = new THREE.Group();
world.add(player);
const avatar = new THREE.Group();
avatar.position.y = -.2;
player.add(avatar);
function avatarPart(geometry, material, parent, x, y, z, sx=1, sy=1, sz=1) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x,y,z);
  mesh.scale.set(sx,sy,sz);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
const oval = new THREE.SphereGeometry(1,24,16);
const skin = mat('skin','#c99069');
const denim = mat('pants','#384c5b');
const shirt = mat('shirt','#91b7c8');
const shoe = mat('shoe','#eeeae2');
avatarPart(oval,shirt,avatar,0,1.14,0,.235,.31,.14);
avatarPart(oval,denim,avatar,0,.89,0,.19,.15,.12);
avatarPart(oval,skin,avatar,0,1.56,.012,.148,.176,.143);
avatarPart(new THREE.SphereGeometry(1,24,16,0,Math.PI*2,0,Math.PI*.59),mat('hair','#302722'),avatar,0,1.59,-.015,.155,.164,.15);
avatarPart(oval,mat('backpack','#334b5a'),avatar,0,1.15,-.17,.174,.235,.105);
const limbs = [-1,1].map(side => {
  const leg = new THREE.Group();
  leg.position.set(side*.097,.87,0);
  avatar.add(leg);
  avatarPart(oval,denim,leg,0,-.36,0,.086,.43,.086);
  avatarPart(oval,shoe,leg,0,-.81,.037,.086,.06,.14);
  const arm = new THREE.Group();
  arm.position.set(side*.22,1.31,0);
  arm.rotation.z = side*.13;
  avatar.add(arm);
  avatarPart(oval,shirt,arm,0,-.09,0,.083,.16,.082);
  avatarPart(oval,skin,arm,0,-.30,0,.056,.18,.058);
  return {leg,arm,side};
});
player.position.set(routePoints[0][0],.2,routePoints[0][1]);
player.rotation.y = Math.atan2(routePoints[1][0]-routePoints[0][0],routePoints[1][1]-routePoints[0][1]);
let stridePhase = 0;
const followRig = createFollowRig();
let streetAvatar;
loadStreetAvatar(import.meta.env.BASE_URL).then(character => {
  streetAvatar = character;
  avatar.add(character.model);
  for (const child of avatar.children) child.visible = child === character.model;
}).catch(error => console.warn('Street avatar fallback:',error));
function animateAvatar(dt, distance) {
  if (streetAvatar) streetAvatar.update(dt,grounded ? distance/dt : 0);
  stridePhase += distance * 5;
  const swing = grounded && distance > 0 ? Math.sin(stridePhase)*.49 : 0;
  for (const {leg,arm,side} of limbs) {
    leg.rotation.x = THREE.MathUtils.damp(leg.rotation.x,side*swing,19,dt);
    arm.rotation.x = THREE.MathUtils.damp(arm.rotation.x,-side*swing*.8,19,dt);
  }
  avatar.visible = mode !== 1;
}

const savedSettings=JSON.parse(localStorage.getItem('seoullife-settings')||'{}'); const keys=new Set(); let mobileVector=new THREE.Vector2(); let verticalVelocity=0, grounded=true; addEventListener('keydown',e=>{if(!started&&(e.code==='Enter'||e.code==='Space')){started=true;startAmbience();document.querySelector('#startScreen').classList.add('hidden');return;} keys.add(e.code); if(e.code==='KeyV'){mode=(mode+1)%3;saveSettings();} if(e.code==='KeyR') reset(); if(e.code==='KeyT') cycleWeather(); if(e.code==='Space'&&grounded){verticalVelocity=8;grounded=false;}}); addEventListener('keyup',e=>keys.delete(e.code));
let yaw=Math.atan2(routePoints[1][0]-routePoints[0][0],routePoints[1][1]-routePoints[0][1]), pitch=.34, mode=savedSettings.mode??0, weather=savedSettings.weather??0, timeOfDay=savedSettings.timeOfDay??.58; let cameraDistance=7; let cameraReady=false; let dragging=false,lastX=0,lastY=0; renderer.domElement.addEventListener('pointerdown',e=>{if(!started)return;dragging=true;lastX=e.clientX;lastY=e.clientY;}); addEventListener('pointerup',()=>dragging=false); addEventListener('pointermove',e=>{if(!dragging)return; yaw-=(e.clientX-lastX)*.006; pitch=Math.max(-1.1,Math.min(1.1,pitch-(e.clientY-lastY)*.004));lastX=e.clientX;lastY=e.clientY;});
let previousMode = mode;
renderer.domElement.addEventListener('pointercancel', () => { dragging = false; });
renderer.domElement.addEventListener('wheel', event => {
  if (!started || mode === 1) return;
  event.preventDefault();
  const step = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
  cameraDistance = THREE.MathUtils.clamp(cameraDistance * Math.exp(event.deltaY * step * .001), 3.5, 14);
}, { passive: false });
function saveSettings(){localStorage.setItem('seoullife-settings',JSON.stringify({mode,weather,timeOfDay}));}
let missionComplete=false;
function reset(){player.position.set(routePoints[0][0],.2,routePoints[0][1]);verticalVelocity=0;grounded=true;missionComplete=false;}
function applyEnvironment() {
  const states = ['clear','sunset','rain','night'];
  const state = states[weather];
  const night = state === 'night', sunset = state === 'sunset', rain = state === 'rain';
  document.body.dataset.weather = state;
  sunOffset.set(40,sunset ? 16 : 80,30);
  sun.color.set(night?'#7895bb':sunset?'#ffc195':rain?'#c5d2dc':'#fff0cc');
  sun.intensity = night ? .12 : rain ? 1.25 : sunset ? 2.7 : 3.2;
  hemi.color.set(night?'#a3b8e2':sunset?'#b0bde0':'#dceaff');
  hemi.intensity = night ? .55 : rain ? 1.35 : sunset ? 1.35 : 1.9;
  moon.intensity = night ? .82 : 0;
  for (const lamp of streetLamps) lamp.material.emissiveIntensity = night ? 2.6 : sunset ? .18 : 0;
  for (const point of streetPoints) point.intensity = night ? 58 : 0;
  for (const material of nightMaterials) material.emissiveIntensity = night ? .8 : sunset ? .1 : 0;
  const horizon = night?'#18283b':rain?'#9aaab4':sunset?'#ddad99':'#c9d8e2';
  scene.fog.color.set(horizon);
  scene.background.set(horizon);
  if (daylightSky) {
    daylightSky.mesh.visible = !night;
    daylightSky.setSun(sunOffset);
    const {uHorizon,uMid,uZenith,uCoverage,uSunGlow} = daylightSky.uniforms;
    uHorizon.value.set(horizon);
    uMid.value.set(sunset?'#c3a5ba':'#7fa9d9');
    uZenith.value.set(sunset?'#5473ab':'#3f79c4');
    uSunGlow.value.set(sunset?'#ffc58b':'#fff1d6');
    uCoverage.value = rain ? .18 : .48;
  }
  if (gpuSky) {
    gpuSky.visible = !night;
    gpuSky.sunPosition.value.copy(sunOffset);
    gpuSky.cloudCoverage.value = rain ? .8 : .45;
  }
  const labels = [`맑은 오후 · ${Math.round(10+timeOfDay*12)}:20`,'노을 · 18:40','비 · 19:10','야간 · 21:30'];
  document.querySelector('#weather').textContent = labels[weather];
}
function cycleWeather(){weather=(weather+1)%4; timeOfDay=(timeOfDay+.12)%1; saveSettings(); applyEnvironment();}
const colliders = [
  ...route.buildings.map(b => {
    const [x,z] = xy(b.lat,b.lon);
    return {x,z,w:b.w,d:b.d,h:b.h,angle:0};
  })
].map(({x,z,w,d,h,angle}) => ({
  x,z,w,d,
  origin:new THREE.Vector3(x,0,z),
  inverseRotation:new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-angle),
  cameraBounds:new THREE.Box3(
    new THREE.Vector3(-w/2-.27,0,-d/2-.27),
    new THREE.Vector3(w/2+.27,h+.5,d/2+.27)
  )
}));
const cameraRay = new THREE.Ray();
const cameraHit = new THREE.Vector3();
const cameraDirection = new THREE.Vector3();
const localPosition = new THREE.Vector3();
function keepCameraClear(focus, position) {
  cameraDirection.subVectors(position, focus);
  const distance = cameraDirection.length();
  if (distance < .01) return;
  cameraDirection.divideScalar(distance);
  let allowed = distance;
  for (const {origin,inverseRotation,cameraBounds} of colliders) {
    cameraRay.origin.copy(focus).sub(origin).applyQuaternion(inverseRotation);
    if (cameraBounds.containsPoint(cameraRay.origin)) continue;
    cameraRay.direction.copy(cameraDirection).applyQuaternion(inverseRotation);
    if (cameraRay.intersectBox(cameraBounds, cameraHit)) {
      allowed = Math.min(allowed, Math.max(.05, cameraRay.origin.distanceTo(cameraHit)-.12));
    }
  }
  if (allowed < distance) position.copy(focus).addScaledVector(cameraDirection,allowed);
}
function collides(position) {
  return colliders.some(({origin,inverseRotation,w,d}) => {
    localPosition.copy(position).sub(origin).applyQuaternion(inverseRotation);
    return Math.abs(localPosition.x)<w/2+.38 && Math.abs(localPosition.z)<d/2+.38;
  });
}
if(import.meta.env.DEV) globalThis.__seoulLifeDebug={player,colliders,mappedBuildingCount,rendererBackend:renderer.isWebGPU?'WebGPU':'WebGL2',get position(){return {x:player.position.x,y:player.position.y,z:player.position.z};},get distance(){return player.position.distanceTo(new THREE.Vector3(end[0],.2,end[1]));}};
const movementCandidate = new THREE.Vector3();
if (import.meta.env.DEV) {
  globalThis.__seoulLifeDebug.hasStreetAvatar = () => Boolean(streetAvatar);
  globalThis.__seoulLifeDebug.hasJunctionVehicles = () => junctionVehicleCount === 2;
  globalThis.__seoulLifeDebug.walkRoute = () => {
    reset();
    const previousYaw = yaw;
    let frames = 0;
    keys.add('KeyW');
    try {
      for (const [x,z] of routePoints.slice(1)) {
        while (Math.hypot(x-player.position.x,z-player.position.z) > .22) {
          if (++frames > 6000) throw new Error('Walking simulation did not reach its next waypoint');
          yaw = Math.atan2(x-player.position.x,z-player.position.z);
          update(.04);
        }
      }
      return {frames,distance:globalThis.__seoulLifeDebug.distance};
    } finally {
      keys.delete('KeyW');
      yaw = previousYaw;
      cameraReady = false;
    }
  };
  globalThis.__seoulLifeDebug.checkRouteClearance = () => {
    const sample = new THREE.Vector3();
    return checkRouteClearance(routePoints, (x,z) => collides(sample.set(x,.2,z)));
  };
}
function moveAlongWalls(position, displacement) {
  movementCandidate.copy(position).add(displacement);
  if (!collides(movementCandidate)) {
    position.copy(movementCandidate);
    return;
  }
  movementCandidate.copy(position);
  movementCandidate.x += displacement.x;
  if (!collides(movementCandidate)) position.x = movementCandidate.x;
  movementCandidate.copy(position);
  movementCandidate.z += displacement.z;
  if (!collides(movementCandidate)) position.z = movementCandidate.z;
}
function update(dt){const f=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));const r=new THREE.Vector3(f.z,0,-f.x);const v=new THREE.Vector3();if(keys.has('KeyW')||keys.has('ArrowUp'))v.add(f);if(keys.has('KeyS')||keys.has('ArrowDown'))v.sub(f);if(keys.has('KeyA')||keys.has('ArrowLeft'))v.sub(r);if(keys.has('KeyD')||keys.has('ArrowRight'))v.add(r);v.addScaledVector(new THREE.Vector3(mobileVector.x,0,mobileVector.y),1);const speed=keys.has('ShiftLeft')||mobileVector.length()>1.2?11:5.5;const previous=player.position.clone();if(v.lengthSq()){v.normalize().multiplyScalar(speed*dt);moveAlongWalls(player.position,v);player.rotation.y=Math.atan2(v.x,v.z);} verticalVelocity-=20*dt; player.position.y+=verticalVelocity*dt; if(player.position.y<=.2){player.position.y=.2;verticalVelocity=0;grounded=true;} player.position.x=Math.max(-300,Math.min(400,player.position.x));player.position.z=Math.max(-295,Math.min(300,player.position.z));
 animateAvatar(dt,Math.hypot(player.position.x-previous.x,player.position.z-previous.z));
 const focus = player.position.clone();
 const rig = followRig.update({...focus,heading:player.rotation.y},dt,{grounded});
 if (mode !== 1) focus.y = followRig.state.cameraY;
 avatar.rotation.set(rig.pitch,rig.heading-player.rotation.y,rig.roll);
 focus.y += mode === 1 ? 1.48 : .95;
 const look = focus.clone();
 const desired = focus.clone();
 if (mode === 1) {
   look.addScaledVector(f, Math.cos(pitch - .34));
   look.y += Math.sin(pitch - .34);
 } else {
   const elevation = THREE.MathUtils.clamp(pitch + (mode === 2 ? .47 : 0), .07, 1.24);
   const distance = cameraDistance * (mode === 2 ? 2.25 : 1);
   desired.addScaledVector(f, -distance * Math.cos(elevation));
   desired.y += distance * Math.sin(elevation);
 }
 if (mode !== 1) keepCameraClear(focus, desired);
 if (!cameraReady || previousMode !== mode) camera.position.copy(desired);
 else camera.position.lerp(desired, 1-Math.exp(-14*dt));
 if (mode !== 1) keepCameraClear(focus, camera.position);
 cameraReady = true;
 previousMode = mode;
 camera.lookAt(look);
 if (gpuSky) gpuSky.position.copy(camera.position);
 sun.target.position.set(player.position.x,0,player.position.z);
 sun.position.copy(sun.target.position).add(sunOffset);
}

let started=false;const ui=document.createElement('div');ui.className='ui';ui.innerHTML=`<div class="start-screen" id="startScreen"><div class="start-card"><small>SEOUL LIFE</small><h1>서울 라이프</h1><p>Episode 01 — 중계동 산책</p><em>익숙한 거리, 새로운 여행.</em><button id="startButton">산책 시작</button><div class="start-links"><button id="styleButton">시간 · 날씨</button><button id="helpButton">조작 방법</button></div><div class="source-note">실제 OpenStreetMap 도로·건물 위치 기반 수직 슬라이스</div></div></div><div class="brand"><small>SEOUL LIFE</small><strong>중계동 산책</strong><span>Episode 01 · 익숙한 거리, 새로운 여행.</span></div><div class="status"><b>중계동</b><span id="weather">맑은 오후 · 14:20</span></div><div class="mission"><b>오늘의 산책</b><span>진로대림아파트에서 은행사거리까지 걸어가기</span><em id="distance">목표까지 거리 계산 중</em></div><div class="controls">WASD 이동 · Shift 달리기 · Space 점프 · V 시점 · T 날씨 · R 시작점</div><div class="map"><canvas id="mini" width="180" height="180"></canvas><label>현 위치</label></div><div class="toast" id="toast">오늘은 오랜만에 동네를 걸어보기로 했다.</div><div class="mobile-controls"><div class="joystick" id="joystick"><i></i></div><button id="mobileJump">점프</button><button id="mobileView">시점</button></div>`;app.append(ui); document.querySelector('#toast').classList.add('show'); setTimeout(()=>document.querySelector('#toast').classList.remove('show'),5000);
document.querySelector('#startButton').onclick=()=>{started=true;startAmbience();document.querySelector('#startScreen').classList.add('hidden');}; document.querySelector('#helpButton').onclick=()=>alert('WASD 이동 · Shift 달리기 · Space 점프 · V 시점 전환 · T 날씨 · 마우스 드래그 카메라'); document.querySelector('#styleButton').onclick=()=>cycleWeather();
const joystick=document.querySelector('#joystick');let joyActive=false;const joyMove=e=>{const r=joystick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),m=Math.min(1,Math.hypot(dx,dy)/(r.width*.38));mobileVector.set(dx/(r.width*.38),dy/(r.height*.38)).setLength(m);joystick.querySelector('i').style.transform=`translate(${mobileVector.x*28}px,${mobileVector.y*28}px)`;};joystick.addEventListener('pointerdown',e=>{joyActive=true;joystick.setPointerCapture(e.pointerId);joyMove(e);});joystick.addEventListener('pointermove',e=>{if(joyActive)joyMove(e);});joystick.addEventListener('pointerup',()=>{joyActive=false;mobileVector.set(0,0);joystick.querySelector('i').style.transform='translate(0,0)';}); document.querySelector('#mobileJump').onclick=()=>{if(grounded){verticalVelocity=8;grounded=false;}}; document.querySelector('#mobileView').onclick=()=>mode=(mode+1)%3;
const mini=document.querySelector('#mini'),mc=mini.getContext('2d');function drawMini(){mc.clearRect(0,0,180,180);mc.fillStyle='#e7dfcf';mc.fillRect(0,0,180,180);const map=(p)=>[(p[0]+300)/700*180,180-(p[1]+295)/595*180];mc.strokeStyle='#8a8e91';mc.lineWidth=3;route.roads.forEach(r=>{mc.beginPath();r.points.map(([a,b])=>map(xy(a,b))).forEach((q,i)=>i?mc.lineTo(...q):mc.moveTo(...q));mc.stroke();});mc.strokeStyle='#c6914d';mc.lineWidth=4;mc.beginPath();routePoints.map(map).forEach((q,i)=>i?mc.lineTo(...q):mc.moveTo(...q));mc.stroke();mc.fillStyle='#ef6b55';const q=map([player.position.x,player.position.z]);mc.beginPath();mc.arc(q[0],q[1],5,0,Math.PI*2);mc.fill();}
let last=performance.now();function animate(now){const dt=Math.min(.04,(now-last)/1000);last=now;update(dt);drawMini();const d=player.position.distanceTo(new THREE.Vector3(end[0],.2,end[1]));if(d<12&&!missionComplete){missionComplete=true;const toast=document.querySelector('#toast');toast.textContent='익숙한 거리에도 새로운 풍경이 있습니다.';toast.classList.add('show');setTimeout(()=>toast.classList.remove('show'),4200);}document.querySelector('#distance').textContent=d<12?'도착했습니다 · 익숙한 거리에도 새로운 풍경이 있습니다.':`목표까지 ${Math.round(d)}m`;renderer.render(scene,camera);requestAnimationFrame(animate);} addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});renderer.setSize(innerWidth,innerHeight);applyEnvironment();requestAnimationFrame(animate);
if(autoStart){started=true;document.querySelector('#startScreen').classList.add('hidden');}
