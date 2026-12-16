// Original opening plans. Each plan lists the cuts the player can fill to
// complete its objective. Date and pack variants move those cuts around the
// bench and rotate rows into columns without changing the underlying puzzle.
import { N, SHAPES, createState, applyPlace, detectFullLines, mulberry } from './rules.js';

const plans = [
  { cuts: [[0, 0, 3], [3, 4, 2], [6, 2, 4]], score: 330 },
  { cuts: [[1, 1, 1], [2, 4, 4], [7, 1, 2]], score: 330 },
  { cuts: [[2, 2, 5], [4, 0, 3], [6, 1, 1]], score: 330 },
  { cuts: [[0, 3, 2], [1, 0, 3], [4, 1, 5]], score: 330 },
  { cuts: [[1, 6, 2], [3, 3, 3], [8, 1, 4]], score: 350, vertical: true },
  { cuts: [[0, 0, 1], [4, 1, 5], [7, 4, 3]], score: 350, vertical: true },
  { cuts: [[1, 0, 4], [6, 3, 2], [7, 4, 3]], score: 350, vertical: true },
  { boxes: [[0, 'O2', 0, 0], [4, 'I3v', 0, 1], [8, 'I2h', 2, 0]], score: 350 },
  { boxes: [[1, 'L3', 0, 0], [5, 'I1', 1, 2], [6, 'I3h', 2, 0]], score: 350 },
  { boxes: [[2, 'I2v', 0, 0], [3, 'O2', 1, 1], [7, 'T4', 0, 0]], score: 350 },
  { cross: [2, 7], spare: ['O2', 'I3v'], score: 210 },
  { cross: [5, 1], spare: ['L3', 'I4h'], score: 210 },
];

export const WEEKLY_BENCH_COUNT = 108;
const DAY_MS = 86_400_000;
const START = 1_796_083_200_000; // 2026-12-01 UTC
export const FIRST_DAILY_MONTH = '2026-12';
const mod = (n, base) => ((n % base) + base) % base;
const dayNumber = (date) => Math.floor(date.getTime() / DAY_MS);
export const dateKey = (date) => date.toISOString().slice(0, 10);
const weekIndex = (time) => Math.floor((Math.floor(time / DAY_MS) + 3) / 7);

export function weekKey(date = new Date()) {
  return dateKey(new Date((dayNumber(date) - mod(date.getUTCDay() - 1, 7)) * DAY_MS));
}

// Gregorian UTC week boundary, calculated from the host clock in the score script.
function weekKeyFromTime(time) {
  const day = Math.floor(time / DAY_MS);
  const shifted = day - mod(day + 3, 7) + 719468;
  const era = Math.floor(shifted / 146097);
  const inEra = shifted - era * 146097;
  const yearOfEra = Math.floor((inEra - Math.floor(inEra / 1460) + Math.floor(inEra / 36524) - Math.floor(inEra / 146096)) / 365);
  const inYear = inEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthOfYear = Math.floor((5 * inYear + 2) / 153);
  const month = monthOfYear + (monthOfYear < 10 ? 3 : -9);
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  const date = inYear - Math.floor((153 * monthOfYear + 2) / 5) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
}

function seedFrom(key) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

