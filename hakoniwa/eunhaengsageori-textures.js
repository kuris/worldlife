import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves = 4) {
  let v = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

function configureRepeat(tex, rx, ry, srgb = false) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates PBR maps for wet/dry Korean urban asphalt with organic puddles.
 */
export function createAsphaltPBR(repeatX = 10, repeatY = 10) {
  const size = 512;
  const [cAlb, ctxAlb] = makeCanvas(size, size);
  const [cNorm, ctxNorm] = makeCanvas(size, size);
  const [cRoughWet, ctxRoughWet] = makeCanvas(size, size);
  const [cRoughDry, ctxRoughDry] = makeCanvas(size, size);

  const imgAlb = ctxAlb.createImageData(size, size);
  const imgNorm = ctxNorm.createImageData(size, size);
  const imgWet = ctxRoughWet.createImageData(size, size);
  const imgDry = ctxRoughDry.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = x / size * 6;
      const ny = y / size * 6;
      const puddleNoise = fbm(nx, ny, 4);
      const grain = hash2(x * 1.7, y * 1.7);
      const fine = fbm(x / 18, y / 18, 2);

      // Puddle mask: values > 0.54 are puddles, smoothed transition
      const puddle = Math.max(0, Math.min(1, (puddleNoise - 0.50) / 0.14));

      // Albedo: dark charcoal asphalt, slightly darker in wet puddles
      const base = 32 + grain * 18 + fine * 10;
      const albVal = Math.round(base * (1 - puddle * 0.28));
      imgAlb.data[idx] = albVal;
      imgAlb.data[idx + 1] = albVal + 1;
      imgAlb.data[idx + 2] = albVal + 3;
      imgAlb.data[idx + 3] = 255;

      // Normal: flatten normals inside puddles so reflections are crisp
      const bumpScale = 1 - puddle * 0.92;
      const gx = (hash2(x + 1, y) - hash2(x - 1, y)) * 0.5 * bumpScale;
      const gy = (hash2(x, y + 1) - hash2(x, y - 1)) * 0.5 * bumpScale;
      imgNorm.data[idx] = Math.round(128 + gx * 85);
      imgNorm.data[idx + 1] = Math.round(128 + gy * 85);
      imgNorm.data[idx + 2] = 255;
      imgNorm.data[idx + 3] = 255;

      // Wet roughness: ~0.04 in puddles, ~0.46 on damp aggregate
      const wetR = Math.round((0.46 * (1 - puddle) + 0.04 * puddle + (grain - 0.5) * 0.08 * (1 - puddle)) * 255);
      const clampedWet = Math.max(8, Math.min(240, wetR));
      imgWet.data[idx] = imgWet.data[idx + 1] = imgWet.data[idx + 2] = clampedWet;
      imgWet.data[idx + 3] = 255;

      // Dry roughness: ~0.86-0.95
      const dryR = Math.round((0.86 + grain * 0.09) * 255);
      imgDry.data[idx] = imgDry.data[idx + 1] = imgDry.data[idx + 2] = dryR;
      imgDry.data[idx + 3] = 255;
    }
  }

  ctxAlb.putImageData(imgAlb, 0, 0);
  ctxNorm.putImageData(imgNorm, 0, 0);
  ctxRoughWet.putImageData(imgWet, 0, 0);
  ctxRoughDry.putImageData(imgDry, 0, 0);

  return {
    map: configureRepeat(new THREE.CanvasTexture(cAlb), repeatX, repeatY, true),
    normalMap: configureRepeat(new THREE.CanvasTexture(cNorm), repeatX, repeatY, false),
    roughnessMapWet: configureRepeat(new THREE.CanvasTexture(cRoughWet), repeatX, repeatY, false),
    roughnessMapDry: configureRepeat(new THREE.CanvasTexture(cRoughDry), repeatX, repeatY, false),
  };
}

/**
 * Creates PBR maps for Korean dark-gray rectangular sidewalk paving blocks (보도블록).
 */
export function createSidewalkPaverPBR(repeatX = 12, repeatY = 12) {
  const size = 512;
  const [cAlb, ctxAlb] = makeCanvas(size, size);
  const [cNorm, ctxNorm] = makeCanvas(size, size);
  const [cRough, ctxRough] = makeCanvas(size, size);

  ctxAlb.fillStyle = '#3a3d42';
  ctxAlb.fillRect(0, 0, size, size);
  ctxNorm.fillStyle = 'rgb(128,128,255)';
  ctxNorm.fillRect(0, 0, size, size);
  ctxRough.fillStyle = 'rgb(88,88,88)';
  ctxRough.fillRect(0, 0, size, size);

  const rows = 8, cols = 4;
  const bh = size / rows, bw = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * bw + offset;
      const by = r * bh;
      const h = hash2(r * 13 + c, c * 7 + r);
      const shade = Math.round(52 + h * 26);
      ctxAlb.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      ctxAlb.fillRect(bx + 2, by + 2, bw - 4, bh - 4);

      // Subtle wet sheen variation per paver
      const rVal = Math.round(55 + (1 - h) * 65);
      ctxRough.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      ctxRough.fillRect(bx + 2, by + 2, bw - 4, bh - 4);

      // Mortar bevels in normal map
      ctxNorm.fillStyle = 'rgb(128,165,255)';
      ctxNorm.fillRect(bx + 2, by + 1, bw - 4, 2);
      ctxNorm.fillStyle = 'rgb(128,90,255)';
      ctxNorm.fillRect(bx + 2, by + bh - 3, bw - 4, 2);
      ctxNorm.fillStyle = 'rgb(165,128,255)';
      ctxNorm.fillRect(bx + 1, by + 2, 2, bh - 4);
      ctxNorm.fillStyle = 'rgb(90,128,255)';
      ctxNorm.fillRect(bx + bw - 3, by + 2, 2, bh - 4);
    }
  }

  return {
    map: configureRepeat(new THREE.CanvasTexture(cAlb), repeatX, repeatY, true),
    normalMap: configureRepeat(new THREE.CanvasTexture(cNorm), repeatX, repeatY, false),
    roughnessMap: configureRepeat(new THREE.CanvasTexture(cRough), repeatX, repeatY, false),
  };
}

