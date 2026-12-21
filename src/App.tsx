import { useEffect, useRef, useState } from 'react';
import { ChessStage, type ChessStageSnapshot } from './scene/ChessStage';
import { TitleOverlay } from './components/TitleOverlay';
import { GameHud } from './components/GameHud';
import { GameOverModal, PauseModal, PromotionModal } from './components/GameModals';
import type { CameraPreset, Difficulty } from './chess/engine';

const INITIAL_SNAPSHOT: ChessStageSnapshot = {
  phase: 'title',
  turn: 'w',
  inCheck: false,
  isAiThinking: false,
  difficulty: 'medium',
  cameraPreset: 'pov',
  soundEnabled: true,
  materialBalance: 0,
  movePairs: [],
  moveNumber: 1,
  canUndo: false,
  statusMessage: 'Hover & click or drag a White piece to move.',
  selectedSquare: null,
  pendingPromotion: false,
  capturedByWhite: [],
  capturedByBlack: [],
  outcome: null,
  whiteClockSec: 0,
  blackClockSec: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<ChessStage | null>(null);

  const [snapshot, setSnapshot] = useState<ChessStageSnapshot>(() => {
    const autostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';
    return {
      ...INITIAL_SNAPSHOT,
      phase: autostart ? 'playing' : 'title',
    };
  });
  const [hudHidden, setHudHidden] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Keep body[data-state] synced with active game phase
  useEffect(() => {
    document.body.dataset.state = snapshot.phase;
  }, [snapshot.phase]);

  // Mount WebGLRenderer & Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const autostart =
      new URLSearchParams(window.location.search).get('autostart') === '1';

    const stage = new ChessStage(
      container,
      (nextSnap) => setSnapshot(nextSnap),
      autostart ? 'playing' : 'title',
      (lost) => setContextLost(lost),
    );
    stageRef.current = stage;

    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  // Global keyboard shortcuts (Title Enter/Space start, Esc/P pause, C camera, U undo, M mute, H HUD, R restart)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'SELECT' || target.tagName === 'INPUT')) {
        return;
      }

      const stage = stageRef.current;
      if (!stage) return;

      if (snapshot.phase === 'title') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          stage.startMatch();
        }
        return;
      }

      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (snapshot.phase === 'playing') {
          e.preventDefault();
          stage.setPaused(true);
        } else if (snapshot.phase === 'paused') {
          e.preventDefault();
          stage.setPaused(false);
        }
        return;
      }

      if (snapshot.phase !== 'playing') return;

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        stage.cycleCameraPreset();
      } else if (e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        stage.undoMove();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        stage.toggleSound();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setHudHidden((v) => !v);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        stage.resetMatch('playing');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot.phase]);

  const handleStart = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setHudHidden(false);
    stageRef.current?.startMatch();
  };

  const handleDifficulty = (diff: Difficulty) => {
    stageRef.current?.setDifficulty(diff);
  };

  const handleSelectCamera = (preset: CameraPreset) => {
    stageRef.current?.setCameraPreset(preset);
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0d0907]">
      {/* Isolated 3D WebGL Canvas Mount */}
      <div
        ref={mountRef}
        data-testid="chess-canvas-container"
        className="fixed inset-0 w-full h-full z-0"
      />

      {contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d0907]/95 p-6 text-center">
          <div className="max-w-sm rounded-2xl bg-[#160f0b] border border-[#cfa849]/35 p-6">
            <h2 className="font-chess-display text-lg font-bold text-[#f6e3ba]">
              Graphics Context Restoring
            </h2>
            <p className="mt-2 text-xs text-[#cbb699]">
              The 3D viewport was interrupted by the browser and is reinitializing.
            </p>
          </div>
        </div>
      )}

      {snapshot.phase === 'title' && (
        <TitleOverlay
          difficulty={snapshot.difficulty}
          onSelectDifficulty={handleDifficulty}
          onStart={handleStart}
        />
      )}

      {(snapshot.phase === 'playing' || snapshot.phase === 'paused') && (
        <GameHud
          snapshot={snapshot}
          hudHidden={hudHidden}
          onToggleHudHidden={() => setHudHidden((v) => !v)}
          onCycleCamera={() => stageRef.current?.cycleCameraPreset()}
          onSelectCamera={handleSelectCamera}
          onSelectDifficulty={handleDifficulty}
          onUndo={() => stageRef.current?.undoMove()}
          onNewGame={() => stageRef.current?.resetMatch('playing')}
          onToggleSound={() => stageRef.current?.toggleSound()}
          onPause={() => stageRef.current?.setPaused(true)}
        />
      )}

      <PauseModal
        open={snapshot.phase === 'paused'}
        onResume={() => stageRef.current?.setPaused(false)}
        onRestart={() => stageRef.current?.resetMatch('playing')}
        onExitToTitle={() => stageRef.current?.returnToTitle()}
      />

      <PromotionModal
        open={snapshot.pendingPromotion}
        onSelect={(piece) => stageRef.current?.completePromotion(piece)}
        onCancel={() => stageRef.current?.cancelPromotion()}
      />

      <GameOverModal
        outcome={snapshot.phase === 'gameover' ? snapshot.outcome : null}
        moveCount={snapshot.moveNumber}
        materialBalance={snapshot.materialBalance}
        totalClockSec={snapshot.whiteClockSec + snapshot.blackClockSec}
        canUndo={snapshot.canUndo}
        onPlayAgain={() => stageRef.current?.resetMatch('playing')}
        onUndo={() => stageRef.current?.undoMove()}
      />
    </main>
  );
}
