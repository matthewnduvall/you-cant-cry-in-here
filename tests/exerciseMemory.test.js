import { describe, it, expect } from 'vitest';
import { getLastExerciseSetup, getLastExerciseNote, rememberedBandColor } from '../app/utils/exerciseMemory';

const set = (extra = {}) => ({ id: Math.random().toString(36), type: 'Working', weight: 0, reps: 8, completed: true, ...extra });
const workout = (id, day, slots) => ({ id, startedAt: new Date(2026, 9, day, 18).toISOString(), slots });

describe('exercise memory', () => {
  const history = [
    workout('old', 1, [{ id: 'a', category: 'Compound', exerciseId: 'chin_ups', equipmentFilter: 'Weighted', note: 'Old note', sets: [set()] }]),
    workout('new', 8, [
      { id: 'b', category: 'Compound', exerciseId: 'chin_ups', equipmentFilter: 'Band-Assisted', customRestSeconds: 120, sets: [set({ bandColor: 'Purple' }), set({ bandColor: 'Red' })] },
      {
        id: 'c',
        category: 'Superset',
        supersetExerciseIds: ['barbell_bench_press', 'chin_ups'],
        supersetEquipmentFilters: [null, 'Bodyweight'],
        supersetNotes: ['', ''],
        supersetSetsByExercise: [[set()], [set()]]
      }
    ])
  ];

  it('takes the latest logged setup, and a band per set', () => {
    // newest workout: its superset half comes after the single slot, so the first match in that workout is the single
    const setup = getLastExerciseSetup('chin_ups', history);
    expect(setup).toEqual({ equipmentFilter: 'Band-Assisted', bandColors: ['Purple', 'Red'], restSeconds: 120 });
    expect(rememberedBandColor(setup, 0)).toBe('Purple');
    expect(rememberedBandColor(setup, 4)).toBe('Red');
    expect(getLastExerciseSetup('dumbbell_curl', history)).toBeNull();
  });

  it('finds the most recent note, skipping sessions without one', () => {
    expect(getLastExerciseNote('chin_ups', history)).toMatchObject({ text: 'Old note', workoutId: 'old' });
    expect(getLastExerciseNote('chin_ups', history, 'old')).toBeNull();
  });
});
