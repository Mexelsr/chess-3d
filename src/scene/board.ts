import * as THREE from 'three';
import { FILES } from '../chess/engine';
import { createCoordLabelTexture, type SceneTextures } from './textures';

export const BOARD_Y = 0.36;
export const SQUARE_SIZE = 1.0;

export function squareToWorld(sq: string, out = new THREE.Vector3()): THREE.Vector3 {
  const fIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rIdx = Number.parseInt(sq[1], 10) - 1;
  return out.set((fIdx - 3.5) * SQUARE_SIZE, BOARD_Y, (3.5 - rIdx) * SQUARE_SIZE);
}

export function worldToSquare(pos: THREE.Vector3): string | null {
  const fIdx = Math.floor((pos.x + 4 * SQUARE_SIZE) / SQUARE_SIZE);
  const rFromTop = Math.floor((pos.z + 4 * SQUARE_SIZE) / SQUARE_SIZE);
  if (fIdx < 0 || fIdx > 7 || rFromTop < 0 || rFromTop > 7) return null;
  const rank = 8 - rFromTop;
  return `${FILES[fIdx]}${rank}`;
}

export interface BoardEnvironment {
  squareHighlights: Record<string, THREE.Mesh>;
  hlDiscGeo: THREE.BufferGeometry;
  hlCaptureRingGeo: THREE.BufferGeometry;
  hoverRing: THREE.Mesh;
  lastMoveFromMesh: THREE.Mesh;
  lastMoveToMesh: THREE.Mesh;
  checkRingMesh: THREE.Mesh;
  setClockTurn: (turn: 'w' | 'b') => void;
  updateLandingRipple: (dt: number) => void;
  triggerLandingRipple: (worldPos: THREE.Vector3, isCapture?: boolean) => void;
  dispose: () => void;
}

