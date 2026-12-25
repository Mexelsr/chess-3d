import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import {
  computeMaterialBalance,
  evaluateOutcome,
  findCheckedKingSquare,
  formatMovePairs,
  getCapturedFromHistory,
  selectAiMove,
  type CameraPreset,
  type CapturedPieceRecord,
  type Difficulty,
  type GamePhase,
  type MatchOutcome,
  type MovePair,
} from '../chess/engine';
import { TactileChessAudio } from '../audio/tactileAudio';
import { createSceneTextures, type SceneTextures } from './textures';
import { createPieceFactory, type PieceFactory } from './pieces';
import {
  BOARD_Y,
  buildBoardEnvironment,
  squareToWorld,
  worldToSquare,
  type BoardEnvironment,
} from './board';
import {
  ArticulatedHand,
  OPPONENT_LEFT_REST_POS,
  OPPONENT_RIGHT_REST_POS,
  PLAYER_REST_POS,
} from './hand';
import { GrandmasterNPC } from './opponent';

export interface ChessStageSnapshot {
  phase: GamePhase;
  turn: Color;
  inCheck: boolean;
  isAiThinking: boolean;
  difficulty: Difficulty;
  cameraPreset: CameraPreset;
  soundEnabled: boolean;
  materialBalance: number;
  movePairs: MovePair[];
  moveNumber: number;
  canUndo: boolean;
  statusMessage: string;
  selectedSquare: string | null;
  pendingPromotion: boolean;
  capturedByWhite: CapturedPieceRecord[];
  capturedByBlack: CapturedPieceRecord[];
  outcome: MatchOutcome | null;
  whiteClockSec: number;
  blackClockSec: number;
}

interface PieceAnimation {
  mesh: THREE.Group;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  elapsed: number;
  duration: number;
  arcHeight: number;
  onComplete?: () => void;
}

interface HandCarryAction {
  active: boolean;
  elapsed: number;
  fromWorld: THREE.Vector3;
  toWorld: THREE.Vector3;
  pieceType: PieceSymbol;
  releaseTriggered: boolean;
  clockTapped: boolean;
}

// Pre-allocated scratch math helpers (Zero GC in render loop)
const _desiredCamPos = new THREE.Vector3();
const _desiredCamLook = new THREE.Vector3();
const _intersectPt = new THREE.Vector3();
const _sqWorld = new THREE.Vector3();
const _capWorld = new THREE.Vector3();
const _npcLookTarget = new THREE.Vector3(0, BOARD_Y, 0.4);
const _shoulderScratch = new THREE.Vector3();
const _clockTapWorld = new THREE.Vector3(5.35, 0.78, -4.45);

const POV_BASE_POS = new THREE.Vector3(0, 5.65, 8.35);
const POV_LOOK_AT = new THREE.Vector3(0, 0.28, -0.95);
const OVERVIEW_BASE_POS = new THREE.Vector3(0, 11.4, 3.85);
const OVERVIEW_LOOK_AT = new THREE.Vector3(0, 0.2, -0.15);
const SIDE_BASE_POS = new THREE.Vector3(7.6, 6.4, 5.4);
const SIDE_LOOK_AT = new THREE.Vector3(0, 0.35, -0.2);

