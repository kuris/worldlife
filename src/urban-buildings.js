import * as THREE from 'three';
import { builtWriter, paint, relief, wallFrame, window_, door } from './vendor/seoultrain/structures/buildkit.js';
import { KIND } from './vendor/seoultrain/structures/materials.js';
import { buildRiversideApartment } from './vendor/seoultrain/structures/seoul-skyline.js';

const apartmentFinish = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72});
export function apartmentMesh({w,d,h,accent,name}) {
  const writer = builtWriter();
  const floors = Math.max(1, Math.round((h-3.8)/2.9));
  buildRiversideApartment(writer,{
    sx:w,sz:d,floors,fh:(h-3.8)/floors,foundation:.25,
    units:Math.max(2,Math.round(w/7)),brandHex:new THREE.Color(accent).getHex(),
    number:name.match(/(\d+)동/)?.[1] ?? ''
  });
  const geometry = writer.geometry();
  geometry.setAttribute('color',geometry.getAttribute('aColor'));
  return new THREE.Mesh(geometry,apartmentFinish);
}

const roof = new THREE.MeshStandardMaterial({color:'#626d6e',roughness:.9});
const walls = Object.fromEntries(Object.entries({
  apartments:'#bfb8a8', residential:'#c3ada0', school:'#c09a81',
  retail:'#ab9384', commercial:'#a3aaa5', yes:'#b3aea1'
}).map(([type,color]) => [type,new THREE.MeshStandardMaterial({color,roughness:.88})]));

const frameFinish = new THREE.MeshStandardMaterial({color:'#b4ac9b',roughness:.67});
const windowFinish = new THREE.MeshStandardMaterial({color:'#36505a',roughness:.27,metalness:.14});
const shopSigns = ['학원 안내','카페','문구 · 복사','상가 안내'];
function commercialFrontage(world,writer,points,groundFloor,id,goal) {
  const signedArea = points.reduce((sum,[x,z],i)=>{
    const [a,b]=points[(i+1)%points.length];
    return sum+x*b-a*z;
  },0);
  const winding=Math.sign(signedArea);
  const edges=points.map(([x,z],i)=>{
    const [a,b]=points[(i+1)%points.length],dx=a-x,dz=b-z;
    const length=Math.hypot(dx,dz);
    return {index:i,x:(a+x)/2,z:(b+z)/2,nx:winding*dz/length,nz:-winding*dx/length,length};
  }).filter(edge=>edge.length>=6 && (goal[0]-edge.x)*edge.nx+(goal[1]-edge.z)*edge.nz>0);
  edges.sort((a,b)=>Math.hypot(a.x-goal[0],a.z-goal[1])-Math.hypot(b.x-goal[0],b.z-goal[1]));
  const edge=edges[0];
  if(!edge || Math.hypot(edge.x-goal[0],edge.z-goal[1])>95) return;
  const angle=Math.atan2(edge.nx,edge.nz);
  const face=wallFrame(edge.x,0,edge.z,angle);
  const half=edge.length/2-.18;
  const lintel=Math.min(groundFloor-.19,3.35);
  paint(writer,KIND.ASHLAR,0x797972);
  relief(writer,face,-half,.02,half,.22,.005,.14);
  paint(writer,KIND.IRON,0x3f4b4c);
  relief(writer,face,-half,lintel-.1,half,lintel+.04,.02,.66);
  const bays=Math.max(3,Math.floor(edge.length/3.8));
  const bayWidth=half*2/bays;
  for(let bay=0;bay<bays;bay++) {
    const u=-half+bayWidth*(bay+.5);
    if(bay===Math.floor(bays/2)) {
      door(writer,face,u,.06,Math.min(1.55,bayWidth*.82),Math.min(2.32,lintel-.22),
        {colour:0x324850,stone:0x999187,fanlight:false});
    } else {
      window_(writer,face,u,.35,bayWidth*.86,Math.max(.45,lintel-.63),
        {style:'shop',id:bay,frame:0x9ca5a1,surround:false});
    }
  }

  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=96;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=['#214858','#573a35','#405344','#37385a'][id%4];
  ctx.fillRect(0,0,512,96);
  ctx.fillStyle='#f6ecd7';
  ctx.font='bold 46px sans-serif';
  ctx.textAlign='center';
  ctx.fillText(shopSigns[id%shopSigns.length],256,65);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const signs=new THREE.MeshStandardMaterial({map:texture,roughness:.6});
  const plaque=new THREE.Mesh(new THREE.BoxGeometry(Math.min(edge.length*.66,6),.64,.17),signs);
  plaque.position.set(edge.x+edge.nx*.24,groundFloor-.32,edge.z+edge.nz*.24);
  plaque.rotation.y=angle;
  world.add(plaque);
  return edge.index;
}
function addFacadeBatches(world, facades, nightMaterials) {
  const unit = new THREE.BoxGeometry(1,1,1);
  const litFinish = windowFinish.clone();
  litFinish.emissive.set('#ffbd76');
  litFinish.emissiveIntensity = 0;
  nightMaterials.push(litFinish);
  const transform = new THREE.Object3D();
  for (const [finish, select, depth, shift, border] of [
    [frameFinish,()=>true,.115,.053,.14],
    [windowFinish,row=>!row.lit,.055,.124,0],
    [litFinish,row=>row.lit,.055,.124,0]
  ]) {
    const rows = facades.filter(select);
    if (!rows.length) continue;
    const batch = new THREE.InstancedMesh(unit,finish,rows.length);
    rows.forEach(({x,y,z,nx,nz,w,h},i) => {
      transform.position.set(x+nx*shift,y,z+nz*shift);
      transform.rotation.y = Math.atan2(nx,nz);
      transform.scale.set(w+border,h+border,depth);
      transform.updateMatrix();
      batch.setMatrixAt(i,transform.matrix);
    });
    batch.receiveShadow = true;
    batch.computeBoundingSphere();
    world.add(batch);
  }
}

