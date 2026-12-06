import {Raycaster,Vector2} from 'three';
import {pointInPolygon,distToSegment} from './src/geo.js';

export function buildingAtHit(buildings,{x,y,z},groundY) {
  if(y-groundY<.6) return null;
  let best=null,closest=Infinity;
  for(const building of buildings) {
    if(y-groundY>building.height+4 || y-groundY<(building.minHeight??0)-.35) continue;
    const distance=pointInPolygon(x,z,building.rings)?0:Math.min(...building.rings.map(ring=>
      ring.reduce((minimum,[ax,az],index)=>{
        const [bx,bz]=ring[(index+1)%ring.length];
        return Math.min(minimum,distToSegment(x,z,ax,az,bx,bz));
      },Infinity)));
    if(distance<closest&&distance<=1.2) {best=building;closest=distance;}
  }
  return best;
}

export function installBuildingInspector(panel,game) {
  const ui=document.createElement('details');
  ui.className='seoul-building-inspector';
  ui.innerHTML=`
    <summary>건물 정보</summary>
    <button type="button" data-pick aria-pressed="false">화면에서 건물 선택</button>
    <output data-building></output>
    <button type="button" data-copy-id disabled>OSM ID 복사</button>
    <small data-pick-status role="status"></small>`;
  panel.append(ui);
  const pick=ui.querySelector('[data-pick]');
  const detail=ui.querySelector('[data-building]');
  const copy=ui.querySelector('[data-copy-id]');
  const status=ui.querySelector('[data-pick-status]');
  let selected,armed=false,selectedWorld;
  const ray=new Raycaster();
  const pointer=new Vector2();
  function arm(value) {
    armed=value;
    pick.setAttribute('aria-pressed',String(value));
    game.canvas.classList.toggle('seoul-picking',value);
  }
  pick.onclick=()=>{
    arm(!armed);
    status.textContent=armed?'조사할 건물의 벽이나 옥상을 클릭하세요.':'';
  };
  ui.addEventListener('toggle',()=>{if(!ui.open) arm(false);});
  new MutationObserver(()=>{if(panel.hidden) arm(false);}).observe(panel,{attributes:true,attributeFilter:['hidden']});
  game.canvas.addEventListener('pointerdown',event=>{
    if(!armed||panel.hidden||event.button!==0||!game.world) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    arm(false);
    const rect=game.canvas.getBoundingClientRect();
    pointer.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    const world=game.world;
    world.city.updateMatrixWorld(true);
    ray.far=game.camera.far;
    ray.setFromCamera(pointer,game.camera);
    const hit=ray.intersectObject(world.city,true).find(item=>{
      for(let node=item.object;node;node=node.parent) if(!node.visible) return false;
      return true;
    });
    selected=hit?buildingAtHit(world.scene.buildings,hit.point,world.surface.heightAt(hit.point.x,hit.point.z)):null;
    selectedWorld=world;
    copy.disabled=!selected?.osmId;
    if(!selected) {detail.textContent='';status.textContent='건물을 찾지 못했습니다.';return;}
    const floors=selected.osmLevels?`${selected.osmLevels}층 (OSM)`:selected.overtureLevels?`${selected.overtureLevels}층 (Overture)`:`${selected.levels}층 (생성값)`;
    const source=selected.overtureId?`Overture: ${selected.overtureId}`:`OSM: ${selected.osmId??'제공되지 않음'}`;
    const use=selected.osmUse??selected.overtureUse??`${selected.kind} (생성값)`;
    detail.textContent=`${source}\n용도: ${use}\n${floors} · 높이 ${selected.height.toFixed(1)}m`;
    status.textContent='';
  },true);
  copy.onclick=async()=>{
    if(!selected?.osmId||selectedWorld!==game.world) return;
    try {await navigator.clipboard.writeText(String(selected.osmId));status.textContent='OSM ID를 복사했습니다.';}
    catch {status.textContent=String(selected.osmId);}
  };
}
