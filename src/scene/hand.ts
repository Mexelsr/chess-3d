import * as THREE from 'three';
import type { PieceSymbol } from 'chess.js';
import type { SceneTextures } from './textures';

export type HandMode = 'idle' | 'hover' | 'grab' | 'place' | 'clock_tap' | 'ai_wait' | 'rest';
export type HandSide = 'player' | 'opponent';
export type Handedness = 'right' | 'left';

interface FingerJoints {
  mcp: THREE.Group;
  pip: THREE.Group;
  dip: THREE.Group;
  baseSplay: number;
  curCurl: number;
}

interface ThumbJoints {
  cmc: THREE.Group;
  mcp: THREE.Group;
  ip: THREE.Group;
  baseYaw: number;
  baseRoll: number;
  curCurl: number;
  curOppose: number;
}

// Pre-allocated scratch vectors to ensure zero GC inside the render loop
const _force = new THREE.Vector3();
const _toWrist = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ortho = new THREE.Vector3();
const _elbowPos = new THREE.Vector3();
const _effShoulder = new THREE.Vector3();

export const PLAYER_REST_POS = new THREE.Vector3(3.95, 1.48, 5.05);
export const OPPONENT_RIGHT_REST_POS = new THREE.Vector3(-2.15, 0.24, -5.42);
export const OPPONENT_LEFT_REST_POS = new THREE.Vector3(2.35, 0.24, -5.42);
export const OPPONENT_REST_POS = OPPONENT_RIGHT_REST_POS;

function buildSculptedPalmGeometry(handSign: number): THREE.ExtrudeGeometry {
  // Anatomical metacarpal silhouette in X-Z plane (rotateX(+PI/2) maps shapeY -> +Z)
  const s = handSign;
  const shape = new THREE.Shape();

  shape.moveTo(-0.16 * s, 0.02);
  // Subtle curve from wrist into thumb base & index MCP
  shape.bezierCurveTo(-0.23 * s, -0.08, -0.275 * s, -0.26, -0.265 * s, -0.45);
  shape.bezierCurveTo(-0.26 * s, -0.56, -0.245 * s, -0.635, -0.19 * s, -0.665);
  // Natural knuckle arch: middle leads slightly, sloping smoothly toward pinky
  shape.bezierCurveTo(-0.095 * s, -0.70, 0.04 * s, -0.695, 0.135 * s, -0.655);
  shape.bezierCurveTo(0.22 * s, -0.62, 0.265 * s, -0.565, 0.272 * s, -0.475);
  // Outer hypothenar heel curving smoothly back to slender wrist
  shape.bezierCurveTo(0.278 * s, -0.32, 0.245 * s, -0.14, 0.17 * s, 0.01);
  shape.bezierCurveTo(0.08 * s, 0.06, -0.08 * s, 0.06, -0.16 * s, 0.02);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.058,
    bevelEnabled: true,
    bevelThickness: 0.054,
    bevelSize: 0.032,
    bevelSegments: 5,
    curveSegments: 14,
  });

  // Map shape (x, y) into world (x, z) and center vertically around y = 0
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.029, 0);
  geo.computeVertexNormals();
  return geo;
}

export class ArticulatedHand {
  public readonly handGroup: THREE.Group;
  private readonly forearmGroup: THREE.Group;
  private readonly upperArmGroup: THREE.Group;
  private readonly fingers: Record<string, FingerJoints> = {};
  private readonly thumb: ThumbJoints;

  private readonly side: HandSide;
  private readonly handedness: Handedness;
  private readonly handSign: number;
  private readonly shoulderAnchor: THREE.Vector3;
  private readonly poleVector: THREE.Vector3;
  private readonly yawBase: number;
  private readonly upperArmLen: number;
  private readonly forearmLen: number;

