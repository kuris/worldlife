import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const root = process.cwd();
const outDir = `${root}/docs/screenshots/eunhaengsageori`;
await mkdir(outDir, { recursive: true });

const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5176'], {
  cwd: root,
  stdio: 'ignore',
});

const wait = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch('http://127.0.0.1:5176/hakoniwa/?autostart=1');
    if (r.ok) break;
  } catch {}
  await wait(250);
}

const browser = await chromium.launch({
  headless: true,
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--use-gl=angle', '--use-angle=metal', '--disable-dev-shm-usage'],
});

const errors = [];
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
page.on('console', msg => { if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`); });

await page.goto('http://127.0.0.1:5176/hakoniwa/?autostart=1');
await page.waitForFunction(() => Boolean(globalThis.hakoniwa?.game?.world && globalThis.hakoniwa?.pilot), null, { timeout: 30000 });

async function setEnv(timeVal, weatherVal, qualityVal = 'ultra') {
  await page.evaluate(({ timeVal, weatherVal, qualityVal }) => {
    const t = document.getElementById('time');
    const w = document.getElementById('weather');
    if (t) { t.value = String(timeVal); t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('change')); }
    if (w) { w.value = weatherVal; w.dispatchEvent(new Event('change')); }
    globalThis.hakoniwa.setQuality?.(qualityVal);
  }, { timeVal, weatherVal, qualityVal });
  const expectedPhase = timeVal >= 19.3 || timeVal < 5 ? 'night' : timeVal >= 16 ? 'evening' : 'day';
  await page.waitForFunction(
    ({ expectedPhase, weatherVal }) => {
      const c = globalThis.hakoniwa?.game?.world?.preset?.conditions;
      return c && c.time === expectedPhase && c.weather === weatherVal && globalThis.hakoniwa.pilot?.getStats?.().active;
    },
    { expectedPhase, weatherVal },
    { timeout: 15000 }
  );
  await wait(800);
}

async function lookFrom(x, z, yawRad, mode = 'first', fov = 62, pitchOffset = -0.14) {
  await page.evaluate(({ x, z, yawRad, mode, fov, pitchOffset }) => {
    const { game, phase2 } = globalThis.hakoniwa;
    // Hide goal beacon beam during photo comparison captures
    if (phase2?.beacon?.hide) phase2.beacon.hide();
    const beaconMesh = game.world?.city?.getObjectByName?.('GoalBeacon') || game.renderer?.domElement;
    game.world?.environment?.traverse?.(o => { if (o.name?.includes?.('Beacon') || o.userData?.isGoalBeacon) o.visible = false; });
    game.setFov?.(fov);
    game.goTo(x, z);
    game.setCamera(mode);
    game.setHeading(yawRad);
    if (mode === 'first') {
      game.controls.target.y += pitchOffset;
      game.controls.update();
    }
  }, { x, z, yawRad, mode, fov, pitchOffset });
  await wait(450);
}

// 1. Rainy Night Portrait Shots matching images (3).zip
await setEnv(21, 'rain', 'ultra');
// Trigger arrival at Eunhaengsageori first so the goal beacon clears cleanly
await page.evaluate(() => {
  globalThis.hakoniwa.game.goTo(-219.3, -117.6);
  globalThis.hakoniwa.phase2?.beacon?.hide?.();
});
await wait(400);
// SW sidewalk corner (-233.5, -101.5) looking NE (-183, -150) -> dx=+50.5, dz=-48.5
const yawNE = Math.atan2(50.5, -48.5);
await lookFrom(-233.5, -101.5, yawNE, 'first', 62, -0.10);
await page.screenshot({ path: `${outDir}/01_photo_match_t0000.png` });

// Pan right ~42 deg (looking East)
await lookFrom(-233.5, -101.5, yawNE - 0.72, 'first', 62, -0.10);
await page.screenshot({ path: `${outDir}/02_photo_match_t0001_pan_center.png` });

// Pan right ~85 deg (looking SE toward 9F Academy Tower)
await lookFrom(-233.5, -101.5, yawNE - 1.48, 'first', 62, -0.06);
await page.screenshot({ path: `${outDir}/03_photo_match_t0002_pan_right.png` });

// Measure FPS and Memory in Ultra Rainy Night
const perf = await page.evaluate(async () => {
  const frames = [];
  let last = performance.now();
  await new Promise(resolve => {
    let count = 0;
    function step(now) {
      frames.push(now - last);
      last = now;
      count++;
      if (count < 90) requestAnimationFrame(step);
      else resolve();
    }
    requestAnimationFrame(step);
  });
  const avgMs = frames.slice(5).reduce((a, b) => a + b, 0) / Math.max(1, frames.length - 5);
  const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
  return {
    fps: Math.round(1000 / Math.max(1, avgMs)),
    avgFrameMs: Number(avgMs.toFixed(1)),
    heapMB: mem,
    pilotStats: globalThis.hakoniwa.pilot?.getStats?.(),
  };
});

// 2. Landscape Shots (1440x900)
await page.setViewportSize({ width: 1440, height: 900 });
await lookFrom(-238, -104, yawNE - 0.35, 'follow');
await page.screenshot({ path: `${outDir}/04_intersection_front.png` });

await lookFrom(-226, -108, yawNE - 1.45, 'first');
await page.screenshot({ path: `${outDir}/05_building_signs_closeup.png` });

// Day Clear
await setEnv(12, 'clear', 'ultra');
await lookFrom(-231.5, -103.5, yawNE - 0.35, 'first');
await page.screenshot({ path: `${outDir}/06_day_clear.png` });

// Night Dry (Clear Night)
await setEnv(21, 'clear', 'ultra');
await lookFrom(-231.5, -103.5, yawNE - 0.35, 'first');
await page.screenshot({ path: `${outDir}/07_night_dry.png` });

// Foggy Night
await setEnv(21, 'fog', 'ultra');
await lookFrom(-231.5, -103.5, yawNE - 0.35, 'first');
await page.screenshot({ path: `${outDir}/08_foggy_night.png` });

// Snowy Night
await setEnv(21, 'snow', 'ultra');
await lookFrom(-231.5, -103.5, yawNE - 0.35, 'first');
await page.screenshot({ path: `${outDir}/09_snowy_night.png` });

// Driving View in Rainy Night
await setEnv(21, 'rain', 'high');
await page.evaluate(() => {
  const { game, phase2 } = globalThis.hakoniwa;
  game.goTo(-222, -135);
  phase2?.playerVehicle?.toggleBoard?.();
});
await wait(600);
await page.screenshot({ path: `${outDir}/10_driving_view.png` });

await browser.close();
server.kill();

const report = { perf, errors };
await writeFile(`${outDir}/report.json`, JSON.stringify(report, null, 2));
console.log('Verification complete:', JSON.stringify(report));
