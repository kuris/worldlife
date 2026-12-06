export function junggyeBounds({start,destination}) {
  return {
    center: [(start.lat + destination.lat) / 2, (start.lon + destination.lon) / 2],
    size: 920
  };
}