function computePortraitCameraMetrics(aspect: number): { fov: number; pullback: number } {
  if (aspect >= 0.95) {
    return { fov: 48, pullback: 1 };
  }
  const fov = THREE.MathUtils.clamp(48 / Math.pow(aspect, 0.45), 48, 66);
  const pullback = THREE.MathUtils.clamp(0.96 / aspect, 1, 1.92);
  return { fov, pullback };
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class ChessStage {
  private readonly container: HTMLElement;
  private readonly onSnapshot: (snap: ChessStageSnapshot) => void;
  private readonly onContextLostChange?: (lost: boolean) => void;

  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly envTexture: THREE.Texture;

  private readonly textures: SceneTextures;
  private readonly pieceFactory: PieceFactory;
  private readonly boardEnv: BoardEnvironment;
  private readonly playerHand: ArticulatedHand;
  private readonly opponentHand: ArticulatedHand;
  private readonly opponentLeftHand: ArticulatedHand;
  private readonly opponentNpc: GrandmasterNPC;
  private readonly audio = new TactileChessAudio();

  private readonly chess = new Chess();
  private pieceMeshes: Record<string, THREE.Group> = {};
  private pieceRootList: THREE.Group[] = [];
  private capturedMeshes: { w: THREE.Group[]; b: THREE.Group[] } = { w: [], b: [] };
  private activeAnimations: PieceAnimation[] = [];
  private playerAction: HandCarryAction = {
    active: false,
    elapsed: 0,
    fromWorld: new THREE.Vector3(),
    toWorld: new THREE.Vector3(),
    pieceType: 'p',
    releaseTriggered: false,
    clockTapped: false,
  };
  private opponentAction: HandCarryAction = {
    active: false,
    elapsed: 0,
    fromWorld: new THREE.Vector3(),
    toWorld: new THREE.Vector3(),
    pieceType: 'p',
    releaseTriggered: false,
    clockTapped: false,
  };

  private phase: GamePhase = 'title';
  private difficulty: Difficulty = 'medium';
  private cameraPreset: CameraPreset = 'pov';
  private isAiThinking = false;
  private gameEpoch = 0;
  private aiTimerId: number | null = null;
  private carryTimerId: number | null = null;
  private checkSoundTimerId: number | null = null;

  private selectedSquare: Square | null = null;
  private draggingSquare: Square | null = null;
  private aimingWithSelection = false;
  private legalTargets: Square[] = [];
  private pendingPromotionMove: { from: Square; to: Square } | null = null;
  private hoveredBoardPoint = new THREE.Vector3(0, BOARD_Y, 1.5);
  private pointerNormX = 0;
  private pointerNormY = 0;
  private povLeanOffset = 0;

  private whiteClockSec = 0;
  private blackClockSec = 0;
  private lastClockEmitSec = -1;

  private readonly currentCamPos = POV_BASE_POS.clone();
  private readonly currentCamLook = POV_LOOK_AT.clone();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2();
  private readonly boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_Y);

  private startTimeMs = performance.now();
  private lastFrameTimeMs = performance.now();
  private frameId = 0;
  private disposed = false;
  private lastHoverRaycastTime = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    onSnapshot: (snap: ChessStageSnapshot) => void,
    initialPhase: GamePhase = 'title',
    onContextLostChange?: (lost: boolean) => void,
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.onContextLostChange = onContextLostChange;
    this.phase = initialPhase;

    this.isSoftwareGl = detectSoftwareGl();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d0907);
    this.scene.fog = new THREE.FogExp2(0x0d0907, 0.035);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(height, 1);
    const { fov, pullback } = computePortraitCameraMetrics(aspect);
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 100);
    if (pullback !== 1) {
      this.currentCamPos.copy(POV_BASE_POS).multiplyScalar(pullback);
    }
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamLook);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    // Studio IBL environment so brass trim, cufflinks, and French-polish wood gleam authentically
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Three-point warm/cool study lighting rig (1 shadow-casting light, calibrated with RoomEnvironment)
    const hemiLight = new THREE.HemisphereLight(0xffe8c8, 0x261710, 0.42);
    this.scene.add(hemiLight);

    const keyLight = new THREE.SpotLight(0xffdfb0, 1.25, 36, Math.PI / 4.2, 0.48, 0.8);
    keyLight.position.set(-2.4, 11.5, 4.2);
    keyLight.target.position.set(0, 0, -0.4);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);
    this.scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x8fb4e8, 0.36);
    rimLight.position.set(6.5, 7.0, -7.5);
    this.scene.add(rimLight);

    const enableShadows = !this.isSoftwareGl;
    this.textures = createSceneTextures(this.renderer);
    this.pieceFactory = createPieceFactory(this.textures.contactShadow, enableShadows);
    this.boardEnv = buildBoardEnvironment(
      this.scene,
      this.renderer,
      this.textures,
      enableShadows,
    );
    this.opponentNpc = new GrandmasterNPC(this.scene, this.textures, enableShadows);
    this.playerHand = new ArticulatedHand(this.scene, this.textures, 'player', enableShadows, 'right');
    this.opponentHand = new ArticulatedHand(
      this.scene,
      this.textures,
      'opponent',
      enableShadows,
      'right',
      this.opponentNpc.getRightShoulderWorld(_shoulderScratch),
      OPPONENT_RIGHT_REST_POS,
    );
    this.opponentLeftHand = new ArticulatedHand(
      this.scene,
      this.textures,
      'opponent',
      enableShadows,
      'left',
      this.opponentNpc.getLeftShoulderWorld(_shoulderScratch),
      OPPONENT_LEFT_REST_POS,
    );

    const showHands = this.phase !== 'title';
    this.playerHand.setVisible(showHands);
    this.opponentHand.setVisible(showHands);
    this.opponentLeftHand.setVisible(showHands);
    this.opponentNpc.setVisible(showHands);

    this.rebuildBoardPieces();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitSnapshot();
    this.stepSimulation(0.016, 0);
    this.startLoop();
  }

  // ==========================================================================
  // PUBLIC CONTROLS FOR REACT HUD
  // ==========================================================================

  public startMatch(): void {
    this.audio.ensureContext();
    if (this.phase === 'gameover') {
      this.resetMatch('playing');
      return;
    }
    this.phase = 'playing';
    this.playerHand.setVisible(true);
    this.opponentHand.setVisible(true);
    this.opponentLeftHand.setVisible(true);
    this.opponentNpc.setVisible(true);
    this.emitSnapshot();
  }

  public setPaused(paused: boolean): void {
    if (this.phase === 'title' || this.phase === 'gameover') return;
    this.phase = paused ? 'paused' : 'playing';
    if (paused) {
      this.draggingSquare = null;
      this.aimingWithSelection = false;
      this.container.style.cursor = 'default';
    }
    this.emitSnapshot();
  }

  public returnToTitle(): void {
    this.resetMatch('title');
  }

  public resetMatch(targetPhase: GamePhase = 'playing'): void {
    this.gameEpoch++;
    this.clearTimers();
    this.chess.reset();
    this.selectedSquare = null;
    this.draggingSquare = null;
    this.aimingWithSelection = false;
    this.pendingPromotionMove = null;
    this.isAiThinking = false;
    this.playerAction.active = false;
    this.opponentAction.active = false;
    this.whiteClockSec = 0;
    this.blackClockSec = 0;
    this.lastClockEmitSec = -1;
    this.phase = targetPhase;
    const showHands = targetPhase !== 'title';
    this.playerHand.setVisible(showHands);
    this.opponentHand.setVisible(showHands);
    this.opponentLeftHand.setVisible(showHands);
    this.opponentNpc.setVisible(showHands);
    this.clearHighlights();
    this.rebuildBoardPieces();
    this.boardEnv.setClockTurn('w');
    this.playerHand.setTarget(PLAYER_REST_POS.x, PLAYER_REST_POS.y, PLAYER_REST_POS.z, 'rest', 'p');
    this.opponentHand.setTarget(
      OPPONENT_RIGHT_REST_POS.x,
      OPPONENT_RIGHT_REST_POS.y,
      OPPONENT_RIGHT_REST_POS.z,
      'rest',
      'p',
    );
    this.opponentLeftHand.setTarget(
      OPPONENT_LEFT_REST_POS.x,
      OPPONENT_LEFT_REST_POS.y,
      OPPONENT_LEFT_REST_POS.z,
      'rest',
      'p',
    );
    if (targetPhase === 'playing') {
      this.audio.playMoveSound('k');
    }
    this.emitSnapshot();
  }

  public undoMove(): void {
    if (this.isAiThinking || this.chess.history().length === 0 || this.phase === 'title') return;
    this.gameEpoch++;
    this.clearTimers();
    this.playerAction.active = false;
    this.opponentAction.active = false;
    this.pendingPromotionMove = null;

    if (this.chess.turn() === 'w' && this.chess.history().length >= 2) {
      this.chess.undo();
      this.chess.undo();
    } else {
      this.chess.undo();
    }

    this.selectedSquare = null;
    this.draggingSquare = null;
    this.aimingWithSelection = false;
    this.clearHighlights();
    if (this.phase === 'gameover') {
      this.phase = 'playing';
    }
    this.rebuildBoardPieces();
    this.boardEnv.setClockTurn(this.chess.turn());
    this.audio.playMoveSound('p');
    this.emitSnapshot();
  }

  public setDifficulty(diff: Difficulty): void {
    this.difficulty = diff;
    this.emitSnapshot();
  }

  public cycleCameraPreset(): void {
    const order: CameraPreset[] = ['pov', 'overview', 'side'];
    const next = order[(order.indexOf(this.cameraPreset) + 1) % order.length];
    this.setCameraPreset(next);
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    if (preset === 'pov') {
      this.povLeanOffset = 0;
    }
    this.emitSnapshot();
  }

  public toggleSound(): void {
    this.audio.enabled = !this.audio.enabled;
    if (this.audio.enabled) {
      this.audio.ensureContext();
      this.audio.playPickupSound();
    }
    this.emitSnapshot();
  }

  public completePromotion(piece: 'q' | 'r' | 'b' | 'n'): void {
    if (!this.pendingPromotionMove) return;
    const { from, to } = this.pendingPromotionMove;
    this.pendingPromotionMove = null;
    this.executeBoardMove({ from, to, promotion: piece }, false, false);
  }

  public cancelPromotion(): void {
    if (!this.pendingPromotionMove) return;
    const fromSq = this.pendingPromotionMove.from;
    this.pendingPromotionMove = null;
    const mesh = this.pieceMeshes[fromSq];
    if (mesh) {
      squareToWorld(fromSq, _sqWorld);
      this.animatePieceArc(mesh, mesh.position.clone(), _sqWorld.clone(), 0.16, 0.15);
    }
    this.emitSnapshot();
  }

  // ==========================================================================
  // CHESS BOARD STATE & ANIMATION
  // ==========================================================================

  private clearTimers(): void {
    if (this.aiTimerId !== null) {
      window.clearTimeout(this.aiTimerId);
      this.aiTimerId = null;
    }
    if (this.carryTimerId !== null) {
      window.clearTimeout(this.carryTimerId);
      this.carryTimerId = null;
    }
    if (this.checkSoundTimerId !== null) {
      window.clearTimeout(this.checkSoundTimerId);
      this.checkSoundTimerId = null;
    }
  }

  private clearHighlights(): void {
    this.legalTargets = [];
    Object.values(this.boardEnv.squareHighlights).forEach((hl) => {
      hl.visible = false;
    });
  }

  private highlightValidMoves(fromSq: Square): void {
    this.clearHighlights();
    const moves = this.chess.moves({ square: fromSq, verbose: true });
    this.legalTargets = moves.map((m) => m.to);
    for (const m of moves) {
      const hl = this.boardEnv.squareHighlights[m.to];
      if (!hl) continue;
      const isCapture = Boolean(m.captured) || m.isEnPassant();
      hl.geometry = isCapture
        ? this.boardEnv.hlCaptureRingGeo
        : this.boardEnv.hlDiscGeo;
      hl.visible = true;
      const mat = hl.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isCapture ? 0xff6b4a : 0x38d996);
      mat.opacity = isCapture ? 0.85 : 0.72;
    }
  }

  private animatePieceArc(
    mesh: THREE.Group,
    startPos: THREE.Vector3,
    endPos: THREE.Vector3,
    duration = 0.34,
    arcHeight = 0.65,
    onComplete?: () => void,
  ): void {
    this.activeAnimations.push({
      mesh,
      startPos,
      endPos,
      elapsed: 0,
      duration,
      arcHeight,
      onComplete,
    });
  }

  private getCaptureSlotPosition(color: Color, idx: number): THREE.Vector3 {
    const baseX = color === 'w' ? -5.75 : 5.75;
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const targetX = baseX + (col === 0 ? -0.32 : 0.32);
    const targetZ = -3.2 + row * 0.88;
    return new THREE.Vector3(targetX, 0.17, targetZ);
  }

  private sendPieceToCaptureTray(mesh: THREE.Group, color: Color): void {
    const list = this.capturedMeshes[color];
    const idx = list.length;
    list.push(mesh);
    mesh.userData.square = null;
    const targetPos = this.getCaptureSlotPosition(color, idx);
    this.animatePieceArc(mesh, mesh.position.clone(), targetPos, 0.42, 0.95);
  }

  private rebuildBoardPieces(): void {
    for (const m of Object.values(this.pieceMeshes)) this.scene.remove(m);
    for (const m of this.capturedMeshes.w) this.scene.remove(m);
    for (const m of this.capturedMeshes.b) this.scene.remove(m);

    this.pieceMeshes = {};
    this.pieceRootList = [];
    this.capturedMeshes = { w: [], b: [] };
    this.activeAnimations = [];

    const board = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (!cell) continue;
        const piece = this.pieceFactory.buildPiece(cell.type, cell.color, cell.square);
        squareToWorld(cell.square, piece.position);
        this.scene.add(piece);
        this.pieceMeshes[cell.square] = piece;
        this.pieceRootList.push(piece);
      }
    }

    // Restore captured pieces cleanly into the trays (critical for Undo!)
    const captured = getCapturedFromHistory(this.chess);
    (['w', 'b'] as const).forEach((color) => {
      captured[color].forEach((rec, idx) => {
        const capMesh = this.pieceFactory.buildPiece(rec.type, rec.color, null);
        capMesh.position.copy(this.getCaptureSlotPosition(color, idx));
        this.scene.add(capMesh);
        this.capturedMeshes[color].push(capMesh);
      });
    });

    this.syncLastMoveAndCheckIndicators();
  }

  private syncLastMoveAndCheckIndicators(): void {
    const hist = this.chess.history({ verbose: true });
    if (hist.length > 0) {
      const last = hist[hist.length - 1];
      squareToWorld(last.from, _sqWorld);
      this.boardEnv.lastMoveFromMesh.position.set(_sqWorld.x, BOARD_Y + 0.012, _sqWorld.z);
      squareToWorld(last.to, _sqWorld);
      this.boardEnv.lastMoveToMesh.position.set(_sqWorld.x, BOARD_Y + 0.012, _sqWorld.z);
      this.boardEnv.lastMoveFromMesh.visible = true;
      this.boardEnv.lastMoveToMesh.visible = true;
    } else {
      this.boardEnv.lastMoveFromMesh.visible = false;
      this.boardEnv.lastMoveToMesh.visible = false;
    }

    const checkedSq = findCheckedKingSquare(this.chess);
    if (checkedSq) {
      squareToWorld(checkedSq, _sqWorld);
      this.boardEnv.checkRingMesh.position.set(_sqWorld.x, BOARD_Y + 0.019, _sqWorld.z);
      this.boardEnv.checkRingMesh.visible = true;
    } else {
      this.boardEnv.checkRingMesh.visible = false;
    }
  }

  private executeBoardMove(
    moveInput: string | { from: Square; to: Square; promotion?: PieceSymbol },
    isAiMove: boolean,
    wasDragged = false,
  ): boolean {
    let moveResult: Move;
    try {
      moveResult = this.chess.move(moveInput);
    } catch {
      return false;
    }

    const movingPiece = this.pieceMeshes[moveResult.from];
    delete this.pieceMeshes[moveResult.from];

    // Capture handling (including en passant)
    let capSq: Square | null = null;
    if (moveResult.captured) {
      capSq = moveResult.to;
      if (moveResult.isEnPassant()) {
        const capRank = moveResult.color === 'w' ? '5' : '4';
        capSq = `${moveResult.to[0]}${capRank}` as Square;
      }
    }

    const capturedMesh = capSq ? this.pieceMeshes[capSq] : undefined;
    if (capSq && capturedMesh) {
      delete this.pieceMeshes[capSq];
      this.pieceRootList = this.pieceRootList.filter((p) => p !== capturedMesh);
      if (!isAiMove) {
        this.sendPieceToCaptureTray(capturedMesh, capturedMesh.userData.color as Color);
      }
    }

    // Promotion mesh swap
    let finalPieceMesh = movingPiece;
    if (moveResult.promotion && movingPiece) {
      const oldPos = movingPiece.position.clone();
      this.scene.remove(movingPiece);
      this.pieceRootList = this.pieceRootList.filter((p) => p !== movingPiece);
      finalPieceMesh = this.pieceFactory.buildPiece(
        moveResult.promotion,
        moveResult.color,
        moveResult.to,
      );
      finalPieceMesh.position.copy(oldPos);
      this.scene.add(finalPieceMesh);
      this.pieceRootList.push(finalPieceMesh);
    }

    const destWorld = squareToWorld(moveResult.to, new THREE.Vector3());

    const playEffects = () => {
      this.boardEnv.triggerLandingRipple(destWorld, Boolean(moveResult.captured));
      if (moveResult.isKingsideCastle() || moveResult.isQueensideCastle()) {
        this.audio.playCastleSound();
      } else if (moveResult.captured) {
        this.audio.playCaptureSound(moveResult.piece);
      } else {
        this.audio.playMoveSound(moveResult.piece);
      }

      if (this.chess.isCheck() && !this.chess.isGameOver()) {
        this.checkSoundTimerId = window.setTimeout(() => {
          if (!this.disposed) this.audio.playCheckSound();
        }, 120);
      }
    };

    if (finalPieceMesh) {
      finalPieceMesh.userData.square = moveResult.to;
      this.pieceMeshes[moveResult.to] = finalPieceMesh;

      if (isAiMove) {
        const fromWorld = squareToWorld(moveResult.from, new THREE.Vector3());
        this.opponentAction = {
          active: true,
          elapsed: 0,
          fromWorld,
          toWorld: destWorld,
          pieceType: moveResult.piece,
          releaseTriggered: false,
          clockTapped: false,
        };
        // Delay piece flight slightly so opponent hand reaches & grasps collar first (0.24s reach -> 0.42s carry)
        const carryDelayEpoch = this.gameEpoch;
        this.carryTimerId = window.setTimeout(() => {
          this.carryTimerId = null;
          if (this.disposed || carryDelayEpoch !== this.gameEpoch) return;
          this.animatePieceArc(
            finalPieceMesh!,
            finalPieceMesh!.position.clone(),
            destWorld,
            0.42,
            0.76,
            () => {
              if (capturedMesh) {
                this.sendPieceToCaptureTray(capturedMesh, capturedMesh.userData.color as Color);
              }
              playEffects();
            },
          );
        }, 240);
      } else if (wasDragged) {
        // Already held by player's hand: settle smoothly into square with crisp finger release follow-through
        this.playerHand.triggerReleasePulse();
        this.animatePieceArc(
          finalPieceMesh,
          finalPieceMesh.position.clone(),
          destWorld,
          0.16,
          0.18,
          playEffects,
        );
      } else {
        // Tap-to-move: choreograph player hand reaching, carrying, and setting down the piece
        const fromWorld = squareToWorld(moveResult.from, new THREE.Vector3());
        this.playerAction = {
          active: true,
          elapsed: 0,
          fromWorld,
          toWorld: destWorld,
          pieceType: moveResult.piece,
          releaseTriggered: false,
          clockTapped: false,
        };
        const carryDelayEpoch = this.gameEpoch;
        this.carryTimerId = window.setTimeout(() => {
          this.carryTimerId = null;
          if (this.disposed || carryDelayEpoch !== this.gameEpoch) return;
          this.animatePieceArc(
            finalPieceMesh!,
            finalPieceMesh!.position.clone(),
            destWorld,
            0.28,
            0.54,
            playEffects,
          );
        }, 120);
      }
    }

    // Castling rook slide
    if (moveResult.isKingsideCastle() || moveResult.isQueensideCastle()) {
      const rank = moveResult.color === 'w' ? '1' : '8';
      const rookFrom = (moveResult.isKingsideCastle() ? `h${rank}` : `a${rank}`) as Square;
      const rookTo = (moveResult.isKingsideCastle() ? `f${rank}` : `d${rank}`) as Square;
      const rookMesh = this.pieceMeshes[rookFrom];
      if (rookMesh) {
        delete this.pieceMeshes[rookFrom];
        rookMesh.userData.square = rookTo;
        this.pieceMeshes[rookTo] = rookMesh;
        this.animatePieceArc(
          rookMesh,
          rookMesh.position.clone(),
          squareToWorld(rookTo, new THREE.Vector3()),
          0.34,
          0.45,
        );
      }
    }

    this.syncLastMoveAndCheckIndicators();
    // On AI move, delay clock rocker tilt until NPC left hand taps the brass plunger
    if (!isAiMove) {
      this.boardEnv.setClockTurn(this.chess.turn());
      if (this.chess.isCheck()) {
        this.opponentNpc.triggerReaction('check');
      } else if (moveResult.captured) {
        this.opponentNpc.triggerReaction('capture');
      }
    }
    this.clearHighlights();
    this.selectedSquare = null;
    this.draggingSquare = null;

    const outcome = evaluateOutcome(this.chess);
    if (outcome) {
      this.phase = 'gameover';
      this.isAiThinking = false;
      this.audio.playGameOverSound(outcome.winner === 'w');
    } else if (this.chess.turn() === 'b') {
      this.isAiThinking = true;
      const scheduledEpoch = this.gameEpoch;
      this.aiTimerId = window.setTimeout(() => {
        this.performAiTurn(scheduledEpoch);
      }, wasDragged ? 460 : 580);
    }

    this.emitSnapshot();
    return true;
  }

  private performAiTurn(epoch: number): void {
    if (this.disposed || epoch !== this.gameEpoch) return;
    if (this.chess.isGameOver() || this.chess.turn() !== 'b') {
      this.isAiThinking = false;
      this.emitSnapshot();
      return;
    }

    const chosenMove = selectAiMove(this.chess, this.difficulty);
    this.isAiThinking = false;

    if (!chosenMove) {
      this.emitSnapshot();
      return;
    }

    this.executeBoardMove(
      {
        from: chosenMove.from,
        to: chosenMove.to,
        promotion: chosenMove.promotion,
      },
      true,
    );
  }

  // ==========================================================================
  // POINTER RAYCASTING & INTERACTION
  // ==========================================================================

  private updatePointerRay(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    this.pointerNormX = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNormY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.pointerNDC.set(this.pointerNormX, this.pointerNormY);
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
  }

  private getHoveredSquareAndPiece(ignoreDraggedPiece = false): {
    square: Square | null;
    pieceObj: THREE.Group | null;
  } {
    const hitBoard = this.raycaster.ray.intersectPlane(this.boardPlane, _intersectPt);
    if (hitBoard) {
      this.hoveredBoardPoint.copy(_intersectPt);
    }

    const planeSq = hitBoard ? (worldToSquare(_intersectPt) as Square | null) : null;
    const activeDrag = ignoreDraggedPiece ? this.draggingSquare : null;

    if (activeDrag) {
      // While dragging, prioritize the board square directly underneath the lifted piece
      if (planeSq && this.legalTargets.includes(planeSq)) {
        return { square: planeSq, pieceObj: this.pieceMeshes[planeSq] ?? null };
      }

      // Also allow dropping directly onto an enemy piece's 3D silhouette to capture it,
      // while strictly ignoring the piece currently being dragged
      const candidates = this.pieceRootList.filter((p) => p.userData.square !== activeDrag);
      const pieceHits = this.raycaster.intersectObjects(candidates, true);
      if (pieceHits.length > 0) {
        let obj: THREE.Object3D | null = pieceHits[0].object;
        while (obj && !obj.userData.square) {
          obj = obj.parent;
        }
        if (obj && obj.userData.square) {
          const hitSq = obj.userData.square as Square;
          if (this.legalTargets.includes(hitSq)) {
            return { square: hitSq, pieceObj: obj as THREE.Group };
          }
        }
      }

      return { square: planeSq, pieceObj: planeSq ? this.pieceMeshes[planeSq] ?? null : null };
    }

    const pieceHits = this.raycaster.intersectObjects(this.pieceRootList, true);
    if (pieceHits.length > 0) {
      let obj: THREE.Object3D | null = pieceHits[0].object;
      while (obj && !obj.userData.square) {
        obj = obj.parent;
      }
      if (obj && obj.userData.square) {
        return {
          square: obj.userData.square as Square,
          pieceObj: obj as THREE.Group,
        };
      }
    }

    return { square: planeSq, pieceObj: planeSq ? this.pieceMeshes[planeSq] ?? null : null };
  }

  private updateHandAndHoverVisuals(clientX: number, clientY: number, force = false): void {
    const now = performance.now();
    if (
      !force &&
      !this.draggingSquare &&
      !this.aimingWithSelection &&
      now - this.lastHoverRaycastTime < 16
    ) {
      return;
    }
    this.lastHoverRaycastTime = now;

    this.updatePointerRay(clientX, clientY);
    const { square, pieceObj } = this.getHoveredSquareAndPiece(Boolean(this.draggingSquare));

    const clampedX = THREE.MathUtils.clamp(this.hoveredBoardPoint.x, -4.4, 4.4);
    const clampedZ = THREE.MathUtils.clamp(this.hoveredBoardPoint.z, -4.4, 4.4);

    if (this.phase !== 'playing') {
      this.boardEnv.hoverRing.visible = false;
      this.container.style.cursor = 'default';
      this.playerHand.setTarget(PLAYER_REST_POS.x, PLAYER_REST_POS.y, PLAYER_REST_POS.z, 'rest', 'p');
      return;
    }

    if (this.playerAction.active) {
      this.boardEnv.hoverRing.visible = false;
      this.container.style.cursor = 'default';
      return;
    }

    if (this.draggingSquare && this.pieceMeshes[this.draggingSquare]) {
      const liftedMesh = this.pieceMeshes[this.draggingSquare];
      const liftY = BOARD_Y + 0.56;
      liftedMesh.position.set(clampedX, liftY, clampedZ);

      this.playerHand.setTarget(
        clampedX + 0.16,
        liftY + 0.78,
        clampedZ + 0.56,
        'grab',
        liftedMesh.userData.type as PieceSymbol,
      );

      if (square && square !== this.draggingSquare && this.legalTargets.includes(square)) {
        squareToWorld(square, _sqWorld);
        this.boardEnv.hoverRing.position.set(_sqWorld.x, BOARD_Y + 0.018, _sqWorld.z);
        (this.boardEnv.hoverRing.material as THREE.MeshBasicMaterial).color.setHex(0x38d996);
        this.boardEnv.hoverRing.visible = true;
      } else {
        this.boardEnv.hoverRing.visible = false;
      }
      return;
    }

    if (this.isAiThinking || this.chess.turn() !== 'w') {
      this.boardEnv.hoverRing.visible = false;
      this.container.style.cursor = 'default';
      this.playerHand.setTarget(
        PLAYER_REST_POS.x,
        PLAYER_REST_POS.y + 0.14,
        PLAYER_REST_POS.z - 0.25,
        'ai_wait',
        'p',
      );
      return;
    }

    if (square && this.legalTargets.includes(square) && (this.aimingWithSelection || !pieceObj || pieceObj.userData.color !== 'w')) {
      squareToWorld(square, _sqWorld);
      this.boardEnv.hoverRing.position.set(_sqWorld.x, BOARD_Y + 0.018, _sqWorld.z);
      (this.boardEnv.hoverRing.material as THREE.MeshBasicMaterial).color.setHex(0x38d996);
      this.boardEnv.hoverRing.visible = true;
      this.container.style.cursor = 'pointer';

      this.playerHand.setTarget(_sqWorld.x + 0.16, BOARD_Y + 1.54, _sqWorld.z + 0.56, 'idle', 'p');
    } else if (square && pieceObj && pieceObj.userData.color === 'w') {
      squareToWorld(square, _sqWorld);
      this.boardEnv.hoverRing.position.set(_sqWorld.x, BOARD_Y + 0.018, _sqWorld.z);
      (this.boardEnv.hoverRing.material as THREE.MeshBasicMaterial).color.setHex(0xfbbf24);
      this.boardEnv.hoverRing.visible = true;
      this.container.style.cursor = 'grab';

      this.playerHand.setTarget(
        _sqWorld.x + 0.16,
        BOARD_Y + 1.56,
        _sqWorld.z + 0.58,
        'hover',
        pieceObj.userData.type as PieceSymbol,
      );
    } else {
      this.boardEnv.hoverRing.visible = false;
      this.container.style.cursor = 'default';
      // Keep idle browsing hand within natural comfortable reach unless moving/capturing on far ranks
      const idleX = THREE.MathUtils.clamp(clampedX, -2.8, 3.9);
      const idleZ = THREE.MathUtils.clamp(clampedZ, -1.6, 4.2);
      this.playerHand.setTarget(idleX + 0.2, BOARD_Y + 1.62, idleZ + 0.56, 'idle', 'p');
    }
  }

  private attemptPlayerMove(fromSq: Square, toSq: Square, wasDragged = false): boolean {
    if (fromSq === toSq) return false;
    const legalMoves = this.chess.moves({ square: fromSq, verbose: true });
    const matching = legalMoves.filter((m) => m.to === toSq);
    if (matching.length === 0) return false;

    if (matching[0].promotion) {
      this.pendingPromotionMove = { from: fromSq, to: toSq };
      this.emitSnapshot();
      return true;
    }

    return this.executeBoardMove({ from: fromSq, to: toSq }, false, wasDragged);
  }

  private readonly handlePointerDown = (e: PointerEvent) => {
    this.audio.ensureContext();
    if (
      this.phase !== 'playing' ||
      this.isAiThinking ||
      this.chess.turn() !== 'w' ||
      this.chess.isGameOver() ||
      this.pendingPromotionMove
    ) {
      return;
    }

    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without an active pointerId
    }

    this.updatePointerRay(e.clientX, e.clientY);
    const { square, pieceObj } = this.getHoveredSquareAndPiece(false);

    if (square && pieceObj && pieceObj.userData.color === 'w') {
      this.aimingWithSelection = false;
      this.selectedSquare = square;
      this.draggingSquare = square;
      this.highlightValidMoves(square);
      this.audio.playPickupSound();
      this.container.style.cursor = 'grabbing';
      this.updateHandAndHoverVisuals(e.clientX, e.clientY, true);
      this.emitSnapshot();
    } else if (this.selectedSquare) {
      this.aimingWithSelection = true;
      this.updateHandAndHoverVisuals(e.clientX, e.clientY, true);
    } else {
      this.selectedSquare = null;
      this.draggingSquare = null;
      this.aimingWithSelection = false;
      this.clearHighlights();
      this.emitSnapshot();
    }
  };

  private readonly handlePointerMove = (e: PointerEvent) => {
    this.updateHandAndHoverVisuals(e.clientX, e.clientY);
  };

  private readonly handlePointerUp = (e: PointerEvent) => {
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic events without an active pointerId
    }

    if (this.draggingSquare) {
      this.updatePointerRay(e.clientX, e.clientY);
      const { square } = this.getHoveredSquareAndPiece(true);
      const fromSq = this.draggingSquare;
      const draggedMesh = this.pieceMeshes[fromSq];
      this.draggingSquare = null;
      this.container.style.cursor = 'default';

      if (square && square !== fromSq && this.legalTargets.includes(square)) {
        this.attemptPlayerMove(fromSq, square, true);
      } else if (draggedMesh) {
        squareToWorld(fromSq, _sqWorld);
        this.animatePieceArc(draggedMesh, draggedMesh.position.clone(), _sqWorld.clone(), 0.16, 0.15);
      }

      this.updateHandAndHoverVisuals(e.clientX, e.clientY, true);
      return;
    }

    if (this.aimingWithSelection && this.selectedSquare) {
      this.aimingWithSelection = false;
      this.updatePointerRay(e.clientX, e.clientY);
      const { square } = this.getHoveredSquareAndPiece(false);
      if (square && square !== this.selectedSquare && this.legalTargets.includes(square)) {
        this.attemptPlayerMove(this.selectedSquare, square, false);
      } else {
        this.selectedSquare = null;
        this.clearHighlights();
        this.emitSnapshot();
      }
      this.updateHandAndHoverVisuals(e.clientX, e.clientY, true);
    }
  };

  private readonly handleWindowBlur = () => {
    this.aimingWithSelection = false;
    if (this.draggingSquare) {
      const fromSq = this.draggingSquare;
      const draggedMesh = this.pieceMeshes[fromSq];
      this.draggingSquare = null;
      if (draggedMesh) {
        squareToWorld(fromSq, _sqWorld);
        this.animatePieceArc(draggedMesh, draggedMesh.position.clone(), _sqWorld.clone(), 0.16, 0.15);
      }
      this.container.style.cursor = 'default';
    }
  };

  private readonly handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (width === 0 || height === 0) return;

    const aspect = width / height;
    const { fov, pullback } = computePortraitCameraMetrics(aspect);
    this.camera.fov = fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);

    if (this.phase !== 'title') {
      const basePos =
        this.cameraPreset === 'overview'
          ? OVERVIEW_BASE_POS
          : this.cameraPreset === 'side'
            ? SIDE_BASE_POS
            : POV_BASE_POS;
      this.currentCamPos.copy(basePos).multiplyScalar(pullback);
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(this.currentCamLook);
    }
  };

  private readonly handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLostChange?.(true);
  };

  private readonly handleContextRestored = () => {
    this.onContextLostChange?.(false);
  };

  private readonly handleWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing' || this.cameraPreset !== 'pov') return;
    e.preventDefault();
    this.povLeanOffset = THREE.MathUtils.clamp(
      this.povLeanOffset - e.deltaY * 0.0012,
      -0.4,
      0.55,
    );
  };

  private bindEvents(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handleWindowBlur);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('resize', this.handleResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.handleResize);
      this.resizeObserver.observe(this.container);
    }
  }

  // ==========================================================================
  // RENDER LOOP & SOFTWARE WEBGL PACING
  // ==========================================================================

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 10);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 110);
        }
      };
      this.frameId = window.setTimeout(poll, 10);
    } else {
      this.frameId = window.setTimeout(cb, 110);
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const nowMs = performance.now();
      const rawDt = (nowMs - this.lastFrameTimeMs) / 1000;
      this.lastFrameTimeMs = nowMs;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      const elapsed = (nowMs - this.startTimeMs) / 1000;

      this.stepSimulation(dt, elapsed);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.renderer.render(this.scene, this.camera);
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private stepSimulation(dt: number, elapsed: number): void {
    // Update live match clocks during active play
    if (this.phase === 'playing' && !this.chess.isGameOver()) {
      if (this.chess.turn() === 'w') {
        this.whiteClockSec += dt;
      } else {
        this.blackClockSec += dt;
      }
      const combinedFloor = Math.floor(this.whiteClockSec) + Math.floor(this.blackClockSec);
      if (combinedFloor !== this.lastClockEmitSec) {
        this.lastClockEmitSec = combinedFloor;
        this.emitSnapshot();
      }
    }

    const { pullback } = computePortraitCameraMetrics(this.camera.aspect);

    // Camera preset & atmospheric showcase orbit on title screen
    if (this.phase === 'title') {
      const orbitAngle = Math.sin(elapsed * 0.22) * 0.35;
      _desiredCamPos.set(
        Math.sin(orbitAngle) * 7.8 * pullback,
        (6.1 + Math.sin(elapsed * 0.3) * 0.25) * pullback,
        Math.cos(orbitAngle) * 7.8 * pullback,
      );
      _desiredCamLook.set(-0.6, 0.45, -0.2);
    } else {
      const basePos =
        this.cameraPreset === 'overview'
          ? OVERVIEW_BASE_POS
          : this.cameraPreset === 'side'
            ? SIDE_BASE_POS
            : POV_BASE_POS;
      const baseLook =
        this.cameraPreset === 'overview'
          ? OVERVIEW_LOOK_AT
          : this.cameraPreset === 'side'
            ? SIDE_LOOK_AT
            : POV_LOOK_AT;

      _desiredCamPos.copy(basePos);
      if (pullback !== 1) {
        _desiredCamPos.multiplyScalar(pullback);
      }
      _desiredCamLook.copy(baseLook);

      if (this.cameraPreset === 'pov' && this.phase === 'playing') {
        // Subtle seated breathing cadence
        _desiredCamPos.x += Math.cos(elapsed * 0.65) * 0.014;
        _desiredCamPos.y += Math.sin(elapsed * 1.15) * 0.018;

        // Scroll-wheel lean in/out
        _desiredCamPos.z -= this.povLeanOffset * 1.35;
        _desiredCamPos.y -= this.povLeanOffset * 0.62;
        _desiredCamLook.z -= this.povLeanOffset * 0.35;

        if (!this.draggingSquare && !this.aimingWithSelection) {
          // Natural gaze & subtle forward lean when reaching toward Black's ranks
          const forwardReach = Math.max(0, this.pointerNormY) * 0.35;
          _desiredCamPos.x += this.pointerNormX * 0.48;
          _desiredCamPos.y += this.pointerNormY * 0.2 - forwardReach * 0.25;
          _desiredCamPos.z -= forwardReach * 0.55;
          _desiredCamLook.x += this.pointerNormX * 0.28;
          _desiredCamLook.z -= this.pointerNormY * 0.24;
        }
      }
    }

    this.currentCamPos.x = THREE.MathUtils.damp(this.currentCamPos.x, _desiredCamPos.x, 6, dt);
    this.currentCamPos.y = THREE.MathUtils.damp(this.currentCamPos.y, _desiredCamPos.y, 6, dt);
    this.currentCamPos.z = THREE.MathUtils.damp(this.currentCamPos.z, _desiredCamPos.z, 6, dt);

    this.currentCamLook.x = THREE.MathUtils.damp(this.currentCamLook.x, _desiredCamLook.x, 6, dt);
    this.currentCamLook.y = THREE.MathUtils.damp(this.currentCamLook.y, _desiredCamLook.y, 6, dt);
    this.currentCamLook.z = THREE.MathUtils.damp(this.currentCamLook.z, _desiredCamLook.z, 6, dt);

    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamLook);

    // Piece movement arcs
    for (let i = this.activeAnimations.length - 1; i >= 0; i--) {
      const anim = this.activeAnimations[i];
      anim.elapsed += dt;
      const t = Math.min(anim.elapsed / anim.duration, 1);
      const ease = 1 - Math.pow(1 - t, 3);

      anim.mesh.position.lerpVectors(anim.startPos, anim.endPos, ease);
      anim.mesh.position.y += Math.sin(t * Math.PI) * anim.arcHeight;

      if (t >= 1) {
        anim.mesh.position.copy(anim.endPos);
        this.activeAnimations.splice(i, 1);
        if (anim.onComplete) anim.onComplete();
      }
    }

    // Scripted player hand carry trajectory for tap-to-move
    if (this.playerAction.active) {
      this.playerAction.elapsed += dt;
      const t = this.playerAction.elapsed;
      if (t < 0.12) {
        // Approach source piece collar
        this.playerHand.setTarget(
          this.playerAction.fromWorld.x + 0.16,
          BOARD_Y + 1.24,
          this.playerAction.fromWorld.z + 0.56,
          'hover',
          this.playerAction.pieceType,
        );
      } else if (t < 0.4) {
        // Carry piece smoothly along matching parabolic arc
        const p = Math.min((t - 0.12) / 0.28, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        _capWorld.lerpVectors(this.playerAction.fromWorld, this.playerAction.toWorld, ease);
        const arcY = Math.sin(p * Math.PI) * 0.54;
        this.playerHand.setTarget(
          _capWorld.x + 0.16,
          BOARD_Y + 0.88 + arcY,
          _capWorld.z + 0.56,
          'grab',
          this.playerAction.pieceType,
        );
      } else if (t < 0.56) {
        if (!this.playerAction.releaseTriggered) {
          this.playerAction.releaseTriggered = true;
          this.playerHand.triggerReleasePulse();
        }
        this.playerHand.setTarget(
          this.playerAction.toWorld.x + 0.2,
          BOARD_Y + 1.38,
          this.playerAction.toWorld.z + 0.6,
          'place',
          this.playerAction.pieceType,
        );
      } else {
        this.playerAction.active = false;
      }
    }

    // Scripted Grandmaster NPC 5-phase choreography: reach -> grasp -> carry -> release -> left-hand clock tap
    let npcMovingPiece = false;
    let npcTappingClock = false;

    if (this.opponentAction.active) {
      this.opponentAction.elapsed += dt;
      const t = this.opponentAction.elapsed;

      if (t < 0.24) {
        npcMovingPiece = true;
        _npcLookTarget.copy(this.opponentAction.fromWorld);
        // Reach cleanly over piece collar with pre-shaped tripod fingers
        this.opponentHand.setTarget(
          this.opponentAction.fromWorld.x - 0.16,
          BOARD_Y + 1.18,
          this.opponentAction.fromWorld.z - 0.62,
          t < 0.16 ? 'hover' : 'grab',
          this.opponentAction.pieceType,
        );
        this.opponentLeftHand.setTarget(
          OPPONENT_LEFT_REST_POS.x,
          OPPONENT_LEFT_REST_POS.y,
          OPPONENT_LEFT_REST_POS.z,
          'rest',
          'p',
        );
      } else if (t < 0.66) {
        npcMovingPiece = true;
        const p = Math.min((t - 0.24) / 0.42, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        _capWorld.lerpVectors(this.opponentAction.fromWorld, this.opponentAction.toWorld, ease);
        _npcLookTarget.copy(_capWorld);
        const arcY = Math.sin(p * Math.PI) * 0.76;
        this.opponentHand.setTarget(
          _capWorld.x - 0.16,
          BOARD_Y + 0.9 + arcY,
          _capWorld.z - 0.62,
          'grab',
          this.opponentAction.pieceType,
        );
        // Left hand anticipates moving toward the chess clock near end of carry
        if (p > 0.65) {
          this.opponentLeftHand.setTarget(4.75, 1.02, -5.3, 'hover', 'p');
        }
      } else if (t < 1.06) {
        npcTappingClock = true;
        _npcLookTarget.copy(_clockTapWorld);
        if (!this.opponentAction.releaseTriggered) {
          this.opponentAction.releaseTriggered = true;
          this.opponentHand.triggerReleasePulse();
        }
        // Right hand opens & retracts gracefully to table edge
        if (t < 0.8) {
          this.opponentHand.setTarget(
            this.opponentAction.toWorld.x - 0.22,
            BOARD_Y + 1.24,
            this.opponentAction.toWorld.z - 0.68,
            'place',
            this.opponentAction.pieceType,
          );
        } else {
          this.opponentHand.setTarget(
            OPPONENT_RIGHT_REST_POS.x,
            OPPONENT_RIGHT_REST_POS.y,
            OPPONENT_RIGHT_REST_POS.z,
            'rest',
            'p',
          );
        }

        // Left hand reaches onto brass clock rocker & taps plunger cleanly at t = 0.86s
        if (t < 0.84) {
          this.opponentLeftHand.setTarget(5.2, 1.12, -5.34, 'clock_tap', 'p');
        } else if (t < 0.96) {
          if (!this.opponentAction.clockTapped) {
            this.opponentAction.clockTapped = true;
            this.boardEnv.setClockTurn(this.chess.turn());
            this.audio.playPickupSound();
          }
          this.opponentLeftHand.setTarget(5.2, 0.96, -5.34, 'clock_tap', 'p');
        } else {
          this.opponentLeftHand.setTarget(4.5, 1.05, -5.38, 'idle', 'p');
        }
      } else if (t < 1.32) {
        _npcLookTarget.set(0, BOARD_Y, 1.2);
        this.opponentHand.setTarget(
          OPPONENT_RIGHT_REST_POS.x,
          OPPONENT_RIGHT_REST_POS.y,
          OPPONENT_RIGHT_REST_POS.z,
          'rest',
          'p',
        );
        this.opponentLeftHand.setTarget(
          OPPONENT_LEFT_REST_POS.x,
          OPPONENT_LEFT_REST_POS.y,
          OPPONENT_LEFT_REST_POS.z,
          'rest',
          'p',
        );
      } else {
        this.opponentAction.active = false;
      }
    } else if (this.isAiThinking) {
      _npcLookTarget.set(0, BOARD_Y, 0.2);
      // Poised thinking posture: right hand slightly raised, left fingers gently drumming on tabletop
      this.opponentHand.setTarget(
        OPPONENT_RIGHT_REST_POS.x + 0.25,
        OPPONENT_RIGHT_REST_POS.y + 0.32,
        OPPONENT_RIGHT_REST_POS.z + 0.28,
        'hover',
        'p',
      );
      this.opponentLeftHand.setTarget(
        OPPONENT_LEFT_REST_POS.x,
        OPPONENT_LEFT_REST_POS.y + 0.04,
        OPPONENT_LEFT_REST_POS.z,
        'ai_wait',
        'p',
      );
    } else {
      // Watch the player's active hand / hovered square across the board
      if (this.phase === 'playing') {
        _npcLookTarget.set(
          THREE.MathUtils.clamp(this.hoveredBoardPoint.x, -4, 4),
          BOARD_Y + 0.35,
          THREE.MathUtils.clamp(this.hoveredBoardPoint.z, -3.5, 4),
        );
      } else {
        _npcLookTarget.set(0, BOARD_Y, 0.5);
      }
      this.opponentHand.setTarget(
        OPPONENT_RIGHT_REST_POS.x,
        OPPONENT_RIGHT_REST_POS.y,
        OPPONENT_RIGHT_REST_POS.z,
        'rest',
        'p',
      );
      this.opponentLeftHand.setTarget(
        OPPONENT_LEFT_REST_POS.x,
        OPPONENT_LEFT_REST_POS.y,
        OPPONENT_LEFT_REST_POS.z,
        'rest',
        'p',
      );
    }

    // Update Grandmaster NPC first so both arm shoulder anchors stay locked to the breathing/leaning torso
    this.opponentNpc.update(dt, elapsed, {
      lookTarget: _npcLookTarget,
      isThinking: this.isAiThinking,
      isMovingPiece: npcMovingPiece,
      isTappingClock: npcTappingClock,
      inCheck: this.chess.isCheck() && this.chess.turn() === 'b',
    });
    this.opponentHand.setShoulderAnchor(this.opponentNpc.getRightShoulderWorld(_shoulderScratch));
    this.opponentLeftHand.setShoulderAnchor(this.opponentNpc.getLeftShoulderWorld(_shoulderScratch));

    // Keep player shoulder naturally anchored below-right of the seated POV viewpoint
    if (this.cameraPreset === 'pov') {
      _shoulderScratch.set(
        this.currentCamPos.x + 2.45,
        Math.min(2.4, this.currentCamPos.y - 3.15),
        this.currentCamPos.z + 0.35,
      );
    } else {
      _shoulderScratch.set(2.45, 2.35, 8.7);
    }
    this.playerHand.setShoulderAnchor(_shoulderScratch);

    // Pulse check ring in 3D space
    if (this.boardEnv.checkRingMesh.visible) {
      (this.boardEnv.checkRingMesh.material as THREE.MeshBasicMaterial).opacity =
        0.55 + Math.sin(elapsed * 6.5) * 0.3;
    }

    this.boardEnv.updateLandingRipple(dt);
    this.playerHand.update(dt, elapsed);
    this.opponentHand.update(dt, elapsed);
    this.opponentLeftHand.update(dt, elapsed);
  }

  private emitSnapshot(): void {
    const turn = this.chess.turn();
    const inCheck = this.chess.isCheck();
    const outcome = evaluateOutcome(this.chess);
    const captured = getCapturedFromHistory(this.chess);
    const history = this.chess.history();

    let statusMessage = 'Click or drag a White piece to move.';
    if (outcome) {
      statusMessage = outcome.title;
    } else if (inCheck) {
      statusMessage = turn === 'w' ? 'Check — Protect your King.' : 'Check against Black.';
    } else if (this.isAiThinking) {
      statusMessage = 'Opponent is calculating a response...';
    }

    this.onSnapshot({
      phase: this.phase,
      turn,
      inCheck,
      isAiThinking: this.isAiThinking,
      difficulty: this.difficulty,
      cameraPreset: this.cameraPreset,
      soundEnabled: this.audio.enabled,
      materialBalance: computeMaterialBalance(this.chess),
      movePairs: formatMovePairs(history),
      moveNumber: Math.floor(history.length / 2) + 1,
      canUndo: !this.isAiThinking && history.length > 0,
      statusMessage,
      selectedSquare: this.selectedSquare,
      pendingPromotion: Boolean(this.pendingPromotionMove),
      capturedByWhite: captured.b, // Black pieces captured by White
      capturedByBlack: captured.w, // White pieces captured by Black
      outcome,
      whiteClockSec: this.whiteClockSec,
      blackClockSec: this.blackClockSec,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.clearTimers();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('wheel', this.handleWheel);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handleWindowBlur);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('resize', this.handleResize);

    this.resizeObserver?.disconnect();

    this.playerHand.dispose();
    this.opponentHand.dispose();
    this.opponentLeftHand.dispose();
    this.opponentNpc.dispose();
    this.boardEnv.dispose();
    this.pieceFactory.dispose();
    this.textures.dispose();
    this.envTexture.dispose();
    this.audio.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
