import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const root = process.cwd();
const outDir = `${root}/docs/screenshots/korea-places`;
await mkdir(outDir, { recursive: true });

const server = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5178'], {
  cwd: root,
  stdio: 'ignore',
});

const wait = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch('http://127.0.0.1:5178/hakoniwa/?autostart=1');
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
const results = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));

await page.goto('http://127.0.0.1:5178/hakoniwa/?autostart=1');
await page.waitForFunction(() => Boolean(globalThis.hakoniwa?.koreaPlaces && globalThis.hakoniwa?.game?.world), null, { timeout: 30000 });

const targets = ['gwanghwamun', 'gangnam-station', 'haeundae', 'jeonju-hanok', 'jeju-airport'];

for (const id of targets) {
  const t0 = Date.now();
  const ok = await page.evaluate(async placeId => {
    const place = globalThis.hakoniwa.koreaPlaces.getById(placeId);
    return await globalThis.hakoniwa.koreaPlaces.goToPlace(place);
  }, id);
  await wait(800);
  const info = await page.evaluate(() => ({
    center: globalThis.hakoniwa.game.world?.scene?.center,
    buildings: globalThis.hakoniwa.game.world?.scene?.buildings?.length || 0,
    roads: globalThis.hakoniwa.game.world?.scene?.roads?.length || 0,
    cityStats: globalThis.hakoniwa.cityEngine?.getStats?.(),
  }));
  await page.screenshot({ path: `${outDir}/${id}.png` });
  results.push({ id, ok, elapsedMs: Date.now() - t0, ...info });
  console.log(`Captured ${id}:`, JSON.stringify({ ok, elapsedMs: Date.now() - t0, buildings: info.buildings, roads: info.roads }));
}

await browser.close();
server.kill();

await writeFile(`${outDir}/report.json`, JSON.stringify({ results, errors }, null, 2));
console.log('Korea Places verification complete:', JSON.stringify({ results, errors }));
