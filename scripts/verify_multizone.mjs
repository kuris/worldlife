import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const root = process.cwd();
const outDir = `${root}/docs/screenshots/multizone`;
await mkdir(outDir, { recursive: true });

const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5177'], {
  cwd: root,
  stdio: 'ignore',
});

const wait = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch('http://127.0.0.1:5177/hakoniwa/?autostart=1');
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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
page.on('console', msg => { if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`); });

await page.goto('http://127.0.0.1:5177/hakoniwa/?autostart=1');
await page.waitForFunction(() => Boolean(globalThis.hakoniwa?.game?.world && globalThis.hakoniwa?.cityEngine), null, { timeout: 30000 });

async function setEnv(timeVal, weatherVal, qualityVal = 'high') {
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
      return c && c.time === expectedPhase && c.weather === weatherVal && globalThis.hakoniwa.cityEngine?.getStats?.().active;
    },
    { expectedPhase, weatherVal },
    { timeout: 15000 }
  );
  await wait(700);
}

const zones = [
  { id: '01_eunhaeng_academy', x: -233.5, z: -101.5, yaw: 0.78 },
  { id: '02_arterial_road', x: -232, z: 195, yaw: 0.1 },
  { id: '03_apartment_jinro', x: 215, z: 112, yaw: -0.6 },
  { id: '04_alley_residential', x: -110, z: -73, yaw: 1.2 },
  { id: '05_school_zone', x: -390, z: -415, yaw: -2.4 },
];

// Capture Rainy Night across all zones
await setEnv(21, 'rain', 'high');
for (const z of zones) {
  await page.evaluate(({ x, z: zz, yaw }) => {
    const { game } = globalThis.hakoniwa;
    game.goTo(x, zz);
    game.setCamera('follow');
    game.setHeading(yaw);
  }, z);
  await wait(450);
  await page.screenshot({ path: `${outDir}/${z.id}_rain_night.png` });
}

const perf = await page.evaluate(async () => {
  const frames = [];
  let last = performance.now();
  await new Promise(resolve => {
    let count = 0;
    function step(now) {
      frames.push(now - last);
      last = now;
      count++;
      if (count < 70) requestAnimationFrame(step);
      else resolve();
    }
    requestAnimationFrame(step);
  });
  const avgMs = frames.slice(5).reduce((a, b) => a + b, 0) / Math.max(1, frames.length - 5);
  return {
    fps: Math.round(1000 / Math.max(1, avgMs)),
    avgFrameMs: Number(avgMs.toFixed(1)),
    cityEngine: globalThis.hakoniwa.cityEngine?.getStats?.(),
    pilot: globalThis.hakoniwa.pilot?.getStats?.(),
  };
});

// Capture Clear Day across all zones
await setEnv(12, 'clear', 'high');
for (const z of zones) {
  await page.evaluate(({ x, z: zz, yaw }) => {
    const { game } = globalThis.hakoniwa;
    game.goTo(x, zz);
    game.setCamera('follow');
    game.setHeading(yaw);
  }, z);
  await wait(450);
  await page.screenshot({ path: `${outDir}/${z.id}_day_clear.png` });
}

await browser.close();
server.kill();

await writeFile(`${outDir}/report.json`, JSON.stringify({ perf, errors }, null, 2));
console.log('Multi-zone verification complete:', JSON.stringify({ perf, errors }));
