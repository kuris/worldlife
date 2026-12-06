import {createLocalCoordinates,safeTeleport} from './geo-engine.js';
import {installBuildingInspector} from './building-inspector.js';
import {MARKER_TYPES as TYPES,parseImportedMarkers} from './marker-parser.js';
import './place-markers.css';

export {parseImportedMarkers};
const STORAGE_KEY='seoullife-place-markers-v1';

export function readPlaceMarkers() {
  try {
    const records=JSON.parse(localStorage.getItem(STORAGE_KEY)??'[]');
    return Array.isArray(records)?records.filter(marker=>marker && typeof marker.name==='string'
      && Number.isFinite(marker.lat)&&Number.isFinite(marker.lon)):[];
  } catch {return [];}
}

export function installPlaceMarkers(game,{onRunMystery,onRunEraMystery,onRunTutorial,eraEngine,playerVehicle,phoneBooth}={}) {
  const panel=document.createElement('aside');
  panel.className='seoul-markers';
  panel.setAttribute('aria-label','개발자 탐험 모드');
  panel.hidden=true;
  panel.innerHTML=`
    <header><strong>개발자 탐험 모드</strong><button type="button" data-close>닫기</button></header>
    <output data-location aria-label="답사 위치"></output>
    <button type="button" data-copy-coords>현재 좌표 복사</button>
    <form>
      <label>장소 이름 <input name="markerName" required maxlength="80"></label>
      <label>유형 <select name="type"></select></label>
      <label>메모 <textarea name="note" maxlength="500" rows="2"></textarea></label>
      <button type="submit">현재 위치 저장</button>
    </form>
    <label>저장된 장소 <select data-list></select></label>
    <div class="seoul-marker-actions">
      <button type="button" data-go>이동</button>
      <button type="button" data-update>선택 수정</button>
      <button type="button" data-delete>삭제</button>
      <button type="button" data-export>내보내기</button>
      <label class="file"><span>가져오기</span><input type="file" data-import accept=".json,application/json"></label>
    </div>
    <button type="button" data-run-mystery>테스트 이벤트 실행 (잃어버린 편지)</button>
    <button type="button" data-run-era-mystery>시대전환 이벤트 (1988년의 전화)</button>
    <button type="button" data-run-tutorial>튜토리얼 다시 시작</button>
    <div class="seoul-dev-era" style="margin-top:6px">
      <label>시대 전환 <select data-dev-era></select></label>
      <label>차량 모델 <select data-dev-car-model></select></label>
      <div class="seoul-marker-actions">
        <button type="button" data-spawn-car>차량 생성</button>
        <button type="button" data-remove-car>차량 제거</button>
        <button type="button" data-export-cars>차량 JSON</button>
        <button type="button" data-move-booth>공중전화 여기로 배치</button>
      </div>
    </div>
    <small data-status role="status"></small>`;
  document.body.append(panel);
  installBuildingInspector(panel,game);
  const form=panel.querySelector('form');
  const list=panel.querySelector('[data-list]');
  const status=panel.querySelector('[data-status]');
  const location=panel.querySelector('[data-location]');
  form.elements.type.replaceChildren(...Object.entries(TYPES).map(([value,label])=>new Option(label,value)));
  let records=readPlaceMarkers();
  let timer, rafId=0, fps=0, frames=0, fpsStart=0;
  function measureFps(now) {
    if(panel.hidden) {rafId=0;return;}
    if(!fpsStart) fpsStart=now;
    frames++;
    const elapsed=now-fpsStart;
    if(elapsed>=500) {
      fps=Math.round(frames*1000/elapsed);
      frames=0;
      fpsStart=now;
    }
    rafId=requestAnimationFrame(measureFps);
  }
  function refresh() {
    const world=game.world;
    const coords=createLocalCoordinates(world?.scene);
    if(!coords) {location.textContent='위경도가 있는 지역을 생성하세요.';return null;}
    const {x,y,z}=game.player.position;
    const geo=coords.toWgs84(x,z);
    const groundY=world.surface.heightAt(x,z);
    const direction=game.camera.getWorldDirection(game.camera.position.clone());
    const heading=degrees(Math.atan2(Math.sin(game.player.rotation.y),-Math.cos(game.player.rotation.y)));
    const cameraHeading=degrees(Math.atan2(direction.x,-direction.z));
    const renderInfo=game.renderer?.info?.render;
    const calls=renderInfo?.calls??0;
    const triangles=renderInfo?.triangles??0;
    const eraLabel=eraEngine?` · ${eraEngine.getEraId()}년`:'';
    const car=playerVehicle?.getDrivingVehicle()||playerVehicle?.getVehicles()?.[0];
    const carInfo=car?`\n차량 ${car.label}: X ${car.x.toFixed(1)} · Z ${car.z.toFixed(1)} (${car.status})`:'';
    location.textContent=`${world.scene.name}${eraLabel}\n${geo.lat.toFixed(7)}, ${geo.lon.toFixed(7)}\nX ${x.toFixed(1)} · Y ${y.toFixed(1)} · Z ${z.toFixed(1)} m\n지형 높이 ${groundY.toFixed(1)}m · FPS ${fps||'—'}\n드로우 ${calls} · 폴리곤 ${triangles.toLocaleString()}\n캐릭터 ${heading.toFixed(0)}° · 카메라 ${cameraHeading.toFixed(0)}°${carInfo}`;
    return {...geo,region:world.scene.name,eraId:eraEngine?.getEraId?.()??'2026',playerHeading:heading,cameraDirection:direction.toArray(),
      time:document.getElementById('time-label')?.textContent??'15:00',
      weather:document.getElementById('weather')?.value??'clear',
      local:{x,y,z},groundY};
  }
  function degrees(angle) {return (angle*180/Math.PI+360)%360;}
  function persist(next,selectedIndex) {
    try {localStorage.setItem(STORAGE_KEY,JSON.stringify(next));}
    catch {status.textContent='이 브라우저에 마커를 저장할 수 없습니다.';return false;}
    records=next;
    render(selectedIndex);
    window.dispatchEvent(new Event('seoul-place-markers-change'));
    return true;
  }
  function render(index) {
    list.replaceChildren(...records.map((item,i)=>new Option(`${TYPES[item.type]??'장소'} · ${item.name}`,String(i))));
    if(index!=null&&records[index]) list.value=String(index);
    for(const button of panel.querySelectorAll('[data-go],[data-update],[data-delete],[data-export]')) button.disabled=!records.length;
  }
  function toggle(open) {
    panel.hidden=!open;
    clearInterval(timer);
    if(rafId) {cancelAnimationFrame(rafId);rafId=0;}
    if(open) {
      frames=0;fpsStart=0;fps=0;
      rafId=requestAnimationFrame(measureFps);
      refresh();
      timer=setInterval(refresh,350);
    }
  }
  window.addEventListener('keydown',event=>{
    if(event.code!=='F2'||event.repeat) return;
    event.preventDefault();
    toggle(panel.hidden);
  });
  panel.querySelector('[data-close]').onclick=()=>toggle(false);
  panel.querySelector('[data-copy-coords]').onclick=async()=>{
    const point=refresh();
    if(!point) return;
    const text=`${point.lat.toFixed(7)}, ${point.lon.toFixed(7)}`;
    try {
      await navigator.clipboard.writeText(text);
      status.textContent=`좌표를 복사했습니다 (${text}).`;
    } catch {
      status.textContent=text;
    }
  };
  list.onchange=()=>{
    const marker=records[Number(list.value)];
    if(!marker) return;
    form.elements.markerName.value=marker.name;
    form.elements.type.value=TYPES[marker.type]?marker.type:'landmark';
    form.elements.note.value=marker.note??'';
  };
  form.onsubmit=event=>{
    event.preventDefault();
    const point=refresh(), name=form.elements.markerName.value.trim();
    if(!point||!name) {status.textContent='이름과 위경도가 있는 위치가 필요합니다.';return;}
    const next=[...records,{id:crypto.randomUUID(),name,type:form.elements.type.value,note:form.elements.note.value.trim(),...point}];
    if(persist(next,next.length-1)) status.textContent=`‘${name}’ 위치를 저장했습니다.`;
  };
  panel.querySelector('[data-update]').onclick=()=>{
    const index=Number(list.value), marker=records[index];
    if(!marker) return;
    const name=form.elements.markerName.value.trim()||marker.name;
    const next=records.map((item,i)=>i===index?{...item,name,type:form.elements.type.value,note:form.elements.note.value.trim()}:item);
    if(persist(next,index)) status.textContent=`‘${name}’ 마커를 수정했습니다.`;
  };
  panel.querySelector('[data-delete]').onclick=()=>{
    const index=Number(list.value), marker=records[index];
    if(!marker) return;
    const next=records.filter((_,i)=>i!==index);
    if(persist(next,Math.max(0,index-1))) status.textContent=`‘${marker.name}’ 마커를 삭제했습니다.`;
  };
  panel.querySelector('[data-import]').onchange=async event=>{
    const file=event.target.files?.[0];
    if(!file) return;
    try {
      const imported=parseImportedMarkers(JSON.parse(await file.text()));
      const next=[...records,...imported];
      if(persist(next,next.length-1)) status.textContent=`마커 ${imported.length}개를 가져왔습니다.`;
    } catch(error) {status.textContent=error.message;}
    finally {event.target.value='';}
  };
  panel.querySelector('[data-run-mystery]').onclick=()=>{
    onRunMystery?.();
    status.textContent='테스트 이벤트(잃어버린 편지)를 시작했습니다.';
  };
  panel.querySelector('[data-run-era-mystery]').onclick=()=>{
    onRunEraMystery?.();
    status.textContent='시대전환 이벤트(1988년의 전화)를 시작했습니다.';
  };
  panel.querySelector('[data-run-tutorial]').onclick=()=>{
    onRunTutorial?.();
    status.textContent='튜토리얼을 처음부터 다시 시작했습니다.';
  };
  const devEra=panel.querySelector('[data-dev-era]');
  if(eraEngine && devEra) {
    devEra.replaceChildren(...eraEngine.listEras().map(e=>new Option(`${e.year}년 · ${e.name}`,e.id)));
    devEra.value=eraEngine.getEraId();
    devEra.onchange=()=>{eraEngine.setEra(devEra.value);status.textContent=`${devEra.value}년 테마로 전환했습니다.`;};
  }
  const devCarModel=panel.querySelector('[data-dev-car-model]');
  if(devCarModel) {
    devCarModel.replaceChildren(...['sedan','taxi','suv','hatchback','crossover','van'].map(m=>new Option(m,m)));
  }
  panel.querySelector('[data-spawn-car]').onclick=async()=>{
    if(!playerVehicle||!game.world) return;
    const p=game.player.position;
    await playerVehicle.spawnVehicle(devCarModel.value,p.x+4,p.z-4,game.player.rotation.y,'Available');
    status.textContent=`${devCarModel.value} 차량을 생성했습니다.`;
  };
  panel.querySelector('[data-remove-car]').onclick=()=>{
    if(playerVehicle?.removeActive()) status.textContent='차량을 제거했습니다.';
  };
  panel.querySelector('[data-export-cars]').onclick=()=>{
    if(!playerVehicle) return;
    const data={format:'seoul-life-vehicles-v1',eraId:eraEngine?.getEraId?.()??'2026',vehicles:playerVehicle.exportVehicles()};
    const href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=href;
    link.download='seoul-life.vehicles.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(href),1000);
  };
  panel.querySelector('[data-move-booth]').onclick=()=>{
    const point=refresh();
    if(!point||!phoneBooth) return;
    phoneBooth.moveBoothTo(point.lat,point.lon);
    status.textContent='공중전화박스를 현재 위치로 이동했습니다.';
  };
  panel.querySelector('[data-go]').onclick=()=>{
    const marker=records[Number(list.value)];
    const result=safeTeleport(game,marker.lat,marker.lon,document.getElementById('policy').value);
    status.textContent=result.ok?'저장한 장소로 이동했습니다.':
      result.reason==='out-of-bounds'?'저장한 장소가 현재 지역 범위 밖에 있습니다.':'이동 가능한 위치를 찾지 못했습니다.';
    refresh();
    if(result.ok) game.canvas.focus();
  };
  panel.querySelector('[data-export]').onclick=()=>{
    const data={format:'seoul-life-markers-v1',markers:records};
    const href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=href;
    link.download='seoul-life.markers.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(href),1000);
  };
  render();
}
