import * as THREE from 'three';
import type { SceneTextures } from './textures';

export type NpcReaction = 'none' | 'check' | 'capture' | 'thinking';

export interface NpcUpdateState {
  lookTarget: THREE.Vector3;
  isThinking: boolean;
  isMovingPiece: boolean;
  isTappingClock: boolean;
  inCheck: boolean;
}

const _headWorldPos = new THREE.Vector3();
const _toLook = new THREE.Vector3();

function buildChairBackGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-1.32, -1.65);
  shape.lineTo(1.32, -1.65);
  shape.lineTo(1.38, 1.55);
  shape.bezierCurveTo(1.38, 2.25, 0.8, 2.66, 0.0, 2.7);
  shape.bezierCurveTo(-0.8, 2.66, -1.38, 2.25, -1.38, 1.55);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geo.translate(0, 0, -0.12);
  geo.computeVertexNormals();
  return geo;
}

function buildShirtVGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.0, 0.0);
  shape.lineTo(0.36, 0.94);
  shape.lineTo(0.0, 1.02);
  shape.lineTo(-0.36, 0.94);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geo.computeVertexNormals();
  return geo;
}

function buildLapelGeometry(sideSign: number): THREE.ExtrudeGeometry {
  const s = sideSign;
  const shape = new THREE.Shape();
  shape.moveTo(0.04 * s, 0.0);
  shape.lineTo(0.32 * s, 1.04);
  shape.lineTo(0.54 * s, 0.96);
  shape.lineTo(0.44 * s, 0.72);
  shape.lineTo(0.52 * s, 0.62);
  shape.lineTo(0.16 * s, -0.06);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.computeVertexNormals();
  return geo;
}

function buildSculptedHeadGeometry(): THREE.LatheGeometry {
  // Continuous noble head profile: rounded chin -> tapered jaw -> cheekbones -> temples -> cranium
  const profile = [
    new THREE.Vector2(0.0, 0.08),
    new THREE.Vector2(0.14, 0.1),
    new THREE.Vector2(0.25, 0.18),
    new THREE.Vector2(0.34, 0.31),
    new THREE.Vector2(0.41, 0.46),
    new THREE.Vector2(0.45, 0.62),
    new THREE.Vector2(0.46, 0.77),
    new THREE.Vector2(0.41, 0.92),
    new THREE.Vector2(0.28, 1.03),
    new THREE.Vector2(0.12, 1.08),
    new THREE.Vector2(0.0, 1.09),
  ];
  const geo = new THREE.LatheGeometry(profile, 30);
  geo.computeVertexNormals();
  return geo;
}

export class GrandmasterNPC {
  public readonly rootGroup: THREE.Group;
  private readonly chairGroup: THREE.Group;
  private readonly torsoGroup: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly rightShoulderAnchorObj: THREE.Object3D;
  private readonly leftShoulderAnchorObj: THREE.Object3D;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private curTorsoPitch = 0.05;
  private curTorsoYaw = 0;
  private curHeadYaw = 0;
  private curHeadPitch = 0.22;
  private curHeadRoll = 0;
  private reactionTimer = 0;
  private activeReaction: NpcReaction = 'none';

