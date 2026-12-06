export const SCENARIO_FORMAT = 'seoul-life-scenario-v1';
export const TRIGGER_TYPES = new Set(['clue', 'npc', 'event', 'sound']);

/**
 * Convert exported seoul-life-markers-v1 records into a coordinate-based
 * seoul-life-scenario-v1 stub for future Mystery Engine episodes.
 */
export function markersToScenario(regionId, markersDocument) {
  const list = Array.isArray(markersDocument?.markers) ? markersDocument.markers : [];
  const triggers = list
    .filter(m => m && Number.isFinite(m.lat) && Number.isFinite(m.lon) && TRIGGER_TYPES.has(m.type))
    .map((m, index) => ({
      id: m.id || `trigger-${index + 1}`,
      type: m.type,
      name: String(m.name || `장소 ${index + 1}`),
      lat: m.lat,
      lon: m.lon,
      radius: Number.isFinite(m.radius) && m.radius > 0 ? m.radius : 8,
      timeOfDay: m.timeOfDay || 'any',
      note: String(m.note || '')
    }));
  return {
    format: SCENARIO_FORMAT,
    regionId: String(regionId || 'unknown'),
    triggers
  };
}

/**
 * Resolve WGS84 scenario triggers into current scene world coordinates.
 */
export function resolveScenarioTriggers(scenario, coordinates) {
  if (scenario?.format !== SCENARIO_FORMAT || !coordinates) return [];
  return (scenario.triggers || []).flatMap(trigger => {
    const world = coordinates.toWorld(trigger.lat, trigger.lon);
    if (!world) return [];
    return [{ ...trigger, x: world.x, z: world.z }];
  });
}

/**
 * Return triggers whose world position is within radius and whose timeOfDay matches.
 */
export function findActiveTriggers(resolvedTriggers, playerPosition, { timeOfDay = 'day' } = {}) {
  if (!playerPosition) return [];
  return resolvedTriggers.filter(trigger => {
    if (trigger.timeOfDay && trigger.timeOfDay !== 'any' && trigger.timeOfDay !== timeOfDay) return false;
    const distance = Math.hypot(playerPosition.x - trigger.x, playerPosition.z - trigger.z);
    return distance <= (trigger.radius || 8);
  });
}
