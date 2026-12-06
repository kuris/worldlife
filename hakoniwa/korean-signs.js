import { placeOf } from './src/landmarks.js';

function academyDistrictAt(scene, signs, building, x, z) {
  if (!signs.academyDistrict || !['commercial','retail'].includes(building.osmUse)) return null;
  const {lat,lon,radius}=signs.academyDistrict;
  const center=placeOf(scene,lat,lon);
  return center && Math.hypot(x-center[0],z-center[1])<=radius ? signs.academyDistrict : null;
}

// Visual vocabulary only. The wording does not identify real tenants.
export function regionalSignWords(scene, signs, building, x, z, slot) {
  const district=academyDistrictAt(scene,signs,building,x,z);
  if (!district) return signs.texts;
  const {academy,street}=district;
  if (slot==='upper' && building.levels>=2) return academy;
  return street;
}

export function academyFacadeAt(scene, signs, building, x, z) {
  const district=academyDistrictAt(scene,signs,building,x,z);
  if (!district?.facades?.length || building.levels<3) return null;
  return district.facades[building.seed % district.facades.length];
}
