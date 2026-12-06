import {placeOf} from './src/landmarks.js';
import './episode.css';

export function createEpisodeMenu() {
  const menu=document.createElement('section');
  menu.className='seoul-start';
  menu.setAttribute('aria-label','서울 라이프 시작 화면');
  menu.innerHTML=`
    <div class="seoul-start-card">
      <p>SEOUL LIFE</p>
      <h1>서울 라이프</h1>
      <p class="seoul-episode-title">Episode 01 — 중계동 산책</p>
      <button type="button" data-start-walk disabled>중계동 산책 시작</button>
      <div class="seoul-start-options">
        <button type="button" data-open="mystery" disabled>미스터리 테스트: 잃어버린 편지</button>
        <button type="button" data-open="engine" disabled>지역 생성 · 환경 설정</button>
        <button type="button" data-open="geo" disabled>위치 · 좌표 설정</button>
      </div>
      <details><summary>조작 방법</summary><p>WASD 이동 · Shift 달리기 · Space 점프 · E 상호작용<br>마우스 시점 이동 · V 시점 전환 · F2 개발자 모드 · H 사진 모드</p></details>
      <details><summary>출처 및 라이선스</summary><p>지도 © OpenStreetMap (ODbL) · 건물 보강 Overture Maps<br>기반 엔진 HakoniwaCity (MIT) · 환경 참고 Seoultrain (MIT)<br>기본 캐릭터 Quaternius (CC0 1.0)</p></details>
      <p data-load role="status">중계동 지도를 불러오는 중입니다.</p>
    </div>`;
  document.body.append(menu);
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

export function connectWalkEpisode(menu,{game,state},raw,route,{onStartMystery,beacon,isMysteryActive}={}) {
  const start=placeOf(raw,route.start.lat,route.start.lon);
  const goal=placeOf(raw,route.destination.lat,route.destination.lon);
  const CAMERA_ORDER=['follow','first','quarter','orbit'];
  const CAMERA_LABELS={follow:'3인칭',first:'1인칭',quarter:'쿼터뷰',orbit:'자유 시점'};
  const WEATHER_LABELS={clear:'맑음',cloudy:'흐림',rain:'비',snow:'눈'};
  const hud=document.createElement('aside');
  hud.className='seoul-walk-status';
  hud.hidden=true;
  hud.innerHTML=`<strong>서울 노원구 중계동 · 중계동 산책</strong><span data-walk-text></span><small data-walk-meta></small>`;
  document.body.append(hud);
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
    menu.querySelector('[data-load]').textContent='진로대림아파트 앞에서 출발합니다.';
    for(const item of menu.querySelectorAll('button')) item.disabled=false;
    menu.querySelector('[data-start-walk]').onclick=()=>{
      game.goTo(...start);
      arrived=false;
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
    menu.querySelector('[data-open=engine]').onclick=()=>{
      close();
      document.getElementById('panel').classList.remove('closed');
    };
    menu.querySelector('[data-open=geo]').onclick=()=>{
      close();
      document.querySelector('.seoul-geo').open=true;
    };
    menu.querySelector('[data-start-walk]').focus();
  }
  setInterval(()=>{
    hud.hidden=!entered||state.raw!==raw;
    if(hud.hidden) return;
    const {x,z}=game.player.position;
    const distance=Math.hypot(x-goal[0],z-goal[1]);
    if(distance<=12) arrived=true;
    if(Math.hypot(x-start[0],z-start[1])<=3) arrived=false;
    if(!isMysteryActive?.()) {
      if(arrived) beacon?.hide();
      else beacon?.setTarget(goal[0],goal[1]);
    }
    hint.textContent=arrived?'은행사거리 도착 · 계속 산책할 수 있습니다.':`은행사거리까지 직선거리 ${Math.round(distance)}m`;
    const timeText=document.getElementById('time-label')?.textContent??'15:00';
    const weatherKey=document.getElementById('weather')?.value??'clear';
    const camLabel=CAMERA_LABELS[game.cameraMode??'follow']??'3인칭';
    meta.textContent=`${timeText} · ${WEATHER_LABELS[weatherKey]??weatherKey} · 시점 ${camLabel} (V)`;
  },250);
}
