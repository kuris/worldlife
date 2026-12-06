import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { junggyeBounds } from '../hakoniwa/junggye-bounds.js';
import { createLocalCoordinates } from '../hakoniwa/geo-engine.js';
import route from '../data/nowon/junggye/route.json' with {type:'json'};

const intervals = 3600;
const side = intervals + 1;
const tiles = new Map();
for (const input of process.argv.slice(2)) {
  const matched = /^N37E(126|127)\.hgt\.gz$/.exec(basename(input));
  if (!matched) throw new Error('Expected a Mapzen Skadi N37E126.hgt.gz or N37E127.hgt.gz tile');
  const compressed = await readFile(input);
  const data = gunzipSync(compressed);
  if (data.length !== side * side * 2) throw new Error('Expected the 1 arc-second HGT grid');
  tiles.set(Number(matched[1]), {
    data,
    url: `https://s3.amazonaws.com/elevation-tiles-prod/skadi/N37/${basename(input)}`,
    sha256: createHash('sha256').update(compressed).digest('hex')
  });
}
if (!tiles.has(126) || !tiles.has(127)) throw new Error('Pass both N37E126.hgt.gz and N37E127.hgt.gz');

function sample(lat, lon) {
  const lonCorner = Math.floor(lon);
  const tile = tiles.get(lonCorner);
  if (!tile) throw new Error(`Missing elevation tile N37E${lonCorner}`);
  const x = (lon - lonCorner) * intervals;
  const z = (38 - lat) * intervals;
  if (x < 0 || z < 0 || x >= intervals || z >= intervals) throw new Error('Terrain sample outside N37E127');
  const west = Math.floor(x), north = Math.floor(z);
  const read = (c,r) => {
    const height = tile.data.readInt16BE(2 * (r * side + c));
    if (height === -32768) throw new Error('No elevation available at the sample location');
    return height;
  };
  const mix = (a,b,t) => a + (b - a) * t;
  return mix(
    mix(read(west,north), read(west+1,north), x-west),
    mix(read(west,north+1), read(west+1,north+1), x-west),
    z-north
  );
}

const bounds = junggyeBounds(route);
const coords = createLocalCoordinates(bounds);
const count = 33;
const heights = [];
for (let row = 0; row < count; row++) {
  for (let column = 0; column < count; column++) {
    const {lat,lon} = coords.toWgs84(
      (column / (count - 1) - 0.5) * bounds.size,
      (row / (count - 1) - 0.5) * bounds.size
    );
    heights.push(Math.round(sample(lat,lon) * 100) / 100);
  }
}
const minElevation = Math.min(...heights);
const maxElevation = Math.max(...heights);
const json = {
  ...bounds, count, minElevation, maxElevation,
  heights: heights.map(height => Math.round((height-minElevation) * 100) / 100),
  source: 'SRTM data courtesy of the U.S. Geological Survey · Mapzen Terrain Tiles',
  link: 'https://registry.opendata.aws/terrain-tiles/',
  tile: tiles.get(127).url,
  sha256: tiles.get(127).sha256
};
function skylineProfile() {
  // The native skyline uses the tangent of the highest terrain angle, clockwise from north.
  const observerElevation = heights.reduce((sum,height)=>sum+height,0) / heights.length;
  const step = 2;
  const near = 900, far = 25000, stride = 30;
  const tan = [];
  for (let azimuth = 0; azimuth < 360; azimuth += step) {
    const angle = azimuth * Math.PI / 180;
    const east = Math.sin(angle), south = -Math.cos(angle);
    let highest = 0;
    for (let distance = near; distance <= far; distance += stride) {
      const {lat,lon} = coords.toWgs84(east * distance,south * distance);
      const curvature = distance ** 2 / (2 * 6371000 * 1.17);
      highest = Math.max(highest,(sample(lat,lon) - observerElevation - curvature) / distance);
    }
    tan.push(Math.round(highest*10000) / 10000);
  }
  return {
    step, tan, near, far, stride, observerElevation,
    tiles: [126,127].map(lon=>({url:tiles.get(lon).url,sha256:tiles.get(lon).sha256}))
  };
}
json.horizon = skylineProfile();
await writeFile(new URL('../data/nowon/junggye/terrain.json',import.meta.url),JSON.stringify(json)+'\n');
console.log(`${count}×${count} terrain grid, ${minElevation}–${maxElevation} m`);