export function buildBoardEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  textures: SceneTextures,
  enableShadows: boolean,
): BoardEnvironment {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Crafted Mahogany Study Table (terminates cleanly behind the opponent's edge so seated posture reads naturally)
  const tableMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(17.5, 0.52, 13.5)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.tableWood.map,
        bumpMap: textures.tableWood.bumpMap,
        bumpScale: 0.012,
        roughness: 0.58,
        metalness: 0.04,
      }),
    ),
  );
  tableMesh.position.set(0, -0.26, 0);
  tableMesh.receiveShadow = enableShadows;
  scene.add(tableMesh);

  // Subtle dark walnut apron/bevel beneath the table edge
  const tableApron = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(16.9, 0.65, 12.9)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x120906,
        roughness: 0.72,
        metalness: 0.04,
      }),
    ),
  );
  tableApron.position.set(0, -0.78, 0);
  scene.add(tableApron);

  // Dark Study Room Floor beneath the table
  const floorMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(90, 90)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0b0705,
        roughness: 0.92,
        metalness: 0.0,
      }),
    ),
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -2.8;
  scene.add(floorMesh);

  // Chessboard Cabinet & Beveled Rosewood Frame
  const boardGroup = new THREE.Group();
  scene.add(boardGroup);

  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.frameWood.map,
      bumpMap: textures.frameWood.bumpMap,
      bumpScale: 0.01,
      roughness: 0.34,
      metalness: 0.06,
    }),
  );

  const boardBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(9.35, BOARD_Y, 9.35)),
    frameMat,
  );
  boardBase.position.y = BOARD_Y / 2;
  boardBase.castShadow = enableShadows;
  boardBase.receiveShadow = enableShadows;
  boardGroup.add(boardBase);

  // Polished Brass Inlay Trim around the 8x8 playing field
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcfa849,
      roughness: 0.24,
      metalness: 0.88,
    }),
  );
  const brassTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(8.16, 0.014, 8.16)),
    brassMat,
  );
  brassTrim.position.y = BOARD_Y - 0.004;
  brassTrim.receiveShadow = enableShadows;
  boardGroup.add(brassTrim);

  // Outer Perimeter Brass Inlay Strip
  const outerBrass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(9.08, 0.01, 9.08)),
    brassMat,
  );
  outerBrass.position.y = BOARD_Y - 0.006;
  outerBrass.receiveShadow = enableShadows;
  boardGroup.add(outerBrass);

  // 64 Inlaid Maple & Rosewood Squares via 2 InstancedMeshes (32 light + 32 dark)
  const lightSquareMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.lightSquare.map,
      bumpMap: textures.lightSquare.bumpMap,
      bumpScale: 0.004,
      roughness: 0.3,
      metalness: 0.04,
    }),
  );

  const darkSquareMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.darkSquare.map,
      bumpMap: textures.darkSquare.bumpMap,
      bumpScale: 0.004,
      roughness: 0.32,
      metalness: 0.05,
    }),
  );

  const squareTileGeo = trackGeo(new THREE.BoxGeometry(SQUARE_SIZE, 0.02, SQUARE_SIZE));
  const lightTiles = new THREE.InstancedMesh(squareTileGeo, lightSquareMat, 32);
  const darkTiles = new THREE.InstancedMesh(squareTileGeo, darkSquareMat, 32);
  lightTiles.receiveShadow = enableShadows;
  darkTiles.receiveShadow = enableShadows;

  const dummy = new THREE.Object3D();
  let lIdx = 0;
  let dIdx = 0;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = `${FILES[f]}${r + 1}`;
      const isLight = (r + f) % 2 === 1;
      squareToWorld(sq, dummy.position);
      dummy.position.y = BOARD_Y - 0.001;
      dummy.updateMatrix();
      if (isLight) {
        lightTiles.setMatrixAt(lIdx++, dummy.matrix);
      } else {
        darkTiles.setMatrixAt(dIdx++, dummy.matrix);
      }
    }
  }
  lightTiles.instanceMatrix.needsUpdate = true;
  darkTiles.instanceMatrix.needsUpdate = true;
  lightTiles.computeBoundingSphere();
  darkTiles.computeBoundingSphere();
  boardGroup.add(lightTiles);
  boardGroup.add(darkTiles);

  // Dual-Sided Gold Engraved Algebraic Coordinates (a-h, 1-8)
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  const coordPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.36, 0.36));
  coordPlaneGeo.rotateX(-Math.PI / 2);

  for (let i = 0; i < 8; i++) {
    const fTex = createCoordLabelTexture(FILES[i].toUpperCase(), maxAniso);
    textures.coordLabels.push(fTex);
    const fMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: fTex,
        transparent: true,
        opacity: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const xPos = (i - 3.5) * SQUARE_SIZE;

    const frontLabel = new THREE.Mesh(coordPlaneGeo, fMat);
    frontLabel.position.set(xPos, BOARD_Y + 0.008, 4.32);
    boardGroup.add(frontLabel);

    const backLabel = new THREE.Mesh(coordPlaneGeo, fMat);
    backLabel.rotation.y = Math.PI;
    backLabel.position.set(xPos, BOARD_Y + 0.008, -4.32);
    boardGroup.add(backLabel);

    const rankChar = String(i + 1);
    const rTex = createCoordLabelTexture(rankChar, maxAniso);
    textures.coordLabels.push(rTex);
    const rMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: rTex,
        transparent: true,
        opacity: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const zPos = (3.5 - i) * SQUARE_SIZE;

    const leftLabel = new THREE.Mesh(coordPlaneGeo, rMat);
    leftLabel.position.set(-4.32, BOARD_Y + 0.008, zPos);
    boardGroup.add(leftLabel);

    const rightLabel = new THREE.Mesh(coordPlaneGeo, rMat);
    rightLabel.position.set(4.32, BOARD_Y + 0.008, zPos);
    boardGroup.add(rightLabel);
  }

  // Recessed Side Trays for Captured Pieces
  const trayFeltMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x183d28, roughness: 0.9 }),
  );
  const trayBaseGeo = trackGeo(new THREE.BoxGeometry(1.55, 0.16, 8.2));
  const trayFeltGeo = trackGeo(new THREE.BoxGeometry(1.32, 0.02, 7.95));

  const createCaptureTray = (xOffset: number) => {
    const trayGroup = new THREE.Group();
    trayGroup.position.set(xOffset, 0.08, 0);

    const trayBase = new THREE.Mesh(trayBaseGeo, frameMat);
    trayBase.castShadow = enableShadows;
    trayBase.receiveShadow = enableShadows;
    trayGroup.add(trayBase);

    const feltInlay = new THREE.Mesh(trayFeltGeo, trayFeltMat);
    feltInlay.position.y = 0.082;
    feltInlay.receiveShadow = enableShadows;
    trayGroup.add(feltInlay);

    scene.add(trayGroup);
  };
  createCaptureTray(-5.75);
  createCaptureTray(5.75);

  // Classic Wooden & Brass Tournament Clock Prop (angled toward player sightline)
  const clockGroup = new THREE.Group();
  clockGroup.position.set(5.35, 0.0, -4.45);
  clockGroup.rotation.y = -0.48;
  scene.add(clockGroup);

  const clockBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.45, 0.72, 0.56)),
    frameMat,
  );
  clockBody.position.y = 0.36;
  clockBody.castShadow = enableShadows;
  clockBody.receiveShadow = enableShadows;
  clockGroup.add(clockBody);

  const clockTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.5, 0.05, 0.6)),
    brassMat,
  );
  clockTrim.position.y = 0.025;
  clockGroup.add(clockTrim);

  const dialFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.clockFace,
      roughness: 0.42,
      metalness: 0.02,
    }),
  );
  const dialGeo = trackGeo(new THREE.PlaneGeometry(0.46, 0.46));

  [-0.36, 0.36].forEach((dx) => {
    const bezel = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.245, 0.018, 8, 24)),
      brassMat,
    );
    bezel.position.set(dx, 0.38, 0.285);
    clockGroup.add(bezel);

    const dial = new THREE.Mesh(dialGeo, dialFaceMat);
    dial.position.set(dx, 0.38, 0.284);
    clockGroup.add(dial);
  });

  // Rocker arm on top of the tournament clock showing active turn tilt
  const clockRocker = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.76, 0.06, 0.12)),
    brassMat,
  );
  clockRocker.position.set(0, 0.75, 0);
  clockGroup.add(clockRocker);

  const setClockTurn = (turn: 'w' | 'b') => {
    clockRocker.rotation.z = turn === 'w' ? -0.14 : 0.14;
  };
  setClockTurn('w');

  // Emerald-Glass Brass Banker's Study Lamp (back-left study corner)
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-5.85, 0.0, -4.75);
  lampGroup.rotation.y = 0.62;
  scene.add(lampGroup);

  const lampBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.54, 0.64, 0.16, 24)),
    brassMat,
  );
  lampBase.position.y = 0.08;
  lampBase.castShadow = enableShadows;
  lampBase.receiveShadow = enableShadows;
  lampGroup.add(lampBase);

  const lampStem = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 2.35, 14)),
    brassMat,
  );
  lampStem.position.set(0, 1.28, -0.12);
  lampStem.rotation.x = 0.16;
  lampGroup.add(lampStem);

  const lampArm = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 0.78, 12)),
    brassMat,
  );
  lampArm.position.set(0, 2.52, 0.18);
  lampArm.rotation.x = Math.PI / 2 - 0.35;
  lampGroup.add(lampArm);

  const shadeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0e5438,
      emissive: 0x052818,
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
  );
  const lampHeadGroup = new THREE.Group();
  lampHeadGroup.position.set(0, 2.58, 0.48);
  lampHeadGroup.rotation.x = 0.22;
  lampGroup.add(lampHeadGroup);

  const lampShade = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 1.28, 18, 1, false, -0.1, Math.PI + 0.2)),
    shadeMat,
  );
  lampShade.rotation.z = Math.PI / 2;
  lampHeadGroup.add(lampShade);

  [-0.65, 0.65].forEach((sx) => {
    const finial = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.06, 10, 8)), brassMat);
    finial.position.set(sx, 0, 0);
    lampHeadGroup.add(finial);
  });

  const bulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe4ad,
      emissive: 0xffc978,
      emissiveIntensity: 0.95,
      roughness: 0.3,
    }),
  );
  const lampDiffuser = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.85, 12)),
    bulbMat,
  );
  lampDiffuser.rotation.z = Math.PI / 2;
  lampDiffuser.position.set(0, 0.02, 0);
  lampHeadGroup.add(lampDiffuser);

  // Leather Tournament Scorepad & Brass Pen (front-right corner beside player)
  const padGroup = new THREE.Group();
  padGroup.position.set(5.45, 0.0, 4.95);
  padGroup.rotation.y = -0.22;
  scene.add(padGroup);

  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2f1812, roughness: 0.65, metalness: 0.04 }),
  );
  const paperMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xefe3c8, roughness: 0.85, metalness: 0.0 }),
  );

  const padCover = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.15, 0.04, 1.55)),
    leatherMat,
  );
  padCover.position.y = 0.02;
  padCover.receiveShadow = enableShadows;
  padGroup.add(padCover);

  const padSheet = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.98, 0.015, 1.38)),
    paperMat,
  );
  padSheet.position.y = 0.045;
  padGroup.add(padSheet);

  const brassPen = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.02, 0.92, 10)),
    brassMat,
  );
  brassPen.rotation.z = Math.PI / 2;
  brassPen.rotation.y = 0.38;
  brassPen.position.set(0.12, 0.075, 0.15);
  padGroup.add(brassPen);

  // Board Highlights, Hover Ring, Last-Move Markers, Check Ring & Settle Ripple
  const squareHighlights: Record<string, THREE.Mesh> = {};
  const hlDiscGeo = trackGeo(new THREE.CircleGeometry(0.16, 28));
  hlDiscGeo.rotateX(-Math.PI / 2);
  const hlCaptureRingGeo = trackGeo(new THREE.RingGeometry(0.34, 0.44, 32));
  hlCaptureRingGeo.rotateX(-Math.PI / 2);

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = `${FILES[f]}${r + 1}`;
      const wPos = squareToWorld(sq);
      const hlMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const hlMesh = new THREE.Mesh(hlDiscGeo, hlMat);
      hlMesh.position.set(wPos.x, BOARD_Y + 0.015, wPos.z);
      hlMesh.visible = false;
      scene.add(hlMesh);
      squareHighlights[sq] = hlMesh;
    }
  }

  const hoverRingGeo = trackGeo(new THREE.RingGeometry(0.38, 0.45, 36));
  hoverRingGeo.rotateX(-Math.PI / 2);
  const hoverRing = new THREE.Mesh(
    hoverRingGeo,
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  );
  hoverRing.position.y = BOARD_Y + 0.018;
  hoverRing.visible = false;
  scene.add(hoverRing);

  const lastMoveGeo = trackGeo(new THREE.PlaneGeometry(0.94, 0.94));
  lastMoveGeo.rotateX(-Math.PI / 2);
  const lastMoveMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const lastMoveFromMesh = new THREE.Mesh(lastMoveGeo, lastMoveMat);
  const lastMoveToMesh = new THREE.Mesh(lastMoveGeo, lastMoveMat);
  lastMoveFromMesh.position.y = BOARD_Y + 0.012;
  lastMoveToMesh.position.y = BOARD_Y + 0.012;
  lastMoveFromMesh.visible = false;
  lastMoveToMesh.visible = false;
  scene.add(lastMoveFromMesh);
  scene.add(lastMoveToMesh);

  const checkRingGeo = trackGeo(new THREE.RingGeometry(0.36, 0.47, 36));
  checkRingGeo.rotateX(-Math.PI / 2);
  const checkRingMesh = new THREE.Mesh(
    checkRingGeo,
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  );
  checkRingMesh.position.y = BOARD_Y + 0.019;
  checkRingMesh.visible = false;
  scene.add(checkRingMesh);

  // Subtle landing ripple ring on piece placement
  const rippleGeo = trackGeo(new THREE.RingGeometry(0.32, 0.39, 32));
  rippleGeo.rotateX(-Math.PI / 2);
  const rippleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf6d38b,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const rippleMesh = new THREE.Mesh(rippleGeo, rippleMat);
  rippleMesh.visible = false;
  scene.add(rippleMesh);

  let rippleTime = 0;
  let rippleActive = false;

  const triggerLandingRipple = (worldPos: THREE.Vector3, isCapture = false) => {
    rippleMesh.position.set(worldPos.x, BOARD_Y + 0.02, worldPos.z);
    rippleMesh.scale.setScalar(0.85);
    rippleMat.color.setHex(isCapture ? 0xf97316 : 0xf6d38b);
    rippleMat.opacity = 0.65;
    rippleMesh.visible = true;
    rippleTime = 0;
    rippleActive = true;
  };

  const updateLandingRipple = (dt: number) => {
    if (!rippleActive) return;
    rippleTime += dt;
    const progress = rippleTime / 0.38;
    if (progress >= 1) {
      rippleActive = false;
      rippleMesh.visible = false;
      return;
    }
    const eased = 1 - Math.pow(1 - progress, 3);
    rippleMesh.scale.setScalar(0.85 + eased * 0.75);
    rippleMat.opacity = 0.65 * (1 - eased);
  };

  return {
    squareHighlights,
    hlDiscGeo,
    hlCaptureRingGeo,
    hoverRing,
    lastMoveFromMesh,
    lastMoveToMesh,
    checkRingMesh,
    setClockTurn,
    updateLandingRipple,
    triggerLandingRipple,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
