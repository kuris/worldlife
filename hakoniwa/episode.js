import {placeOf} from './src/landmarks.js';
import './episode.css';

export function createEpisodeMenu() {
  const menu=document.createElement('section');
  menu.className='seoul-start is-loading';
  menu.setAttribute('aria-label','서울 라이프 시작 화면');
  menu.innerHTML=`
    <div class="seoul-start-card">
      <p>SEOUL LIFE</p>
      <h1>서울 라이프</h1>
      <p class="seoul-episode-title">익숙한 거리, 새로운 이야기.</p>
      <button type="button" data-start-walk disabled>새 게임 (튜토리얼)</button>
      <div class="seoul-start-options">
        <button type="button" data-open="free" disabled>자유 탐험</button>
        <button type="button" data-open="mystery" disabled>미스터리: 잃어버린 편지</button>
        <button type="button" data-open="era-mystery" disabled>시대전환: 1988년의 전화</button>
        <button type="button" data-open="engine" disabled>지역 · 시대 · 설정</button>
        <button type="button" data-open="geo" disabled>위치 · 좌표 선택</button>
      </div>
      <div class="seoul-era-picker" style="margin-top:10px;display:flex;gap:6px;align-items:center;font-size:12px">
        <label style="margin:0;flex:1">시대 선택 <select data-start-era></select></label>
        <label style="margin:0;display:flex;gap:4px;align-items:center"><input type="checkbox" data-start-filter checked> 시대 필터</label>
      </div>
      <details><summary>조작 방법</summary><p>도보: WASD 이동 · Shift 달리기 · Space 점프 · E 조사/탑승<br>차량: W/S 가속·후진 · A/D 조향 · Space 브레이크 · V 시점 · R 복구 · E 하차<br>기타: F2 개발자 모드 · H 사진 모드</p></details>
      <details><summary>출처 및 라이선스</summary><p>지도 © OpenStreetMap (ODbL) · 건물 보강 Overture Maps<br>기반 엔진 HakoniwaCity (MIT) · 환경 참고 Seoultrain (MIT)<br>캐릭터·차량 Quaternius / Worldhood (CC0 1.0 / MIT)</p></details>
      <div class="seoul-load-box">
        <p data-load role="status">중계동 지도를 불러오는 중입니다...</p>
        <div class="seoul-load-bar" aria-hidden="true"><div class="seoul-load-fill"></div></div>
        <p data-load-tip></p>
      </div>
    </div>`;
  document.body.append(menu);
  const tips=[
    '진로대림아파트 앞 공중전화에서 1988년과 1900년으로 시간여행을 떠날 수 있습니다.',
    '골목의 안경원·빵집 상점에 가까이 가서 [E]를 누르면 실내로 들어갈 수 있습니다.',
    '길가의 차량에 다가가 [E]를 누르면 직접 운전하고 시점도 바꿀 수 있습니다.',
    '1900년대로 이동하면 말과 소, 마차가 다니는 옛 중계동 풍경이 펼쳐집니다.'
  ];
  const tipEl=menu.querySelector('[data-load-tip]');
  let tipIdx=0;
  if(tipEl) tipEl.textContent=`TIP · ${tips[0]}`;
  const tipTimer=setInterval(()=>{
    if(!menu.classList.contains('is-loading')||!tipEl) { clearInterval(tipTimer); return; }
    tipIdx=(tipIdx+1)%tips.length;
    tipEl.textContent=`TIP · ${tips[tipIdx]}`;
  },2200);
  menu._stopLoadTips=()=>clearInterval(tipTimer);
  // The engine keeps its original input listeners. Capture gameplay keys
  // while the start overlay owns focus, without intercepting Tab or Enter.
  const lock=event=>{
    if(!menu.hidden && /^(Key[WASDH]|Arrow|Shift|Space)/.test(event.code) && !menu.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  window.addEventListener('keydown',lock,true);
  return menu;
}

export function connectWalkEpisode(menu,{game,state},raw,route,{onStartTutorial,onStartMystery,onStartEraMystery,beacon,isMysteryActive,isTutorialActive,eraEngine}={}) {
  const start=placeOf(raw,route.start.lat,route.start.lon);
  const goal=placeOf(raw,route.destination.lat,route.destination.lon);
  const CAMERA_ORDER=['follow','first','quarter','orbit'];
  const CAMERA_LABELS={follow:'3인칭',first:'1인칭',quarter:'쿼터뷰',orbit:'자유 시점'};
  const WEATHER_LABELS={clear:'맑음',after:'비 갠 뒤',cloudy:'흐림',rain:'비',fog:'안개',snow:'눈'};
  const hud=document.createElement('aside');
  hud.className='seoul-walk-status';
  hud.hidden=true;
  hud.innerHTML=`<strong>서울 노원구 중계동 · 중계동 산책</strong><span data-walk-text></span><small data-walk-meta></small>`;
  document.body.append(hud);
  const debugBtn=document.createElement('button');
  debugBtn.type='button';
  debugBtn.className='seoul-debug-toggle';
  debugBtn.textContent='설정 · 디버그';
  debugBtn.hidden=true;
  document.body.append(debugBtn);
  const setDebugVisible=visible=>{
    document.body.classList.toggle('seoul-hide-debug',!visible);
    if(visible) document.getElementById('panel')?.classList.remove('closed');
    debugBtn.textContent=visible?'디버그 숨기기':'설정 · 디버그';
  };
  debugBtn.onclick=()=>{
    setDebugVisible(document.body.classList.contains('seoul-hide-debug'));
    game.canvas.focus();
  };
  let entered=!menu,arrived=false;
  const hint=hud.querySelector('[data-walk-text]');
  const meta=hud.querySelector('[data-walk-meta]');
  const close=()=>{
    if(menu) menu.hidden=true;
    entered=true;
  };
  window.addEventListener('keydown',event=>{
    if(event.code!=='KeyV'||event.repeat||event.ctrlKey||event.metaKey||event.altKey) return;
    const tag=event.target?.tagName;
    if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT') return;
    if(menu && !menu.hidden) return;
    const current=game.cameraMode??'follow';
    const next=CAMERA_ORDER[(CAMERA_ORDER.indexOf(current)+1)%CAMERA_ORDER.length];
    game.setCamera(next);
  });
  if(menu) {
    menu.classList.remove('is-loading');
    menu._stopLoadTips?.();
    menu.querySelector('[data-load]').textContent='은행사거리에서 출발합니다.';
    for(const item of menu.querySelectorAll('button')) item.disabled=false;
    const eraSelect=menu.querySelector('[data-start-era]');
    const filterCheck=menu.querySelector('[data-start-filter]');
    if(eraEngine && eraSelect) {
      eraSelect.replaceChildren(...eraEngine.listEras().map(e=>new Option(`${e.year}년 · ${e.name}`,e.id)));
      eraSelect.value=eraEngine.getEraId();
      eraSelect.onchange=()=>eraEngine.setEra(eraSelect.value);
    }
    if(eraEngine && filterCheck) {
      filterCheck.checked=eraEngine.isFilterEnabled();
      filterCheck.onchange=()=>eraEngine.setFilterEnabled(filterCheck.checked);
    }
    menu.querySelector('[data-start-walk]').onclick=()=>{
      game.goTo(-233.5,-101.5);
      game.setHeading?.(Math.atan2(50.5,-48.5));
      arrived=true;
      beacon?.hide();
      close();
      document.getElementById('panel').classList.add('closed');
      onStartTutorial?.();
      game.canvas.focus();
    };
    menu.querySelector('[data-open=free]').onclick=()=>{
      game.goTo(-233.5,-101.5);
      game.setHeading?.(Math.atan2(50.5,-48.5));
      arrived=true;
      beacon?.hide();
      close();
      document.getElementById('panel').classList.add('closed');
      game.canvas.focus();
    };
    menu.querySelector('[data-open=mystery]').onclick=()=>{
      game.goTo(...start);
      arrived=false;
      close();
      document.getElementById('panel').classList.add('closed');
      onStartMystery?.();
      game.canvas.focus();
    };
    menu.querySelector('[data-open=era-mystery]').onclick=()=>{
      game.goTo(...start);
      arrived=false;
      close();
      document.getElementById('panel').classList.add('closed');
      onStartEraMystery?.();
      game.canvas.focus();
    };
    menu.querySelector('[data-open=engine]').onclick=()=>{
      close();
      setDebugVisible(true);
    };
    menu.querySelector('[data-open=geo]').onclick=()=>{
      close();
      document.querySelector('.seoul-geo').open=true;
    };
    menu.querySelector('[data-start-walk]').focus();
  }
  setInterval(()=>{
    hud.hidden=!entered||state.raw!==raw;
    debugBtn.hidden=hud.hidden;
    if(hud.hidden) return;
    const {x,z}=game.player.position;
    const distance=Math.hypot(x-goal[0],z-goal[1]);
    if(distance<=12) arrived=true;
    if(Math.hypot(x-start[0],z-start[1])<=3) arrived=false;
    if(!isMysteryActive?.() && !isTutorialActive?.()) {
      if(arrived) beacon?.hide();
      else beacon?.setTarget(goal[0],goal[1]);
    }
    hint.textContent=arrived?'은행사거리 도착 · 계속 산책할 수 있습니다.':`은행사거리까지 직선거리 ${Math.round(distance)}m`;
    const timeText=document.getElementById('time-label')?.textContent??'15:00';
    const weatherKey=document.getElementById('weather')?.value??'clear';
    const camLabel=CAMERA_LABELS[game.cameraMode??'follow']??'3인칭';
    const eraYear=eraEngine?.getEraId?.()??'2026';
    meta.textContent=`${eraYear}년 · ${timeText} · ${WEATHER_LABELS[weatherKey]??weatherKey} · 시점 ${camLabel} (V)`;
  },250);
}
