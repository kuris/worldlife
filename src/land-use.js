import * as THREE from 'three';

const groundFinishes = new Map([
  ['green', '#71835b'],
  ['playing-field', '#638052'],
  ['playground', '#ad9477'],
  ['parking', '#68676a']
].map(([kind,color]) => [kind,new THREE.MeshStandardMaterial({color,roughness:1})]));

function surfaceKind(tags) {
  if (tags.amenity === 'parking') return 'parking';
  if (tags.leisure === 'pitch') return 'playing-field';
  if (tags.leisure === 'playground') return 'playground';
  return 'green';
}

export function addMappedLandUse(world, elements, project) {
  const counts = {};
  const parkSites = [];
  for (const {id,type,tags,geometry,nodes} of elements) {
    if (type!=='way' || !tags || !geometry || geometry.length<4 || !nodes || nodes[0]!==nodes.at(-1)) continue;
    if (tags.location==='underground' || Number(tags.layer)<0 || tags.parking==='underground' || tags.parking==='multi-storey') continue;
    const kind=surfaceKind(tags);
    const outline=geometry.slice(0,-1).map(({lat,lon})=>{
      const [x,z]=project(lat,lon);
      return new THREE.Vector2(x,-z);
    });
    const surface=new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(outline)),groundFinishes.get(kind));
    surface.rotation.x=-Math.PI/2;
    surface.position.y=kind==='parking'?.02:.013;
    surface.name=`OSM ${kind} ${id}`;
    surface.receiveShadow=true;
    world.add(surface);
    counts[kind]=(counts[kind]??0)+1;
    if (tags.leisure==='park') {
      const bounds=new THREE.Box2().setFromPoints(outline);
      const contains=(x,y)=>{
        let inside=false;
        for(let i=0,j=outline.length-1;i<outline.length;j=i++) {
          const a=outline[i],b=outline[j];
          if((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) inside=!inside;
        }
        return inside;
      };
      for(let y=Math.ceil(Math.max(bounds.min.y,-300)/24)*24;y<Math.min(bounds.max.y,420);y+=24) {
        for(let x=Math.ceil(Math.max(bounds.min.x,-420)/24)*24;x<Math.min(bounds.max.x,420);x+=24) {
          if(contains(x,y)&&contains(x-4,y)&&contains(x+4,y)&&contains(x,y-4)&&contains(x,y+4)) parkSites.push([x,-y]);
        }
      }
    }
  }
  return {counts,parkSites};
}
