import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export type Difficulty = 'easy' | 'medium' | 'hard';
export type CameraPreset = 'pov' | 'overview' | 'side';
export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export interface BoardCoords {
  fileIndex: number;
  rankIndex: number; // 0 for rank 1, 7 for rank 8
}

export interface MovePair {
  moveNumber: number;
  white: string;
  black: string;
}

export interface MatchOutcome {
  title: string;
  subtitle: string;
  winner: 'w' | 'b' | 'draw';
  reason: 'checkmate' | 'stalemate' | 'repetition' | 'insufficient' | 'fifty-move' | 'resign';
}

export interface CapturedPieceRecord {
  type: PieceSymbol;
  color: Color;
}

export function squareToCoords(square: string): BoardCoords {
  const fileIndex = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankIndex = Number.parseInt(square[1], 10) - 1;
  return { fileIndex, rankIndex };
}

export function coordsToSquare(fileIndex: number, rankIndex: number): Square | null {
  if (fileIndex < 0 || fileIndex > 7 || rankIndex < 0 || rankIndex > 7) {
    return null;
  }
  return `${FILES[fileIndex]}${rankIndex + 1}` as Square;
}

const MATERIAL_PAWN_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3.2,
  b: 3.3,
  r: 5,
  q: 9,
  k: 0,
};

export function computeMaterialBalance(chess: Chess): number {
  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (!cell) continue;
      score += (cell.color === 'w' ? 1 : -1) * MATERIAL_PAWN_VALUES[cell.type];
    }
  }
  return Math.round(score * 10) / 10;
}

/**
 * Reconstructs captured pieces in chronological capture order from move history.
 * Ensures Undo and board rebuilds always restore exact capture tray state.
 */
export function getCapturedFromHistory(chess: Chess): {
  w: CapturedPieceRecord[];
  b: CapturedPieceRecord[];
} {
  const captured: { w: CapturedPieceRecord[]; b: CapturedPieceRecord[] } = { w: [], b: [] };
  const moves = chess.history({ verbose: true });
  for (const m of moves) {
    if (m.captured) {
      const victimColor: Color = m.color === 'w' ? 'b' : 'w';
      captured[victimColor].push({ type: m.captured, color: victimColor });
    }
  }
  return captured;
}

export function formatMovePairs(history: string[]): MovePair[] {
  const pairs: MovePair[] = [];
  for (let i = 0; i < history.length; i += 2) {
    pairs.push({
      moveNumber: i / 2 + 1,
      white: history[i] ?? '',
      black: history[i + 1] ?? '',
    });
  }
  return pairs;
}

export function findCheckedKingSquare(chess: Chess): Square | null {
  if (!chess.isCheck()) return null;
  const turn = chess.turn();
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (cell && cell.type === 'k' && cell.color === turn) {
        return cell.square;
      }
    }
  }
  return null;
}

export function evaluateOutcome(chess: Chess): MatchOutcome | null {
  if (!chess.isGameOver()) return null;

  const turn = chess.turn();
  if (chess.isCheckmate()) {
    const playerWon = turn === 'b';
    return {
      title: playerWon ? 'Checkmate — Victory' : 'Checkmate — Defeat',
      subtitle: playerWon
        ? 'Precision calculation. You checkmated the Black King.'
        : 'The Black King prevails. Analyze the line and try again.',
      winner: playerWon ? 'w' : 'b',
      reason: 'checkmate',
    };
  }
  if (chess.isStalemate()) {
    return {
      title: 'Stalemate — Draw',
      subtitle: 'No legal moves remain and neither King is in check.',
      winner: 'draw',
      reason: 'stalemate',
    };
  }
  if (chess.isThreefoldRepetition()) {
    return {
      title: 'Draw by Repetition',
      subtitle: 'The exact board position has repeated three times.',
      winner: 'draw',
      reason: 'repetition',
    };
  }
  if (chess.isInsufficientMaterial()) {
    return {
      title: 'Draw — Insufficient Material',
      subtitle: 'Neither side retains enough material to force checkmate.',
      winner: 'draw',
      reason: 'insufficient',
    };
  }
  return {
    title: 'Draw — 50-Move Rule',
    subtitle: 'Fifty consecutive moves passed without capture or pawn push.',
    winner: 'draw',
    reason: 'fifty-move',
  };
}

