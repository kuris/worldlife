import { spawn } from 'node:child_process';
import { mkdir,readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import route from '../data/nowon/junggye/route.json' with {type:'json'};
import { placeOf } from '../hakoniwa/src/landmarks.js';
import koreanPreset from '../public/hakoniwa/presets/korean-city.json' with {type:'json'};

const root = process.cwd();
const output = `${root}/docs/screenshots`;
await mkdir(output, { recursive: true });

const reuseServer = process.env.SEOUL_LIFE_REUSE_SERVER === '1';
const server = reuseServer ? null : spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5173'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe']
});
let log = '';
if (server) {
  server.stdout.on('data', chunk => { log += chunk.toString(); });
  server.stderr.on('data', chunk => { log += chunk.toString(); });
}

async function waitForServer(url, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`Vite server did not start. ${log}`);
}

try {
  await waitForServer('http://127.0.0.1:5173/?autostart=1');
  const executablePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const hardware = process.argv.includes('--hardware');
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--use-gl=angle', hardware ? '--use-angle=metal' : '--use-angle=swiftshader', '--disable-dev-shm-usage']
  });
  const performanceRun = process.argv.includes('--hakoniwa-performance');
  const viewport = performanceRun ? {width:1920,height:1080} : {width:1440,height:900};
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  if (process.argv.includes('--hakoniwa-audio-rain')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/');
    try {await page.waitForFunction(()=>globalThis.hakoniwa?.audio?.status.context==='locked',null,{timeout:25000});}
    catch(error) {
      const status=await page.locator('[data-load]').textContent().catch(()=>null);
      throw new Error(`Audio test boot failed: ${status}; ${errors.join(', ')}`,{cause:error});
    }
    await page.getByRole('button',{name:'중계동 산책 시작'}).click();
    await page.waitForFunction(()=>{
      const a=globalThis.hakoniwa.audio.status;
      return a.context==='running' && a.rms>0.0005;
    });
    await page.evaluate(()=>{
      const weather=document.getElementById('weather');
      weather.value='rain';
      weather.dispatchEvent(new Event('change'));
    });
    await page.waitForFunction(()=>{
      const {audio,game}=globalThis.hakoniwa;
      return audio.status.rainActive && Boolean(game.world.environment.getObjectByName('Rain'));
    });
    const initialSteps=await page.evaluate(()=>globalThis.hakoniwa.audio.status.playedSteps);
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(initialSteps=>{
        const a=globalThis.hakoniwa.audio.status;
        return a.playedSteps>initialSteps && a.surfaceSound==='splash';
      },initialSteps);
    } finally {
      await page.keyboard.up('w');
    }
    await page.screenshot({path:`${output}/35-hakoniwa-rain-walk.png`});
    const playing=await page.evaluate(()=>globalThis.hakoniwa.audio.status);
    await page.locator('#toggle').click();
    await page.locator('.seoul-audio summary').click();
    await page.getByRole('button',{name:'음소거',exact:true}).click();
    await page.waitForFunction(()=>globalThis.hakoniwa.audio.status.rms<0.00005);
    const muted=await page.evaluate(()=>globalThis.hakoniwa.audio.status);
    await page.reload();
    await page.waitForFunction(()=>globalThis.hakoniwa?.audio?.status.context==='locked');
    await page.getByRole('button',{name:'중계동 산책 시작'}).click();
    await page.waitForFunction(()=>{
      const a=globalThis.hakoniwa.audio.status;
      return a.context==='running' && a.rms<0.00005;
    });
    console.log(JSON.stringify({playing,muted,preferenceRestored:true,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-academy-facade')) {
    const renders=[];
    let view;
    for(const original of [true,false]) {
      await page.goto(`http://127.0.0.1:5173/hakoniwa/?autostart=1${original?'&theme=original':''}`);
      await page.locator('.seoul-geo').waitFor();
      const result=await page.evaluate(view=>{
        const {game,state:{world}}=globalThis.hakoniwa;
        const index=world.scene.buildings.findIndex(building=>building.osmId===475801082);
        const entrance=world.scene.simEntrances.find(item=>item.building===index && item.main);
        if(!entrance) throw new Error('Mapped commercial façade has no accessible viewing reference');
        const height=world.surface.heightAt(entrance.x,entrance.z);
        const [nx,nz]=entrance.facing;
        const x=entrance.x+nx*19+nz*4;
        const z=entrance.z+nz*19-nx*4;
        const shot=view??{eye:[x,world.surface.heightAt(x,z)+2.2,z],target:[entrance.x,height+5.1,entrance.z]};
        game.goTo(shot.eye[0],shot.eye[2]);
        document.getElementById('panel').classList.add('closed');
        const pipeline=game.pipeline;
        const render=pipeline.render;
        pipeline.render=(scene,camera)=>{
          camera.position.fromArray(shot.eye);
          camera.lookAt(...shot.target);
          camera.updateMatrixWorld();
          render.call(pipeline,scene,camera);
        };
        try {game.stepFrame(0);game.stepFrame(0);}
        finally {pipeline.render=render;}
        const materials=new Set();
        world.city.traverse(object=>{for(const m of [object.material].flat()) if(m?.name) materials.add(m.name);});
        return {view:shot,brick:[...materials].some(name=>name.endsWith('|academyBrick')),gpu:game.gpu.name};
      },view);
      view=result.view;
      renders.push(result);
      await page.screenshot({path:`${output}/${original?'33-hakoniwa-original-commercial':'34-hakoniwa-academy-facade'}.png`});
    }
    if(renders[0].brick || !renders[1].brick) throw new Error('Academy façade materials failed to toggle');
    console.log(JSON.stringify({renders,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-density')) {
    const results=[];
    for(const baseline of [true,false]) {
      await page.goto(`http://127.0.0.1:5173/hakoniwa/?autostart=1${baseline?'&buildings=osm':''}`);
      await page.locator('.seoul-geo').waitFor();
      const result=await page.evaluate(async()=>{
        const {placeOf}=await import('/hakoniwa/src/landmarks.js');
        const {game,state:{world}}=globalThis.hakoniwa;
        const [x,z]=placeOf(world.scene,37.65058,127.07858);
        const [tx,tz]=placeOf(world.scene,37.65089,127.07586);
        const eye=game.camera.position.clone().set(x,world.surface.heightAt(x,z)+16,z);
        const target=eye.clone().set(tx,world.surface.heightAt(tx,tz)+9,tz);
        game.goTo(x,z);
        document.getElementById('panel').classList.add('closed');
        const render=game.pipeline.render;
        game.pipeline.render=(scene,camera)=>{
          camera.position.copy(eye);
          camera.lookAt(target);
          camera.updateMatrixWorld();
          render.call(game.pipeline,scene,camera);
        };
        try {
          game.stepFrame(0);
          game.stepFrame(0);
        } finally {
          game.pipeline.render=render;
        }
        return {
          buildings:world.scene.buildings.length,
          supplement:world.scene.buildings.filter(building=>building.overtureId).length,
          roads:world.scene.roads.length,
          gpu:game.gpu.name
        };
      });
      results.push(result);
      const file=baseline?'31-hakoniwa-osm-density.png':'32-hakoniwa-overture-density.png';
      await page.screenshot({path:`${output}/${file}`});
    }
    const [baseline,enriched]=results;
    if(baseline.supplement || enriched.buildings-baseline.buildings!==enriched.supplement || enriched.supplement<100 || enriched.roads!==baseline.roads) throw new Error('Density comparison has unexpected scene counts');
    console.log(JSON.stringify({baseline,enriched,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-streets')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    await page.locator('.seoul-geo').waitFor();
    const street=await page.evaluate(async destination=>{
      const {placeOf}=await import('/hakoniwa/src/landmarks.js');
      const {game,state:{world}}=globalThis.hakoniwa;
      const [x,z]=placeOf(world.scene,destination.lat,destination.lon);
      const crossingCount=world.pedestrianCrossings.filter(({a,b})=>Math.hypot((a[0]+b[0])/2-x,(a[1]+b[1])/2-z)<14).length;
      if(crossingCount!==4) throw new Error(`Expected four bank intersection crossing approaches, got ${crossingCount}`);
      const labels=[];
      world.city.traverse(object=>{if(object.name==='Mapped bus stop label') labels.push(object);});
      const bus=labels.find(object=>object.userData.osmId===357866896)||labels.find(object=>object.userData.stopName==='은행사거리');
      if(!bus) throw new Error('Mapped Eunhaeng intersection bus stop label was not rendered');
      document.getElementById('panel').classList.add('closed');
      window.drawStreetCapture=isBus=>{
        const eye=game.camera.position.clone();
        const target=eye.clone();
        if(isBus) {
          target.copy(bus.position);
          eye.set(target.x+Math.sin(bus.rotation.y)*4,target.y-.32,target.z+Math.cos(bus.rotation.y)*4);
        } else {
          eye.set(x+26,world.surface.heightAt(x+26,z)+6,z+1);
          target.set(x-12,world.surface.heightAt(x,z)+1.2,z);
        }
        game.goTo(eye.x,eye.z);
        const render=game.pipeline.render;
        game.pipeline.render=(scene,camera)=>{
          camera.position.copy(eye);
          camera.lookAt(target);
          camera.updateMatrixWorld();
          render.call(game.pipeline,scene,camera);
        };
        try {
          game.stepFrame(0);
          game.stepFrame(0);
        }
        finally { game.pipeline.render=render; }
      };
      window.drawStreetCapture(false);
      return {crossingCount,busStops:labels.length,bus:bus.userData,gpu:game.gpu};
    },route.destination);
    await page.screenshot({path:`${output}/29-hakoniwa-eunhaeng-crossroads.png`});
    await page.evaluate(()=>window.drawStreetCapture(true));
    await page.screenshot({path:`${output}/30-hakoniwa-eunhaeng-bus-stop.png`});
    console.log(JSON.stringify({...street,errors}));
    if(errors.length || (hardware&&street.gpu.software)) process.exitCode=2;
  } else if (performanceRun) {
    const started=performance.now();
    await page.goto('http://127.0.0.1:5173/hakoniwa/');
    const startWalk=page.getByRole('button',{name:'중계동 산책 시작'});
    await startWalk.click();
    const readySeconds=(performance.now()-started)/1000;
    const initial=await page.evaluate(()=>{
      const {game}=globalThis.hakoniwa;
      return {position:game.player.position.toArray(),gpu:game.gpu};
    });
    if(hardware && initial.gpu.software) throw new Error('Expected Apple Metal hardware acceleration');
    await page.screenshot({path:`${output}/26-hakoniwa-m4-day.png`});
    let sample;
    await page.keyboard.down('w');
    try {
      sample=await page.evaluate(()=>new Promise(resolve=>{
        const {game}=globalThis.hakoniwa;
        const frames=[];
        let first,previous;
        const tick=now=>{
          first??=now;
          if(previous!==undefined) frames.push(now-previous);
          previous=now;
          if(now-first<8000) return requestAnimationFrame(tick);
          frames.sort((a,b)=>a-b);
          resolve({
            frames:frames.length,seconds:(now-first)/1000,
            meanFps:frames.length*1000/(now-first),
            medianMs:frames[Math.floor(frames.length*.5)],
            p95Ms:frames[Math.floor(frames.length*.95)],
            finish:document.getElementById('finish').value,
            light:document.getElementById('light').checked,
            textures:game.renderer.info.memory.textures,
            geometries:game.renderer.info.memory.geometries,
            heapBytes:performance.memory?.usedJSHeapSize??null,
            position:game.player.position.toArray()
          });
        };
        requestAnimationFrame(tick);
      }));
    } finally {
      await page.keyboard.up('w');
    }
    const moveMeters=Math.hypot(sample.position[0]-initial.position[0],sample.position[2]-initial.position[2]);
    if(moveMeters<3) throw new Error(`Movement sample only covered ${moveMeters} metres`);
    await page.evaluate(()=>{
      document.getElementById('reset').click();
    });
    for(const [hour,phase,file] of [[18.5,'evening','27-hakoniwa-m4-sunset.png'],[21.5,'night','28-hakoniwa-m4-night.png']]) {
      await page.evaluate(hour=>{
        const control=document.getElementById('time');
        control.value=String(hour);
        control.dispatchEvent(new Event('input'));
        control.dispatchEvent(new Event('change'));
      },hour);
      await page.waitForFunction(({hour,phase})=>{
        const conditions=globalThis.hakoniwa.game.world.preset.conditions;
        return conditions.hour===hour&&conditions.time===phase;
      },{hour,phase});
      await page.screenshot({path:`${output}/${file}`});
    }
    const night=await page.evaluate(()=>{
      const {game:{world}}=globalThis.hakoniwa;
      let windows=0;
      world.city.traverse(object=>{if(object.name==='Window rooms lit'&&object.material?.emissiveIntensity>0) windows++;});
      return {hour:world.preset.conditions.hour,windowMeshes:windows};
    });
    if(!night.windowMeshes) throw new Error('Night environment has no illuminated window meshes');
    console.log(JSON.stringify({viewport,readySeconds,gpu:initial.gpu,moveMeters,sample,night,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-skyline')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    await page.locator('.seoul-geo').waitFor();
    const detail=await page.evaluate(async({lat,lon})=>{
      const {placeOf}=await import('/hakoniwa/src/landmarks.js');
      const {game,state:{world}}=globalThis.hakoniwa;
      const mesh=world.environment.getObjectByName('Skyline');
      if(!mesh || !world.scene.horizon?.tan.length) throw new Error('No terrain-derived skyline in the scene');
      const angle=50*Math.PI/180;
      const [x,z]=placeOf(world.scene,lat,lon);
      const eye=game.camera.position.clone().set(x,world.surface.heightAt(x,z)+14,z);
      const target=eye.clone().addScaledVector(eye.clone().set(Math.sin(angle),.075,-Math.cos(angle)),100);
      game.goTo(x,z);
      document.getElementById('panel').classList.add('closed');
      document.querySelectorAll('.seoul-minimap,.seoul-geo,.seoul-walk-status').forEach(element=>element.style.display='none');
      window.drawSkylineCapture=visible=>{
        if(visible) world.environment.add(mesh);
        else world.environment.remove(mesh);
        const render=game.pipeline.render;
        game.pipeline.render=(scene,camera)=>{
          camera.position.copy(eye);
          camera.lookAt(target);
          camera.updateMatrixWorld();
          render.call(game.pipeline,scene,camera);
        };
        try { game.stepFrame(0); }
        finally { game.pipeline.render=render; }
        return game.canvas.toDataURL();
      };
      const frame=window.drawSkylineCapture(true);
      return {frame,gpu:game.gpu,directions:world.scene.horizon.tan.length,triangles:mesh.geometry.index.count/3};
    },{lat:route.path[6][0],lon:route.path[6][1]});
    await page.screenshot({path:`${output}/24-hakoniwa-dem-skyline.png`});
    if(await page.evaluate(()=>window.drawSkylineCapture(false))===detail.frame) throw new Error('No visible difference between skyline comparison frames');
    await page.screenshot({path:`${output}/25-hakoniwa-skyline-disabled.png`});
    const {frame,...result}=detail;
    console.log(JSON.stringify({...result,errors}));
    if(errors.length || (hardware && result.gpu.software)) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-apartment')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    await page.locator('.seoul-geo').waitFor();
    const detail=await page.evaluate(async()=>{
      const {visibleSignView}=await import('/hakoniwa/sign-inspection.js');
      const {game,state:{world}}=globalThis.hakoniwa;
      const plaque=world.city.getObjectByName('Apartment address plaque');
      if(plaque?.userData.buildingId!==1014984086) throw new Error('Apartment plaque missing or attached to the wrong OSM building');
      world.city.updateMatrixWorld(true);
      const face=plaque.children[1];
      const target=face.getWorldPosition(game.camera.position.clone());
      const normal=target.clone().set(0,0,1).applyQuaternion(plaque.quaternion);
      const candidates=[8,12,5,16,22].flatMap(distance=>[-4,-2,0,2,4].map(offset=>{
        const eye=target.clone().addScaledVector(normal,distance);
        eye.x+=normal.z*offset;
        eye.z-=normal.x*offset;
        eye.y=world.surface.heightAt(eye.x,eye.z)+1.7;
        return {eye,target,mesh:face};
      })).filter(({eye})=>world.surface.canWalk(eye.x,eye.z,eye.y-1.7,'free'));
      const shot=visibleSignView(world,candidates);
      if(!shot) throw new Error(`No clear view of the apartment plaque among ${candidates.length} walkable points. Target ${target.toArray()}, normal ${normal.toArray()}`);
      document.getElementById('panel').classList.add('closed');
      window.drawApartmentCapture=visible=>{
        plaque.visible=visible;
        const render=game.pipeline.render;
        game.pipeline.render=(scene,camera)=>{
          camera.position.copy(shot.eye);
          camera.lookAt(shot.target);
          camera.updateMatrixWorld();
          render.call(game.pipeline,scene,camera);
        };
        try { game.stepFrame(0); }
        finally { game.pipeline.render=render; }
      };
      window.drawApartmentCapture(true);
      return {...plaque.userData,eye:shot.eye.toArray()};
    });
    await page.screenshot({path:`${output}/22-hakoniwa-jinro-apartment-plaque.png`});
    await page.evaluate(()=>window.drawApartmentCapture(false));
    await page.screenshot({path:`${output}/23-hakoniwa-jinro-apartment-before-plaque.png`});
    console.log(JSON.stringify({...detail,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-episode')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/');
    const menu=page.getByRole('region',{name:'서울 라이프 시작 화면'});
    const start=menu.getByRole('button',{name:'중계동 산책 시작'});
    await page.waitForFunction(()=>document.querySelector('[data-start-walk]')?.disabled===false);
    await page.screenshot({path:`${output}/19-hakoniwa-seoul-life-start.png`});
    await start.click();
    await menu.waitFor({state:'hidden'});
    const notice=page.locator('[data-walk-text]');
    await notice.filter({hasText:'은행사거리까지 직선거리'}).waitFor();
    const avatar=await page.evaluate(()=>{
      const player=globalThis.hakoniwa.game.player;
      let bones=0;
      player.traverse(node=>{if(node.isSkinnedMesh && node.visible) bones=Math.max(bones,node.skeleton.bones.length);});
      return {bones,proxyHidden:player.children[0].children[0].visible===false};
    });
    if(!avatar.bones || !avatar.proxyHidden) throw new Error('Default skinned character did not replace the preview model');
    await page.screenshot({path:`${output}/21-hakoniwa-jinro-daelim-avatar.png`});
    const center=await page.evaluate(()=>globalThis.hakoniwa.state.scene.center);
    const goal=placeOf({center},route.destination.lat,route.destination.lon);
    await page.evaluate(goal=>globalThis.hakoniwa.game.goTo(...goal),goal);
    await notice.filter({hasText:'은행사거리 도착'}).waitFor();
    await page.screenshot({path:`${output}/20-hakoniwa-walk-episode.png`});
    const after=await page.evaluate(()=>{
      const p=globalThis.hakoniwa.game.player.position;
      return {x:p.x,z:p.z};
    });
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(({x,z})=>{
        const p=globalThis.hakoniwa.game.player.position;
        return Math.hypot(p.x-x,p.z-z)>.35;
      },after,{timeout:30000});
    } finally {
      await page.keyboard.up('w');
    }
    console.log(JSON.stringify({arrival:await notice.innerText(),continuedWalking:true,avatar,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-minimap')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    const map=page.locator('.seoul-minimap');
    await map.getByRole('button',{name:'경로 안내'}).waitFor();
    const initial=await map.locator('[data-map-player]').getAttribute('transform');
    if(await map.locator('[data-marker-kind=start],[data-marker-kind=goal]').count()!==2) throw new Error('Episode pins missing');
    const worldDestination=await page.evaluate(({lat,lon})=>{
      const {game,state}=globalThis.hakoniwa;
      const [clat,clon]=state.scene.center;
      const x=(lon-clon)*111320*Math.cos(clat*Math.PI/180);
      const z=-(lat-clat)*111132;
      game.goTo(x,z);
      game.stepFrame(0);
      return game.player.position.toArray();
    },route.destination);
    await page.waitForFunction(([x,,z])=>document.querySelector('[data-map-player]')?.getAttribute('transform')?.startsWith(`translate(${x} ${z})`),worldDestination);
    const moved=await map.locator('[data-map-player]').getAttribute('transform');
    if(initial===moved) throw new Error('Minimap player icon did not move');
    await map.getByRole('button',{name:'경로 안내'}).click();
    if(await map.locator('[data-map-route]').isVisible()) throw new Error('Minimap guide remained visible');
    await map.getByRole('button',{name:'경로 안내'}).click();
    await map.locator('[data-map-route]').waitFor();
    await page.screenshot({path:`${output}/18-hakoniwa-minimap.png`});
    console.log(JSON.stringify({initial,moved,worldDestination,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-buildings')) {
    await page.context().grantPermissions(['clipboard-read','clipboard-write']);
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    await page.locator('.seoul-geo').waitFor();
    await page.keyboard.press('F2');
    const panel=page.locator('.seoul-building-inspector');
    await panel.locator('summary').click();
    const canvas=page.locator('#view canvas');
    let detail='';
    for(const position of [{x:900,y:110},{x:1050,y:160},{x:700,y:105}]) {
      await panel.getByRole('button',{name:'화면에서 건물 선택'}).click();
      await canvas.click({position});
      detail=await panel.locator('output').innerText();
      if(/OSM: \d+/.test(detail)) break;
    }
    const id=detail.match(/OSM: (\d+)/)?.[1];
    if(!id) throw new Error(`No mapped building selected: ${detail}`);
    await panel.getByRole('button',{name:'OSM ID 복사'}).click();
    await panel.getByRole('status').filter({hasText:'OSM ID를 복사했습니다'}).waitFor();
    if(await page.evaluate(()=>navigator.clipboard.readText())!==id) throw new Error('Building ID copy mismatch');
    await page.screenshot({path:`${output}/17-hakoniwa-building-inspector.png`});
    console.log(JSON.stringify({id,detail,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-markers')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    await page.locator('.seoul-geo summary').first().waitFor();
    await page.keyboard.press('F2');
    const panel=page.locator('.seoul-markers');
    await panel.locator('[name=markerName]').fill('진로대림아파트 앞');
    await panel.locator('[name=type]').selectOption('clue');
    await panel.locator('[name=note]').fill('중계로14가길 공용 도로 답사 지점');
    await panel.getByRole('button',{name:'현재 위치 저장'}).click();
    await panel.getByRole('status').filter({hasText:'위치를 저장했습니다'}).waitFor();
    const downloadPromise=page.waitForEvent('download');
    await panel.getByRole('button',{name:'마커 JSON 내보내기'}).click();
    const file=await downloadPromise;
    const exported=JSON.parse(await readFile(await file.path(),'utf8'));
    const marker=exported.markers[0];
    if(marker.type!=='clue'||marker.note!=='중계로14가길 공용 도로 답사 지점'||Math.abs(marker.lat-route.start.lat)>1e-7) throw new Error('Invalid marker export');
    await page.evaluate(()=>{
      globalThis.hakoniwa.game.goTo(0,0);
    });
    await panel.getByRole('button',{name:'저장 위치로 이동'}).click();
    await panel.getByRole('status').filter({hasText:'저장한 장소로 이동했습니다'}).waitFor();
    await panel.locator('output').filter({hasText:route.start.lat.toFixed(7)}).waitFor();
    await page.screenshot({path:`${output}/16-hakoniwa-place-marker.png`});
    console.log(JSON.stringify({marker,file:file.suggestedFilename(),errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-presets')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    const panel=page.locator('.seoul-geo');
    await panel.locator('summary').first().click();
    await panel.getByText('지역 프리셋',{exact:true}).click();
    await page.locator('#lat').fill('37.6506547');
    await page.locator('#lon').fill('127.0767397');
    await page.locator('#size').fill('500');
    await panel.locator('[data-preset-name]').fill('은행사거리 500m');
    await panel.getByRole('button',{name:'생성 입력 저장'}).click();
    const downloadPromise=page.waitForEvent('download');
    await panel.getByRole('button',{name:'JSON 내보내기'}).click();
    const file=await downloadPromise;
    const saved=await readFile(await file.path());
    await page.locator('#size').fill('250');
    await panel.locator('[data-import-preset]').setInputFiles({
      name:file.suggestedFilename(),mimeType:'application/json',buffer:saved
    });
    await panel.locator('[data-preset-status]').filter({hasText:'생성 입력을 복원했습니다'}).waitFor();
    const inputs=await page.evaluate(()=>['lat','lon','size'].map(id=>document.getElementById(id).value));
    if(inputs.join(',')!=='37.6506547,127.0767397,500') throw new Error(`Preset restored wrong values: ${inputs}`);
    const count=await panel.locator('[data-preset-list] option').count();
    if(count!==1) throw new Error('Import duplicated an identical preset');
    await page.screenshot({path:`${output}/15-hakoniwa-region-presets.png`});
    console.log(JSON.stringify({inputs,file:file.suggestedFilename(),count,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-region-map')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    const panel=page.locator('.seoul-geo');
    await panel.locator('summary').click();
    await panel.getByRole('button',{name:'지도에서 영역 선택'}).click();
    const svg=panel.locator('svg');
    const initial=await svg.getAttribute('viewBox');
    if(!initial) throw new Error('Map extent missing');
    await panel.getByRole('button',{name:'지도 확대'}).click();
    const zoomed=await svg.getAttribute('viewBox');
    if(initial===zoomed) throw new Error('Map zoom did not change');
    const rect=await svg.boundingBox();
    await page.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5);
    await page.mouse.down();
    await page.mouse.move(rect.x+rect.width*.64,rect.y+rect.height*.55,{steps:5});
    await page.mouse.up();
    if(zoomed===await svg.getAttribute('viewBox')) throw new Error('Map drag did not change viewport');
    await svg.click({position:{x:rect.width*.68,y:rect.height*.45}});
    const center=await panel.locator('[data-selection]').textContent();
    await panel.locator('[data-side]').fill('500');
    if(await svg.locator('[data-extent]').getAttribute('width')!=='500') throw new Error('Map preview has wrong dimensions');
    await panel.getByRole('button',{name:'생성 입력에 반영'}).click();
    const inputs=await page.evaluate(()=>['lat','lon','size'].map(id=>document.getElementById(id).value));
    if(center!==`중심 ${inputs[0]}, ${inputs[1]}` || inputs[2]!=='500') throw new Error('Map selection and generator disagree');
    await page.screenshot({path:`${output}/14-hakoniwa-region-map.png`});
    console.log(JSON.stringify({inputs,zoomed,panned:await svg.getAttribute('viewBox'),errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-geo')) {
    await page.context().grantPermissions(['clipboard-read','clipboard-write']);
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    const panel=page.locator('.seoul-geo');
    await panel.locator('summary').click();
    await panel.locator('output').filter({hasText:route.start.lat.toFixed(7)}).waitFor();
    await panel.getByRole('button',{name:'현재 위경도 복사'}).click();
    const clipboard=await page.evaluate(()=>navigator.clipboard.readText());
    if(clipboard!==`${route.start.lat.toFixed(7)}, ${route.start.lon.toFixed(7)}`) throw new Error(`Unexpected clipboard: ${clipboard}`);
    const submit=async (lat,lon)=>{
      await panel.locator('[name=lat]').fill(String(lat));
      await panel.locator('[name=lon]').fill(String(lon));
      await panel.getByRole('button',{name:'위치로 이동'}).click();
    };
    await submit(route.destination.lat+.02,route.destination.lon);
    await panel.getByRole('status').filter({hasText:'현재 생성 범위 밖'}).waitFor();
    await submit(route.destination.lat,route.destination.lon);
    await panel.getByRole('status').filter({hasText:'입력한 좌표로 이동했습니다'}).waitFor();
    await panel.locator('output').filter({hasText:route.destination.lat.toFixed(7)}).waitFor();
    await page.screenshot({path:`${output}/13-hakoniwa-coordinates.png`});
    console.log(JSON.stringify({clipboard,destination:await panel.locator('output').textContent(),errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-signs')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    await page.waitForFunction(()=>Boolean(globalThis.hakoniwa?.state.world));
    const detail=await page.evaluate(async academy=>{
      const {visibleSignView}=await import('/hakoniwa/sign-inspection.js');
      const {game,state}=globalThis.hakoniwa;
      const {world}=state;
      const candidates=[];
      world.city.traverse(mesh=>{
        const materialName=mesh.material?.name;
        const label=materialName?.split('|')[1];
        const positions=mesh.geometry?.getAttribute('position');
        if(!academy.includes(label)||!positions||mesh.geometry.index||materialName.endsWith('|v')) return;
        const vector=()=>game.camera.position.clone();
        for(let i=0;i+5<positions.count;i+=6) {
          const a=vector().fromBufferAttribute(positions,i);
          const b=vector().fromBufferAttribute(positions,i+1);
          const c=vector().fromBufferAttribute(positions,i+2);
          const normal=b.clone().sub(a).cross(c.clone().sub(a));
          const area=normal.length();
          if(area<.6) continue;
          normal.normalize();
          if(Math.abs(normal.y)>.08) continue;
          const target=a.clone().lerp(c,.5);
          for(const distance of [6,4,9]) {
            const eye=target.clone().addScaledVector(normal,distance);
            if(!world.surface.canWalk(eye.x,eye.z,null,'free')) continue;
            eye.y=world.surface.heightAt(eye.x,eye.z)+1.7;
            candidates.push({label,target,eye,area,mesh});
          }
        }
      });
      candidates.sort((a,b)=>b.area-a.area);
      const chosen=visibleSignView(world,candidates);
      if(!chosen) throw new Error(`No academy sign faces an accessible view (${candidates.length} candidates)`);
      document.getElementById('panel').classList.add('closed');
      const render=game.pipeline.render;
      game.pipeline.render=(scene,camera)=>{
        camera.position.copy(chosen.eye);
        camera.lookAt(chosen.target);
        camera.updateMatrixWorld();
        render.call(game.pipeline,scene,camera);
      };
      try { game.stepFrame(0); }
      finally { game.pipeline.render=render; }
      return {label:chosen.label,eye:chosen.eye.toArray(),target:chosen.target.toArray()};
    },koreanPreset.signs.academyDistrict.academy);
    await page.screenshot({path:`${output}/12-hakoniwa-academy-sign.png`});
    console.log(JSON.stringify({...detail,errors}));
    if(errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa-walk')) {
    await page.goto('http://127.0.0.1:5173/hakoniwa/?autostart=1');
    await page.waitForFunction(()=>Boolean(globalThis.hakoniwa?.state.world));
    const center=await page.evaluate(()=>globalThis.hakoniwa.state.scene.center);
    const points=route.path.map(([lat,lon])=>placeOf({center},lat,lon));
    const result=await page.evaluate(points=>{
      const {game}=globalThis.hakoniwa;
      const render=game.pipeline.render;
      const [startX,startZ]=points[0];
      const [endX,endZ]=points.at(-1);
      let frames=0;
      let reached=0;
      game.goTo(startX,startZ);
      game.pipeline.render=()=>{};
      game.keys.add('KeyW');
      try {
        for(const [x,z] of points.slice(1)) {
          const p=game.player.position;
          let remaining=Math.hypot(x-p.x,z-p.z);
          let stalled=0;
          while(remaining>.36 && frames<4500 && stalled<45) {
            game.camera.lookAt(game.camera.position.x+x-p.x,game.camera.position.y,game.camera.position.z+z-p.z);
            game.stepFrame(50);
            frames++;
            const next=Math.hypot(x-p.x,z-p.z);
            stalled=next<remaining-.01?0:stalled+1;
            remaining=next;
          }
          if(remaining>.36) break;
          reached++;
        }
      } finally {
        game.keys.delete('KeyW');
        game.pipeline.render=render;
      }
      const p=game.player.position;
      game.stepFrame(0);
      return {frames,reached,targetCount:points.length-1,position:[p.x,p.z],distance:Math.hypot(endX-p.x,endZ-p.z)};
    },points);
    const districtSigns=await page.evaluate(({academy,street})=>{
      const found=new Set();
      globalThis.hakoniwa.state.world.city.traverse(mesh=>{
        for(const material of [mesh.material].flat()){
          if(material?.name?.startsWith('s|')) found.add(material.name.split('|')[1]);
        }
      });
      return {academy:academy.filter(text=>found.has(text)),street:street.filter(text=>found.has(text))};
    },koreanPreset.signs.academyDistrict);
    console.log(JSON.stringify({...result,districtSigns,errors}));
    await page.screenshot({path:`${output}/11-hakoniwa-walk.png`});
    await page.locator('#reset').click();
    const resetDistance=await page.evaluate(([x,z])=>{
      const p=globalThis.hakoniwa.game.player.position;
      return Math.hypot(p.x-x,p.z-z);
    },points[0]);
    console.log(JSON.stringify({resetDistance}));
    if(result.reached!==result.targetCount || resetDistance>.4 || !districtSigns.academy.length || !districtSigns.street.length || errors.length) process.exitCode=2;
  } else if (process.argv.includes('--hakoniwa')) {
    for (const [name,query] of [['09-hakoniwa-junggye',''],['10-hakoniwa-original-theme','?theme=original']]) {
      await page.goto(`http://127.0.0.1:5173/hakoniwa/${query?query+'&':'?'}autostart=1`);
      await page.waitForFunction(() => Boolean(globalThis.hakoniwa?.state?.world) || /Could not start|Failed|Could not build/i.test(document.querySelector('#status')?.textContent ?? ''));
      if (!await page.evaluate(()=>Boolean(globalThis.hakoniwa?.state?.world))) {
        throw new Error(await page.locator('#status').innerText()+': '+errors.join(' | '));
      }
      const details=await page.evaluate(()=>{
        const {state,game}=globalThis.hakoniwa;
        const {x,z}=game.player.position;
        return {name:state.scene.name,preset:state.scene.preset,buildings:state.scene.buildings.length,
          roads:state.scene.roads.length,x,z,gpu:game.gpu.name};
      });
      await page.screenshot({path:`${output}/${name}.png`});
      await page.locator('#view canvas').focus();
      await page.keyboard.down('w');
      try {
        await page.waitForFunction(({x,z})=>{
          const p=globalThis.hakoniwa.game.player.position;
          return Math.hypot(p.x-x,p.z-z)>.35;
        },details,{timeout:30000});
      } finally {
        await page.keyboard.up('w');
      }
      console.log(JSON.stringify({...details,movementObserved:true}));
    }
    if(errors.length) {
      console.error(errors);
      process.exitCode=2;
    }
  } else if (process.argv.includes('--arrival-only')) {
    await page.goto('http://127.0.0.1:5173/?autostart=1&quality=high');
    await page.waitForFunction(() => globalThis.__seoulLifeDebug?.hasStreetAvatar());
    await page.waitForFunction(() => globalThis.__seoulLifeDebug?.hasJunctionVehicles());
    const result = await page.evaluate(() => {
      const debug = globalThis.__seoulLifeDebug;
      return {clearance:debug.checkRouteClearance(),walk:debug.walkRoute()};
    });
    await page.waitForFunction(() => document.querySelector('#distance').textContent.startsWith('도착했습니다'));
    await page.screenshot({path:`${output}/08-arrival.png`});
    console.log(JSON.stringify({...result,errors}));
    if (result.clearance.blockedSegments.length || errors.length) process.exitCode = 2;
  } else {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.locator('#startButton').waitFor({state:'visible'});
  await page.waitForFunction(() => Boolean(globalThis.__seoulLifeDebug));
  await page.screenshot({ path: `${output}/01-start-screen.png`, fullPage: true });
  const startVisible = await page.locator('#startScreen').isVisible();
  if (!startVisible) throw new Error('Start screen was not visible');

  await page.goto('http://127.0.0.1:5173/?autostart=1&quality=high', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  if (await page.locator('canvas').count() === 0) throw new Error('Three.js canvas was not created');
  await page.waitForFunction(() => globalThis.__seoulLifeDebug?.hasStreetAvatar());
  await page.screenshot({ path: `${output}/02-third-person.png`, fullPage: true });

  const beforePosition = await page.evaluate(() => globalThis.__seoulLifeDebug?.position);
  const rendererBackend = await page.evaluate(() => globalThis.__seoulLifeDebug?.rendererBackend);
  console.log('OSM footprint meshes:',await page.evaluate(() => globalThis.__seoulLifeDebug.mappedBuildingCount));
  const routeClearance = await page.evaluate(() => globalThis.__seoulLifeDebug?.checkRouteClearance());
  console.log('Route collision samples:', JSON.stringify(routeClearance));
  if (!routeClearance || routeClearance.blockedSegments.length) process.exitCode = 2;
  const beforeDistance = await page.locator('#distance').innerText();
  await page.locator('canvas').first().click({ position: { x: 720, y: 450 } });
  await page.keyboard.down('w');
  await page.waitForTimeout(1400);
  await page.keyboard.up('w');
  await page.waitForTimeout(250);
  const afterDistance = await page.locator('#distance').innerText();
  const afterPosition = await page.evaluate(() => globalThis.__seoulLifeDebug?.position);
  await page.screenshot({ path: `${output}/05-walked-route.png`, fullPage: true });

  const frameSample = await page.evaluate(() => new Promise(resolve => {
    const times = [];
    const start = performance.now();
    const tick = now => {
      times.push(now);
      if (now - start >= 1000) {
        const elapsed = Math.max(1, now - start);
        resolve({ frames: times.length - 1, fps: Number(((times.length - 1) * 1000 / elapsed).toFixed(1)) });
      } else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));

  await page.keyboard.press('v');
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${output}/03-first-person.png`, fullPage: true });
  await page.keyboard.press('v');
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${output}/04-quarter-view.png`, fullPage: true });
  await page.keyboard.press('v');
  await page.waitForTimeout(350);
  await page.keyboard.press('t');
  await page.waitForFunction(() => document.body.dataset.weather === 'sunset');
  await page.screenshot({path:`${output}/07-sunset.png`,fullPage:true});
  await page.keyboard.press('t');
  await page.keyboard.press('t');
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${output}/06-night.png`, fullPage: true });
  const nightLabel = await page.locator('#weather').innerText();

  const walk = await page.evaluate(() => globalThis.__seoulLifeDebug.walkRoute());
  console.log('Simulated full route walk:', JSON.stringify(walk));
  await page.waitForFunction(() => document.querySelector('#distance').textContent.startsWith('도착했습니다'));
  await page.screenshot({path:`${output}/08-arrival.png`,fullPage:true});
  const missionComplete = (await page.locator('#distance').innerText()).startsWith('도착했습니다');
  const completionToast = await page.locator('#toast').innerText();

  const hudText = await page.locator('.mission').innerText();
  const movementObserved = beforeDistance !== afterDistance || JSON.stringify(beforePosition) !== JSON.stringify(afterPosition);
  const result = { startVisible, canvasCount: await page.locator('canvas').count(), rendererBackend, hudText, nightLabel, beforeDistance, afterDistance, beforePosition, afterPosition, movementObserved, missionComplete, completionToast, frameSample, errors };
  console.log(JSON.stringify(result, null, 2));
  if (errors.length || !movementObserved || !missionComplete) process.exitCode = 2;
  }
  await browser.close();
} finally {
  if (server) server.kill('SIGTERM');
}
