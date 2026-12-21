import type { Difficulty } from '../chess/engine';

interface TitleOverlayProps {
  difficulty: Difficulty;
  onSelectDifficulty: (diff: Difficulty) => void;
  onStart: () => void;
}

const DIFFICULTIES: { value: Difficulty; label: string; depthHint: string }[] = [
  { value: 'easy', label: 'Casual', depthHint: '1-Ply' },
  { value: 'medium', label: 'Club', depthHint: '2-Ply' },
  { value: 'hard', label: 'Master', depthHint: '3-Ply + Q' },
];

export function TitleOverlay({
  difficulty,
  onSelectDifficulty,
  onStart,
}: TitleOverlayProps) {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
      {/* Left negative-space scrim so typography reads crisply over the live 3D board */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-full md:w-[56%] bg-gradient-to-r from-[#0d0907]/94 via-[#0d0907]/72 to-transparent"
      />

      <div className="relative z-10 flex-1 flex items-center px-6 sm:px-12 lg:px-16">
        <div className="max-w-md w-full pointer-events-auto">
          {/* Bespoke inline SVG King Crest */}
          <div className="mb-5 inline-flex items-center gap-3">
            <svg
              width="44"
              height="44"
              viewBox="0 0 48 48"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="1.5"
                y="1.5"
                width="45"
                height="45"
                rx="10"
                fill="#19110d"
                stroke="#cfa849"
                strokeOpacity="0.55"
                strokeWidth="1.5"
              />
              <path
                d="M24 8V14M21 11H27M18.5 19.5C18.5 16.5 21 14.5 24 14.5C27 14.5 29.5 16.5 29.5 19.5C29.5 22.2 27.6 24.4 27 29H21C20.4 24.4 18.5 22.2 18.5 19.5Z"
                stroke="#f2deb0"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M17 33H31L33 37.5H15L17 33Z"
                fill="#cfa849"
                fillOpacity="0.22"
                stroke="#cfa849"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
            <div className="h-px w-10 bg-amber-300/30" />
          </div>

          <h1
            className="font-chess-display text-3xl sm:text-[2.5rem] font-bold tracking-wide text-[#f6ebd9] leading-[1.1]"
            style={{ textWrap: 'balance' }}
          >
            Grandmaster POV
          </h1>

          <p className="mt-3 text-sm sm:text-base text-[#d5c3aa] leading-relaxed max-w-sm">
            Step behind the mahogany board. Lift weighted Staunton pieces by hand and outcalculate an adaptive opponent.
          </p>

          {/* Difficulty Segmented Selector */}
          <div className="mt-7">
            <span className="block text-xs font-medium text-[#b8a388] mb-2">
              Opponent Strength
            </span>
            <div
              role="group"
              aria-label="Opponent Strength"
              className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#160f0b]/95 border border-[#cfa849]/25"
            >
              {DIFFICULTIES.map((opt) => {
                const active = difficulty === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onSelectDifficulty(opt.value)}
                    aria-pressed={active}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-300 ${
                      active
                        ? 'bg-[#cfa849] text-[#170f0a] shadow-sm'
                        : 'text-[#dfd0ba] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Start CTA */}
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="min-h-[46px] px-7 py-3 rounded-xl bg-[#e0b85c] hover:bg-[#ecc66e] active:translate-y-px text-[#160e08] font-semibold text-sm tracking-wide transition-all whitespace-nowrap shrink-0 shadow-[0_10px_28px_rgba(0,0,0,0.5)] focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
            >
              Play Match
            </button>
          </div>
        </div>
      </div>

      {/* Single flat borderless control hint at bottom safe margin */}
      <div className="relative z-10 px-6 sm:px-12 lg:px-16 pb-5">
        <p className="text-xs text-[#b5a086] tracking-wide">
          Click or Drag White Pieces · C Camera · U Undo · M Mute · Enter Start
        </p>
      </div>
    </div>
  );
}