function facadeRows(points,tags,height,id,facades,customGroundEdge) {
  const apartments = tags.building === 'apartments';
  const commercial = ['retail','commercial','office'].includes(tags.building);
  const storeys = Math.max(1,Math.min(30,Math.round(Number(tags['building:levels']) || height/3)));
  const floorHeight = height/storeys;
  const area = points.reduce((sum,[x,z],i) => {
    const [a,b] = points[(i+1)%points.length];
    return sum+x*b-a*z;
  },0);
  const winding = Math.sign(area);
  for (let edge=0;edge<points.length;edge++) {
    const [x,z] = points[edge];
    const [a,b] = points[(edge+1)%points.length];
    const dx=a-x,dz=b-z,length=Math.hypot(dx,dz);
    if (length<3) continue;
    const bays=Math.max(1,Math.floor((length-.7)/(apartments?3.4:commercial?3.8:3.1)));
    const bayWidth=(length-.7)/bays;
    for(let floor=0;floor<storeys;floor++) {
      if(floor===0 && edge===customGroundEdge) continue;
      for(let bay=0;bay<bays;bay++) {
        const t=(.35+(bay+.5)*bayWidth)/length;
        const storefront=commercial && floor===0;
        facades.push({
          x:x+t*dx,z:z+t*dz,y:(floor+(storefront?.48:.55))*floorHeight,
          nx:winding*dz/length,nz:-winding*dx/length,
          w:bayWidth*(storefront?.86:apartments?.72:.66),
          h:floorHeight*(storefront?.70:apartments?.55:.49),
          lit:(id+edge*7+floor*11+bay*13)%5===0
        });
      }
    }
  }
}

