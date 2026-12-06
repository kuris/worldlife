import { createLocalCoordinates,safeTeleport } from './geo-engine.js';
import { createRegionMap } from './region-map.js';
import { installRegionPresets } from './region-presets.js';
import './geo-panel.css';

export function installGeoPanel(game) {
  const panel=document.createElement('details');
  panel.className='seoul-geo';
  panel.innerHTML=`
    <summary>위치 · 좌표</summary>
    <section>
      <output data-position aria-label="현재 위경도 및 월드 좌표"></output>
      <button type="button" data-copy>현재 위경도 복사</button>
      <form>
        <label>위도 <input name="lat" type="number" step="any" min="-90" max="90" required></label>
        <label>경도 <input name="lon" type="number" step="any" min="-180" max="180" required></label>
        <button type="submit">위치로 이동</button>
      </form>
      <small data-status role="status" aria-live="polite"></small>
      <div data-map-host></div>
      <div data-preset-host></div>
    </section>`;
  document.body.append(panel);
  const position=panel.querySelector('[data-position]');
  const status=panel.querySelector('[data-status]');
  const form=panel.querySelector('form');
  const regionMap=createRegionMap(panel.querySelector('[data-map-host]'),game);
  installRegionPresets(panel.querySelector('[data-preset-host]'));
  const current=()=>{
    const p=game.player.position;
    const coordinates=createLocalCoordinates(game.world?.scene);
    if(!coordinates) return null;
    const {lat,lon}=coordinates.toWgs84(p.x,p.z);
    return {gps:`${lat.toFixed(7)}, ${lon.toFixed(7)}`,xyz:`X ${p.x.toFixed(1)} · Y ${p.y.toFixed(1)} · Z ${p.z.toFixed(1)} m`};
  };
  const refresh=()=>{
    const point=current();
    position.textContent=point?`${point.gps}\n${point.xyz}`:'지역을 생성하면 좌표가 표시됩니다.';
    regionMap.update();
  };
  let interval;
  panel.addEventListener('toggle',()=>{
    clearInterval(interval);
    if(panel.open) {
      refresh();
      interval=setInterval(refresh,250);
    }
  });
  panel.querySelector('[data-copy]').onclick=async()=>{
    const point=current();
    if(!point) return;
    try {
      await navigator.clipboard.writeText(point.gps);
      status.textContent='위경도를 복사했습니다.';
    } catch {
      status.textContent=point.gps;
    }
  };
  form.onsubmit=event=>{
    event.preventDefault();
    const result=safeTeleport(game,form.elements.lat.valueAsNumber,form.elements.lon.valueAsNumber,document.getElementById('policy').value);
    const messages={invalid:'유효한 위도와 경도를 입력하세요.',blocked:'이 위치 근처에서 이동할 수 있는 지점을 찾지 못했습니다.',
      'no-world':'먼저 지역을 생성하세요.','out-of-bounds':'현재 생성 범위 밖입니다. 해당 좌표를 중심으로 새 지역을 생성할 수 있습니다.'};
    status.textContent=result.ok
      ? result.offset>.01?`인근 이동 가능 위치로 이동했습니다 (${result.offset.toFixed(1)}m).`:'입력한 좌표로 이동했습니다.'
      : messages[result.reason];
    refresh();
    if(result.ok) game.canvas.focus();
  };
}
