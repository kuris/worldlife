export function checkRouteClearance(points, isBlocked, spacing = .25) {
  const blockedSegments = [];
  let samples = 0;
  for (let i = 1; i < points.length; i++) {
    const [x,z] = points[i-1];
    const [endX,endZ] = points[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(endX-x,endZ-z)/spacing));
    let blockedSamples = 0;
    for (let j = 0; j <= steps; j++) {
      const t = j/steps;
      samples++;
      if (isBlocked(x+(endX-x)*t,z+(endZ-z)*t)) blockedSamples++;
    }
    if (blockedSamples) blockedSegments.push({segment:i-1,blockedSamples});
  }
  return {samples,blockedSegments};
}
