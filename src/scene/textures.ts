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
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 256;
  colorCanvas.height = 256;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#d9a484';
  cCtx.fillRect(0, 0, 256, 256);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    cCtx.fillStyle =
      i % 2 === 0 ? 'rgba(182, 122, 92, 0.14)' : 'rgba(242, 202, 176, 0.12)';
    cCtx.fillRect(x, y, 2, 2);

    bCtx.fillStyle =
      i % 2 === 0 ? 'rgba(105, 105, 105, 0.25)' : 'rgba(150, 150, 150, 0.2)';
    bCtx.fillRect(x, y, 2, 2);
  }

  bCtx.strokeStyle = 'rgba(75, 75, 75, 0.32)';
  bCtx.lineWidth = 1.5;
  for (let y = 32; y < 256; y += 64) {
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.quadraticCurveTo(128, y + 4, 256, y);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createWoolSuitTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1f242d';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.lineWidth = 1;
  for (let i = -256; i < 512; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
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
      contactShadow.dispose();
      clockFace.dispose();
      coordLabels.forEach((t) => t.dispose());
    },
  };
}
