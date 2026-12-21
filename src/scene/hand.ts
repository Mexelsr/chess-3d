import * as THREE from 'three';
import type { PieceSymbol } from 'chess.js';
import type { SceneTextures } from './textures';

export type HandMode = 'idle' | 'hover' | 'grab' | 'ai_wait' | 'rest';
export type HandSide = 'player' | 'opponent';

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
  curCurl: number;
}

// Pre-allocated scratch vectors to ensure zero GC inside the render loop
const _force = new THREE.Vector3();
const _toWrist = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ortho = new THREE.Vector3();
const _elbowPos = new THREE.Vector3();
const _effShoulder = new THREE.Vector3();

export const PLAYER_REST_POS = new THREE.Vector3(3.85, 1.48, 5.05);
export const OPPONENT_REST_POS = new THREE.Vector3(-2.65, 1.38, -5.25);

export class ArticulatedHand {
  public readonly handGroup: THREE.Group;
  private readonly forearmGroup: THREE.Group;
  private readonly upperArmGroup: THREE.Group;
  private readonly opponentBody: THREE.Group | null = null;
  private readonly fingers: Record<string, FingerJoints> = {};
  private readonly thumb: ThumbJoints;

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

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(
    scene: THREE.Scene,
    textures: SceneTextures,
    side: HandSide,
    enableShadows: boolean,
  ) {
    const isPlayer = side === 'player';

    this.upperArmLen = isPlayer ? 5.6 : 3.95;
    this.forearmLen = isPlayer ? 4.4 : 3.35;

    this.shoulderAnchor = isPlayer
      ? new THREE.Vector3(3.45, 4.35, 9.2)
      : new THREE.Vector3(-1.66, 1.85, -8.32);

    this.poleVector = isPlayer
      ? new THREE.Vector3(0.7, -0.32, 0.15).normalize()
      : new THREE.Vector3(-0.55, -0.25, -0.22).normalize();

    this.yawBase = isPlayer ? 0 : Math.PI;

    this.currentPos = (isPlayer ? PLAYER_REST_POS : OPPONENT_REST_POS).clone();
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
      new THREE.MeshStandardMaterial({
        map: textures.skinMap,
        bumpMap: textures.skinBump,
        bumpScale: 0.004,
        roughness: 0.52,
        metalness: 0.02,
      }),
    );

