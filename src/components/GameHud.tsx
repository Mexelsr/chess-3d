import { useEffect, useRef, useState } from 'react';
import type { PieceSymbol } from 'chess.js';
import type { CameraPreset, CapturedPieceRecord, Difficulty } from '../chess/engine';
import type { ChessStageSnapshot } from '../scene/ChessStage';

interface GameHudProps {
  snapshot: ChessStageSnapshot;
  hudHidden: boolean;
  onToggleHudHidden: () => void;
  onCycleCamera: () => void;
  onSelectCamera: (preset: CameraPreset) => void;
  onSelectDifficulty: (diff: Difficulty) => void;
  onUndo: () => void;
  onNewGame: () => void;
  onToggleSound: () => void;
  onPause: () => void;
}

const PIECE_UNICODE: Record<'w' | 'b', Record<PieceSymbol, string>> = {
  w: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕', k: '♔' },
  b: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' },
};

function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function renderCapturedIcons(list: CapturedPieceRecord[]) {
  if (list.length === 0) return null;
  return list.slice(-8).map((c, idx) => (
    <span key={`${c.color}-${c.type}-${idx}`} className="leading-none">
      {PIECE_UNICODE[c.color][c.type]}
    </span>
  ));
}

export function GameHud({
  snapshot,
  hudHidden,
  onToggleHudHidden,
  onSelectCamera,
  onSelectDifficulty,
  onUndo,
  onNewGame,
  onToggleSound,
  onPause,
}: GameHudProps) {
  const [notationOpen, setNotationOpen] = useState(false);
  const historyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (notationOpen && historyScrollRef.current) {
      historyScrollRef.current.scrollTop = historyScrollRef.current.scrollHeight;
    }
  }, [snapshot.movePairs.length, notationOpen]);

  const evalText =
    (snapshot.materialBalance >= 0 ? '+' : '') + snapshot.materialBalance.toFixed(1);

  const turnLabel =
    snapshot.turn === 'w' ? 'White to Move' : 'Black Thinking';

  const cameraPresets: { id: CameraPreset; label: string; shortLabel: string }[] = [
    { id: 'pov', label: 'First-Person', shortLabel: 'POV' },
    { id: 'overview', label: 'Overview', shortLabel: 'Top' },
    { id: 'side', label: 'Study Side', shortLabel: 'Side' },
  ];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Top Bar: Minimal Match Readout (Left) & Utility Icon Controls (Right) */}
      <div className="flex items-start justify-between gap-2 px-3 pt-3 sm:px-5 sm:pt-4">
        {/* Top-Left Readout — clean unboxed typography on warm mahogany surface, zero pill enclosures, zero pulsing dots */}
        <div
          className={`pointer-events-auto rounded-xl bg-[#150e0b]/90 border border-[#cfa849]/24 px-2.5 py-1.5 sm:px-4 sm:py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.5)] transition-opacity duration-200 ${
            hudHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="flex items-center gap-x-1.5 sm:gap-x-2.5 text-[11px] sm:text-sm">
            <span className="font-chess-display font-bold tracking-wide text-[#f6e3ba] whitespace-nowrap">
              <span className="sm:hidden">{snapshot.turn === 'w' ? 'White' : 'Black'}</span>
              <span className="hidden sm:inline">{turnLabel}</span>
            </span>
            <span aria-hidden="true" className="text-[#cfa849]/50">
              ·
            </span>
            <span className="font-chess-mono text-[11px] sm:text-xs text-[#e5cfa4] whitespace-nowrap">
              <span className="sm:hidden">#{snapshot.moveNumber}</span>
              <span className="hidden sm:inline">Move {snapshot.moveNumber}</span>
            </span>
            <span aria-hidden="true" className="text-[#cfa849]/50">
              ·
            </span>
            <span
              className={`font-chess-mono text-[11px] sm:text-xs font-semibold whitespace-nowrap ${
                snapshot.materialBalance > 0
                  ? 'text-emerald-300'
                  : snapshot.materialBalance < 0
                    ? 'text-amber-300'
                    : 'text-[#d6c2a5]'
              }`}
              title="Material Balance"
            >
              {evalText}
            </span>
            {snapshot.inCheck && (
              <>
                <span aria-hidden="true" className="text-[#cfa849]/50">
                  ·
                </span>
                <span className="text-[11px] sm:text-xs font-semibold text-red-400 whitespace-nowrap">
                  Check
                </span>
              </>
            )}
          </div>

          <div className="mt-1 hidden sm:flex items-center justify-between gap-4 text-[11px] text-[#cbb699]">
            <span className="max-w-[300px] whitespace-nowrap">{snapshot.statusMessage}</span>
            <span className="font-chess-mono text-[#e8d5b5] whitespace-nowrap">
              W {formatClock(snapshot.whiteClockSec)} / B {formatClock(snapshot.blackClockSec)}
            </span>
          </div>

          {(snapshot.capturedByWhite.length > 0 || snapshot.capturedByBlack.length > 0) && (
            <div className="mt-1 hidden sm:flex items-center gap-3 text-xs text-[#e7d4b3]">
              {snapshot.capturedByWhite.length > 0 && (
                <span className="inline-flex items-center gap-0.5" aria-label="Captured Black pieces">
                  {renderCapturedIcons(snapshot.capturedByWhite)}
                </span>
              )}
              {snapshot.capturedByBlack.length > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[#b89f82]" aria-label="Captured White pieces">
                  {renderCapturedIcons(snapshot.capturedByBlack)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Icons + Collapsible Notation Drawer */}
        <div className="flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label={notationOpen ? 'Hide Match Notation' : 'Show Match Notation'}
              aria-expanded={notationOpen}
              onClick={(e) => {
                e.currentTarget.blur();
                setNotationOpen((v) => !v);
              }}
              className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300 ${
                notationOpen
                  ? 'bg-[#cfa849] text-[#170f0a] border-[#cfa849]'
                  : 'bg-[#150e0b]/90 text-[#eedcc0] border-[#cfa849]/25 hover:border-[#cfa849]/60'
              }`}
            >
              Notation
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label={snapshot.soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSound();
              }}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#150e0b]/90 border border-[#cfa849]/25 hover:border-[#cfa849]/60 text-[#eedcc0] transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
              title="Toggle Sound (M)"
            >
              {snapshot.soundEnabled ? (
                <svg className="w-4 h-4 text-[#e7c473]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                </svg>
              ) : (
                <svg className="w-4 h-4 text-[#9a8772]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                </svg>
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause Game"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#150e0b]/90 border border-[#cfa849]/25 hover:border-[#cfa849]/60 text-[#eedcc0] transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
              title="Pause (Esc / P)"
            >
              <svg className="w-4 h-4 text-[#e7c473]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H8v12h2V6zm6 0h-2v12h2V6z" />
              </svg>
            </button>
          </div>

          {notationOpen && !hudHidden && (
            <div className="pointer-events-auto w-60 rounded-xl bg-[#150e0b]/94 border border-[#cfa849]/26 p-3 shadow-[0_14px_34px_rgba(0,0,0,0.6)]">
              <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-[#cfa849]/15 text-xs">
                <span className="font-semibold text-[#f3dfb6]">Match Notation</span>
                <span className="font-chess-mono text-[#bfa98d]">
                  {snapshot.movePairs.length} {snapshot.movePairs.length === 1 ? 'turn' : 'turns'}
                </span>
              </div>
              <div
                ref={historyScrollRef}
                className="chess-scroll max-h-40 overflow-y-auto font-chess-mono text-xs text-[#ead8be] space-y-1 pr-1"
              >
                {snapshot.movePairs.length === 0 ? (
                  <p className="text-[#a69076] italic">No moves played yet.</p>
                ) : (
                  snapshot.movePairs.map((pair) => (
                    <div
                      key={pair.moveNumber}
                      className="grid grid-cols-[2rem_1fr_1fr] gap-1 px-1.5 py-0.5 rounded hover:bg-white/5"
                    >
                      <span className="text-[#a69076]">{pair.moveNumber}.</span>
                      <span className="text-[#f7ead4] font-medium">{pair.white}</span>
                      <span className="text-[#cbb699]">{pair.black}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Unified Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div
        className={`fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[96vw] transition-transform duration-300 ease-out ${
          hudHidden ? 'translate-y-[calc(100%-30px)]' : 'translate-y-0'
        }`}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label={hudHidden ? 'Show Controls' : 'Hide Controls'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleHudHidden();
          }}
          className="pointer-events-auto px-3.5 py-1 rounded-t-lg bg-[#19110d]/95 border border-b-0 border-[#cfa849]/25 text-[11px] font-medium text-[#d8c3a3] hover:text-[#f8e7c4] transition-colors whitespace-nowrap cursor-pointer"
        >
          {hudHidden ? 'Show Controls (H)' : 'Hide Controls (H)'}
        </button>

        <div className="pointer-events-auto flex flex-nowrap items-center justify-center gap-1 sm:gap-2 rounded-2xl bg-[#150e0b]/94 border border-[#cfa849]/26 px-1.5 py-1.5 sm:px-3.5 sm:py-2 shadow-[0_14px_38px_rgba(0,0,0,0.65)]">
          {/* Camera View Presets */}
          <div
            role="group"
            aria-label="Camera Viewpoint"
            className="flex items-center gap-0.5 sm:gap-1 p-0.5 rounded-xl bg-[#0e0907]/85 border border-[#cfa849]/15"
          >
            {cameraPresets.map((cam) => {
              const active = snapshot.cameraPreset === cam.id;
              return (
                <button
                  key={cam.id}
                  type="button"
                  tabIndex={-1}
                  aria-pressed={active}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectCamera(cam.id);
                  }}
                  className={`min-h-[36px] px-2 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#cfa849] text-[#170f0a] font-semibold'
                      : 'text-[#dfd0ba] hover:text-white hover:bg-white/5'
                  }`}
                >
                  <span className="sm:hidden">{cam.shortLabel}</span>
                  <span className="hidden sm:inline">{cam.label}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden sm:block h-6 w-px bg-[#cfa849]/20" aria-hidden="true" />

          {/* AI Difficulty Select */}
          <select
            aria-label="AI Difficulty"
            value={snapshot.difficulty}
            onChange={(e) => {
              onSelectDifficulty(e.target.value as Difficulty);
              e.currentTarget.blur();
            }}
            className="min-h-[36px] px-1.5 sm:px-2.5 py-1 rounded-xl bg-[#211712] border border-[#cfa849]/25 hover:border-[#cfa849]/55 text-[11px] sm:text-xs font-medium text-[#f1e1c6] outline-none cursor-pointer shrink-0"
          >
            <option value="easy">AI: Casual</option>
            <option value="medium">AI: Club</option>
            <option value="hard">AI: Master</option>
          </select>

          {/* Undo */}
          <button
            type="button"
            tabIndex={-1}
            disabled={!snapshot.canUndo}
            onClick={(e) => {
              e.currentTarget.blur();
              onUndo();
            }}
            className={`min-h-[36px] px-2 sm:px-3 py-1 rounded-xl border text-[11px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              snapshot.canUndo
                ? 'bg-[#211712] border-[#cfa849]/25 hover:border-[#cfa849]/60 text-[#f1e1c6] cursor-pointer'
                : 'bg-[#1a120e] border-[#cfa849]/10 text-[#6e5f4f] cursor-not-allowed'
            }`}
            title="Undo Last Turn (U)"
          >
            Undo
          </button>

          {/* New Match */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onNewGame();
            }}
            className="min-h-[36px] px-2 sm:px-3 py-1 rounded-xl bg-[#2c1f16] border border-[#cfa849]/35 hover:bg-[#3a291d] hover:border-[#cfa849]/70 text-[11px] sm:text-xs font-semibold text-[#f8e6c1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Start New Match (R)"
          >
            <span className="sm:hidden">New</span>
            <span className="hidden sm:inline">New Match</span>
          </button>
        </div>
      </div>
    </div>
  );
}
