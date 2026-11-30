// ============================================================================
// Big 3 (+ OHP) estimates from related lifts. Programs that rarely test the Big 3 still train their variants: front
// squats, RDLs, incline presses. When a Big 3 lift hasn't been logged for ESTIMATE_STALE_DAYS, each session of a
// related lift (the same family: getLiftFamilyParent — squat ← front squat, deadlift ← RDL, bench ← incline press,
// OHP ← push press…) gives an estimate of it:
//   estimate = that session's 1RM × ratio
//   ratio    = YOUR ratio between the two lifts when you've logged both within ESTIMATE_PAIR_DAYS of each other
//              (the median of those pairs, blended with the standards' ratio while there are few), else the
//              strength standards' ratio between them (getExRxTargetForLift at the same class).
// Several related lifts on one day are blended (your own ratios count double). Estimates are marked (`estimated`,
// shown with ~), never a PR on the lift itself, and only fill the gaps: a logged Big 3 session always wins.
// Used by the PROGRESS series (chart, lift rows, goal total, Home's TO GOAL; friends' too) and the leaderboards.
// Pure: no React, no app state.
// ============================================================================

import { EXERCISE_MAP, getExRxTargetForLift, isBodyweightExercise } from '../data/exerciseLibrary';
import { getLiftFamilyParent } from './starting1RM';
import { workoutTimeMs } from './workoutEngine';
import { bestsOf } from './records';

export const ESTIMATED_LIFT_IDS = ['barbell_bench_press', 'barbell_back_squat', 'barbell_deadlift', 'overhead_press'];
// A Big 3 lift logged within this many days before a related session needs no estimate
export const ESTIMATE_STALE_DAYS = 42;
// Two sessions this close count as a pair for your own ratio
export const ESTIMATE_PAIR_DAYS = 14;
// While you have few pairs, your ratio is blended with the standards' as if this many pairs sat on it
const STANDARD_PRIOR_PAIRS = 1;
// The variant's share of the lift (variant ÷ lift). The standards' ratio is used only for close variants (front
// squat 0.74, RDL 0.70, incline bench 0.88…): a smaller share (single-leg RDLs, goblet squats) would stretch a light
// lift into a big guess. Your own paired sessions may use a wider range, since they're measured.
const STANDARD_SHARE_MIN = 0.45;
const OWN_SHARE_MIN = 0.2;
const SHARE_MAX = 1.3;
const DAY_MS = 86400000;

const STANDARD_CLASS = 'Intermediate';
const standardRatio = (liftId, fromId) => {
  // The ratio between two lifts' standards barely moves with bodyweight / class; a fixed reference keeps it stable
  const a = getExRxTargetForLift(liftId, STANDARD_CLASS, 180, 70, {}, {});
  const b = getExRxTargetForLift(fromId, STANDARD_CLASS, 180, 70, {}, {});
  return a > 0 && b > 0 ? a / b : 0;
};

