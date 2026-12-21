import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  computeMaterialBalance,
  coordsToSquare,
  evaluateOutcome,
  formatMovePairs,
  getCapturedFromHistory,
  selectAiMove,
  squareToCoords,
} from './engine';

test('squareToCoords and coordsToSquare round-trip corners and center squares', () => {
  assert.deepEqual(squareToCoords('a1'), { fileIndex: 0, rankIndex: 0 });
  assert.deepEqual(squareToCoords('h8'), { fileIndex: 7, rankIndex: 7 });
  assert.deepEqual(squareToCoords('e4'), { fileIndex: 4, rankIndex: 3 });

  assert.equal(coordsToSquare(0, 0), 'a1');
  assert.equal(coordsToSquare(7, 7), 'h8');
  assert.equal(coordsToSquare(4, 3), 'e4');
  assert.equal(coordsToSquare(-1, 3), null);
  assert.equal(coordsToSquare(8, 0), null);
  assert.equal(coordsToSquare(2, 8), null);
});

test('getCapturedFromHistory accurately tracks captures and reflects undo', () => {
  const chess = new Chess();
  chess.move('e4');
  chess.move('d5');
  chess.move('exd5'); // White captures black pawn
  chess.move('Qxd5'); // Black captures white pawn

  const afterCaptures = getCapturedFromHistory(chess);
  assert.equal(afterCaptures.b.length, 1);
  assert.equal(afterCaptures.b[0].type, 'p');
  assert.equal(afterCaptures.w.length, 1);
  assert.equal(afterCaptures.w[0].type, 'p');
  assert.equal(computeMaterialBalance(chess), 0);

  chess.undo();
  const afterUndo = getCapturedFromHistory(chess);
  assert.equal(afterUndo.b.length, 1);
  assert.equal(afterUndo.w.length, 0);
  assert.equal(computeMaterialBalance(chess), 1);
});

test('formatMovePairs groups alternating half-moves into numbered pairs', () => {
  const pairs = formatMovePairs(['e4', 'e5', 'Nf3']);
  assert.deepEqual(pairs, [
    { moveNumber: 1, white: 'e4', black: 'e5' },
    { moveNumber: 2, white: 'Nf3', black: '' },
  ]);
});

test('selectAiMove finds immediate mate-in-1 and captures free queen', () => {
  // Position where Black has Qxf2# (Scholar's mate mirrored for Black)
  const matePos = new Chess('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3');
  // Actually let's test an unmistakable back-rank mate-in-1 for Black: White king trapped on g1
  const backRank = new Chess('6k1/5ppp/8/8/8/8/5PPP/3r2K1 w - - 0 1');
  // Flip to Black to move with rook on d8 -> Rd1#
  const blackMate = new Chess('3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1');
  const mateMove = selectAiMove(blackMate, 'medium', () => 0.5);
  assert.ok(mateMove, 'AI must return a legal move');
  assert.equal(mateMove.san, 'Rd1#');

  // Position where White's queen is completely undefended on d4 for Black's knight on c6
  const freeQueen = new Chess('r1bqkbnr/pppppppp/2n5/8/3Q4/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1');
  const captureMove = selectAiMove(freeQueen, 'hard', () => 0.5);
  assert.ok(captureMove);
  assert.equal(captureMove.to, 'd4');
  assert.equal(captureMove.captured, 'q');
  assert.ok(matePos);
});

test('evaluateOutcome detects checkmate and stalemate accurately', () => {
  const mate = new Chess('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
  const outcome = evaluateOutcome(mate);
  assert.ok(outcome);
  assert.equal(outcome.reason, 'checkmate');
  assert.equal(outcome.winner, 'b');

  const stalemate = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  const drawOutcome = evaluateOutcome(stalemate);
  assert.ok(drawOutcome);
  assert.equal(drawOutcome.reason, 'stalemate');
  assert.equal(drawOutcome.winner, 'draw');
});