  constructor(
    scene: THREE.Scene,
    textures: SceneTextures,
    enableShadows: boolean,
  ) {
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    // Seated comfortably close behind the rear mahogany table edge (z = -6.75)
    this.rootGroup = new THREE.Group();
    this.rootGroup.position.set(-0.06, -0.35, -7.65);
    scene.add(this.rootGroup);

    const suitMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.suitMap,
        bumpMap: textures.suitMap,
        bumpScale: 0.007,
        color: 0x56282c,
        roughness: 0.82,
        metalness: 0.03,
      }),
    );

    const lapelMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.suitMap,
        color: 0x3b1a1e,
        roughness: 0.56,
        metalness: 0.06,
      }),
    );

    const vestMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.suitMap,
        color: 0x2b2931,
        roughness: 0.74,
        metalness: 0.04,
      }),
    );

    const shirtMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xeee8dc,
        roughness: 0.66,
        metalness: 0.01,
      }),
    );

    const tieMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x6f1e26,
        roughness: 0.34,
        metalness: 0.06,
        sheen: 0.6,
        sheenColor: new THREE.Color(0xc96f62),
      }),
    );

    const skinMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        map: textures.skinMap,
        bumpMap: textures.skinBump,
        bumpScale: 0.002,
        color: 0xe4cbb6,
        roughness: 0.58,
        metalness: 0.0,
        sheen: 0.2,
        sheenRoughness: 0.7,
        sheenColor: new THREE.Color(0xffd2b8),
      }),
    );

    const hairMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a2422,
        roughness: 0.76,
        metalness: 0.04,
      }),
    );

    const silverHairMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6f6c6a,
        roughness: 0.68,
        metalness: 0.06,
      }),
    );

    const eyeDarkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x171210,
        roughness: 0.22,
        metalness: 0.05,
      }),
    );

    const brassMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdcb65e,
        roughness: 0.22,
        metalness: 0.9,
      }),
    );

    const lensMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x1e252e,
        roughness: 0.06,
        metalness: 0.22,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.3,
      }),
    );

    const chairLeatherMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x281410,
        roughness: 0.54,
        metalness: 0.06,
      }),
    );

    const chairWoodMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.frameWood.map,
        roughness: 0.38,
        metalness: 0.05,
      }),
    );

    // =========================================================================
    // 1. SCULPTED WINGBACK LEATHER STUDY CHAIR
    // =========================================================================
    this.chairGroup = new THREE.Group();
    this.chairGroup.position.set(0, 1.35, -0.84);
    this.rootGroup.add(this.chairGroup);

    const chairBack = new THREE.Mesh(trackGeo(buildChairBackGeometry()), chairLeatherMat);
    this.chairGroup.add(chairBack);

    const crestArch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.38, 0.065, 10, 26, Math.PI)),
      chairWoodMat,
    );
    crestArch.scale.set(1.0, 0.82, 1.0);
    crestArch.position.set(0, 1.62, -0.02);
    this.chairGroup.add(crestArch);

    const wingGeo = trackGeo(new THREE.BoxGeometry(0.24, 3.1, 0.68));
    const studGeo = trackGeo(new THREE.SphereGeometry(0.025, 8, 6));
    [-1, 1].forEach((sideSign) => {
      const wing = new THREE.Mesh(wingGeo, chairLeatherMat);
      wing.position.set(1.38 * sideSign, 0.18, 0.22);
      wing.rotation.y = -0.26 * sideSign;
      this.chairGroup.add(wing);

      for (let i = 0; i < 6; i++) {
        const stud = new THREE.Mesh(studGeo, brassMat);
        stud.position.set(1.26 * sideSign, -0.85 + i * 0.44, 0.54);
        this.chairGroup.add(stud);
      }
    });

    // =========================================================================
    // 2. TAILORED THREE-PIECE GRANDMASTER TORSO
    // =========================================================================
    this.torsoGroup = new THREE.Group();
    this.rootGroup.add(this.torsoGroup);

    const coatProfile = [
      new THREE.Vector2(0.0, -1.4),
      new THREE.Vector2(1.14, -1.4),
      new THREE.Vector2(1.2, 0.45),
      new THREE.Vector2(1.32, 1.48),
      new THREE.Vector2(1.28, 2.02),
      new THREE.Vector2(0.95, 2.34),
      new THREE.Vector2(0.38, 2.5),
      new THREE.Vector2(0.0, 2.5),
    ];
    const torsoMesh = new THREE.Mesh(
      trackGeo(new THREE.LatheGeometry(coatProfile, 32)),
      suitMat,
    );
    torsoMesh.scale.set(1.16, 1.0, 0.55);
    this.torsoGroup.add(torsoMesh);

    // Smoothly sloped bespoke shoulder pads bridging torso into sleeves
    const shoulderCapGeo = trackGeo(new THREE.SphereGeometry(0.41, 18, 14));
    [-1, 1].forEach((sideSign) => {
      const cap = new THREE.Mesh(shoulderCapGeo, suitMat);
      cap.scale.set(1.06, 0.78, 0.96);
      cap.position.set(1.28 * sideSign, 2.02, 0.04);
      this.torsoGroup.add(cap);
    });

    // Dynamic world-space shoulder anchors tucked cleanly inside both shoulder caps
    this.rightShoulderAnchorObj = new THREE.Object3D();
    this.rightShoulderAnchorObj.position.set(-1.3, 1.98, 0.06);
    this.torsoGroup.add(this.rightShoulderAnchorObj);

    this.leftShoulderAnchorObj = new THREE.Object3D();
    this.leftShoulderAnchorObj.position.set(1.3, 1.98, 0.06);
    this.torsoGroup.add(this.leftShoulderAnchorObj);

    // Recessed Charcoal Waistcoat V-Front & Brass Buttons cleanly ordered on chest
    const vestPanel = new THREE.Mesh(trackGeo(buildShirtVGeometry()), vestMat);
    vestPanel.scale.set(1.25, 1.15, 1.0);
    vestPanel.position.set(0, 1.18, 0.675);
    vestPanel.rotation.x = -0.1;
    this.torsoGroup.add(vestPanel);

    const buttonGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 12));
    buttonGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const btn = new THREE.Mesh(buttonGeo, brassMat);
      btn.position.set(0, 1.24 + i * 0.16, 0.74 - i * 0.015);
      this.torsoGroup.add(btn);
    }

    // Crisp Flat Ivory Shirt V-Front sitting cleanly inside the jacket opening
    const shirtV = new THREE.Mesh(trackGeo(buildShirtVGeometry()), shirtMat);
    shirtV.scale.set(0.86, 0.78, 1.0);
    shirtV.position.set(0, 1.72, 0.685);
    shirtV.rotation.x = -0.22;
    this.torsoGroup.add(shirtV);

    // Tailored Shirt Collar Wings framing the tie knot cleanly around the neck
    [-1, 1].forEach((sideSign) => {
      const collarWing = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.2, 0.11, 0.04)),
        shirtMat,
      );
      collarWing.position.set(0.14 * sideSign, 2.45, 0.42);
      collarWing.rotation.set(-0.24, 0.36 * sideSign, -0.35 * sideSign);
      this.torsoGroup.add(collarWing);
    });

    // Silk Burgundy Necktie sitting proudly over the ivory shirt V
    const tieKnot = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.072, 0.13, 6)),
      tieMat,
    );
    tieKnot.rotation.x = Math.PI;
    tieKnot.position.set(0, 2.38, 0.53);
    this.torsoGroup.add(tieKnot);

    const tieBlade = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.115, 0.62, 0.032)),
      tieMat,
    );
    tieBlade.position.set(0, 2.04, 0.65);
    tieBlade.rotation.x = -0.22;
    this.torsoGroup.add(tieBlade);

    // Beveled Satin-Trimmed Notched Jacket Lapels framing the chest V
    [-1, 1].forEach((sideSign) => {
      const lapel = new THREE.Mesh(trackGeo(buildLapelGeometry(sideSign)), lapelMat);
      lapel.position.set(0.04 * sideSign, 1.4, 0.705);
      lapel.rotation.x = -0.14;
      lapel.rotation.y = 0.2 * sideSign;
      this.torsoGroup.add(lapel);
    });

    // Folded Ivory Silk Pocket Square on left chest (viewer's right)
    const pocketSquare = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.075, 0.035)),
      shirtMat,
    );
    pocketSquare.position.set(0.68, 1.72, 0.65);
    pocketSquare.rotation.set(-0.08, 0.3, 0.08);
    this.torsoGroup.add(pocketSquare);

    // =========================================================================
    // 3. DISTINGUISHED SCULPTED HEAD, SWEPT HAIR & GOLD SPECTACLES
    // =========================================================================
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 2.52, 0.1);
    this.headGroup.rotation.order = 'YXZ';
    this.torsoGroup.add(this.headGroup);

    // Tapered Neck
    const neck = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.195, 0.245, 0.34, 18)),
      skinMat,
    );
    neck.position.set(0, 0.08, 0.02);
    this.headGroup.add(neck);

    // One-piece smooth sculpted head (zero primitive sphere/cylinder seams)
    const headMesh = new THREE.Mesh(trackGeo(buildSculptedHeadGeometry()), skinMat);
    headMesh.scale.set(0.88, 1.0, 0.98);
    headMesh.position.set(0, 0.08, 0.06);
    this.headGroup.add(headMesh);

    // Sculpted Ears
    const earGeo = trackGeo(new THREE.SphereGeometry(0.088, 12, 10));
    [-1, 1].forEach((sideSign) => {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.scale.set(0.42, 1.25, 0.72);
      ear.position.set(0.39 * sideSign, 0.62, 0.04);
      this.headGroup.add(ear);
    });

    // Subtle Sculpted Nose Bridge (capsule angled smoothly forward-down)
    const nose = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(0.038, 0.13, 6, 10)),
      skinMat,
    );
    nose.rotation.x = -0.22;
    nose.position.set(0, 0.56, 0.465);
    this.headGroup.add(nose);

    // Calm Eyes & Gently Arched Distinguished Brows
    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.038, 12, 10));
    const browGeo = trackGeo(new THREE.CapsuleGeometry(0.016, 0.11, 4, 8));
    browGeo.rotateZ(Math.PI / 2);
    [-1, 1].forEach((sideSign) => {
      const eye = new THREE.Mesh(eyeGeo, eyeDarkMat);
      eye.position.set(0.138 * sideSign, 0.65, 0.415);
      this.headGroup.add(eye);

      const brow = new THREE.Mesh(browGeo, silverHairMat);
      brow.position.set(0.145 * sideSign, 0.735, 0.435);
      brow.rotation.z = -0.1 * sideSign;
      this.headGroup.add(brow);
    });

    // Sculpted Swept Hair Crown (blends smoothly around temples with no boxy blocks)
    const hairCrown = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.465, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.58)),
      hairMat,
    );
    hairCrown.scale.set(0.89, 0.94, 1.0);
    hairCrown.position.set(0, 0.74, 0.03);
    hairCrown.rotation.x = -0.28;
    this.headGroup.add(hairCrown);

    // Natural side-swept top wave
    const hairWave = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.24, 16, 12)),
      hairMat,
    );
    hairWave.scale.set(1.32, 0.52, 1.05);
    hairWave.position.set(0.04, 1.05, 0.14);
    hairWave.rotation.set(-0.12, 0, -0.15);
    this.headGroup.add(hairWave);

    // Subtle contoured silver-grey sideburn streaks hugging the temples smoothly
    const sideburnGeo = trackGeo(new THREE.CapsuleGeometry(0.04, 0.18, 6, 8));
    [-1, 1].forEach((sideSign) => {
      const sideburn = new THREE.Mesh(sideburnGeo, silverHairMat);
      sideburn.position.set(0.365 * sideSign, 0.72, 0.08);
      sideburn.rotation.z = 0.1 * sideSign;
      this.headGroup.add(sideburn);
    });

    // Thin Brushed-Brass Round Reading Spectacles
    const specGroup = new THREE.Group();
    specGroup.position.set(0, 0.645, 0.475);
    this.headGroup.add(specGroup);

    const rimGeo = trackGeo(new THREE.TorusGeometry(0.112, 0.011, 8, 24));
    const lensGeo = trackGeo(new THREE.CircleGeometry(0.106, 22));
    const armGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 8));
    armGeo.rotateX(Math.PI / 2);

    [-1, 1].forEach((sideSign) => {
      const rim = new THREE.Mesh(rimGeo, brassMat);
      rim.position.set(0.142 * sideSign, 0, 0);
      specGroup.add(rim);

      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(0.142 * sideSign, 0, -0.003);
      specGroup.add(lens);

      const arm = new THREE.Mesh(armGeo, brassMat);
      arm.position.set(0.26 * sideSign, 0.01, -0.21);
      arm.rotation.y = -0.26 * sideSign;
      specGroup.add(arm);
    });

    const specBridge = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.036, 0.009, 8, 12, Math.PI)),
      brassMat,
    );
    specBridge.position.set(0, 0.015, 0);
    specGroup.add(specBridge);

    if (enableShadows) {
      this.rootGroup.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          c.castShadow = true;
          c.receiveShadow = true;
        }
      });
    }

    this.rootGroup.updateMatrixWorld(true);
  }

  public setVisible(visible: boolean): void {
    this.rootGroup.visible = visible;
  }

  public triggerReaction(reaction: NpcReaction): void {
    this.activeReaction = reaction;
    this.reactionTimer = reaction === 'check' ? 0.95 : 0.65;
  }

  public getRightShoulderWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.rightShoulderAnchorObj.getWorldPosition(out);
  }

  public getLeftShoulderWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.leftShoulderAnchorObj.getWorldPosition(out);
  }

  public update(dt: number, elapsed: number, state: NpcUpdateState): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.reactionTimer > 0) {
      this.reactionTimer = Math.max(0, this.reactionTimer - clampedDt);
      if (this.reactionTimer === 0) {
        this.activeReaction = 'none';
      }
    }

    const breathY = Math.sin(elapsed * 1.15) * 0.022;
    this.torsoGroup.position.y = breathY;

    let desiredTorsoPitch = 0.05 + Math.sin(elapsed * 0.65) * 0.01;
    let desiredTorsoYaw = 0;

    if (state.isMovingPiece) {
      desiredTorsoPitch = 0.14;
      desiredTorsoYaw = THREE.MathUtils.clamp(state.lookTarget.x * 0.032, -0.14, 0.14);
    } else if (state.isTappingClock) {
      desiredTorsoPitch = 0.1;
      desiredTorsoYaw = 0.14;
    } else if (state.isThinking) {
      desiredTorsoPitch = 0.11 + Math.sin(elapsed * 1.4) * 0.012;
      desiredTorsoYaw = Math.sin(elapsed * 0.55) * 0.045;
    } else if (this.activeReaction === 'check' || state.inCheck) {
      desiredTorsoPitch = 0.01;
    }

    this.curTorsoPitch = THREE.MathUtils.damp(this.curTorsoPitch, desiredTorsoPitch, 5.5, clampedDt);
    this.curTorsoYaw = THREE.MathUtils.damp(this.curTorsoYaw, desiredTorsoYaw, 5.5, clampedDt);
    this.torsoGroup.rotation.x = this.curTorsoPitch;
    this.torsoGroup.rotation.y = this.curTorsoYaw;

    this.headGroup.getWorldPosition(_headWorldPos);
    _toLook.subVectors(state.lookTarget, _headWorldPos);
    const horizDist = Math.max(1.5, Math.hypot(_toLook.x, _toLook.z));

    let desiredHeadYaw = THREE.MathUtils.clamp(Math.atan2(_toLook.x, _toLook.z) - this.curTorsoYaw, -0.44, 0.44);
    let desiredHeadPitch = THREE.MathUtils.clamp(
      Math.atan2(-_toLook.y, horizDist) - this.curTorsoPitch * 0.7,
      0.06,
      0.42,
    );
    let desiredHeadRoll = 0;

    if (state.isThinking) {
      desiredHeadYaw = Math.sin(elapsed * 1.1) * 0.16;
      desiredHeadPitch = 0.28 + Math.cos(elapsed * 0.85) * 0.04;
      desiredHeadRoll = 0.085 + Math.sin(elapsed * 0.6) * 0.03;
    } else if (this.activeReaction === 'capture' && this.reactionTimer > 0) {
      const pulse = Math.sin((this.reactionTimer / 0.65) * Math.PI);
      desiredHeadPitch += pulse * 0.1;
    } else if (this.activeReaction === 'check' && this.reactionTimer > 0) {
      const pulse = Math.sin((this.reactionTimer / 0.95) * Math.PI);
      desiredHeadPitch -= pulse * 0.08;
      desiredHeadRoll += pulse * 0.06;
    } else {
      desiredHeadYaw += Math.sin(elapsed * 0.45) * 0.025;
      desiredHeadRoll = Math.sin(elapsed * 0.35) * 0.02;
    }

    this.curHeadYaw = THREE.MathUtils.damp(this.curHeadYaw, desiredHeadYaw, 6.5, clampedDt);
    this.curHeadPitch = THREE.MathUtils.damp(this.curHeadPitch, desiredHeadPitch, 6.5, clampedDt);
    this.curHeadRoll = THREE.MathUtils.damp(this.curHeadRoll, desiredHeadRoll, 6.0, clampedDt);

    this.headGroup.rotation.y = this.curHeadYaw;
    this.headGroup.rotation.x = this.curHeadPitch;
    this.headGroup.rotation.z = this.curHeadRoll;

    this.rootGroup.updateMatrixWorld(true);
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
