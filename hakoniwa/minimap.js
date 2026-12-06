import {createLocalCoordinates} from './geo-engine.js';
import {mapPath,sceneMapPaths} from './map-geometry.js';
import {readPlaceMarkers} from './place-markers.js';
import './minimap.css';

const SVG='http://www.w3.org/2000/svg';
export function installMinimap(game,episodeForScene,getBeaconTarget=null,getPositionOverride=null) {
  const panel=document.createElement('aside');
  panel.className='seoul-minimap';
  panel.setAttribute('aria-label','미니맵');
  panel.hidden=true;
  panel.innerHTML=`
    <header><strong>동네 지도</strong><span aria-label="북쪽">↑ N</span></header>
    <svg role="img" aria-label="도로, 건물 및 캐릭터 위치">
      <path data-map-buildings></path><path data-map-roads></path>
      <path data-map-route></path><g data-map-markers></g><g data-map-episode></g>
      <circle data-map-target hidden></circle>
      <path data-map-player d="M 0 12 L -8 -9 L 0 -5 L 8 -9 Z"></path>
    </svg>
    <footer><button type="button" data-guide aria-pressed="true">경로 안내</button><button type="button" data-follow-map aria-pressed="true">따라가기</button><small>© OSM</small></footer>`;
  document.body.append(panel);
  const svg=panel.querySelector('svg');
  const roads=svg.querySelector('[data-map-roads]');
  const buildings=svg.querySelector('[data-map-buildings]');
  const route=svg.querySelector('[data-map-route]');
  const player=svg.querySelector('[data-map-player]');
  const targetDot=svg.querySelector('[data-map-target]');
  const points=svg.querySelector('[data-map-episode]');
  const markers=svg.querySelector('[data-map-markers]');
  const guide=panel.querySelector('[data-guide]');
  const followBtn=panel.querySelector('[data-follow-map]');
  let world,coordinates,showGuide=true,followPlayer=true;
  function pin({x,z},label,kind) {
    const dot=document.createElementNS(SVG,'circle');
    dot.setAttribute('cx',x);
    dot.setAttribute('cy',z);
    dot.setAttribute('r',world.scene.size*.011);
    dot.dataset.markerKind=kind;
    const title=document.createElementNS(SVG,'title');
    title.textContent=label;
    dot.append(title);
    return dot;
  }
  function refreshMarkers() {
    if(!coordinates) return;
    const bound=world.scene.size/2;
    markers.replaceChildren(...readPlaceMarkers().flatMap(marker=>{
      const point=coordinates.toWorld(marker.lat,marker.lon);
      if(!point||Math.max(Math.abs(point.x),Math.abs(point.z))>bound) return [];
      return [pin(point,marker.name,'saved')];
    }));
  }
  function load(newWorld) {
    world=newWorld;
    const scene=world.scene;
    coordinates=createLocalCoordinates(scene);
    const paths=sceneMapPaths(scene);
    roads.setAttribute('d',paths.roads);
    buildings.setAttribute('d',paths.buildings);
    svg.setAttribute('viewBox',`${-scene.size/2} ${-scene.size/2} ${scene.size} ${scene.size}`);
    const episode=episodeForScene(scene);
    guide.hidden=!episode;
    route.setAttribute('d',episode&&coordinates?mapPath(episode.path.map(([lat,lon])=>{
      const {x,z}=coordinates.toWorld(lat,lon);
      return [x,z];
    })):'');
    points.replaceChildren(...(episode&&coordinates?[
      pin(coordinates.toWorld(episode.start.lat,episode.start.lon),episode.start.name,'start'),
      pin(coordinates.toWorld(episode.destination.lat,episode.destination.lon),episode.destination.name,'goal')
    ]:[]));
    refreshMarkers();
  }
  function update() {
    if(!game.world) {panel.hidden=true;return;}
    panel.hidden=false;
    if(game.world!==world) load(game.world);
    const scene=world.scene;
    const override=getPositionOverride?.();
    const x=override?override.x:game.player.position.x;
    const z=override?override.z:game.player.position.z;
    const yaw=game.player.rotation.y;
    const span=followPlayer?Math.min(scene.size,240):scene.size;
    if(followPlayer) svg.setAttribute('viewBox',`${x-span/2} ${z-span/2} ${span} ${span}`);
    else svg.setAttribute('viewBox',`${-scene.size/2} ${-scene.size/2} ${scene.size} ${scene.size}`);
    const target=getBeaconTarget?.();
    if(target) {
      targetDot.removeAttribute('hidden');
      targetDot.setAttribute('cx',target.x);
      targetDot.setAttribute('cy',target.z);
      targetDot.setAttribute('r',span*.028);
    } else {
      targetDot.setAttribute('hidden','');
    }
    player.setAttribute('transform',`translate(${x} ${z}) rotate(${-yaw*180/Math.PI}) scale(${span/740*1.4})`);
  }
  followBtn.onclick=()=>{
    followPlayer=!followPlayer;
    followBtn.setAttribute('aria-pressed',String(followPlayer));
    update();
    game.canvas.focus();
  };
  guide.onclick=()=>{
    showGuide=!showGuide;
    guide.setAttribute('aria-pressed',String(showGuide));
    route.style.display=showGuide?'':'none';
    game.canvas.focus();
  };
  window.addEventListener('seoul-place-markers-change',refreshMarkers);
  update();
  setInterval(update,120);
}