  public currentPos: THREE.Vector3;
  private readonly targetPos: THREE.Vector3;
  private readonly velocity = new THREE.Vector3();
  private mode: HandMode = 'rest';
  private pieceType: PieceSymbol = 'p';
  private releasePulseTimer = 0;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(
    scene: THREE.Scene,
    textures: SceneTextures,
    side: HandSide,
    enableShadows: boolean,
    handedness: Handedness = 'right',
    customShoulderAnchor?: THREE.Vector3,
    customRestPos?: THREE.Vector3,
  ) {
    this.side = side;
    this.handedness = handedness;
    const isPlayer = side === 'player';
    const handSign = handedness === 'right' ? 1 : -1;
    this.handSign = handSign;

    // Natural human arm proportions matching hand scale (player forearm stays 4.2 units, never elongated)
    this.upperArmLen = isPlayer ? 4.6 : 2.45;
    this.forearmLen = isPlayer ? 4.2 : 2.35;

    if (customShoulderAnchor) {
      this.shoulderAnchor = customShoulderAnchor.clone();
    } else if (isPlayer) {
      this.shoulderAnchor = new THREE.Vector3(2.45 * handSign, 2.35, 8.7);
    } else {
      this.shoulderAnchor = new THREE.Vector3(-1.3 * handSign, 1.72, -7.55);
    }

    if (isPlayer) {
      // Natural relaxed outward-downward elbow bend comfortably above the tabletop
      this.poleVector = new THREE.Vector3(0.84 * handSign, -0.22, 0.24).normalize();
    } else {
      // Point opponent elbows naturally downward & slightly outward beside the chair arms
      this.poleVector = new THREE.Vector3(-0.38 * handSign, -0.84, -0.24).normalize();
    }

    this.yawBase = isPlayer ? 0 : Math.PI;

    const defaultRest = isPlayer
      ? PLAYER_REST_POS
      : handedness === 'right'
        ? OPPONENT_RIGHT_REST_POS
        : OPPONENT_LEFT_REST_POS;
    this.currentPos = (customRestPos ?? defaultRest).clone();
    this.targetPos = this.currentPos.clone();

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      this.materials.push(m);
      return m;
    };

