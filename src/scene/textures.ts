import * as THREE from 'three';

export interface WoodTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface SceneTextures {
  darkSquare: WoodTextureSet;
  lightSquare: WoodTextureSet;
  frameWood: WoodTextureSet;
  tableWood: WoodTextureSet;
  skinMap: THREE.CanvasTexture;
  skinBump: THREE.CanvasTexture;
  suitMap: THREE.CanvasTexture;
  watchDial: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  clockFace: THREE.CanvasTexture;
  coordLabels: THREE.CanvasTexture[];
  dispose: () => void;
}

function createWoodTextureSet(
  baseHex: string,
  grainHex: string,
  detailHex: string,
  seedOffset: number,
  maxAnisotropy: number,
  repeat = 1,
): WoodTextureSet {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const wave =
      Math.sin((y + seedOffset) * 0.045) * 14 +
      Math.cos((y + seedOffset) * 0.13) * 5;
    const isDarkGrain = y % 6 === 0;
    const alpha = 0.16 + ((y * 17) % 10) * 0.015;
    const lineWidth = 1.2 + (y % 3) * 0.5;

    cCtx.strokeStyle = isDarkGrain ? grainHex : detailHex;
    cCtx.globalAlpha = alpha;
    cCtx.lineWidth = lineWidth;
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.bezierCurveTo(170, y + wave, 340, y - wave, size, y);
    cCtx.stroke();

    bCtx.strokeStyle = isDarkGrain ? '#5a5a5a' : '#9c9c9c';
    bCtx.globalAlpha = alpha * 1.1;
    bCtx.lineWidth = lineWidth;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.bezierCurveTo(170, y + wave, 340, y - wave, size, y);
    bCtx.stroke();
  }
  cCtx.globalAlpha = 1.0;
  bCtx.globalAlpha = 1.0;

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeat, repeat);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createSkinMaps(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Warm natural skin base with subtle subsurface-like tonal gradient
  const baseGrad = cCtx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, '#d8a280');
  baseGrad.addColorStop(0.5, '#d19877');
  baseGrad.addColorStop(1, '#c68a6a');
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Soft warm mottling for lifelike organic skin tone
  for (let i = 0; i < 42; i++) {
    const cx = (i * 67 + 23) % size;
    const cy = (i * 97 + 41) % size;
    const rad = 18 + (i % 5) * 9;
    const g = cCtx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    if (i % 3 === 0) {
      g.addColorStop(0, 'rgba(186, 108, 84, 0.10)');
      g.addColorStop(1, 'rgba(186, 108, 84, 0)');
    } else if (i % 3 === 1) {
      g.addColorStop(0, 'rgba(244, 206, 180, 0.09)');
      g.addColorStop(1, 'rgba(244, 206, 180, 0)');
    } else {
      g.addColorStop(0, 'rgba(164, 104, 78, 0.08)');
      g.addColorStop(1, 'rgba(164, 104, 78, 0)');
    }
    cCtx.fillStyle = g;
    cCtx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }

  // Fine organic skin pores and micro-texture
  for (let i = 0; i < 2400; i++) {
    const x = (i * 73 + (i % 11) * 19) % size;
    const y = (i * 137 + (i % 7) * 29) % size;
    cCtx.fillStyle =
      i % 2 === 0 ? 'rgba(166, 104, 78, 0.07)' : 'rgba(246, 212, 188, 0.06)';
    cCtx.fillRect(x, y, 1.5, 1.5);

    bCtx.fillStyle =
      i % 2 === 0 ? 'rgba(110, 110, 110, 0.22)' : 'rgba(146, 146, 146, 0.18)';
    bCtx.fillRect(x, y, 1.5, 1.5);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createWoolSuitTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Mid-light neutral weave so multiplying by material.color yields rich, tailored hues without crushing to black
  ctx.fillStyle = '#b4b8c0';
  ctx.fillRect(0, 0, size, size);

  const stripeW = 16;
  for (let x = 0; x < size; x += stripeW) {
    const dir = (x / stripeW) % 2 === 0 ? 1 : -1;
    ctx.strokeStyle = dir > 0 ? 'rgba(255, 255, 255, 0.18)' : 'rgba(25, 28, 36, 0.18)';
    ctx.lineWidth = 1.4;
    for (let y = -stripeW; y < size + stripeW; y += 5) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + stripeW, y + dir * stripeW);
      ctx.stroke();
    }
  }

  // Subtle fabric micro-grain
  for (let i = 0; i < 1400; i++) {
    const px = (i * 53) % size;
    const py = (i * 97) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(px, py, 2, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWatchDialTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  const dialGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
  dialGrad.addColorStop(0, '#1e2736');
  dialGrad.addColorStop(1, '#0c1118');
  ctx.fillStyle = dialGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, cx, 0, Math.PI * 2);
  ctx.fill();

  // Brushed gold baton indices
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const major = i % 3 === 0;
    const r1 = cx - (major ? 18 : 13);
    const r2 = cx - 6;
    ctx.strokeStyle = major ? '#e7c268' : '#b79750';
    ctx.lineWidth = major ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
    ctx.stroke();
  }

  // Dauphine hands set to classic 10:10
  ctx.strokeStyle = '#f2d382';
  ctx.lineCap = 'round';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - 22, cy - 16);
  ctx.stroke();

  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 28, cy - 22);
  ctx.stroke();

  ctx.fillStyle = '#f2d382';
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(8, 4, 2, 0.62)');
  grad.addColorStop(0.55, 'rgba(8, 4, 2, 0.28)');
  grad.addColorStop(1, 'rgba(8, 4, 2, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createClockFaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#f2e6cb';
  ctx.beginPath();
  ctx.arc(cx, cy, cx, 0, Math.PI * 2);
  ctx.fill();

  // Outer chapter ring
  ctx.strokeStyle = '#3b2516';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, cx - 12, 0, Math.PI * 2);
  ctx.stroke();

  // Hour & minute ticks
  for (let i = 0; i < 60; i++) {
    const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isMajor = i % 5 === 0;
    const r1 = cx - (isMajor ? 28 : 19);
    const r2 = cx - 12;
    ctx.strokeStyle = isMajor ? '#24140a' : '#7b6248';
    ctx.lineWidth = isMajor ? 4 : 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
    ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
    ctx.stroke();
  }

  // Red tournament flag near 12 o'clock
  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.moveTo(cx - 10, 32);
  ctx.lineTo(cx - 26, 48);
  ctx.lineTo(cx - 8, 52);
  ctx.closePath();
  ctx.fill();

  // Clock hands (11:55 look)
  ctx.strokeStyle = '#1b110b';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - 18, cy - 52);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 42, cy - 66);
  ctx.stroke();

  ctx.fillStyle = '#cfa849';
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCoordLabelTexture(
  char: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = 'bold 58px Cinzel, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e5be6b';
  ctx.fillText(char, 64, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSceneTextures(renderer: THREE.WebGLRenderer): SceneTextures {
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

  const darkSquare = createWoodTextureSet('#4a2315', '#2a1109', '#63321f', 12, maxAniso);
  const lightSquare = createWoodTextureSet('#e8cfa6', '#cfa972', '#f3dfc0', 47, maxAniso);
  const frameWood = createWoodTextureSet('#2b140c', '#180a05', '#422014', 83, maxAniso);
  const tableWood = createWoodTextureSet('#1c0e09', '#110805', '#2a160f', 119, maxAniso, 4);

  const skin = createSkinMaps(maxAniso);
  const suitMap = createWoolSuitTexture(maxAniso);
  const watchDial = createWatchDialTexture(maxAniso);
  const contactShadow = createContactShadowTexture();
  const clockFace = createClockFaceTexture(maxAniso);
  const coordLabels: THREE.CanvasTexture[] = [];

  return {
    darkSquare,
    lightSquare,
    frameWood,
    tableWood,
    skinMap: skin.map,
    skinBump: skin.bumpMap,
    suitMap,
    watchDial,
    contactShadow,
    clockFace,
    coordLabels,
    dispose: () => {
      darkSquare.map.dispose();
      darkSquare.bumpMap.dispose();
      lightSquare.map.dispose();
      lightSquare.bumpMap.dispose();
      frameWood.map.dispose();
      frameWood.bumpMap.dispose();
      tableWood.map.dispose();
      tableWood.bumpMap.dispose();
      skin.map.dispose();
      skin.bumpMap.dispose();
      suitMap.dispose();
      watchDial.dispose();
      contactShadow.dispose();
      clockFace.dispose();
      coordLabels.forEach((t) => t.dispose());
    },
  };
}