    const nailMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf2cbb8,
        roughness: 0.22,
        metalness: 0.06,
      }),
    );

    const shirtCuffMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isPlayer ? 0xf4f1ea : 0xe9e2d8,
        roughness: 0.62,
        metalness: 0.02,
      }),
    );

    const suitMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.suitMap,
        bumpMap: textures.suitMap,
        bumpScale: 0.008,
        color: isPlayer ? 0xffffff : 0x5c2329, // Navy-charcoal for player, deep burgundy wool for opponent
        roughness: 0.78,
        metalness: 0.04,
      }),
    );

    const cufflinkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isPlayer ? 0xe3b857 : 0xd8dce3,
        roughness: 0.22,
        metalness: 0.88,
      }),
    );

    // Root Wrist / Hand Group
    this.handGroup = new THREE.Group();
    scene.add(this.handGroup);

    const wristBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 18, 16)), skinMat);
    wristBall.scale.set(1.18, 0.78, 1.0);
    this.handGroup.add(wristBall);

    const palmCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.64, 0.21, 0.68)), skinMat);
    palmCore.position.set(0, 0, -0.36);
    this.handGroup.add(palmCore);

    const thenarPad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 16, 14)), skinMat);
    thenarPad.scale.set(1.05, 0.78, 1.45);
    thenarPad.position.set(-0.22, -0.04, -0.24);
    this.handGroup.add(thenarPad);

    const hypothenarPad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.15, 16, 14)), skinMat);
    hypothenarPad.scale.set(0.95, 0.75, 1.55);
    hypothenarPad.position.set(0.24, -0.03, -0.32);
    this.handGroup.add(hypothenarPad);

    const fingerSpecs = [
      { name: 'index', x: -0.23, z: -0.68, len1: 0.27, len2: 0.19, len3: 0.14, rad: 0.068, splay: 0.07 },
      { name: 'middle', x: -0.075, z: -0.71, len1: 0.3, len2: 0.21, len3: 0.15, rad: 0.072, splay: 0.01 },
      { name: 'ring', x: 0.08, z: -0.69, len1: 0.28, len2: 0.19, len3: 0.14, rad: 0.067, splay: -0.05 },
      { name: 'pinky', x: 0.23, z: -0.64, len1: 0.22, len2: 0.15, len3: 0.12, rad: 0.058, splay: -0.11 },
    ];

    const tendonGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.48, 8));

    for (const spec of fingerSpecs) {
      const tendon = new THREE.Mesh(tendonGeo, skinMat);
      tendon.rotation.x = Math.PI / 2;
      tendon.position.set(spec.x * 0.9, 0.095, -0.4);
      this.handGroup.add(tendon);

      const mcpPivot = new THREE.Group();
      mcpPivot.position.set(spec.x, 0.01, spec.z);
      mcpPivot.rotation.y = spec.splay;
      this.handGroup.add(mcpPivot);

      const knuckle = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 1.05, 12, 10)),
        skinMat,
      );
      mcpPivot.add(knuckle);

      const p1 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(spec.rad * 0.9, spec.rad, spec.len1, 12)),
        skinMat,
      );
      p1.rotation.x = Math.PI / 2;
      p1.position.z = -spec.len1 / 2;
      mcpPivot.add(p1);

      const pipPivot = new THREE.Group();
      pipPivot.position.z = -spec.len1;
      mcpPivot.add(pipPivot);

      const pipJoint = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 0.9, 10, 10)),
        skinMat,
      );
      pipPivot.add(pipJoint);

      const p2 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(spec.rad * 0.8, spec.rad * 0.9, spec.len2, 12)),
        skinMat,
      );
      p2.rotation.x = Math.PI / 2;
      p2.position.z = -spec.len2 / 2;
      pipPivot.add(p2);

      const dipPivot = new THREE.Group();
      dipPivot.position.z = -spec.len2;
      pipPivot.add(dipPivot);

      const dipJoint = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 0.8, 10, 10)),
        skinMat,
      );
      dipPivot.add(dipJoint);

      const p3 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(spec.rad * 0.68, spec.rad * 0.8, spec.len3, 12)),
        skinMat,
      );
      p3.rotation.x = Math.PI / 2;
      p3.position.z = -spec.len3 / 2;
      dipPivot.add(p3);

      const tip = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(spec.rad * 0.68, 10, 10)),
        skinMat,
      );
      tip.position.z = -spec.len3;
      dipPivot.add(tip);

      const nail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(spec.rad * 1.05, 0.016, spec.len3 * 0.72)),
        nailMat,
      );
      nail.position.set(0, spec.rad * 0.62, -spec.len3 * 0.56);
      dipPivot.add(nail);

      this.fingers[spec.name] = {
        mcp: mcpPivot,
        pip: pipPivot,
        dip: dipPivot,
        baseSplay: spec.splay,
        curCurl: 0.25,
      };
    }

    // Articulated Opposable Thumb
    const thumbCmc = new THREE.Group();
    thumbCmc.position.set(-0.3, -0.04, -0.26);
    thumbCmc.rotation.set(0.25, 0.68, 0.55);
    this.handGroup.add(thumbCmc);

    const thumbBaseBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 12, 12)), skinMat);
    thumbCmc.add(thumbBaseBall);

    const thumbMeta = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.074, 0.086, 0.24, 12)),
      skinMat,
    );
    thumbMeta.rotation.x = Math.PI / 2;
    thumbMeta.position.z = -0.12;
    thumbCmc.add(thumbMeta);

    const thumbMcp = new THREE.Group();
    thumbMcp.position.z = -0.24;
    thumbCmc.add(thumbMcp);

    const thumbProx = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.066, 0.074, 0.2, 12)),
      skinMat,
    );
    thumbProx.rotation.x = Math.PI / 2;
    thumbProx.position.z = -0.1;
    thumbMcp.add(thumbProx);

    const thumbIp = new THREE.Group();
    thumbIp.position.z = -0.2;
    thumbMcp.add(thumbIp);

    const thumbDist = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.058, 0.066, 0.16, 12)),
      skinMat,
    );
    thumbDist.rotation.x = Math.PI / 2;
    thumbDist.position.z = -0.08;
    thumbIp.add(thumbDist);

    const thumbTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.058, 10, 10)), skinMat);
    thumbTip.position.z = -0.16;
    thumbIp.add(thumbTip);

    const thumbNail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.078, 0.016, 0.11)),
      nailMat,
    );
    thumbNail.position.set(0, 0.052, -0.095);
    thumbIp.add(thumbNail);

    this.thumb = {
      cmc: thumbCmc,
      mcp: thumbMcp,
      ip: thumbIp,
      curCurl: 0.25,
    };

    // Forearm & Upper Arm 2-Bone Analytical IK Segments
    this.forearmGroup = new THREE.Group();
    scene.add(this.forearmGroup);

    const forearmSkin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.22, 0.31, this.forearmLen, 16)),
      skinMat,
    );
    forearmSkin.rotation.x = Math.PI / 2;
    forearmSkin.position.z = this.forearmLen / 2;
    this.forearmGroup.add(forearmSkin);

    const shirtCuff = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.255, 0.275, 0.34, 18)),
      shirtCuffMat,
    );
    shirtCuff.rotation.x = Math.PI / 2;
    shirtCuff.position.z = 0.28;
    this.forearmGroup.add(shirtCuff);

    const cufflink = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 14)),
      cufflinkMat,
    );
    cufflink.rotation.z = Math.PI / 2;
    cufflink.position.set(0.265, -0.02, 0.24);
    this.forearmGroup.add(cufflink);

    const blazerSleeveLen = this.forearmLen - 0.42;
    const blazerSleeve = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.3, 0.388, blazerSleeveLen, 20, 1, true)),
      suitMat,
    );
    blazerSleeve.rotation.x = Math.PI / 2;
    blazerSleeve.position.z = 0.38 + blazerSleeveLen / 2;
    this.forearmGroup.add(blazerSleeve);

    this.upperArmGroup = new THREE.Group();
    scene.add(this.upperArmGroup);

    const upperSleeveLen = this.upperArmLen - 0.04;
    const upperSleeve = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.388, 0.46, upperSleeveLen, 20, 1, true)),
      suitMat,
    );
    upperSleeve.rotation.x = Math.PI / 2;
    upperSleeve.position.z = 0.04 + upperSleeveLen / 2;
    this.upperArmGroup.add(upperSleeve);

    const elbowBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.39, 18, 14)), suitMat);
    this.upperArmGroup.add(elbowBall);

    if (!isPlayer) {
      const shoulderJointBall = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.41, 16, 12)),
        suitMat,
      );
      shoulderJointBall.position.z = this.upperArmLen;
      this.upperArmGroup.add(shoulderJointBall);
    }

    // Seated Grandmaster Silhouette seated behind the rear table edge (z = -6.75)
    if (!isPlayer) {
      const bodyGroup = new THREE.Group();
      bodyGroup.position.set(-0.15, -0.35, -8.35);
      scene.add(bodyGroup);
      this.opponentBody = bodyGroup;

      const silhouetteMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x16100e,
          roughness: 0.94,
          metalness: 0.02,
        }),
      );

      const chairMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1c110d,
          roughness: 0.72,
          metalness: 0.05,
        }),
      );

      // Smooth sculpted tailored coat profile extending down behind the table edge
      const coatProfile = [
        new THREE.Vector2(0.0, -1.4),
        new THREE.Vector2(1.18, -1.4),
        new THREE.Vector2(1.26, 0.45),
        new THREE.Vector2(1.38, 1.45),
        new THREE.Vector2(1.32, 2.08),
        new THREE.Vector2(0.96, 2.36),
        new THREE.Vector2(0.38, 2.52),
        new THREE.Vector2(0.0, 2.52),
      ];
      const torso = new THREE.Mesh(
        trackGeo(new THREE.LatheGeometry(coatProfile, 30)),
        suitMat,
      );
      torso.scale.set(1.28, 1, 0.56);
      bodyGroup.add(torso);

      // Subtle dark leather study chair behind the opponent
      const chairBack = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.85, 3.65, 0.36)),
        chairMat,
      );
      chairBack.position.set(0, 1.05, -0.92);
      bodyGroup.add(chairBack);

      // Softly shadowed neck & contemplative bowed head silhouette
      const neck = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.25, 0.33, 0.42, 16)),
        silhouetteMat,
      );
      neck.position.set(0, 2.64, 0.14);
      neck.rotation.x = 0.14;
      bodyGroup.add(neck);

      const head = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.56, 22, 18)),
        silhouetteMat,
      );
      head.scale.set(0.86, 1.08, 0.95);
      head.position.set(0, 3.2, 0.28);
      head.rotation.x = 0.2;
      bodyGroup.add(head);
    }

    if (enableShadows) {
      const groups: THREE.Object3D[] = [this.handGroup, this.forearmGroup, this.upperArmGroup];
      if (this.opponentBody) groups.push(this.opponentBody);
      groups.forEach((grp) => {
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
    this.handGroup.rotation.set(-0.1, this.yawBase, -0.12);
    this.solveArmIK(this.handGroup.position);
  }

  public setTarget(x: number, y: number, z: number, mode: HandMode, pieceType: PieceSymbol = 'p'): void {
    this.targetPos.set(x, y, z);
    this.mode = mode;
    this.pieceType = pieceType;
  }

  public setVisible(visible: boolean): void {
    this.handGroup.visible = visible;
    this.forearmGroup.visible = visible;
    this.upperArmGroup.visible = visible;
    if (this.opponentBody) {
      this.opponentBody.visible = visible;
    }
  }

  private getGraspCurl(pieceType: PieceSymbol): number {
    const map: Record<PieceSymbol, number> = {
      p: 0.78,
      n: 0.72,
      b: 0.72,
      r: 0.66,
      q: 0.62,
      k: 0.6,
    };
    return map[pieceType] ?? 0.72;
  }

  private solveArmIK(wristPos: THREE.Vector3): void {
    _effShoulder.copy(this.shoulderAnchor);
    _toWrist.subVectors(wristPos, _effShoulder);
    const rawDist = _toWrist.length();
    const maxReach = (this.upperArmLen + this.forearmLen) * 0.96;
    const minReach = Math.abs(this.upperArmLen - this.forearmLen) + 0.25;

    // Lean effective shoulder smoothly forward when reaching deep across the board
    // so forearm, elbow, and upper arm stay seamlessly joined at all times.
    if (rawDist > maxReach && rawDist > 0.001) {
      _dir.copy(_toWrist).divideScalar(rawDist);
      _effShoulder.addScaledVector(_dir, rawDist - maxReach);
      _toWrist.subVectors(wristPos, _effShoulder);
    }

    const dist = THREE.MathUtils.clamp(_toWrist.length(), minReach, maxReach);
    _dir.copy(_toWrist).normalize();

    const a = this.upperArmLen;
    const b = this.forearmLen;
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
    this.upperArmGroup.lookAt(_effShoulder);
  }

  public update(dt: number, elapsed: number): void {
    const clampedDt = Math.min(dt, 0.05);

    const stiffness = this.mode === 'grab' ? 210 : 140;
    const damping = this.mode === 'grab' ? 23 : 18;

    _force.subVectors(this.targetPos, this.currentPos).multiplyScalar(stiffness);
    this.velocity.addScaledVector(_force, clampedDt);
    this.velocity.multiplyScalar(Math.exp(-damping * clampedDt));
    this.currentPos.addScaledVector(this.velocity, clampedDt);

    const breathY = this.mode === 'grab' ? 0 : Math.sin(elapsed * 2.3) * 0.03;
    this.handGroup.position.set(
      this.currentPos.x,
      this.currentPos.y + breathY,
      this.currentPos.z,
    );

    const targetPitch =
      this.mode === 'grab'
        ? -0.34
        : this.mode === 'hover'
          ? -0.24
          : this.mode === 'rest'
            ? -0.1
            : -0.16;

    const dirSign = this.yawBase === 0 ? 1 : -1;
    const targetRoll = THREE.MathUtils.clamp(
      -this.velocity.x * dirSign * 0.045 - 0.12,
      -0.45,
      0.25,
    );
    const targetYaw =
      this.yawBase + THREE.MathUtils.clamp(-this.currentPos.x * dirSign * 0.06, -0.25, 0.25);

    this.handGroup.rotation.x = THREE.MathUtils.damp(
      this.handGroup.rotation.x,
      targetPitch,
      12,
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

    fingerOrder.forEach((name, idx) => {
      const f = this.fingers[name];
      let desiredCurl = 0.28 + idx * 0.06;
      let splayMult = 1.0;

      if (this.mode === 'hover') {
        desiredCurl = idx === 0 ? 0.16 : 0.24 + idx * 0.05;
        splayMult = 1.45;
      } else if (this.mode === 'grab') {
        desiredCurl = grabCurl + (idx >= 2 ? 0.12 : 0);
        splayMult = 0.85;
      } else if (this.mode === 'ai_wait') {
        const tap = Math.max(0, Math.sin(elapsed * 5.2 - idx * 0.7)) * 0.22;
        desiredCurl = 0.34 + idx * 0.05 + tap;
      } else if (this.mode === 'rest') {
        desiredCurl = 0.38 + idx * 0.06;
        splayMult = 0.95;
      } else {
        desiredCurl = idx === 0 ? 0.14 : 0.34 + idx * 0.07;
      }

      f.curCurl = THREE.MathUtils.damp(f.curCurl, desiredCurl, 14, clampedDt);
      f.mcp.rotation.x = -f.curCurl * 0.85;
      f.pip.rotation.x = -f.curCurl * 1.05;
      f.dip.rotation.x = -f.curCurl * 0.75;
      f.mcp.rotation.y = THREE.MathUtils.damp(
        f.mcp.rotation.y,
        f.baseSplay * splayMult,
        12,
        clampedDt,
      );
    });

    let desiredThumbCurl = 0.24;
    if (this.mode === 'hover') desiredThumbCurl = 0.12;
    else if (this.mode === 'grab') desiredThumbCurl = grabCurl * 0.82;
    else if (this.mode === 'rest') desiredThumbCurl = 0.32;

    this.thumb.curCurl = THREE.MathUtils.damp(this.thumb.curCurl, desiredThumbCurl, 14, clampedDt);
    this.thumb.mcp.rotation.x = -this.thumb.curCurl * 0.65;
    this.thumb.ip.rotation.x = -this.thumb.curCurl * 0.75;

    if (this.opponentBody) {
      this.opponentBody.position.y = -0.35 + Math.sin(elapsed * 1.15) * 0.025;
      this.opponentBody.rotation.x = 0.04 + Math.sin(elapsed * 0.7) * 0.012;
    }

    this.solveArmIK(this.handGroup.position);
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
