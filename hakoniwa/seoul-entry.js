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
import audio from '../data/nowon/junggye/audio.json';
import lostLetterScenario from '../data/nowon/junggye/scenario-lost-letter.json';
import route from '../data/nowon/junggye/route.json';
import map from '../data/nowon/junggye/raw/overpass.json';
import land from '../data/nowon/junggye/raw/land-use.json';

const options=new URLSearchParams(location.search);
const comparison=options.get('upstream')==='1';
const korean=!comparison && options.get('theme')!=='original';
const raw=comparison?null:createJunggyeRaw(route,map,land,{includeSupplement:options.get('buildings')!=='osm'});
const menu=raw && options.get('autostart')!=='1'?createEpisodeMenu():null;
if(raw) {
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
    const traffic=createTrafficSystem(game);
    const pedestrians=createPedestrianSystem(game);
    const audioController=installStreetAudio(game,menu?.querySelector('[data-start-walk]'),
      ()=>state.raw===raw?audio.music:{},traffic);
    const beacon=createGoalBeacon(game);
    const mystery=createMysteryAdapter(game,lostLetterScenario,{onCue:kind=>audioController.playCue(kind),beacon});
    const interactions=installInteractionSystem(game,[mystery,furniture,pedestrians],{onVoice:path=>audioController.playVoice(path)});
    const characterManager=installCharacterManager(game,{pedestrians,traffic});
    const mobileControls=installMobileControls(game);
    characterManager.reapply();
    installGeoPanel(game);
    installPlaceMarkers(game,{onRunMystery:()=>mystery.start()});
    installMinimap(game,()=>state.raw===raw?route:null,()=>beacon.getTarget());
    globalThis.hakoniwa.audio=audioController;
    globalThis.hakoniwa.phase2={pedestrians,traffic,furniture,mystery,interactions,characterManager,beacon};
    let lastTick=performance.now();
    function tickPhase2(now) {
      const dt=Math.min(0.05,Math.max(0,(now-lastTick)/1000));
      lastTick=now;
      if(game.world) {
        furniture.update();
        traffic.update(dt);
        pedestrians.update(dt);
        mystery.update(dt);
        interactions.update();
        beacon.update(dt);
      }
      requestAnimationFrame(tickPhase2);
    }
    requestAnimationFrame(tickPhase2);
  }
  if(raw && globalThis.hakoniwa.state.world) {
    const {game,state}=globalThis.hakoniwa;
    const start=placeOf(raw,route.start.lat,route.start.lon);
    game.goTo(...start);
    connectWalkEpisode(menu,globalThis.hakoniwa,raw,route,{
      onStartMystery:()=>globalThis.hakoniwa.phase2?.mystery.start(),
      beacon:globalThis.hakoniwa.phase2?.beacon,
      isMysteryActive:()=>Boolean(globalThis.hakoniwa.phase2?.mystery.getState().active)
    });
    const reset=document.getElementById('reset');
    const upstreamReset=reset.onclick;
    reset.onclick=event=>{
      if(state.raw!==raw) return upstreamReset.call(reset,event);
      game.goTo(...start);
      game.canvas.focus();
    };
  }
  else if(menu) menu.querySelector('[data-load]').textContent='중계동 지도를 준비하지 못했습니다. 페이지를 새로고침해 주세요.';
} catch(error) {
  document.getElementById('status').textContent='Could not start. '+error.message;
  console.error(error);
  if(menu) menu.querySelector('[data-load]').textContent='게임을 시작하지 못했습니다. 페이지를 새로고침해 주세요.';
}
