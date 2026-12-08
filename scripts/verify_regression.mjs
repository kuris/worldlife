import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const root = process.cwd();
const outDir = `${root}/docs/screenshots/regression`;
await mkdir(outDir, { recursive: true });

const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5179'], {
  cwd: root,
  stdio: 'ignore',
});

const wait = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch('http://127.0.0.1:5179/hakoniwa/?autostart=1');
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

await page.goto('http://127.0.0.1:5179/hakoniwa/?autostart=1&time=21&weather=rain&quality=high');
await page.waitForFunction(() => Boolean(globalThis.hakoniwa?.game?.world && globalThis.hakoniwa?.phase2?.traffic), null, { timeout: 30000 });
await wait(1500);

// 1. Check vehicles & bus colors + wheels + continuity in Eunhaengsageori
const vehicleAudit = await page.evaluate(() => {
  const trafficGroup = globalThis.hakoniwa.game.world.city.getObjectByName('SeoulTrafficSystem');
  if (!trafficGroup) return { found: false };
  let total = 0, colored = 0, withWheels = 0, unculled = 0;
  for (const child of trafficGroup.children) {
    total++;
    let hasWheel = false, hasColor = false, allUnculled = true;
    child.traverse(o => {
      if (!o.isMesh) return;
      if (o.frustumCulled) allUnculled = false;
      if (o.geometry?.type === 'CylinderGeometry') hasWheel = true;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m?.color && (m.color.r < 0.85 || m.color.g < 0.85 || m.color.b < 0.85)) hasColor = true;
    });
    if (hasColor) colored++;
    if (hasWheel) withWheels++;
    if (allUnculled) unculled++;
  }
  return { found: true, total, colored, withWheels, unculled };
});

// 2. Camera modes & rotation + quality switch at Eunhaengsageori
for (const cam of ['first', 'follow', 'quarter']) {
  await page.evaluate(c => {
    globalThis.hakoniwa.game.setCamera(c);
    globalThis.hakoniwa.game.setHeading(0.8);
  }, cam);
  await wait(300);
}
await page.evaluate(() => globalThis.hakoniwa.setQuality('ultra'));
await wait(400);
await page.screenshot({ path: `${outDir}/01_eunhaeng_rain_night_vehicles.png` });

// 3. Board player vehicle & drive
await page.evaluate(() => {
  globalThis.hakoniwa.game.setCamera('follow');
  globalThis.hakoniwa.phase2?.playerVehicle?.toggleBoard?.();
});
await wait(500);
await page.screenshot({ path: `${outDir}/02_eunhaeng_driving.png` });

// 4. Test region switches: Myeongdong, Incheon Chinatown, Jeju Airport
const regionResults = [];
for (const id of ['myeongdong', 'incheon-chinatown', 'jeju-airport']) {
  const ok = await page.evaluate(async pid => {
    const p = globalThis.hakoniwa.koreaPlaces.getById(pid);
    return await globalThis.hakoniwa.koreaPlaces.goToPlace(p);
  }, id);
  await wait(1200);
  await page.screenshot({ path: `${outDir}/03_${id}.png` });
  regionResults.push({ id, ok });
}

await browser.close();
server.kill();

const report = { vehicleAudit, regionResults, errors };
await writeFile(`${outDir}/report.json`, JSON.stringify(report, null, 2));
console.log('Regression report:', JSON.stringify(report));