// ============================================================================
// TACTICAL AI ENGINE (Alpha-Beta + MVV-LVA Move Ordering + Full Piece-Square Tables)
// ============================================================================

const PIECE_CENTIPAWNS: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 335,
  r: 500,
  q: 900,
  k: 20000,
};

// Tables oriented from White's perspective (row 0 = rank 8, row 7 = rank 1)
const PST_PAWN = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 32, 32, 20, 10, 10],
  [5, 5, 12, 28, 28, 12, 5, 5],
  [0, 0, 6, 24, 24, 6, 0, 0],
  [5, -5, -8, 2, 2, -8, -5, 5],
  [5, 10, 10, -22, -22, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const PST_KNIGHT = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 12, 16, 16, 12, 0, -30],
  [-30, 6, 16, 22, 22, 16, 6, -30],
  [-30, 2, 16, 22, 22, 16, 2, -30],
  [-30, 6, 12, 16, 16, 12, 6, -30],
  [-40, -20, 0, 6, 6, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const PST_BISHOP = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 8, 12, 12, 8, 0, -10],
  [-10, 6, 6, 12, 12, 6, 6, -10],
  [-10, 0, 12, 12, 12, 12, 0, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 6, 0, 0, 0, 0, 6, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const PST_ROOK = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [6, 12, 12, 12, 12, 12, 12, 6],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [0, 0, 4, 8, 8, 4, 0, 0],
];

const PST_QUEEN = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 6, 6, 6, 6, 0, -10],
  [-5, 0, 6, 6, 6, 6, 0, -5],
  [0, 0, 6, 6, 6, 6, 0, -5],
  [-10, 5, 6, 6, 6, 6, 0, -10],
  [-10, 0, 5, 0, 0, 0, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

const PST_KING_MID = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 30, 10, 0, 0, 10, 30, 20],
];

const PST_KING_END = [
  [-50, -40, -30, -20, -20, -30, -40, -50],
  [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30],
  [-50, -30, -30, -30, -30, -30, -30, -50],
];

/**
 * Static board evaluation from Black's perspective (positive = good for Black).
 */
export function evaluateBoardForBlack(chess: Chess): number {
  const board = chess.board();
  let total = 0;
  let whiteMinorMajor = 0;
  let blackMinorMajor = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece) continue;
      if (piece.type !== 'p' && piece.type !== 'k') {
        const w = PIECE_CENTIPAWNS[piece.type];
        if (piece.color === 'w') whiteMinorMajor += w;
        else blackMinorMajor += w;
      }
      if (piece.type === 'b') {
        if (piece.color === 'w') whiteBishops++;
        else blackBishops++;
      }
    }
  }

  const isEndgame = whiteMinorMajor <= 1300 && blackMinorMajor <= 1300;

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece) continue;

      let val = PIECE_CENTIPAWNS[piece.type];
      const pstRow = piece.color === 'w' ? r : 7 - r;

      switch (piece.type) {
        case 'p':
          val += PST_PAWN[pstRow][f];
          break;
        case 'n':
          val += PST_KNIGHT[pstRow][f];
          break;
        case 'b':
          val += PST_BISHOP[pstRow][f];
          break;
        case 'r':
          val += PST_ROOK[pstRow][f];
          break;
        case 'q':
          val += PST_QUEEN[pstRow][f];
          break;
        case 'k':
          val += (isEndgame ? PST_KING_END : PST_KING_MID)[pstRow][f];
          break;
      }

      total += piece.color === 'b' ? val : -val;
    }
  }

  if (blackBishops >= 2) total += 30;
  if (whiteBishops >= 2) total -= 30;

  return total;
}

function scoreMoveOrdering(move: Move): number {
  let score = 0;
  if (move.captured) {
    // MVV-LVA: prioritize high-value captures with low-value pieces
    score += 10 * PIECE_CENTIPAWNS[move.captured] - PIECE_CENTIPAWNS[move.piece];
  }
  if (move.promotion) {
    score += PIECE_CENTIPAWNS[move.promotion];
  }
  if (move.san.includes('+')) {
    score += 45;
  }
  return score;
}