function build(planIndex, variant, key, theme, clearGoal, playThrough = false) {
  const plan = plans[planIndex];
  const board = Array(N * N).fill(0);
  const tray = [];
  const solution = [];
  const place = (shape, row, col) => {
    solution.push({ type: 'place', pieceIndex: tray.length, row, col });
    tray.push(shape);
    for (const [dr, dc] of SHAPES[shape]) board[(row + dr) * N + col + dc] = 0;
  };
  if (plan.cuts) {
    for (const [r, c, length] of plan.cuts) {
      const row = mod(r + variant, N);
      const gap = mod(c + Math.floor(variant / N), N - length + 1);
      const vertical = plan.vertical === true;
      for (let i = 0; i < N; i++) board[vertical ? i * N + row : row * N + i] = 1;
      const shape = length === 1 ? 'I1' : `I${length}${vertical ? 'v' : 'h'}`;
      place(shape, vertical ? gap : row, vertical ? row : gap);
    }
  } else if (plan.boxes) {
    for (const [region, shape, dr, dc] of plan.boxes) {
      const band = mod(Math.floor(region / 3) + variant, 3);
      const stack = mod(region + Math.floor(variant / 3), 3);
      const row = 3 * band, col = 3 * stack;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) board[(row + r) * N + col + c] = 1;
      const cells = SHAPES[shape];
      const rows = 3 - Math.max(...cells.map(([r]) => r));
      const cols = 3 - Math.max(...cells.map(([, c]) => c));
      place(shape, row + mod(dr + Math.floor(variant / 9), rows), col + mod(dc + Math.floor(variant / 27), cols));
    }
  } else {
    const row = mod(plan.cross[0] + variant, N);
    const col = mod(plan.cross[1] + Math.floor(variant / N), N);
    for (let i = 0; i < N; i++) { board[row * N + i] = 1; board[i * N + col] = 1; }
    // One contrasting off-line piece makes the two cross plans distinct even
    // when their main axes land at the same grid coordinates.
    if (planIndex === 11) board[mod(row + 2, N) * N + mod(col + 2, N)] = 1;
    place('I1', row, col);
    tray.push(...plan.spare);
    solution.push({ type: 'place', pieceIndex: 1, row: 0, col: 0 }, { type: 'place', pieceIndex: 2, row: 4, col: 4 });
  }
  // Keep the board the same while changing tray order for different issues.
  const shift = mod(Math.floor(variant / 81), tray.length);
  const offer = tray.slice(shift).concat(tray.slice(0, shift));
  for (const move of solution) move.pieceIndex = mod(move.pieceIndex - shift, offer.length);
  const themeIds = ['workshop', 'ember', 'forest', 'ocean', 'plum'];
  return {
    key, theme: theme ?? themeIds[mod(variant + planIndex, themeIds.length)], seed: seedFrom(key),
    opening: { board, trays: [offer] }, solution,
    moveLimit: 3, goalScore: plan.score, clearGoal, playThrough,
  };
}

const publishedDailies = [];
const publishedOpenings = new Set();

export function dailyBench(date = new Date()) {
  const day = dayNumber(date) - Math.floor(START / DAY_MS);
  if (day < 0) return build(mod(day, plans.length), Math.floor(day / plans.length), dateKey(date));
  while (publishedDailies.length <= day) {
    const index = publishedDailies.length;
    const key = dateKey(new Date(START + index * DAY_MS));
    const bench = build(index % plans.length, Math.floor(index / plans.length), key);
    const board = bench.opening.board;
    if (publishedOpenings.has(board.join(''))) {
      // Reserve the authored cuts and add a single off-cut block where it
      // changes the opening without spoiling the intended clear sequence.
      const reserved = new Set(bench.solution.flatMap(({ pieceIndex, row, col }) =>
        SHAPES[bench.opening.trays[0][pieceIndex]].map(([dr, dc]) => (row + dr) * N + col + dc)));
      const candidates = board.map((cell, i) => !cell && !reserved.has(i) ? i : -1).filter((i) => i >= 0);
      const rng = mulberry(bench.seed);
      let distinct = false;
      for (let n = Math.floor(rng() * candidates.length), i = 0; i < candidates.length; i++) {
        const cell = candidates[(n + i) % candidates.length];
        board[cell] = 1;
        if (!publishedOpenings.has(board.join('')) && validateBench(bench)) { distinct = true; break; }
        board[cell] = 0;
      }
      if (!distinct) {
        for (const a of candidates) {
          board[a] = 1;
          for (const b of candidates) {
            if (b <= a) continue;
            board[b] = 1;
            if (!publishedOpenings.has(board.join('')) && validateBench(bench)) { distinct = true; break; }
            board[b] = 0;
          }
          if (distinct) break;
          board[a] = 0;
        }
      }
    }
    publishedOpenings.add(board.join(''));
    publishedDailies.push(bench);
  }
  return publishedDailies[day];
}

