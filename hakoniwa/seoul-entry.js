import { boot } from './src/app.js';
import { placeOf } from './src/landmarks.js';
import { createJunggyeRaw } from './junggye-data.js';
import { installGeoPanel } from './geo-panel.js';
import { installPlaceMarkers } from './place-markers.js';
import { installMinimap } from './minimap.js';
import { createEpisodeMenu,connectWalkEpisode } from './episode.js';
import { loadDefaultAvatar } from './default-avatar.js';
import { installStreetAudio } from './street-audio.js';
import { createStreetFurnitureSystem } from './street-furniture.js';
import { createTrafficSystem } from './traffic-system.js';
import { createPedestrianSystem } from './pedestrian-system.js';
import { createMysteryAdapter } from './mystery-adapter.js';
import { installInteractionSystem } from './interaction-system.js';
import { installCharacterManager } from './character-manager.js';
import { installMobileControls } from './mobile-controls.js';
import { createGoalBeacon } from './goal-beacon.js';
import { createEraEngine } from './era-engine.js';
import { createPlayerVehicleSystem } from './player-vehicle.js';
import { createTutorialSystem } from './tutorial.js';
import { createPhoneBoothSystem } from './phone-booth.js';
import { createShopInteriorSystem } from './shop-interior.js';
import { createEunhaengsageoriPilot } from './eunhaengsageori-pilot.js';
import { createKoreanCityEngine } from './korean-city-engine.js';
import { installKoreaPlaces } from './korea-places.js';
import audio from '../data/nowon/junggye/audio.json';
import lostLetterScenario from '../data/nowon/junggye/scenario-lost-letter.json';
import eraCallScenario from '../data/nowon/junggye/scenario-1988-call.json';
import regionConfig from '../data/nowon/junggye/region.json';
import route from '../data/nowon/junggye/route.json';
import map from '../data/nowon/junggye/raw/overpass.json';
import land from '../data/nowon/junggye/raw/land-use.json';

