// ============================================================================
// What an exercise remembers from the last time it was done (History): the equipment option it was set to
// (e.g. Band-Assisted), the band(s) on each set, the rest, and the exercise's note (COACH mode).
// A newly picked exercise starts with that setup (createWorkoutSlot in useWorkoutMutations); the note is shown on
// the card the next time the exercise is in a session (SlotEditor NOTE tab). Pure: no React, no app state.
// ============================================================================

import { workoutTimeMs } from './workoutEngine';
import { isSupersetCategory, BAND_COLORS } from '../data/exerciseLibrary';

// Each logged appearance of the exercise, newest first: { workout, slot, half, sets }
const appearances = (exerciseId, history = [], excludeWorkoutId = null) => {
  if (!exerciseId) return [];
  const out = [];
  [...(history || [])]
    .filter(w => w && w.id !== excludeWorkoutId && w.loadedRoutineTitle !== 'PERSONAL RECORD')
    .sort((a, b) => workoutTimeMs(b) - workoutTimeMs(a))
    .forEach(workout => {
      (workout.slots || []).forEach(slot => {
        if (!slot) return;
        if (isSupersetCategory(slot.category) && Array.isArray(slot.supersetSetsByExercise)) {
          const ids = slot.supersetExerciseIds || [slot.exerciseId, slot.secondaryExerciseId];
          ids.forEach((id, half) => {
            if (id === exerciseId) out.push({ workout, slot, half, sets: slot.supersetSetsByExercise[half] || [] });
          });
        } else if (slot.exerciseId === exerciseId) {
          out.push({ workout, slot, half: 0, sets: slot.sets || [] });
        }
      });
    });
  return out;
};

/**
 * The setup the exercise was last done with: { equipmentFilter, bandColors (per set, by position), restSeconds },
 * or null when it was never logged. Only what was actually set (an unset equipment choice / rest is left out).
 */
export const getLastExerciseSetup = (exerciseId, history = [], excludeWorkoutId = null) => {
  const last = appearances(exerciseId, history, excludeWorkoutId)[0];
  if (!last) return null;
  const { slot, half, sets } = last;
  const superset = isSupersetCategory(slot.category);
  const equipmentFilter = superset ? slot.supersetEquipmentFilters?.[half] : slot.equipmentFilter;
  const done = sets.filter(st => st?.completed);
  const source = done.length > 0 ? done : sets;
  const bandColors = source.map(st => (BAND_COLORS.includes(st?.bandColor) ? st.bandColor : null));
  const rest = Number(slot.customRestSeconds);
  return {
    equipmentFilter: equipmentFilter || null,
    bandColors: bandColors.some(Boolean) ? bandColors : [],
    restSeconds: rest > 0 ? rest : null
  };
};

/** The band for set `index` from a remembered setup: that set's, else the last one remembered. */
export const rememberedBandColor = (setup, index) => {
  const list = setup?.bandColors || [];
  if (list.length === 0) return null;
  return list[Math.min(index, list.length - 1)] || list.filter(Boolean).pop() || null;
};

/** The slot's note for an exercise (superset halves have their own: slot.supersetNotes[half]). */
export const slotNote = (slot, half = 0) =>
  String((isSupersetCategory(slot?.category) ? slot?.supersetNotes?.[half] : slot?.note) || '').trim();

/**
 * The most recent note written on this exercise in History (the workout being edited left out):
 * { text, workoutId, dateMs } or null.
 */
export const getLastExerciseNote = (exerciseId, history = [], excludeWorkoutId = null) => {
  for (const a of appearances(exerciseId, history, excludeWorkoutId)) {
    const text = slotNote(a.slot, a.half);
    if (text) return { text, workoutId: a.workout.id, dateMs: workoutTimeMs(a.workout) };
  }
  return null;
};