const median = list => {
  const s = [...list].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The related lifts of a Big 3 / OHP lift that can stand in for it (not itself, not bodyweight-loaded). */
const isRelated = (liftId, exId) =>
  exId !== liftId && EXERCISE_MAP[exId] && !isBodyweightExercise(exId) && getLiftFamilyParent(exId) === liftId;

/**
 * Your ratio lift ÷ related lift: { ratio, personal, pairs } — the median of your paired sessions (blended toward the
 * standards' ratio while there are few), else the standards' ratio. null when neither is usable.
 */
export const liftRatio = (liftId, fromId, liftPoints = [], fromPoints = []) => {
  const std = standardRatio(liftId, fromId);
  const pairs = [];
  (fromPoints || []).forEach(r => {
    let nearest = null;
    (liftPoints || []).forEach(o => {
      const gap = Math.abs(o.timestampMs - r.timestampMs);
      if (gap <= ESTIMATE_PAIR_DAYS * DAY_MS && (!nearest || gap < nearest.gap)) nearest = { gap, o };
    });
    if (nearest && r.weight > 0) pairs.push(nearest.o.weight / r.weight);
  });
  // (pairs are lift ÷ variant; the share is its inverse)
  const usable = pairs.filter(x => x > 0 && 1 / x >= OWN_SHARE_MIN && 1 / x <= SHARE_MAX);
  if (usable.length > 0) {
    const own = median(usable);
    const ratio = std > 0 && 1 / std >= STANDARD_SHARE_MIN && 1 / std <= SHARE_MAX ? (own * usable.length + std * STANDARD_PRIOR_PAIRS) / (usable.length + STANDARD_PRIOR_PAIRS) : own;
    return { ratio, personal: true, pairs: usable.length };
  }
  if (std > 0 && 1 / std >= STANDARD_SHARE_MIN && 1 / std <= SHARE_MAX) return { ratio: std, personal: false, pairs: 0 };
  return null;
};

/**
 * Estimated points for one lift from its related lifts' series: [{ workoutId, dateLabel, timestampMs, weight,
 * calculated: true, estimated: true, fromId, fromName, personal }], oldest first. Only where the lift itself wasn't
 * logged within ESTIMATE_STALE_DAYS before (and not that day).
 * seriesByExercise: { [exerciseId]: [{ timestampMs, dateLabel, weight, workoutId }] }
 */
export const estimatedPointsFor = (liftId, seriesByExercise = {}) => {
  const own = (seriesByExercise[liftId] || []).filter(pt => Number(pt?.weight) > 0 && !pt.estimated);
  const byDay = new Map();
  Object.keys(seriesByExercise).forEach(fromId => {
    if (!isRelated(liftId, fromId)) return;
    const fromPoints = (seriesByExercise[fromId] || []).filter(pt => Number(pt?.weight) > 0);
    if (fromPoints.length === 0) return;
    const r = liftRatio(liftId, fromId, own, fromPoints);
    if (!r) return;
    fromPoints.forEach(pt => {
      const covered = own.some(o => o.dateLabel === pt.dateLabel || (o.timestampMs <= pt.timestampMs && pt.timestampMs - o.timestampMs <= ESTIMATE_STALE_DAYS * DAY_MS));
      if (covered) return;
      const trust = r.personal ? 2 : 1;
      const entry = byDay.get(pt.dateLabel) || { pt, sum: 0, total: 0, from: [] };
      entry.sum += pt.weight * r.ratio * trust;
      entry.total += trust;
      entry.from.push({ fromId, personal: r.personal, trust, value: pt.weight * r.ratio });
      byDay.set(pt.dateLabel, entry);
    });
  });
  return [...byDay.values()]
    .map(({ pt, sum, total, from }) => {
      const lead = from.reduce((a, b) => (b.trust > a.trust || (b.trust === a.trust && b.value > a.value) ? b : a));
      return {
        workoutId: pt.workoutId,
        dateLabel: pt.dateLabel,
        timestampMs: pt.timestampMs,
        weight: Math.round(sum / total),
        volume: 0,
        calculated: true,
        estimated: true,
        fromId: lead.fromId,
        fromName: EXERCISE_MAP[lead.fromId]?.name || lead.fromId,
        personal: from.some(f => f.personal)
      };
    })
    .sort((a, b) => a.timestampMs - b.timestampMs);
};

/** The PROGRESS series with each Big 3 / OHP lift's estimated points added (the others untouched). */
export const withEstimatedBig3 = (seriesByLift = {}) => {
  const out = { ...seriesByLift };
  ESTIMATED_LIFT_IDS.forEach(liftId => {
    const extra = estimatedPointsFor(liftId, seriesByLift);
    if (extra.length === 0) return;
    out[liftId] = [...(seriesByLift[liftId] || []), ...extra].sort(
      (a, b) => a.timestampMs - b.timestampMs || String(a.dateLabel).localeCompare(String(b.dateLabel))
    );
  });
  return out;
};

/** Per exercise, one point per workout with its session 1RM (bestsOf), from History: the series the estimates read. */
export const sessionSeriesOf = (history = []) => {
  const out = {};
  (history || []).forEach(w => {
    if (!w) return;
    const timestampMs = workoutTimeMs(w);
    const dateLabel = new Date(timestampMs).toISOString().slice(0, 10);
    Object.entries(bestsOf(w)).forEach(([id, b]) => {
      if (!(b.value > 0)) return;
      (out[id] = out[id] || []).push({ workoutId: w.id, dateLabel, timestampMs, weight: b.value, calculated: b.calculated });
    });
  });
  Object.values(out).forEach(list => list.sort((a, b) => a.timestampMs - b.timestampMs));
  return out;
};

/**
 * Leaderboards: each Big 3 / OHP lift's best = the higher of its PR and its best estimate ever.
 * { values: { [liftId]: lb }, estimated: { [liftId]: { fromId, fromName } } } — `estimated` only where an estimate won.
 */
export const big3WithEstimates = (prs = {}, history = []) => {
  const series = sessionSeriesOf(history);
  const values = {};
  const estimated = {};
  ESTIMATED_LIFT_IDS.forEach(liftId => {
    const pr = Number(prs?.[liftId]) || 0;
    const best = estimatedPointsFor(liftId, series).reduce((a, b) => (!a || b.weight > a.weight ? b : a), null);
    if (best && best.weight > pr) {
      values[liftId] = best.weight;
      estimated[liftId] = { fromId: best.fromId, fromName: best.fromName };
    } else {
      values[liftId] = pr;
    }
  });
  return { values, estimated };
};
