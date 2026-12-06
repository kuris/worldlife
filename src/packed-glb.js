export async function fetchPackedGlb(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GLB asset unavailable (${response.status})`);
  const buffer = await response.arrayBuffer();
  const header = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (header[0] !== 31 || header[1] !== 139) return buffer;
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
