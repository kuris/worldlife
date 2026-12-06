export const REGION_FORMAT='seoul-life-region-v1';
const STORAGE_KEY='seoullife-region-presets-v1';
export const DEFAULT_REGION_PRESET={
  format:REGION_FORMAT,
  id:'nowon-junggye',
  name:'서울 노원구 중계동',
  country:'KR',
  episode:'중계동 산책',
  center:{lat:37.6495966,lon:127.07922755},
  size:920,
  theme:'korean-city',
  start:{name:'진로대림아파트',lat:37.6485385,lon:127.0817154},
  destination:{name:'은행사거리',lat:37.6506547,lon:127.0767397}
};

export function parseRegionPreset(value) {
  const center=value?.center;
  const name=typeof value?.name==='string'?value.name.trim():'';
  if(value?.format!==REGION_FORMAT || !name || name.length>80
    || !Number.isFinite(center?.lat) || Math.abs(center.lat)>=85
    || !Number.isFinite(center?.lon) || Math.abs(center.lon)>180
    || !Number.isInteger(value.size) || value.size<100 || value.size>1000) {
    throw new Error('이름과 유효한 위경도, 100–1000m 범위가 필요합니다.');
  }
  const parsed={
    format:REGION_FORMAT,name,center:{lat:center.lat,lon:center.lon},size:value.size,
    theme:value.theme==='original'?'original':'korean-city'
  };
  if(typeof value.id==='string'&&value.id.trim()) parsed.id=value.id.trim();
  if(typeof value.country==='string'&&value.country.trim()) parsed.country=value.country.trim();
  if(typeof value.episode==='string'&&value.episode.trim()) parsed.episode=value.episode.trim();
  if(Number.isFinite(value.start?.lat)&&Number.isFinite(value.start?.lon)) {
    parsed.start={name:String(value.start.name??''),lat:value.start.lat,lon:value.start.lon};
  }
  if(Number.isFinite(value.destination?.lat)&&Number.isFinite(value.destination?.lon)) {
    parsed.destination={name:String(value.destination.name??''),lat:value.destination.lat,lon:value.destination.lon};
  }
  return parsed;
}

export function installRegionPresets(host) {
  host.innerHTML=`
    <details>
      <summary>지역 프리셋</summary>
      <label>프리셋 이름 <input data-preset-name maxlength="80"></label>
      <button type="button" data-save-preset>생성 입력 저장</button>
      <label>저장된 지역 <select data-preset-list></select></label>
      <div class="seoul-preset-actions">
        <button type="button" data-restore-preset>불러오기</button>
        <button type="button" data-export-preset>JSON 내보내기</button>
      </div>
      <label>JSON 가져오기 <input data-import-preset type="file" accept=".json,application/json"></label>
      <small data-preset-status role="status"></small>
    </details>`;
  const field=id=>document.getElementById(id);
  const name=host.querySelector('[data-preset-name]');
  const list=host.querySelector('[data-preset-list]');
  const status=host.querySelector('[data-preset-status]');
  const jsonFile=host.querySelector('[data-import-preset]');
  let records=[];
  try {
    const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)??'[]');
    if(Array.isArray(saved)) records=saved.map(parseRegionPreset);
  } catch {
    status.textContent='저장된 프리셋을 읽을 수 없습니다.';
  }
  if(!records.some(item=>item.id===DEFAULT_REGION_PRESET.id||item.name===DEFAULT_REGION_PRESET.name)) {
    records=[DEFAULT_REGION_PRESET,...records];
  }
  function render(selected) {
    list.replaceChildren(...records.map((preset,index)=>new Option(preset.name,String(index))));
    if(selected!=null) list.value=String(selected);
    for(const button of host.querySelectorAll('[data-restore-preset],[data-export-preset]')) button.disabled=!records.length;
  }
  function save(preset) {
    const same=records.findIndex(item=>JSON.stringify(item)===JSON.stringify(preset));
    if(same>=0) {render(same);return;}
    const next=[...records,preset];
    localStorage.setItem(STORAGE_KEY,JSON.stringify(next));
    records=next;
    render(records.length-1);
  }
  function restore(preset) {
    name.value=preset.name;
    field('lat').value=String(preset.center.lat);
    field('lon').value=String(preset.center.lon);
    field('size').value=String(preset.size);
    // Select the next generation preset without changing the running scene.
    field('preset').value=preset.theme==='original'?'japan-city':'korean-city';
    field('panel').classList.remove('closed');
    status.textContent='생성 입력을 복원했습니다. 왼쪽에서 도시를 생성할 수 있습니다.';
  }
  host.querySelector('[data-save-preset]').onclick=()=>{
    try {
      save(parseRegionPreset({format:REGION_FORMAT,name:name.value,center:{
        lat:field('lat').valueAsNumber,lon:field('lon').valueAsNumber
      },size:field('size').valueAsNumber,theme:field('preset').value==='japan-city'?'original':'korean-city'}));
      status.textContent='이 브라우저에 지역 설정을 저장했습니다.';
    } catch(error) {status.textContent=error.message;}
  };
  host.querySelector('[data-restore-preset]').onclick=()=>restore(records[Number(list.value)]);
  host.querySelector('[data-export-preset]').onclick=()=>{
    const preset=records[Number(list.value)];
    const blob=new Blob([JSON.stringify(preset,null,2)+'\n'],{type:'application/json'});
    const href=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=href;
    link.download=preset.name.replace(/[\\/:*?"<>|]/g,'-')+'.region.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(href),1000);
  };
  jsonFile.onchange=async()=>{
    const file=jsonFile.files[0];
    if(!file) return;
    try {
      if(file.size>65536) throw new Error('지역 프리셋 파일은 64KB 이하여야 합니다.');
      const preset=parseRegionPreset(JSON.parse(await file.text()));
      save(preset);
      restore(preset);
    } catch(error) {status.textContent=error.message;}
    finally {jsonFile.value='';}
  };
  render();
}