export function dailyMonth(month, today = new Date()) {
  const first = new Date(`${month}-01T00:00:00Z`);
  const year = first.getUTCFullYear(), number = first.getUTCMonth();
  const days = new Date(Date.UTC(year, number + 1, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => new Date(Date.UTC(year, number, i + 1)))
    .filter((date) => date.getTime() >= START && dayNumber(date) <= dayNumber(today));
}

export function weeklyBench(date, index) {
  const week = weekKey(date);
  const rng = mulberry(seedFrom(week));
  const phase = Math.floor(rng() * plans.length);
  const layout = (firstWeekLayout + weekIndex(date.getTime()) - weekIndex(START)) * 9;
  return build(mod(index + phase, plans.length), layout + Math.floor(index / plans.length), `${week}:${index + 1}`);
}

const firstWeekLayout = (() => {
  const rng = mulberry(seedFrom(weekKeyFromTime(START)));
  rng(); // The first draw is the launch week's plan-order offset.
  return Math.floor(rng() * 81);
})();

export function tournamentBench(date = new Date()) {
  return tournamentBenchAt(date.getTime());
}

function tournamentBenchAt(time) {
  const week = weekKeyFromTime(time);
  const code = seedFrom(week);
  const bench = build(code % plans.length, Math.floor(code / plans.length) % 243, week, 'workshop', undefined, true);
  // Every player gets the complete two-tray sprint, including the same second tray.
  bench.moveLimit = 6;
  bench.opening.trays.push(['I3h', 'O2', 'I3v']);
  return bench;
}

export function tournamentScore(week, moves, time) {
  if (!Number.isFinite(time)) return null;
  const bench = tournamentBenchAt(time);
  if (week !== bench.key || !Array.isArray(moves) || moves.length > bench.moveLimit) return null;
  const state = createState(bench.seed, bench);
  for (const move of moves) {
    if (!move || ![move.pieceIndex, move.row, move.col].every(Number.isInteger)) return null;
    if (!applyPlace(state, move.pieceIndex, move.row, move.col).ok) return null;
  }
  return state.status === 'over' ? state.score : null;
}

const seasons = [
  { key: 'winterBenches', theme: 'ocean', plans: [7, 8, 9], clearGoal: { regions: 3 } },
  { key: 'springBenches', theme: 'forest', plans: [0, 1, 2], clearGoal: { rows: 3 } },
  { key: 'summerBenches', theme: 'ember', plans: [0, 4, 7], clearGoal: { combo: 3 } },
  { key: 'autumnBenches', theme: 'plum', plans: [4, 5, 6], clearGoal: { cols: 3 } },
];

export function seasonalSeries(date = new Date()) {
  const month = date.getUTCMonth();
  const season = seasons[Math.floor(((month + 1) % 12) / 3)];
  const year = date.getUTCFullYear() + (month === 11 ? 1 : 0);
  return {
    name: season.key,
    benches: season.plans.map((plan, i) => build(plan, year % 81 + i, `${year}:${season.key}:${i + 1}`, season.theme, season.clearGoal)),
  };
}

export function validateBench(bench) {
  const s = createState(bench.seed, bench);
  const lines = detectFullLines(s.board);
  if (Object.values(lines).some((list) => list.length)) return false;
  for (const move of bench.solution) {
    if (s.status === 'over') break;
    if (!applyPlace(s, move.pieceIndex, move.row, move.col).ok) return false;
  }
  return s.status === 'over' && ['move-limit-goal-met', 'goal-score-reached'].includes(s.terminalReason);
}