const options=new URLSearchParams(location.search);
const comparison=options.get('upstream')==='1';
const korean=!comparison && options.get('theme')!=='original';
const raw=comparison?null:createJunggyeRaw(route,map,land,{includeSupplement:options.get('buildings')!=='osm'});
const menu=raw && options.get('autostart')!=='1'?createEpisodeMenu():null;
if(raw) {
  document.body.classList.add('seoul-hide-debug');
  globalThis.HAKONIWA_START={raw,lang:'en',extraPresets:['korean-city'],preset:korean?'korean-city':'japan-city'};
}
try {
  await boot();
  if(!comparison && globalThis.hakoniwa) {
    const {game,state}=globalThis.hakoniwa;
    try {
      await loadDefaultAvatar(game);
    } catch(error) {
      console.warn('Could not load the default avatar. Using the built-in preview character.',error);
      document.getElementById('status').textContent='기본 캐릭터를 불러오지 못해 임시 캐릭터로 시작합니다.';
    }
    const furniture=createStreetFurnitureSystem(game);
    const cityEngine=createKoreanCityEngine(game);
    const pilot=createEunhaengsageoriPilot(game);
    const traffic=createTrafficSystem(game);
    const pedestrians=createPedestrianSystem(game);
    let playerVehicleRef=null;
    const panelEra=document.getElementById('seoul-era');
    const eraEngine=createEraEngine(game,{onEraChange:era=>{
      traffic.setEra(era.id);
      playerVehicleRef?.setEra(era.id);
      if(panelEra) panelEra.value=era.id;
    }});
    if(panelEra) {
      panelEra.replaceChildren(...eraEngine.listEras().map(e=>new Option(`${e.year}년 · ${e.name}`,e.id)));
      panelEra.value=eraEngine.getEraId();
      panelEra.onchange=()=>eraEngine.setEra(panelEra.value);
    }
    traffic.setEra(eraEngine.getEraId());
    const audioController=installStreetAudio(game,menu?.querySelector('[data-start-walk]'),
      ()=>state.raw===raw?audio.music:{},
      {getNearestVehicleDistance:(x,z)=>traffic.getNearestVehicleDistance(x,z),getEraId:()=>eraEngine.getEraId()});
    const beacon=createGoalBeacon(game);
    const phoneBooth=createPhoneBoothSystem(game,{
      eraEngine,
      initialCoords:regionConfig.payphone?{lat:regionConfig.payphone.lat,lon:regionConfig.payphone.lon}:undefined,
      supportedYears:regionConfig.payphone?.supportedYears,
      onAudioCue:kind=>audioController.playCue(kind)
    });
    const shopInterior=createShopInteriorSystem(game,{
      eraEngine,
      onAudioCue:kind=>audioController.playCue(kind)
    });
    const goalPos=placeOf(raw,route.destination.lat,route.destination.lon);
    const playerVehicle=createPlayerVehicleSystem(game,{
      goalProvider:()=>goalPos?{x:goalPos[0],z:goalPos[1]}:null,
      obstaclesProvider:()=>traffic.getObstacles(),
      onDriveAudio:state=>audioController.syncVehicleAudio(state)
    });
    playerVehicleRef=playerVehicle;
    playerVehicle.setEra(eraEngine.getEraId());
    traffic.setOnBoard(claimed=>playerVehicle.boardFromTraffic(claimed));
    const tutorial=createTutorialSystem(game,{
      playerVehicle,
      beacon,
      goalPos:goalPos?{x:goalPos[0],z:goalPos[1]}:null
    });
    const mystery=createMysteryAdapter(game,lostLetterScenario,{onCue:kind=>audioController.playCue(kind),beacon,eraEngine});
    const interactions=installInteractionSystem(game,[playerVehicle,traffic,shopInterior,phoneBooth,mystery,furniture,pedestrians],{
      onVoice:path=>audioController.playVoice(path),
      onTrigger:item=>tutorial.notifyInteraction(item)
    });
    const characterManager=installCharacterManager(game,{pedestrians,traffic});
    const mobileControls=installMobileControls(game,{playerVehicle});
    characterManager.reapply();
    installGeoPanel(game);
    installPlaceMarkers(game,{
      onRunMystery:()=>mystery.start(lostLetterScenario),
      onRunEraMystery:()=>mystery.start(eraCallScenario),
      onRunTutorial:()=>tutorial.start(true),
      eraEngine,
      playerVehicle,
      phoneBooth
    });
    installMinimap(game,()=>state.raw===raw?route:null,()=>beacon.getTarget(),()=>shopInterior.getOutdoorPosition());
    globalThis.hakoniwa.audio=audioController;
    globalThis.hakoniwa.cityEngine=cityEngine;
    globalThis.hakoniwa.pilot=pilot;
    globalThis.hakoniwa.setQuality=level=>{
      const q=game.setQuality(level);
      cityEngine.setQuality(q);
      pilot.setQuality(q);
      const qEl=document.getElementById('quality');
      if(qEl) qEl.value=q;
      return q;
    };
    const qualityEl=document.getElementById('quality');
    if(qualityEl) qualityEl.onchange=()=>globalThis.hakoniwa.setQuality(qualityEl.value);
    const koreaPlaces=installKoreaPlaces({game,state,localRaw:raw,eraEngine,setQuality:globalThis.hakoniwa.setQuality});
    globalThis.hakoniwa.koreaPlaces=koreaPlaces;
    globalThis.hakoniwa.phase2={pedestrians,traffic,furniture,cityEngine,pilot,koreaPlaces,mystery,interactions,characterManager,beacon,eraEngine,playerVehicle,tutorial,phoneBooth,shopInterior};
    let lastTick=performance.now();
    function tickPhase2(now) {
      const dt=Math.min(0.05,Math.max(0,(now-lastTick)/1000));
      lastTick=now;
      if(game.world) {
        eraEngine.update(dt);
        phoneBooth.update();
        shopInterior.update(dt);
        furniture.update();
        cityEngine.update(dt);
        pilot.update(dt);
        traffic.update(dt);
        pedestrians.update(dt);
        playerVehicle.update(dt);
        mobileControls?.setDriving(Boolean(playerVehicle.getDrivingVehicle()));
        mystery.update(dt);
        tutorial.update(dt);
        interactions.update();
        beacon.update(dt);
      }
      requestAnimationFrame(tickPhase2);
    }
    requestAnimationFrame(tickPhase2);
  }
  if(raw && globalThis.hakoniwa.state.world) {
    const {game,state}=globalThis.hakoniwa;
    const jinroStart=placeOf(raw,route.start.lat,route.start.lon);
    const eunhaengStart=[-233.5,-101.5];
    const spotParam=options.get('spot');
    const initialPos=spotParam==='jinro'?jinroStart:eunhaengStart;
    game.goTo(...initialPos);
    if(spotParam!=='jinro') {
      globalThis.hakoniwa.phase2?.beacon?.hide?.();
      game.setHeading?.(Math.atan2(50.5,-48.5));
    }
    const timeParam=options.get('time');
    const weatherParam=options.get('weather');
    const seasonParam=options.get('season');
    const eraParam=options.get('era');
    const qualityParam=options.get('quality');
    const TIME_MAP={morning:'7.5',day:'12',evening:'17.6',night:'21'};
    if(eraParam && globalThis.hakoniwa.phase2?.eraEngine) {
      globalThis.hakoniwa.phase2.eraEngine.setEra(eraParam);
    }
    if(timeParam || weatherParam || seasonParam) {
      const tEl=document.getElementById('time');
      const wEl=document.getElementById('weather');
      const sEl=document.getElementById('season');
      if(timeParam && tEl) {
        tEl.value=TIME_MAP[timeParam]??timeParam;
        tEl.dispatchEvent(new Event('input'));
      }
      if(weatherParam && wEl) wEl.value=weatherParam;
      if(seasonParam && sEl) sEl.value=seasonParam;
      const trigger=wEl || sEl || tEl;
      trigger?.dispatchEvent(new Event('change'));
    }
    if(qualityParam) {
      setTimeout(()=>globalThis.hakoniwa.setQuality?.(qualityParam),150);
    }
    const placeParam=options.get('place');
    if(placeParam && placeParam!=='eunhaengsageori' && globalThis.hakoniwa.koreaPlaces) {
      const targetPlace=globalThis.hakoniwa.koreaPlaces.getById(placeParam);
      if(targetPlace) {
        setTimeout(()=>globalThis.hakoniwa.koreaPlaces.goToPlace(targetPlace,{applyRecommended:!timeParam && !weatherParam}),300);
      }
    }
    connectWalkEpisode(menu,globalThis.hakoniwa,raw,route,{
      onStartTutorial:()=>globalThis.hakoniwa.phase2?.tutorial.start(true),
      onStartMystery:()=>globalThis.hakoniwa.phase2?.mystery.start(lostLetterScenario),
      onStartEraMystery:()=>globalThis.hakoniwa.phase2?.mystery.start(eraCallScenario),
      beacon:globalThis.hakoniwa.phase2?.beacon,
      isMysteryActive:()=>Boolean(globalThis.hakoniwa.phase2?.mystery.getState().active),
      isTutorialActive:()=>Boolean(globalThis.hakoniwa.phase2?.tutorial.isActive()),
      eraEngine:globalThis.hakoniwa.phase2?.eraEngine
    });
    const reset=document.getElementById('reset');
    const upstreamReset=reset.onclick;
    reset.onclick=event=>{
      if(state.raw!==raw) return upstreamReset.call(reset,event);
      game.goTo(...initialPos);
      game.canvas.focus();
    };
  }
  else if(menu) menu.querySelector('[data-load]').textContent='중계동 지도를 준비하지 못했습니다. 페이지를 새로고침해 주세요.';
} catch(error) {
  document.getElementById('status').textContent='Could not start. '+error.message;
  console.error(error);
  if(menu) menu.querySelector('[data-load]').textContent='게임을 시작하지 못했습니다. 페이지를 새로고침해 주세요.';
}