function quiescenceSearch(
  chess: Chess,
  alpha: number,
  beta: number,
  isMaximizing: boolean,
  qDepth: number,
): number {
  const standPat = evaluateBoardForBlack(chess);
  if (qDepth <= 0 || chess.isGameOver()) {
    return standPat;
  }

  if (isMaximizing) {
    if (standPat >= beta) return beta;
    let bestAlpha = Math.max(alpha, standPat);
    const captures = chess
      .moves({ verbose: true })
      .filter((m) => m.captured || m.promotion)
      .sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

    for (const m of captures) {
      chess.move(m);
      const score = quiescenceSearch(chess, bestAlpha, beta, false, qDepth - 1);
      chess.undo();
      if (score >= beta) return beta;
      if (score > bestAlpha) bestAlpha = score;
    }
    return bestAlpha;
  } else {
    if (standPat <= alpha) return alpha;
    let bestBeta = Math.min(beta, standPat);
    const captures = chess
      .moves({ verbose: true })
      .filter((m) => m.captured || m.promotion)
      .sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

    for (const m of captures) {
      chess.move(m);
      const score = quiescenceSearch(chess, alpha, bestBeta, true, qDepth - 1);
      chess.undo();
      if (score <= alpha) return alpha;
      if (score < bestBeta) bestBeta = score;
    }
    return bestBeta;
  }
}

function minimax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  isMaximizing: boolean,
  useQuiescence: boolean,
): number {
  if (chess.isGameOver()) {
    if (chess.isCheckmate()) {
      return isMaximizing ? -99999 - depth : 99999 + depth;
    }
    return 0;
  }

  if (depth === 0) {
    return useQuiescence
      ? quiescenceSearch(chess, alpha, beta, isMaximizing, 2)
      : evaluateBoardForBlack(chess);
  }

  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => scoreMoveOrdering(b) - scoreMoveOrdering(a));

  if (isMaximizing) {
    let best = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const score = minimax(chess, depth - 1, alpha, beta, false, useQuiescence);
      chess.undo();
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      chess.move(m);
      const score = minimax(chess, depth - 1, alpha, beta, true, useQuiescence);
      chess.undo();
      if (score < best) best = score;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

/**
 * Selects a legal move for the current side to move (Black AI by default).
 * Uses a cloned Chess instance so the caller's live instance is never mutated during search.
 */
export function selectAiMove(
  sourceChess: Chess,
  difficulty: Difficulty,
  rng: () => number = Math.random,
): Move | null {
  const chess = new Chess(sourceChess.fen());
  if (chess.isGameOver()) return null;

  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    const weighted: Move[] = [];
    for (const m of moves) {
      weighted.push(m);
      if (m.captured || m.san.includes('+')) {
        weighted.push(m, m);
      }
    }
    return weighted[Math.floor(rng() * weighted.length)] ?? moves[0];
  }

  const isMaximizing = chess.turn() === 'b';
  const depth = difficulty === 'hard' ? 3 : 2;
  const useQuiescence = difficulty === 'hard';

  // Deterministic/shuffled tie-breaking + capture-first ordering for tight alpha-beta cutoffs
  const ordered = [...moves].sort((a, b) => {
    const diff = scoreMoveOrdering(b) - scoreMoveOrdering(a);
    return diff !== 0 ? diff : rng() - 0.5;
  });

  let bestMove = ordered[0];
  let bestScore = isMaximizing ? -Infinity : Infinity;
  let alpha = -Infinity;
  let beta = Infinity;

  for (const m of ordered) {
    chess.move(m);
    const score = minimax(chess, depth - 1, alpha, beta, !isMaximizing, useQuiescence);
    chess.undo();

    if (isMaximizing) {
      if (score > bestScore) {
        bestScore = score;
        bestMove = m;
      }
      if (bestScore > alpha) alpha = bestScore;
    } else {
      if (score < bestScore) {
        bestScore = score;
        bestMove = m;
      }
      if (bestScore < beta) beta = bestScore;
    }
  }

  return bestMove;
}
