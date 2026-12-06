import { random, pink, white, filtered, seamless, burst, partial, toPeak } from '../src/vendor/seoultrain/audio/dsp.js';
import { sparrow, NATURE_SR as rate } from '../src/vendor/seoultrain/audio/bank-nature.js';
import { C } from './src/surface.js';

const KEY = 'seoul-life-audio';
const WEATHER_VOLUME = { wind: 0.12, city: 0.17, rain: 0.32 };
const STEP_TONES = {road:440, dust:760, grass:1200, snow:580, splash:1750};

export function installStreetAudio(game, start, musicForWorld, spatialSource = null) {
  const settings = {effects: 0.65, music: 0.55, muted: false};
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    for (const key of ['effects','music']) {
      if (Number.isFinite(saved?.[key])) settings[key] = Math.max(0, Math.min(1, saved[key]));
    }
    settings.muted = saved?.muted === true;
  } catch {}

  const ui = document.createElement('details');
  ui.className = 'seoul-audio';
  ui.innerHTML = `
    <summary>소리</summary>
    <button type="button" data-audio-toggle aria-pressed="false">음소거</button>
    <label>환경음 <input type="range" data-volume="effects" min="0" max="1" step="0.05"></label>
    <label>배경음악 <input type="range" data-volume="music" min="0" max="1" step="0.05"></label>
    <small role="status"></small>`;
  document.getElementById('panel').append(ui);
  const toggle = ui.querySelector('[data-audio-toggle]');
  const status = ui.querySelector('[role=status]');
  const track = new Audio();
  track.loop = true;
  track.preload = 'none';
  const voiceAudio = new Audio();
  voiceAudio.preload = 'none';

  let ctx, effects, music, master, analyser, meter, beds, steps, birds, engineOsc, engineGain;
  let trackPath = '', nextBird = 0, playedSteps = 0, surfaceSound = '', rainActive = false;
  const rng = random(620109);
  const storeSettings = () => {try {localStorage.setItem(KEY, JSON.stringify(settings));} catch {}};
  const updateControls = () => {
    toggle.setAttribute('aria-pressed', String(settings.muted));
    toggle.textContent = settings.muted ? '소리 켜기' : '음소거';
    status.textContent = ctx?.state === 'running' ? (trackPath ? '환경음 · 배경음악' : '환경음 재생 가능') : '산책 시작 시 소리가 켜집니다.';
  };
  const changeGain = (gain,value) => gain.gain.setTargetAtTime(value,ctx.currentTime,0.15);
  const applyVolumes = () => {
    if (ctx) {
      changeGain(master,settings.muted ? 0 : 1);
      changeGain(effects,settings.effects);
      changeGain(music,settings.music);
    }
    voiceAudio.volume = settings.muted ? 0 : settings.effects;
    updateControls();
  };
  const buffer = samples => {
    const audio = ctx.createBuffer(1,samples.length,rate);
    audio.copyToChannel(samples,0);
    return audio;
  };
  const play = (audio,target,loop=false,speed=1) => {
    const source=ctx.createBufferSource();
    source.buffer=audio;
    source.loop=loop;
    source.playbackRate.value=speed;
    source.connect(target);
    source.onended=()=>source.disconnect();
    source.start();
  };
  function createGraph() {
    ctx = new AudioContext();
    effects = ctx.createGain();
    music = ctx.createGain();
    master = ctx.createGain();
    master.gain.value = settings.muted ? 0 : 1;
    effects.gain.value = settings.effects;
    music.gain.value = settings.music;
    analyser = ctx.createAnalyser();
    meter = new Float32Array(analyser.fftSize);
    effects.connect(master);
    music.connect(master);
    master.connect(analyser).connect(ctx.destination);
    ctx.createMediaElementSource(track).connect(music);
    beds = {};
    for (const [name,makeNoise,seconds,type,hz] of [
      ['wind',pink,4,'lowpass',470],
      ['city',pink,7,'bandpass',116],
      ['rain',white,5,'lowpass',5700]
    ]) {
      const count=seconds*rate;
      const gain=ctx.createGain();
      gain.gain.value=0;
      gain.connect(effects);
      const loop=filtered(makeNoise(count+4800,rng),rate,type,hz);
      play(buffer(toPeak(seamless(loop,count),0.6)),gain,true);
      beds[name]=gain;
    }
    steps = Object.fromEntries(Object.entries(STEP_TONES).map(([name,hz])=>{
      const samples=filtered(burst(Math.round(rate*0.2),rate,rng,0.008,0.035),rate,'bandpass',hz);
      if (name==='road') partial(samples,rate,0,120,0.3,0.018);
      return [name,buffer(toPeak(samples,name==='splash'?0.29:0.19))];
    }));
    birds = [buffer(sparrow(rng)),buffer(sparrow(rng))];
    nextBird=ctx.currentTime+4;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 58;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 180;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(effects);
    engineOsc.start();
    setInterval(sync,220);
  }

  function sync() {
    const world=game.world;
    if(ctx?.state!=='running' || !world) return;
    const {weather,time}=world.preset.conditions??{};
    const {x,z}=game.player.position;
    const roadNearby=[[0,0],[-9,0],[9,0],[0,-9],[0,9]].some(([dx,dz])=>{
      const ground=world.surface.classAt(x+dx,z+dz);
      return ground===C.STREET||ground===C.ARTERIAL;
    });
    const greenNearby=[[0,0],[-12,0],[12,0],[0,-12],[0,12]].some(([dx,dz])=>{
      const ground=world.surface.classAt(x+dx,z+dz);
      return ground===C.GRASS||ground===C.WOOD||ground===C.PLAY;
    });
    const vehicleDist=spatialSource?.getNearestVehicleDistance?.(x,z)??Infinity;
    const trafficBoost=Number.isFinite(vehicleDist)?Math.max(0.6,1.35-Math.min(vehicleDist,45)/60):1;
    rainActive=weather==='rain';
    changeGain(beds.rain,rainActive ? WEATHER_VOLUME.rain : 0);
    changeGain(beds.city,WEATHER_VOLUME.city*(roadNearby ? 1 : 0.45)*trafficBoost*(time==='night' ? 0.45 : 1));
    changeGain(beds.wind,WEATHER_VOLUME.wind*(rainActive ? 0.55 : 1)*(greenNearby ? 1.2 : 1));
    if(!rainActive && time!=='night' && ctx.currentTime>=nextBird) {
      const gain=ctx.createGain();
      gain.gain.value=greenNearby ? 0.16 : 0.08;
      gain.connect(effects);
      play(birds[rng.int(0,birds.length-1)],gain);
      setTimeout(()=>gain.disconnect(),3500);
      nextBird=ctx.currentTime+rng.range(10,25);
    }
    const tracks=musicForWorld();
    const eraId=spatialSource?.getEraId?.();
    const requested=(eraId && tracks.eras?.[eraId])??tracks[time]??tracks.default??'';
    const path=/^assets\/audio\/[a-zA-Z0-9/_-]+\.(mp3|ogg|wav|m4a)$/u.test(requested)?requested:'';
    if(path!==trackPath) {
      trackPath=path;
      if(path) {
        track.src=import.meta.env.BASE_URL+path;
        track.play().catch(()=>{status.textContent='배경음악을 재생할 수 없습니다.';});
      } else {
        track.pause();
        track.removeAttribute('src');
        track.load();
      }
      updateControls();
    }
  }
  async function unlock() {
    try {
      if(!ctx) createGraph();
      await ctx.resume();
      sync();
      updateControls();
    } catch {status.textContent='브라우저에서 소리를 재생할 수 없습니다.';}
  }
  start?.addEventListener('click',unlock);
  game.canvas.addEventListener('pointerdown',unlock);
  game.canvas.addEventListener('keydown',event=>{if (!event.repeat && !ctx) unlock();});
  game.canvas.addEventListener('hakoniwa-footstep',event=>{
    if(ctx?.state!=='running' || settings.muted || !settings.effects) return;
    surfaceSound=event.detail;
    playedSteps++;
    play(steps[surfaceSound]||steps.road,effects,false,rng.range(0.87,1.18));
  });
  for (const input of ui.querySelectorAll('[data-volume]')) {
    const key=input.dataset.volume;
    input.value=String(settings[key]);
    input.oninput=()=>{settings[key]=Number(input.value);applyVolumes();storeSettings();};
  }
  toggle.onclick=()=>{
    settings.muted=!settings.muted;
    if(!settings.muted) unlock();
    applyVolumes();
    storeSettings();
  };
  window.addEventListener('seoul-era-change',()=>{if(ctx?.state==='running') sync();});
  updateControls();
  return {
    getCurrentTrack: () => trackPath,
    playVoice(path) {
      if (!path || settings.muted || !settings.effects) return false;
      if (!/^assets\/audio\/[a-zA-Z0-9/_-]+\.(mp3|ogg|wav|m4a)$/u.test(path)) return false;
      voiceAudio.pause();
      voiceAudio.src = import.meta.env.BASE_URL + path;
      voiceAudio.volume = settings.effects;
      voiceAudio.play().catch(() => {});
      return true;
    },
    playCue(kind = 'chime') {
      if(ctx?.state!=='running' || settings.muted || !settings.effects) return false;
      if(kind==='static') {
        const len=Math.round(rate*0.35);
        const buf=buffer(toPeak(filtered(white(len,rng),rate,'bandpass',1800),0.22));
        const g=ctx.createGain();
        g.gain.setValueAtTime(0.28,ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.01,ctx.currentTime+0.35);
        g.connect(effects);
        play(buf,g);
        setTimeout(()=>g.disconnect(),450);
        return true;
      }
      const osc=ctx.createOscillator();
      const gain=ctx.createGain();
      osc.type=kind==='knock'?'triangle':kind==='horn'?'sawtooth':'sine';
      osc.frequency.value=kind==='knock'?180:kind==='horn'?340:kind==='start'?120:kind==='door'?150:kind==='pickup'?440:kind==='dtmf'?770:kind==='ring'?480:kind==='clue'?660:520;
      const dur=kind==='horn'?0.22:kind==='dtmf'?0.08:kind==='ring'?0.45:0.28;
      gain.gain.setValueAtTime(kind==='horn'?0.16:0.14,ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+dur);
      osc.connect(gain).connect(effects);
      osc.start();
      osc.stop(ctx.currentTime+dur+0.02);
      return true;
    },
    syncVehicleAudio({ driving = false, speedRatio = 0, event = null } = {}) {
      if (event) this.playCue(event);
      if (!engineGain || !engineOsc || ctx?.state !== 'running') return;
      const active = driving && !settings.muted && settings.effects > 0;
      engineGain.gain.setTargetAtTime(active ? 0.04 + speedRatio * 0.07 : 0, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + speedRatio * 95, ctx.currentTime, 0.08);
    },
    get status() {
      if(analyser) analyser.getFloatTimeDomainData(meter);
      const rms=meter?Math.sqrt(meter.reduce((sum,value)=>sum+value*value,0)/meter.length):0;
      return {context:ctx?.state??'locked',rms,playedSteps,surfaceSound,rainActive};
    }
  };
}