/**
 * Creates yellow tactile paving texture (점자블록).
 */
export function createTactilePavingTexture(repeatX = 16, repeatY = 1) {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#d4a31c';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#99720d';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  // Raised tactile dots (4x4 grid per tile)
  for (let y = 16; y < size; y += 32) {
    for (let x = 16; x < size; x += 32) {
      ctx.fillStyle = '#f0c43c';
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a87d10';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  return configureRepeat(new THREE.CanvasTexture(c), repeatX, repeatY, true);
}

/**
 * Creates a crisp Korean illuminated signboard texture.
 */
export function createKoreanSignTexture({
  text,
  subtext = '',
  bg = '#1b2b44',
  fg = '#ffffff',
  accent = '#ffd166',
  border = '',
  width = 512,
  height = 128,
  align = 'center',
  neon = false,
} = {}) {
  const [c, ctx] = makeCanvas(width, height);

  // Subtle backlit gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, bg);
  grad.addColorStop(1, bg);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Panel dividers / frame
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, width - 6, height - 6);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, width - 4, height - 4);
  }

  // Optional left accent badge
  if (accent && align === 'left') {
    ctx.fillStyle = accent;
    ctx.fillRect(14, 18, 12, height - 36);
  }

  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  const tx = align === 'left' ? 42 : width / 2;

  if (neon) {
    ctx.shadowColor = fg;
    ctx.shadowBlur = 16;
  }

  const fontSize = subtext ? Math.round(height * 0.42) : Math.round(height * 0.48);
  ctx.font = `800 ${fontSize}px "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;
  ctx.fillStyle = fg;
  ctx.fillText(text, tx, subtext ? height * 0.38 : height * 0.52, width - 56);

  if (subtext) {
    ctx.shadowBlur = 0;
    ctx.font = `600 ${Math.round(height * 0.24)}px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
    ctx.fillStyle = accent || fg;
    ctx.fillText(subtext, tx, height * 0.74, width - 56);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Creates a green Korean overhead road direction sign (도로표지판).
 */
export function createRoadDirectionSignTexture() {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#0f6b43';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('↑  중 계 로', 256, 78);
  ctx.font = '700 30px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  ctx.fillText('← 상계역        하계역 →', 256, 152);
  ctx.font = '600 24px "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  ctx.fillStyle = '#ffd54f';
  ctx.fillText('은행사거리 · 한글비석로', 256, 208);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates KB-style beige stone cladding texture + window grid emissive map for buildings.
 */
export function createStoneFacadeTextures() {
  const [cAlb, ctxAlb] = makeCanvas(512, 512);
  ctxAlb.fillStyle = '#c8bfb2';
  ctxAlb.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 32) {
    for (let x = 0; x < 512; x += 64) {
      const v = Math.round(188 + (hash2(x, y) - 0.5) * 18);
      ctxAlb.fillStyle = `rgb(${v},${v - 7},${v - 16})`;
      ctxAlb.fillRect(x + 1, y + 1, 62, 30);
    }
  }
  const map = configureRepeat(new THREE.CanvasTexture(cAlb), 3, 2, true);
  return { map };
}

/**
 * Creates a multi-floor commercial window emissive texture with realistic irregular lit rooms.
 */
export function createCommercialWindowsTexture(floors = 8, cols = 8, seed = 1) {
  const w = 512, h = 512;
  const [cAlb, ctxAlb] = makeCanvas(w, h);
  const [cEm, ctxEm] = makeCanvas(w, h);

  ctxAlb.fillStyle = '#3a3f47';
  ctxAlb.fillRect(0, 0, w, h);
  ctxEm.fillStyle = '#000000';
  ctxEm.fillRect(0, 0, w, h);

  const cw = w / cols, ch = h / floors;
  const tones = ['#ffe3b3', '#ffd28a', '#e3f0ff', '#fff4dc', '#b8dcff'];

  for (let f = 0; f < floors; f++) {
    // Spandrel band between floors
    ctxAlb.fillStyle = '#4e545e';
    ctxAlb.fillRect(0, f * ch, w, ch * 0.28);

    for (let col = 0; col < cols; col++) {
      const r = hash2(f * 17 + seed, col * 31 + seed);
      const wx = col * cw + 6;
      const wy = f * ch + ch * 0.30;
      const ww = cw - 12;
      const wh = ch * 0.62;

      ctxAlb.fillStyle = '#182230';
      ctxAlb.fillRect(wx, wy, ww, wh);

      if (r > 0.34) {
        const tone = tones[Math.floor(hash2(col + seed, f * 7) * tones.length)];
        const alpha = 0.45 + r * 0.55;
        ctxEm.fillStyle = tone;
        ctxEm.globalAlpha = alpha;
        ctxEm.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        ctxEm.globalAlpha = 1;
      }
    }
  }

  const map = new THREE.CanvasTexture(cAlb);
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}
