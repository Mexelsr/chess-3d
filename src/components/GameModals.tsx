import type { MatchOutcome } from '../chess/engine';

interface PromotionModalProps {
  open: boolean;
  onSelect: (piece: 'q' | 'r' | 'b' | 'n') => void;
  onCancel: () => void;
}

export function PromotionModal({ open, onSelect, onCancel }: PromotionModalProps) {
  if (!open) return null;

  const choices: { piece: 'q' | 'r' | 'b' | 'n'; symbol: string; name: string }[] = [
    { piece: 'q', symbol: '♕', name: 'Queen' },
    { piece: 'r', symbol: '♖', name: 'Rook' },
    { piece: 'b', symbol: '♗', name: 'Bishop' },
    { piece: 'n', symbol: '♘', name: 'Knight' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="promo-title"
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="rounded-2xl bg-[#160f0b] border border-[#cfa849]/45 p-6 max-w-sm w-full text-center shadow-[0_20px_50px_rgba(0,0,0,0.75)]">
        <h2 id="promo-title" className="font-chess-display text-xl font-bold text-[#f6e3ba]">
          Pawn Promotion
        </h2>
        <p className="mt-1 text-xs text-[#cbb699]">
          Select the piece to crown your promotion square.
        </p>
        <div className="mt-5 grid grid-cols-4 gap-2.5">
          {choices.map((c) => (
            <button
              key={c.piece}
              type="button"
              onClick={() => onSelect(c.piece)}
              className="min-h-[68px] rounded-xl bg-[#231813] border border-[#cfa849]/25 hover:border-[#e6c16c] hover:bg-[#31221a] py-3 flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <span className="text-2xl text-[#f7ead4] leading-none">{c.symbol}</span>
              <span className="text-xs font-medium text-[#dfd0ba]">{c.name}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="mt-4 text-xs text-[#a9947b] hover:text-[#eedcc0] transition-colors cursor-pointer"
        >
          Cancel Move
        </button>
      </div>
    </div>
  );
}

interface PauseModalProps {
  open: boolean;
  onResume: () => void;
  onRestart: () => void;
  onExitToTitle: () => void;
}

export function PauseModal({
  open,
  onResume,
  onRestart,
  onExitToTitle,
}: PauseModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="rounded-2xl bg-[#160f0b] border border-[#cfa849]/40 p-6 max-w-xs w-full text-center shadow-[0_20px_50px_rgba(0,0,0,0.75)]">
        <h2 id="pause-title" className="font-chess-display text-xl font-bold text-[#f6e3ba]">
          Match Paused
        </h2>
        <p className="mt-1 text-xs text-[#cbb699]">
          The board and clocks are frozen.
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="min-h-[42px] w-full rounded-xl bg-[#e0b85c] hover:bg-[#ecc66e] text-[#170f0a] text-sm font-semibold transition-colors cursor-pointer"
          >
            Resume Match
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="min-h-[42px] w-full rounded-xl bg-[#241913] border border-[#cfa849]/25 hover:border-[#cfa849]/60 text-[#f1e1c6] text-sm font-medium transition-colors cursor-pointer"
          >
            Restart Match
          </button>
          <button
            type="button"
            onClick={onExitToTitle}
            className="min-h-[42px] w-full rounded-xl bg-transparent border border-[#cfa849]/15 hover:border-[#cfa849]/40 text-[#cbb699] text-sm font-medium transition-colors cursor-pointer"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  outcome: MatchOutcome | null;
  moveCount: number;
  materialBalance: number;
  totalClockSec: number;
  canUndo: boolean;
  onPlayAgain: () => void;
  onUndo: () => void;
}

function formatTotalDuration(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function GameOverModal({
  outcome,
  moveCount,
  materialBalance,
  totalClockSec,
  canUndo,
  onPlayAgain,
  onUndo,
}: GameOverModalProps) {
  if (!outcome) return null;

  const icon =
    outcome.winner === 'w' ? '♕' : outcome.winner === 'b' ? '♚' : '⚖';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4"
    >
      <div className="rounded-2xl bg-[#160f0b] border border-[#cfa849]/45 p-6 max-w-sm w-full text-center shadow-[0_24px_60px_rgba(0,0,0,0.8)]">
        <div className="text-4xl text-[#e6c16c] leading-none mb-2" aria-hidden="true">
          {icon}
        </div>
        <h2 id="gameover-title" className="font-chess-display text-xl font-bold text-[#f6e3ba]">
          {outcome.title}
        </h2>
        <p className="mt-1.5 text-xs text-[#cbb699] leading-relaxed">
          {outcome.subtitle}
        </p>

        {/* Mastery / Match Summary Metrics */}
        <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl bg-[#0e0907]/90 border border-[#cfa849]/18 p-3">
          <div>
            <div className="text-[11px] text-[#9f8a71]">Moves</div>
            <div className="font-chess-mono text-sm font-semibold text-[#f3e1c2]">
              {moveCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#9f8a71]">Material</div>
            <div className="font-chess-mono text-sm font-semibold text-[#f3e1c2]">
              {(materialBalance >= 0 ? '+' : '') + materialBalance.toFixed(1)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#9f8a71]">Time</div>
            <div className="font-chess-mono text-sm font-semibold text-[#f3e1c2]">
              {formatTotalDuration(totalClockSec)}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="min-h-[44px] w-full rounded-xl bg-[#e0b85c] hover:bg-[#ecc66e] text-[#170f0a] text-sm font-semibold transition-colors cursor-pointer"
          >
            Play Again
          </button>
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              className="min-h-[40px] w-full rounded-xl bg-[#241913] border border-[#cfa849]/25 hover:border-[#cfa849]/60 text-[#dfd0ba] text-xs font-medium transition-colors cursor-pointer"
            >
              Take Back Last Move
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
