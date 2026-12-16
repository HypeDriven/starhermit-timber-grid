// Build source for the StarHermit score script. The weekly board replays moves
// using the actual opening for the platform's current UTC week.
'use strict';

// BENCH_RULES

// BOARDS:BEGIN — JSON, read by tools/leaderboards.mjs to create the boards.
var BOARDS = {
  "high-score": { "name": "High score", "scoreType": "integer", "sortDirection": "desc", "minScore": 0, "maxScore": 1000000 },
  "bench-tournament": { "name": "Bench tournament", "scoreType": "integer", "sortDirection": "desc", "minScore": 0, "maxScore": 10000, "resetSchedule": "weekly" }
};
// BOARDS:END

function valid(board, v) {
  if (typeof v !== 'number' || !isFinite(v)) return false;
  if (board.scoreType !== 'decimal' && Math.floor(v) !== v) return false;
  if (board.scoreType === 'time-ms' && v < 0) return false;
  if (board.minScore != null && v < board.minScore) return false;
  if (board.maxScore != null && v > board.maxScore) return false;
  return true;
}

globalThis.game = {
  tickRateHz: 0,

  createSession: function (ctx) {
    return { ok: true, sessionState: { startedAt: ctx.now, summary: { status: 'active' } } };
  },

  onPlayerMessage: function (ctx) {
    var data = ctx.message.data || {};
    if (data.type !== 'result' || !data.scores || typeof data.scores !== 'object') {
      return { ok: false, error: 'Unknown command' };
    }
    var from = ctx.message.from;
    var state = ctx.sessionState || {};
    if (state.summary && state.summary.status === 'finished') return { ok: false, error: 'Result already submitted' };
    var scores = {}, accepted = [], n = 0;
    for (var key in BOARDS) {
      if (!Object.prototype.hasOwnProperty.call(BOARDS, key)) continue;
      if (!Object.prototype.hasOwnProperty.call(data.scores, key) || n >= 16) continue;
      var v = data.scores[key];
      if (!valid(BOARDS[key], v)) continue;
      if (key === 'bench-tournament') {
        var evidence = data.evidence;
        if (!evidence || tournamentScore(evidence.week, evidence.moves, ctx.now) !== v) continue;
      }
      scores[key] = {}; scores[key][from] = v; accepted.push(key); n++;
    }
    state.summary = { status: 'finished' };
    return {
      ok: true,
      sessionState: state,
      scores: scores,
      broadcast: [{ to: [from], data: { type: 'result-ack', accepted: accepted } }],
      result: { kind: 'finished', reason: 'result' }
    };
  },

  onTick: function () { return { ok: true }; }
};
