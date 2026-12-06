export const MARKER_TYPES = {
  landmark: '랜드마크',
  start: '시작 위치',
  npc: 'NPC 위치',
  clue: '단서 위치',
  event: '사건 발생 위치',
  sound: '사운드 위치',
  camera: '카메라 위치',
  goal: '미션 목적지',
  entrance: '건물 출입구'
};

export function parseImportedMarkers(payload) {
  const list = Array.isArray(payload) ? payload : payload?.markers;
  if (!Array.isArray(list)) throw new Error('유효한 마커 JSON 형식이 아닙니다.');
  return list
    .filter(m => m && typeof m.name === 'string' && m.name.trim() && Number.isFinite(m.lat) && Number.isFinite(m.lon))
    .map(m => ({
      id: typeof m.id === 'string' && m.id ? m.id : crypto.randomUUID(),
      name: m.name.trim().slice(0, 80),
      type: MARKER_TYPES[m.type] ? m.type : 'landmark',
      note: typeof m.note === 'string' ? m.note.slice(0, 500) : '',
      lat: m.lat,
      lon: m.lon,
      ...(m.time ? { time: m.time } : {}),
      ...(m.weather ? { weather: m.weather } : {}),
      ...(Array.isArray(m.cameraDirection) ? { cameraDirection: m.cameraDirection } : {})
    }));
}
