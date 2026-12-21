import * as THREE from 'three';
import type { Color, PieceSymbol } from 'chess.js';

function createLatheFromProfile(points: [number, number][], segments = 26): THREE.LatheGeometry {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

export interface PieceFactory {
  buildPiece: (type: PieceSymbol, color: Color, square?: string | null) => THREE.Group;
  dispose: () => void;
}

export function createPieceFactory(
  contactShadowTexture: THREE.CanvasTexture,
  enableShadows: boolean,
): PieceFactory {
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

  // Hand-rubbed satin Boxwood & Ebony materials (calibrated for RoomEnvironment IBL)
  const whitePieceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8bf96,
      roughness: 0.28,
      metalness: 0.04,
      envMapIntensity: 0.65,
    }),
  );

  const blackPieceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x241a15,
      roughness: 0.24,
      metalness: 0.08,
      envMapIntensity: 0.85,
    }),
  );

  // Matte green baize felt pad (roughness >= 0.25 delta from polished wood)
  const feltBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x194a2d,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );

  // Subtle brass weight collar ring at base
  const brassAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc99f44,
      roughness: 0.25,
      metalness: 0.85,
    }),
  );

  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTexture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );

  // Shared geometries across all 32+ pieces (eliminates duplicate LatheGeometry allocations)
  const contactGeo = trackGeo(new THREE.PlaneGeometry(0.92, 0.92));
  contactGeo.rotateX(-Math.PI / 2);

  const feltGeo = trackGeo(new THREE.CylinderGeometry(0.33, 0.34, 0.02, 24));
  const collarBrassGeo = trackGeo(new THREE.TorusGeometry(0.305, 0.012, 8, 28));
  collarBrassGeo.rotateX(Math.PI / 2);

  const pawnBodyGeo = trackGeo(
    createLatheFromProfile([
      [0.0, 0.02],
      [0.33, 0.02],
      [0.33, 0.08],
      [0.27, 0.13],
      [0.24, 0.2],
      [0.16, 0.42],
      [0.13, 0.56],
      [0.2, 0.6],
      [0.2, 0.64],
      [0.12, 0.67],
      [0.17, 0.78],
      [0.15, 0.9],
      [0.08, 0.97],
      [0.0, 0.99],
    ]),
  );

  const rookBodyGeo = trackGeo(
    createLatheFromProfile([
      [0.0, 0.02],
      [0.36, 0.02],
      [0.36, 0.09],
      [0.3, 0.15],
      [0.27, 0.24],
      [0.21, 0.68],
      [0.26, 0.75],
      [0.26, 0.96],
      [0.19, 0.96],
      [0.19, 0.88],
      [0.0, 0.88],
    ]),
  );
  const rookMerlonGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.1, 0.09));

  const knightBaseGeo = trackGeo(
    createLatheFromProfile([
      [0.0, 0.02],
      [0.36, 0.02],
      [0.36, 0.09],
      [0.3, 0.15],
      [0.27, 0.25],
      [0.24, 0.32],
      [0.0, 0.32],
    ]),
  );
  const knightChestGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.23, 0.34, 18));
  const knightNeckGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.17, 0.36, 18));
  const knightManeGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.38, 0.1));
  const knightHeadGeo = trackGeo(new THREE.BoxGeometry(0.17, 0.2, 0.36));
  const knightSnoutGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.085, 0.16, 14));
  const knightEarGeo = trackGeo(new THREE.ConeGeometry(0.032, 0.11, 8));

  const bishopBodyGeo = trackGeo(
    createLatheFromProfile([
      [0.0, 0.02],
      [0.36, 0.02],
      [0.36, 0.09],
      [0.29, 0.15],
      [0.26, 0.23],
      [0.17, 0.66],
      [0.22, 0.71],
      [0.22, 0.75],
      [0.15, 0.79],
      [0.2, 0.96],
      [0.14, 1.12],
      [0.05, 1.2],
      [0.08, 1.25],
      [0.04, 1.3],
      [0.0, 1.31],
    ]),
  );
  const bishopSashGeo = trackGeo(new THREE.TorusGeometry(0.155, 0.015, 8, 22));

  const queenBodyGeo = trackGeo(
    createLatheFromProfile([
      [0.0, 0.02],
      [0.39, 0.02],
      [0.39, 0.1],
      [0.32, 0.16],
      [0.28, 0.25],
      [0.18, 0.84],
      [0.24, 0.9],
      [0.24, 0.95],
      [0.17, 0.99],
      [0.23, 1.22],
      [0.16, 1.24],
      [0.12, 1.3],
      [0.0, 1.32],
    ]),
  );
  const queenPearlGeo = trackGeo(new THREE.SphereGeometry(0.032, 10, 10));
  const queenFinialGeo = trackGeo(new THREE.SphereGeometry(0.055, 14, 14));

  const kingBodyGeo = trackGeo(
    createLatheFromProfile([
      [0.0, 0.02],
      [0.41, 0.02],
      [0.41, 0.1],
      [0.34, 0.17],
      [0.3, 0.27],
      [0.19, 0.94],
      [0.26, 1.0],
      [0.26, 1.06],
      [0.19, 1.1],
      [0.24, 1.32],
      [0.13, 1.38],
      [0.0, 1.4],
    ]),
  );
  const kingCrossVGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.22, 0.055));
  const kingCrossHGeo = trackGeo(new THREE.BoxGeometry(0.17, 0.052, 0.055));

  const buildPiece = (
    type: PieceSymbol,
    color: Color,
    square: string | null = null,
  ): THREE.Group => {
    const group = new THREE.Group();
    const mat = color === 'w' ? whitePieceMat : blackPieceMat;

    // Grounded soft contact shadow disc
    const shadowDisc = new THREE.Mesh(contactGeo, contactShadowMat);
    shadowDisc.position.y = 0.004;
    shadowDisc.renderOrder = 1;
    shadowDisc.userData.ignoreShadow = true;
    group.add(shadowDisc);

    // Green baize felt pad underneath every weighted piece
    const feltPad = new THREE.Mesh(feltGeo, feltBaseMat);
    feltPad.position.y = 0.01;
    group.add(feltPad);

    // Subtle brass inlay ring at base bevel
    const brassRing = new THREE.Mesh(collarBrassGeo, brassAccentMat);
    brassRing.position.y = 0.11;
    group.add(brassRing);

    if (type === 'p') {
      const body = new THREE.Mesh(pawnBodyGeo, mat);
      group.add(body);
    } else if (type === 'r') {
      const body = new THREE.Mesh(rookBodyGeo, mat);
      group.add(body);

      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const merlon = new THREE.Mesh(rookMerlonGeo, mat);
        merlon.position.set(Math.cos(ang) * 0.215, 1.0, Math.sin(ang) * 0.215);
        merlon.rotation.y = -ang;
        group.add(merlon);
      }
    } else if (type === 'n') {
      const baseMesh = new THREE.Mesh(knightBaseGeo, mat);
      group.add(baseMesh);

      const horseGroup = new THREE.Group();
      horseGroup.position.y = 0.3;

      const chest = new THREE.Mesh(knightChestGeo, mat);
      chest.position.set(0, 0.16, 0.02);
      chest.rotation.x = -0.18;
      horseGroup.add(chest);

      const neck = new THREE.Mesh(knightNeckGeo, mat);
      neck.position.set(0, 0.42, -0.02);
      neck.rotation.x = 0.22;
      horseGroup.add(neck);

      const mane = new THREE.Mesh(knightManeGeo, mat);
      mane.position.set(0, 0.43, -0.15);
      mane.rotation.x = 0.22;
      horseGroup.add(mane);

      const head = new THREE.Mesh(knightHeadGeo, mat);
      head.position.set(0, 0.62, 0.08);
      head.rotation.x = 0.42;
      horseGroup.add(head);

      const snout = new THREE.Mesh(knightSnoutGeo, mat);
      snout.rotation.x = Math.PI / 2 + 0.42;
      snout.position.set(0, 0.54, 0.24);
      horseGroup.add(snout);

      const earL = new THREE.Mesh(knightEarGeo, mat);
      earL.position.set(-0.05, 0.77, -0.02);
      earL.rotation.x = 0.15;
      horseGroup.add(earL);

      const earR = new THREE.Mesh(knightEarGeo, mat);
      earR.position.set(0.05, 0.77, -0.02);
      earR.rotation.x = 0.15;
      horseGroup.add(earR);

      if (color === 'w') {
        horseGroup.rotation.y = Math.PI;
      }
      group.add(horseGroup);
    } else if (type === 'b') {
      const body = new THREE.Mesh(bishopBodyGeo, mat);
      group.add(body);

      const sash = new THREE.Mesh(bishopSashGeo, brassAccentMat);
      sash.position.set(0, 0.99, 0);
      sash.rotation.x = Math.PI / 2 - 0.55;
      group.add(sash);
    } else if (type === 'q') {
      const body = new THREE.Mesh(queenBodyGeo, mat);
      group.add(body);

      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const pearl = new THREE.Mesh(queenPearlGeo, mat);
        pearl.position.set(Math.cos(ang) * 0.21, 1.24, Math.sin(ang) * 0.21);
        group.add(pearl);
      }
      const finial = new THREE.Mesh(queenFinialGeo, mat);
      finial.position.y = 1.36;
      group.add(finial);
    } else if (type === 'k') {
      const body = new THREE.Mesh(kingBodyGeo, mat);
      group.add(body);

      const crossV = new THREE.Mesh(kingCrossVGeo, mat);
      crossV.position.y = 1.5;
      group.add(crossV);

      const crossH = new THREE.Mesh(kingCrossHGeo, mat);
      crossH.position.y = 1.52;
      group.add(crossH);
    }

    if (enableShadows) {
      group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh && !child.userData.ignoreShadow) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
    }

    group.userData = { color, type, square };
    return group;
  };

  return {
    buildPiece,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
