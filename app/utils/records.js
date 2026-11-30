// ============================================================================
// Records: a workout set a record on an exercise when its session 1RM (loggedExercise1RMInfo: a real single, else the
// working sets' average estimate) beat every earlier logged session of that exercise. First-ever logs don't count.
// One rule for the feed's automatic NEW RECORD posts (useSocialFeed) and History's PR tags (HistoryView).
// Pure: no React, no app state.
// ============================================================================

import { EXERCISE_MAP, isSupersetCategory, getSlotEquipmentChoice } from '../data/exerciseLibrary';
import { loggedExercise1RMInfo, workoutTimeMs } from './workoutEngine';

// One workout's best session 1RM per exercise: { [exerciseId]: { value, calculated } }
export const bestsOf = workout => {
  const out = {};
  (workout?.slots || []).forEach(slot => {
    const halves =
      isSupersetCategory(slot?.category) && Array.isArray(slot.supersetSetsByExercise)
        ? (slot.supersetExerciseIds || [slot.exerciseId, slot.secondaryExerciseId]).map((id, i) => [id, slot.supersetSetsByExercise[i], i])
        : [[slot?.exerciseId, slot?.sets, 0]];
    halves.forEach(([id, sets, half]) => {
      if (!id) return;
      const info = loggedExercise1RMInfo(id, sets || [], getSlotEquipmentChoice(slot, half));
      if (info.value > (out[id]?.value || 0)) out[id] = { value: info.value, calculated: info.calculated };
    });
  });
  return out;
};

/** The records a workout set: exercises whose session 1RM beats every earlier logged one (first-ever logs don't count). */
export const workoutRecords = (workout, history = []) => {
  const t = workoutTimeMs(workout);
  const before = {};
  (history || []).forEach(w => {
    if (!w || w.id === workout.id || workoutTimeMs(w) >= t) return;
    Object.entries(bestsOf(w)).forEach(([id, b]) => {
      if (b.value > (before[id] || 0)) before[id] = b.value;
    });
  });
  return Object.entries(bestsOf(workout))
    .filter(([id, b]) => before[id] > 0 && b.value > before[id])
    .map(([id, b]) => ({ exerciseId: id, name: EXERCISE_MAP[id]?.name || id, value: b.value, calculated: b.calculated, previous: before[id] }));
};

/**
 * Every workout's records at once (oldest first, a running best per exercise): Map workoutId → Set of exercise ids.
 * The same rule as workoutRecords, in one pass (History's PR tags). Workouts at the same time don't count each other.
 */
export const recordsByWorkout = (history = []) => {
  const out = new Map();
  const sorted = [...(history || [])].filter(Boolean).sort((a, b) => workoutTimeMs(a) - workoutTimeMs(b));
  const best = {};
  let i = 0;
  while (i < sorted.length) {
    const t = workoutTimeMs(sorted[i]);
    const group = [];
    while (i < sorted.length && workoutTimeMs(sorted[i]) === t) group.push(sorted[i++]);
    const bests = group.map(w => [w, bestsOf(w)]);
    bests.forEach(([w, b]) => {
      const ids = Object.entries(b).filter(([id, v]) => best[id] > 0 && v.value > best[id]).map(([id]) => id);
      if (ids.length > 0) out.set(w.id, new Set(ids));
    });
    bests.forEach(([, b]) => Object.entries(b).forEach(([id, v]) => { if (v.value > (best[id] || 0)) best[id] = v.value; }));
  }
  return out;
};
