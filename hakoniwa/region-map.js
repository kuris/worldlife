import { createLocalCoordinates } from './geo-engine.js';
import { readPlaceMarkers } from './place-markers.js';
import { sceneMapPaths } from './map-geometry.js';

const SVG='http://www.w3.org/2000/svg';
const distanceDigits = value => value.toFixed(7);

export function createRegionMap(host,game) {
  host.innerHTML=`
    <button type="button" data-toggle-map aria-expanded="false">지도에서 영역 선택</button>
    <div data-map-content hidden>
      <div class="seoul-map-tools">
        <button type="button" data-zoom-in aria-label="지도 확대">+</button>
        <button type="button" data-zoom-out aria-label="지도 축소">−</button>
        <label>구역 폭 (m) <input data-side type="number" min="100" max="1000" step="1" value="500"></label>
      </div>
      <svg data-region-map aria-label="지역 생성 범위 지도" role="img" xmlns="${SVG}">
        <path data-buildings></path><path data-roads></path>
        <rect data-extent></rect><g data-markers></g><circle data-player></circle><circle data-center></circle>
      </svg>
      <small data-selection aria-live="polite"></small>
      <button type="button" data-apply>생성 입력에 반영</button>
      <small data-map-status role="status"></small>
      <small>© OpenStreetMap contributors · ODbL</small>
    </div>`;
  const toolbar=host.querySelector('[data-toggle-map]');
  const content=host.querySelector('[data-map-content]');
  const svg=host.querySelector('svg');
  const side=host.querySelector('[data-side]');
  const extent=svg.querySelector('[data-extent]');
  const dot=svg.querySelector('[data-center]');
  const player=svg.querySelector('[data-player]');
  const markerLayer=svg.querySelector('[data-markers]');
  const selection=host.querySelector('[data-selection]');
  const status=host.querySelector('[data-map-status]');
  let scene, center={x:0,z:0}, view={x:0,z:0,width:500};
  let markers=readPlaceMarkers();
  const setDot=(node,x,z,r)=>{
    node.setAttribute('cx',x);
    node.setAttribute('cy',z);
    node.setAttribute('r',r);
  };
  function update() {
    if(content.hidden || !game.world?.scene) return;
    if(scene!==game.world.scene) {
      scene=game.world.scene;
      center={x:0,z:0};
      view={x:0,z:0,width:scene.size};
      side.value=Math.max(100,Math.min(1000,scene.size));
      const paths=sceneMapPaths(scene);
      svg.querySelector('[data-roads]').setAttribute('d',paths.roads);
      svg.querySelector('[data-buildings]').setAttribute('d',paths.buildings);
      renderMarkers();
    }
    svg.setAttribute('viewBox',`${view.x-view.width/2} ${view.z-view.width/2} ${view.width} ${view.width}`);
    const size=side.valueAsNumber;
    extent.style.display=side.validity.valid && Number.isFinite(size)?'':'none';
    extent.setAttribute('x',center.x-size/2);
    extent.setAttribute('y',center.z-size/2);
    extent.setAttribute('width',size);
    extent.setAttribute('height',size);
    setDot(dot,center.x,center.z,view.width*.017);
    setDot(player,game.player.position.x,game.player.position.z,view.width*.012);
    const geo=createLocalCoordinates(scene)?.toWgs84(center.x,center.z);
    selection.textContent=geo?`중심 ${distanceDigits(geo.lat)}, ${distanceDigits(geo.lon)}`:'이 지도에 위경도 원점이 없습니다.';
  }
  function renderMarkers() {
    const coords=createLocalCoordinates(scene);
    if(!coords) return;
    markerLayer.replaceChildren(...markers.flatMap(marker=>{
      const point=coords.toWorld(marker.lat,marker.lon);
      if(!point||Math.max(Math.abs(point.x),Math.abs(point.z))>scene.size/2) return [];
      const circle=document.createElementNS(SVG,'circle');
      setDot(circle,point.x,point.z,7);
      const label=document.createElementNS(SVG,'title');
      label.textContent=marker.name;
      circle.append(label);
      return [circle];
    }));
  }
  window.addEventListener('seoul-place-markers-change',()=>{
    markers=readPlaceMarkers();
    renderMarkers();
  });
  toolbar.onclick=()=>{
    content.hidden=!content.hidden;
    toolbar.setAttribute('aria-expanded',String(!content.hidden));
    update();
  };
  const zoom=factor=>{
    view.width=Math.max(80,Math.min(2200,view.width*factor));
    update();
  };
  host.querySelector('[data-zoom-in]').onclick=()=>zoom(.75);
  host.querySelector('[data-zoom-out]').onclick=()=>zoom(1/.75);
  side.oninput=update;
  svg.addEventListener('wheel',event=>{
    event.preventDefault();
    zoom(event.deltaY>0?1.16:.86);
  },{passive:false});
  let drag;
  svg.onpointerdown=event=>{
    if(event.button!==0) return;
    svg.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,x:event.clientX,z:event.clientY,view:{...view},moved:false};
  };
  svg.onpointermove=event=>{
    if(drag?.id!==event.pointerId) return;
    const dx=event.clientX-drag.x,dz=event.clientY-drag.z;
    if(Math.hypot(dx,dz)>4) drag.moved=true;
    if(!drag.moved) return;
    const scale=drag.view.width/svg.getBoundingClientRect().width;
    view.x=drag.view.x-dx*scale;
    view.z=drag.view.z-dz*scale;
    update();
  };
  svg.onpointerup=event=>{
    if(drag?.id!==event.pointerId) return;
    if(!drag.moved) {
      const rect=svg.getBoundingClientRect();
      center={x:view.x+((event.clientX-rect.left)/rect.width-.5)*view.width,
        z:view.z+((event.clientY-rect.top)/rect.height-.5)*view.width};
      update();
    }
    drag=null;
  };
  svg.onpointercancel=()=>{drag=null;};
  host.querySelector('[data-apply]').onclick=()=>{
    const geo=createLocalCoordinates(scene)?.toWgs84(center.x,center.z);
    if(!geo || !side.reportValidity() || !Number.isFinite(side.valueAsNumber)) return;
    document.getElementById('lat').value=distanceDigits(geo.lat);
    document.getElementById('lon').value=distanceDigits(geo.lon);
    document.getElementById('size').value=String(side.valueAsNumber);
    document.getElementById('panel').classList.remove('closed');
    status.textContent='생성 입력에 반영했습니다. 왼쪽에서 도시를 생성할 수 있습니다.';
  };
  return {update};
}
