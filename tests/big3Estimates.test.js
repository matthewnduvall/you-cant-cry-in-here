import { describe, it, expect } from 'vitest';
import { big3WithEstimates, estimatedPointsFor, sessionSeriesOf } from '../app/utils/big3Estimates';
import { recordsByWorkout, workoutRecords } from '../app/utils/records';

// A real single (1 rep, nothing in reserve): the session's 1RM is exactly its weight
const single = weight => ({ id: `s_${weight}_${Math.random()}`, type: 'Working', weight, reps: 1, completed: true, lockIntensity: true, intensity: { mode: 'rir', value: 0 } });
const day = (d, exerciseId, weight) => ({
  id: `w_${exerciseId}_${d}`,
  startedAt: new Date(2026, 6, d, 18).toISOString(),
  slots: [{ id: `sl_${d}`, category: 'Compound', exerciseId, scheme: '5x5', sets: [single(weight)] }]
});

describe('Big 3 estimates from related lifts', () => {
  it('uses your own ratio once both lifts were logged close together, only where the lift itself is stale', () => {
    const history = [day(1, 'barbell_deadlift', 300), day(3, 'barbell_rdl', 220), day(70, 'barbell_rdl', 240)];
    const points = estimatedPointsFor('barbell_deadlift', sessionSeriesOf(history));
    // day 3 is covered by the deadlift on day 1; day 70 is not
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ estimated: true, fromId: 'barbell_rdl', personal: true });
    // 240 × (your 300 ÷ 220, blended with the standards' ≈ 1 ÷ 0.70)
    expect(points[0].weight).toBeGreaterThan(320);
    expect(points[0].weight).toBeLessThan(345);
  });

  it("falls back to the standards' ratio, skips far-off variants, and never lowers a PR on the boards", () => {
    const series = sessionSeriesOf([day(5, 'front_squat', 200)]);
    const squat = estimatedPointsFor('barbell_back_squat', series);
    expect(squat[0]).toMatchObject({ personal: false, fromId: 'front_squat' });
    expect(squat[0].weight).toBeGreaterThan(250);
    // A single-leg RDL is too far from a deadlift to guess one from the standards
    expect(estimatedPointsFor('barbell_deadlift', sessionSeriesOf([day(5, 'barbell_single_leg_rdl', 135)]))).toHaveLength(0);
    const board = big3WithEstimates({ barbell_back_squat: 400 }, [day(5, 'front_squat', 200)]);
    expect(board.values.barbell_back_squat).toBe(400);
    expect(board.estimated.barbell_back_squat).toBeUndefined();
  });
});

describe('records (feed posts and History PR tags)', () => {
  it('a record beats every earlier session of the exercise; first logs and lower sessions are not records', () => {
    const history = [day(1, 'barbell_rdl', 200), day(8, 'barbell_rdl', 190), day(15, 'barbell_rdl', 210)];
    const byWorkout = recordsByWorkout(history);
    expect([...byWorkout.keys()]).toEqual(['w_barbell_rdl_15']);
    expect(workoutRecords(history[2], history).map(r => r.exerciseId)).toEqual(['barbell_rdl']);
    expect(workoutRecords(history[1], history)).toEqual([]);
  });
});
