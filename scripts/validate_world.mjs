import { readFile, writeFile } from 'node:fs/promises';
import { checkRouteClearance } from '../src/route-clearance.js';

const routeUrl = new URL('../data/nowon/junggye/route.json', import.meta.url);
const route = JSON.parse(await readFile(routeUrl, 'utf8'));
const {elements} = JSON.parse(await readFile(new URL('../data/nowon/junggye/raw/overpass.json',import.meta.url),'utf8'));
const origin = { lat: 37.6508, lon: 127.078 };
const scale = 95000;
const xy = ([lat, lon]) => [(lon - origin.lon) * scale * Math.cos(origin.lat * Math.PI / 180), (lat - origin.lat) * scale];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pointSegmentDistance = (p, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / len2)) : 0;
  return distance(p, [a[0] + dx * t, a[1] + dz * t]);
};
const roadWidth = kind => kind === 'arterial' ? 12 : kind === 'footpath' ? 3.4 : 7;
const roads = route.roads.map(road => ({ ...road, points: road.points.map(xy), width: roadWidth(road.kind) }));
const nearestRoad = point => roads.reduce((best, road) => {
  for (let i = 1; i < road.points.length; i++) best = Math.min(best, pointSegmentDistance(point, road.points[i - 1], road.points[i]));
  return best;
}, Infinity);
const connectivity = [];
for (let i = 1; i < route.path.length; i++) connectivity.push(distance(xy(route.path[i - 1]), xy(route.path[i])));
const footprints = elements.filter(way=>way.type==='way' && way.tags?.building && way.geometry && way.nodes?.[0]===way.nodes?.at(-1))
  .map(way=>way.geometry.map(({lat,lon})=>xy([lat,lon])));
function insideFootprint(x,z,points) {
  let inside=false;
  for (let i=0,j=points.length-1;i<points.length;j=i++) {
    const [ax,az]=points[i],[bx,bz]=points[j];
    if ((az>z)!==(bz>z) && x<(bx-ax)*(z-az)/(bz-az)+ax) inside=!inside;
  }
  return inside;
}
const footprintClearance = checkRouteClearance(route.path.map(xy),(x,z)=>footprints.some(points=>insideFootprint(x,z,points)));
const junctionRoads = elements.filter(way=>{
  if (!way.tags?.highway || !way.nodes) return false;
  const node=way.geometry?.[way.nodes.indexOf(route.destination.osmNode)];
  return node?.lat===route.destination.lat && node?.lon===route.destination.lon;
}).map(way=>way.tags.name);
const buildings = route.buildings.map(building => {
  const center = xy([building.lat, building.lon]);
  const nearest = nearestRoad(center);
  return { name: building.name, height: building.h, nearestRoadMeters: Number(nearest.toFixed(2)), plausible: building.h > 0 && building.w > 0 && building.d > 0 };
});
const report = {
  generatedAt: new Date().toISOString(),
  source: route.source,
  routePointCount: route.path.length,
  routeSegmentMeters: connectivity.map(value => Number(value.toFixed(2))),
  routeConnected: connectivity.every(value => value > 1 && value < 500),
  footprintClearance,
  junctionRoads,
  startRoadDistanceMeters: Number(nearestRoad(xy([route.start.lat, route.start.lon])).toFixed(2)),
  destinationRoadDistanceMeters: Number(nearestRoad(xy([route.destination.lat, route.destination.lon])).toFixed(2)),
  buildings,
  invalidBuildings: buildings.filter(building => !building.plausible).map(building => building.name),
  warnings: buildings.filter(building => building.nearestRoadMeters < Math.max(4, building.height * 0.08)).map(building => `${building.name}: close to road geometry; inspect footprint clearance`)
};
await writeFile(new URL('../data/nowon/junggye/validation.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!report.routeConnected || footprintClearance.blockedSegments.length || !['중계로','한글비석로'].every(name=>junctionRoads.includes(name)) || report.invalidBuildings.length || report.startRoadDistanceMeters > 30 || report.destinationRoadDistanceMeters > 30) process.exitCode = 1;