    const skinMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        map: textures.skinMap,
        bumpMap: textures.skinBump,
        bumpScale: 0.0025,
        color: isPlayer ? 0xfbeae0 : 0xedd7c8,
        roughness: 0.56,
        metalness: 0.0,
        sheen: 0.26,
        sheenRoughness: 0.65,
        sheenColor: new THREE.Color(0xffd7c2),
      }),
    );

    const nailMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf4cfc0,
        roughness: 0.2,
        metalness: 0.02,
        clearcoat: 0.55,
        clearcoatRoughness: 0.18,
      }),
    );

    const shirtCuffMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isPlayer ? 0xf6f3ec : 0xede6da,
        roughness: 0.64,
        metalness: 0.01,
      }),
    );

    // Rich tailored herringbone wool using neutral-bright weave texture
    const suitMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.suitMap,
        bumpMap: textures.suitMap,
        bumpScale: 0.007,
        color: isPlayer ? 0x2a394e : 0x56282c,
        roughness: 0.82,
        metalness: 0.03,
      }),
    );

    const cufflinkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isPlayer ? 0xe5be60 : 0xd9dde5,
        roughness: 0.2,
        metalness: 0.9,
      }),
    );

    // Root Wrist / Hand Group
    this.handGroup = new THREE.Group();
    scene.add(this.handGroup);

    // Sculpted Organic Palm
    const palmGeo = trackGeo(buildSculptedPalmGeometry(handSign));
    const palmMesh = new THREE.Mesh(palmGeo, skinMat);
    this.handGroup.add(palmMesh);

    // Subtle arched dorsal contour across the metacarpals
    const dorsalArch = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.24, 18, 14)),
      skinMat,
    );
    dorsalArch.scale.set(1.06, 0.28, 1.18);
    dorsalArch.position.set(0, 0.038, -0.34);
    this.handGroup.add(dorsalArch);

    // Smooth slender wrist bridge tapering cleanly from forearm into palm
    // NOTE: rotation.x = +PI/2 maps +Y -> +Z (elbow) and -Y -> -Z (palm)
    const wristBridge = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.168, 0.175, 0.3, 18)),
      skinMat,
    );
    wristBridge.rotation.x = Math.PI / 2;
    wristBridge.scale.set(1.12, 1.0, 0.72);
    wristBridge.position.set(0, -0.004, 0.11);
    this.handGroup.add(wristBridge);

    // Blended palm heel pads (thenar & hypothenar) tucked smoothly underneath
    const thenarPad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.135, 16, 12)), skinMat);
    thenarPad.scale.set(1.02, 0.58, 1.32);
    thenarPad.position.set(-0.175 * handSign, -0.044, -0.24);
    this.handGroup.add(thenarPad);

    const hypothenarPad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.12, 16, 12)), skinMat);
    hypothenarPad.scale.set(0.92, 0.56, 1.42);
    hypothenarPad.position.set(0.195 * handSign, -0.042, -0.31);
    this.handGroup.add(hypothenarPad);

    // Sculpted Tapered Fingers (rotation.x = -PI/2 maps +Y -> -Z so radiusTop is the narrower fingertip!)
    const fingerSpecs = [
      { name: 'index', x: -0.205, z: -0.655, len1: 0.275, len2: 0.195, len3: 0.145, rad: 0.062, splay: 0.06 },
      { name: 'middle', x: -0.065, z: -0.69, len1: 0.305, len2: 0.215, len3: 0.155, rad: 0.066, splay: 0.008 },
      { name: 'ring', x: 0.075, z: -0.665, len1: 0.28, len2: 0.195, len3: 0.142, rad: 0.061, splay: -0.042 },
      { name: 'pinky', x: 0.205, z: -0.605, len1: 0.22, len2: 0.152, len3: 0.118, rad: 0.053, splay: -0.09 },
    ];

    for (const spec of fingerSpecs) {
      const fx = spec.x * handSign;
      const fsplay = spec.splay * handSign;

      const knuckleRidge = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 1.04, 12, 10)),
        skinMat,
      );
      knuckleRidge.scale.set(1.02, 0.85, 1.12);
      knuckleRidge.position.set(fx, 0.018, spec.z + 0.025);
      this.handGroup.add(knuckleRidge);

      const mcpPivot = new THREE.Group();
      mcpPivot.position.set(fx, 0.004, spec.z);
      mcpPivot.rotation.y = fsplay;
      this.handGroup.add(mcpPivot);

      const knuckle = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 0.98, 12, 10)),
        skinMat,
      );
      knuckle.scale.set(1.0, 0.88, 1.0);
      mcpPivot.add(knuckle);

      const p1 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(spec.rad * 0.86, spec.rad * 0.98, spec.len1, 14)),
        skinMat,
      );
      p1.rotation.x = -Math.PI / 2;
      p1.scale.set(1.0, 1.0, 0.88);
      p1.position.z = -spec.len1 / 2;
      mcpPivot.add(p1);

      const pipPivot = new THREE.Group();
      pipPivot.position.z = -spec.len1;
      mcpPivot.add(pipPivot);

      const pipJoint = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 0.86, 12, 10)),
        skinMat,
      );
      pipJoint.scale.set(1.0, 0.88, 1.04);
      pipPivot.add(pipJoint);

      const p2 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(spec.rad * 0.76, spec.rad * 0.86, spec.len2, 14)),
        skinMat,
      );
      p2.rotation.x = -Math.PI / 2;
      p2.scale.set(1.0, 1.0, 0.88);
      p2.position.z = -spec.len2 / 2;
      pipPivot.add(p2);

      const dipPivot = new THREE.Group();
      dipPivot.position.z = -spec.len2;
      pipPivot.add(dipPivot);

      const dipJoint = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 0.76, 10, 10)),
        skinMat,
      );
      dipJoint.scale.set(1.0, 0.88, 1.0);
      dipPivot.add(dipJoint);

      const p3 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(spec.rad * 0.62, spec.rad * 0.76, spec.len3, 14)),
        skinMat,
      );
      p3.rotation.x = -Math.PI / 2;
      p3.scale.set(1.0, 1.0, 0.86);
      p3.position.z = -spec.len3 / 2;
      dipPivot.add(p3);

      const tip = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 0.63, 12, 10)),
        skinMat,
      );
      tip.scale.set(1.0, 0.84, 1.16);
      tip.position.z = -spec.len3;
      dipPivot.add(tip);

      // Curved oval nail nestled cleanly into the distal phalanx
      const nail = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 0.54, 12, 8)),
        nailMat,
      );
      nail.scale.set(1.0, 0.2, 1.42);
      nail.position.set(0, spec.rad * 0.5, -spec.len3 * 0.62);
      dipPivot.add(nail);

      this.fingers[spec.name] = {
        mcp: mcpPivot,
        pip: pipPivot,
        dip: dipPivot,
        baseSplay: fsplay,
        curCurl: 0.28,
      };
    }

    // Articulated Opposable Thumb (rotation.x = -PI/2 maps +Y -> -Z so radiusTop is the narrower tip!)
    const thumbBaseYaw = 0.6 * handSign;
    const thumbBaseRoll = 0.5 * handSign;
    const thumbCmc = new THREE.Group();
    thumbCmc.position.set(-0.245 * handSign, -0.036, -0.21);
    thumbCmc.rotation.set(0.24, thumbBaseYaw, thumbBaseRoll);
    this.handGroup.add(thumbCmc);

    const thumbBaseBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.082, 12, 12)), skinMat);
    thumbBaseBall.scale.set(1.04, 0.88, 1.08);
    thumbCmc.add(thumbBaseBall);

    const thumbMeta = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.068, 0.082, 0.24, 14)),
      skinMat,
    );
    thumbMeta.rotation.x = -Math.PI / 2;
    thumbMeta.scale.set(1.0, 1.0, 0.9);
    thumbMeta.position.z = -0.12;
    thumbCmc.add(thumbMeta);

    const thumbMcp = new THREE.Group();
    thumbMcp.position.z = -0.24;
    thumbCmc.add(thumbMcp);

    const thumbMcpJoint = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.07, 12, 10)), skinMat);
    thumbMcp.add(thumbMcpJoint);

    const thumbProx = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.06, 0.069, 0.2, 14)),
      skinMat,
    );
    thumbProx.rotation.x = -Math.PI / 2;
    thumbProx.scale.set(1.0, 1.0, 0.88);
    thumbProx.position.z = -0.1;
    thumbMcp.add(thumbProx);

    const thumbIp = new THREE.Group();
    thumbIp.position.z = -0.2;
    thumbMcp.add(thumbIp);

    const thumbIpJoint = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.06, 10, 10)), skinMat);
    thumbIp.add(thumbIpJoint);

    const thumbDist = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.052, 0.06, 0.16, 14)),
      skinMat,
    );
    thumbDist.rotation.x = -Math.PI / 2;
    thumbDist.scale.set(1.0, 1.0, 0.86);
    thumbDist.position.z = -0.08;
    thumbIp.add(thumbDist);

    const thumbTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.054, 12, 10)), skinMat);
    thumbTip.scale.set(1.0, 0.84, 1.18);
    thumbTip.position.z = -0.16;
    thumbIp.add(thumbTip);

    const thumbNail = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.042, 12, 8)),
      nailMat,
    );
    thumbNail.scale.set(1.02, 0.2, 1.4);
    thumbNail.position.set(0, 0.044, -0.1);
    thumbIp.add(thumbNail);

    this.thumb = {
      cmc: thumbCmc,
      mcp: thumbMcp,
      ip: thumbIp,
      baseYaw: thumbBaseYaw,
      baseRoll: thumbBaseRoll,
      curCurl: 0.25,
      curOppose: 0,
    };

    // Forearm & Upper Arm 2-Bone Analytical IK Segments
    // NOTE: rotation.x = +PI/2 maps +Y (radiusTop) -> +Z (elbow/shoulder) and -Y (radiusBottom) -> -Z (wrist/elbow)!
    this.forearmGroup = new THREE.Group();
    scene.add(this.forearmGroup);

    const forearmSkin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.17, this.forearmLen, 18)),
      skinMat,
    );
    forearmSkin.rotation.x = Math.PI / 2;
    forearmSkin.scale.set(1.1, 1.0, 0.78);
    forearmSkin.position.z = this.forearmLen / 2;
    this.forearmGroup.add(forearmSkin);

    // Classic Tailored Dress Wristwatch seated cleanly AROUND the slender wrist
    if (isPlayer) {
      const watchGroup = new THREE.Group();
      watchGroup.position.set(0, 0.0, 0.22);
      this.forearmGroup.add(watchGroup);

      const strapMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x26140c,
          roughness: 0.58,
          metalness: 0.05,
        }),
      );
      const watchStrap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.196, 0.194, 0.145, 22)),
        strapMat,
      );
      watchStrap.rotation.x = Math.PI / 2;
      watchStrap.scale.set(1.1, 1.0, 0.8);
      watchGroup.add(watchStrap);

      const watchCase = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.135, 0.14, 0.048, 22)),
        cufflinkMat,
      );
      watchCase.position.set(0, 0.165, 0);
      watchGroup.add(watchCase);

      const watchBezel = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.128, 0.015, 10, 24)),
        cufflinkMat,
      );
      watchBezel.rotation.x = Math.PI / 2;
      watchBezel.position.set(0, 0.189, 0);
      watchGroup.add(watchBezel);

      const watchDialMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          map: textures.watchDial,
          roughness: 0.12,
          metalness: 0.1,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
        }),
      );
      const watchDial = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.12, 22)),
        watchDialMat,
      );
      watchDial.rotation.x = -Math.PI / 2;
      watchDial.position.set(0, 0.192, 0);
      watchGroup.add(watchDial);

      const watchCrown = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.032, 10)),
        cufflinkMat,
      );
      watchCrown.rotation.z = Math.PI / 2;
      watchCrown.position.set(0.145 * handSign, 0.168, 0);
      watchGroup.add(watchCrown);
    }

    // Crisp Tailored French Shirt Cuff peeking cleanly from the blazer sleeve
    const cuffStartZ = isPlayer ? 0.36 : 0.22;
    const shirtCuff = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.232, 0.218, 0.28, 20)),
      shirtCuffMat,
    );
    shirtCuff.rotation.x = Math.PI / 2;
    shirtCuff.scale.set(1.08, 1.0, 0.88);
    shirtCuff.position.z = cuffStartZ + 0.14;
    this.forearmGroup.add(shirtCuff);

    const cufflink = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.044, 0.048, 0.036, 14)),
      cufflinkMat,
    );
    cufflink.rotation.z = Math.PI / 2;
    cufflink.position.set(0.244 * handSign, -0.01, cuffStartZ + 0.09);
    this.forearmGroup.add(cufflink);

    const sleeveStartZ = cuffStartZ + 0.2;
    const blazerSleeveLen = this.forearmLen - sleeveStartZ;
    const elbowRad = isPlayer ? 0.315 : 0.305;
    const cuffSleeveRad = isPlayer ? 0.255 : 0.24;
    const blazerSleeve = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(elbowRad, cuffSleeveRad, blazerSleeveLen, 22, 1, false)),
      suitMat,
    );
    blazerSleeve.rotation.x = Math.PI / 2;
    blazerSleeve.position.z = sleeveStartZ + blazerSleeveLen / 2;
    this.forearmGroup.add(blazerSleeve);

    const sleeveCuffRim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(cuffSleeveRad - 0.004, 0.015, 8, 22)),
      suitMat,
    );
    sleeveCuffRim.position.z = sleeveStartZ + 0.005;
    this.forearmGroup.add(sleeveCuffRim);

    this.upperArmGroup = new THREE.Group();
    scene.add(this.upperArmGroup);

    const shoulderRad = isPlayer ? 0.365 : 0.36;
    const upperSleeveLen = this.upperArmLen - 0.02;
    const upperSleeve = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(shoulderRad, elbowRad, upperSleeveLen, 22, 1, false)),
      suitMat,
    );
    upperSleeve.rotation.x = Math.PI / 2;
    upperSleeve.position.z = 0.02 + upperSleeveLen / 2;
    this.upperArmGroup.add(upperSleeve);

    const elbowBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(elbowRad, 18, 14)), suitMat);
    this.upperArmGroup.add(elbowBall);

    if (enableShadows) {
      [this.handGroup, this.forearmGroup, this.upperArmGroup].forEach((grp) => {
        grp.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            c.castShadow = true;
            c.receiveShadow = true;
          }
        });
      });
    }

    this.handGroup.rotation.order = 'YXZ';
    this.handGroup.position.copy(this.currentPos);
    this.handGroup.rotation.set(-0.1, this.yawBase, -0.1 * handSign);
    this.solveArmIK(this.handGroup.position);
  }

  public setShoulderAnchor(worldPos: THREE.Vector3): void {
    this.shoulderAnchor.copy(worldPos);
  }

  public setTarget(x: number, y: number, z: number, mode: HandMode, pieceType: PieceSymbol = 'p'): void {
    this.targetPos.set(x, y, z);
    this.mode = mode;
    this.pieceType = pieceType;
  }

  public triggerReleasePulse(): void {
    this.releasePulseTimer = 0.28;
  }

  public setVisible(visible: boolean): void {
    this.handGroup.visible = visible;
    this.forearmGroup.visible = visible;
    this.upperArmGroup.visible = visible;
  }

  private getGraspCurl(pieceType: PieceSymbol): number {
    const map: Record<PieceSymbol, number> = {
      p: 0.72,
      n: 0.66,
      b: 0.66,
      r: 0.6,
      q: 0.56,
      k: 0.54,
    };
    return map[pieceType] ?? 0.66;
  }

  private solveArmIK(wristPos: THREE.Vector3): void {
    _effShoulder.copy(this.shoulderAnchor);
    _toWrist.subVectors(wristPos, _effShoulder);
    const rawDist = _toWrist.length();

    let a = this.upperArmLen;
    const b = this.forearmLen;
    const maxNaturalReach = (a + b) * 0.96;
    const minReach = Math.abs(a - b) + 0.22;

    if (rawDist > maxNaturalReach && rawDist > 0.001) {
      if (this.side === 'player') {
        // Keep visible forearm strictly human-sized and extend only the off-screen upper arm back to the seated shoulder
        a = rawDist - b + 0.35;
      } else {
        // Opponent torso leans smoothly forward on deep reaches so arm never detaches
        _dir.copy(_toWrist).divideScalar(rawDist);
        _effShoulder.addScaledVector(_dir, rawDist - maxNaturalReach);
        _toWrist.subVectors(wristPos, _effShoulder);
      }
    }

    const maxReach = (a + b) * 0.985;
    const dist = THREE.MathUtils.clamp(_toWrist.length(), minReach, maxReach);
    _dir.copy(_toWrist).normalize();

    const cosAngle = THREE.MathUtils.clamp(
      (a * a + dist * dist - b * b) / (2 * a * dist),
      -1,
      1,
    );
    const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

    const poleDot = this.poleVector.dot(_dir);
    _ortho.copy(this.poleVector).addScaledVector(_dir, -poleDot).normalize();

    _elbowPos
      .copy(_effShoulder)
      .addScaledVector(_dir, a * cosAngle)
      .addScaledVector(_ortho, a * sinAngle);

    this.forearmGroup.position.copy(wristPos);
    this.forearmGroup.lookAt(_elbowPos);

    this.upperArmGroup.position.copy(_elbowPos);
    this.upperArmGroup.scale.set(1, 1, a / this.upperArmLen);
    this.upperArmGroup.lookAt(_effShoulder);
  }

  public update(dt: number, elapsed: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (this.releasePulseTimer > 0) {
      this.releasePulseTimer = Math.max(0, this.releasePulseTimer - clampedDt);
    }
    const releasePhase = this.releasePulseTimer > 0 ? this.releasePulseTimer / 0.28 : 0;
    const releaseCurve = Math.sin(releasePhase * Math.PI);

    const stiffness =
      this.mode === 'grab' ? 235 : this.mode === 'clock_tap' ? 200 : this.mode === 'place' ? 180 : 145;
    const damping = this.mode === 'grab' ? 25 : this.mode === 'clock_tap' ? 22 : 18.5;

    _force.subVectors(this.targetPos, this.currentPos).multiplyScalar(stiffness);
    this.velocity.addScaledVector(_force, clampedDt);
    this.velocity.multiplyScalar(Math.exp(-damping * clampedDt));
    this.currentPos.addScaledVector(this.velocity, clampedDt);

    const isRestingOnTable = this.side === 'opponent' && (this.mode === 'rest' || this.mode === 'ai_wait');
    const breathAmp = this.mode === 'grab' || isRestingOnTable ? 0.004 : 0.022;
    const breathY = Math.sin(elapsed * 2.1 + (this.handedness === 'left' ? 1.4 : 0)) * breathAmp;
    const releaseDropY = -releaseCurve * 0.045;

    this.handGroup.position.set(
      this.currentPos.x,
      this.currentPos.y + breathY + releaseDropY,
      this.currentPos.z,
    );

    const dirSign = this.yawBase === 0 ? 1 : -1;
    const velPitch = THREE.MathUtils.clamp(this.velocity.y * 0.032, -0.16, 0.16);
    const basePitch =
      this.mode === 'grab'
        ? -0.34
        : this.mode === 'hover'
          ? -0.22
          : this.mode === 'place'
            ? -0.14
            : this.mode === 'clock_tap'
              ? -0.26
              : this.mode === 'rest'
                ? isRestingOnTable
                  ? -0.05
                  : -0.1
                : -0.15;
    const targetPitch = basePitch + velPitch + releaseCurve * 0.11;

    const targetRoll = THREE.MathUtils.clamp(
      -this.velocity.x * dirSign * 0.042 - 0.09 * this.handSign,
      -0.42,
      0.42,
    );
    const targetYaw =
      this.yawBase +
      THREE.MathUtils.clamp(-this.currentPos.x * dirSign * 0.055, -0.28, 0.28) -
      0.06 * this.handSign;

    this.handGroup.rotation.x = THREE.MathUtils.damp(
      this.handGroup.rotation.x,
      targetPitch,
      13,
      clampedDt,
    );
    this.handGroup.rotation.z = THREE.MathUtils.damp(
      this.handGroup.rotation.z,
      targetRoll,
      12,
      clampedDt,
    );
    this.handGroup.rotation.y = THREE.MathUtils.damp(
      this.handGroup.rotation.y,
      targetYaw,
      12,
      clampedDt,
    );

    const grabCurl = this.getGraspCurl(this.pieceType);
    const fingerOrder = ['index', 'middle', 'ring', 'pinky'] as const;
    const speedMag = Math.min(this.velocity.length(), 8);

    fingerOrder.forEach((name, idx) => {
      const f = this.fingers[name];
      const microLife = Math.sin(elapsed * (1.7 + idx * 0.31) + idx * 1.1) * 0.022;
      let desiredCurl = 0.28 + idx * 0.065 + microLife;
      let splayMult = 1.0;

      if (this.mode === 'hover') {
        desiredCurl = idx <= 1 ? 0.14 + idx * 0.04 : 0.34 + (idx - 2) * 0.09;
        splayMult = idx <= 1 ? 1.45 : 1.05;
      } else if (this.mode === 'grab') {
        if (idx === 0) {
          desiredCurl = grabCurl * 0.92;
          splayMult = 0.55;
        } else if (idx === 1) {
          desiredCurl = grabCurl * 0.98;
          splayMult = 0.7;
        } else {
          desiredCurl = Math.min(1.12, grabCurl + 0.22 + (idx - 2) * 0.12);
          splayMult = 0.65;
        }
      } else if (this.mode === 'place' || releaseCurve > 0.05) {
        desiredCurl = Math.max(0.08, (idx <= 1 ? 0.12 : 0.26 + (idx - 2) * 0.07) - releaseCurve * 0.08);
        splayMult = 1.45 + releaseCurve * 0.35;
      } else if (this.mode === 'clock_tap') {
        desiredCurl = idx <= 1 ? 0.18 + idx * 0.05 : 0.68 + (idx - 2) * 0.1;
        splayMult = 0.75;
      } else if (this.mode === 'ai_wait') {
        const tapWave = Math.pow(Math.max(0, Math.sin(elapsed * 3.8 - idx * 0.65)), 2) * 0.16;
        desiredCurl = 0.32 + idx * 0.055 + tapWave;
        splayMult = 1.05;
      } else if (this.mode === 'rest') {
        desiredCurl = (isRestingOnTable ? 0.22 : 0.35) + idx * 0.055 + microLife;
        splayMult = 0.96;
      } else {
        desiredCurl = (idx === 0 ? 0.14 : 0.32 + idx * 0.07) - speedMag * 0.012 + microLife;
      }

      f.curCurl = THREE.MathUtils.damp(f.curCurl, desiredCurl, 15, clampedDt);
      f.mcp.rotation.x = -f.curCurl * 0.82;
      f.pip.rotation.x = -f.curCurl * 1.08;
      f.dip.rotation.x = -f.curCurl * 0.72;
      f.mcp.rotation.y = THREE.MathUtils.damp(
        f.mcp.rotation.y,
        f.baseSplay * splayMult,
        13,
        clampedDt,
      );
    });

    let desiredThumbCurl = 0.24;
    let desiredThumbOppose = 0.0;
    if (this.mode === 'hover') {
      desiredThumbCurl = 0.1;
      desiredThumbOppose = 0.28;
    } else if (this.mode === 'grab') {
      desiredThumbCurl = grabCurl * 0.76;
      desiredThumbOppose = 0.75;
    } else if (this.mode === 'place' || releaseCurve > 0.05) {
      desiredThumbCurl = 0.08;
      desiredThumbOppose = 0.12;
    } else if (this.mode === 'clock_tap') {
      desiredThumbCurl = 0.42;
      desiredThumbOppose = 0.35;
    } else if (this.mode === 'rest') {
      desiredThumbCurl = isRestingOnTable ? 0.18 : 0.28;
      desiredThumbOppose = 0.05;
    }

    this.thumb.curCurl = THREE.MathUtils.damp(this.thumb.curCurl, desiredThumbCurl, 15, clampedDt);
    this.thumb.curOppose = THREE.MathUtils.damp(this.thumb.curOppose, desiredThumbOppose, 14, clampedDt);

    this.thumb.cmc.rotation.y = this.thumb.baseYaw - this.thumb.curOppose * 0.42 * this.handSign;
    this.thumb.cmc.rotation.z = this.thumb.baseRoll + this.thumb.curOppose * 0.26 * this.handSign;
    this.thumb.mcp.rotation.x = -this.thumb.curCurl * 0.62;
    this.thumb.ip.rotation.x = -this.thumb.curCurl * 0.74;

    this.solveArmIK(this.handGroup.position);
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