function apartmentRelief(writer, points, tags, height, id) {
  const floors=Math.max(2,Math.min(30,Math.round(Number(tags['building:levels']) || height/3)));
  const step=height/floors;
  const area=points.reduce((sum,[x,z],i)=>{
    const [a,b]=points[(i+1)%points.length];
    return sum+x*b-a*z;
  },0);
  const winding=Math.sign(area);
  for(let i=0;i<points.length;i++) {
    const [x,z]=points[i],[a,b]=points[(i+1)%points.length];
    const dx=a-x,dz=b-z,length=Math.hypot(dx,dz);
    if(length<9) continue;
    const face=wallFrame((x+a)/2,0,(z+b)/2,Math.atan2(winding*dz,-winding*dx));
    const half=length/2-.25;
    for(let floor=1;floor<floors;floor++) {
      const y=floor*step;
      paint(writer,KIND.PLASTER,0xd7d5ca);
      relief(writer,face,-half,y+.12,half,y+.25,.02,.55);
      paint(writer,KIND.PAINT,[0xa09b8c,0x788692,0xa78979][id%3]);
      relief(writer,face,-half,y+.27,half,y+.48,.18,.52);
    }
    paint(writer,KIND.ASHLAR,0x8d8b81);
    relief(writer,face,-half,.04,half,.72,.01,.10);
    paint(writer,KIND.WHITE,0xd9dbd3);
    relief(writer,face,-half,height-.2,half,height+.12,.02,.28);
  }
}

export function addMappedBuildings({world, elements, project, landmarks, nightMaterials, goal}) {
  let placed = 0;
  const facades = [];
  const facadeRelief=builtWriter();
  for (const way of elements) {
    if (way.type !== 'way' || !way.tags?.building || !way.geometry || way.nodes?.[0] !== way.nodes?.at(-1)) continue;
    const points = way.geometry.slice(0,-1).map(({lat,lon}) => project(lat,lon));
    if (points.length < 3) continue;
    const box = new THREE.Box2().setFromPoints(points.map(([x,z])=>new THREE.Vector2(x,z)));
    if (landmarks.some(b => {
      const [x,z] = project(b.lat,b.lon);
      return x >= box.min.x && x <= box.max.x && z >= box.min.y && z <= box.max.y;
    })) continue;
    const tags = way.tags;
    const taggedHeight = Number.parseFloat(tags.height) || Number.parseFloat(tags['building:levels'])*3;
    const height = taggedHeight>0 ? taggedHeight : tags.building==='apartments'?15:6;
    const shape = new THREE.Shape(points.map(([x,z])=>new THREE.Vector2(x,-z)));
    const geometry = new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false});
    geometry.rotateX(-Math.PI/2);
    const mesh = new THREE.Mesh(geometry,[roof,walls[tags.building] ?? walls.yes]);
    mesh.name = `OSM building ${way.id}`;
    mesh.castShadow = mesh.receiveShadow = true;
    world.add(mesh);
    let customGroundEdge;
    if(tags.building==='apartments' && points.some(([x,z])=>Math.hypot(x-goal[0],z-goal[1])<245)) {
      apartmentRelief(facadeRelief,points,tags,height,way.id);
    }
    if (tags.building==='commercial' || tags.building==='retail') {
      const floors=Math.max(1,Math.round(Number(tags['building:levels']) || height/3));
      customGroundEdge=commercialFrontage(world,facadeRelief,points,height/floors,way.id,goal);
    }
    facadeRows(points,tags,height,way.id,facades,customGroundEdge);
    placed++;
  }
  addFacadeBatches(world,facades,nightMaterials);
  if(facadeRelief.size) {
    const geometry=facadeRelief.geometry();
    geometry.setAttribute('color',geometry.getAttribute('aColor'));
    const reliefMesh=new THREE.Mesh(geometry,apartmentFinish);
    reliefMesh.castShadow=reliefMesh.receiveShadow=true;
    world.add(reliefMesh);
  }
  return placed;
}
