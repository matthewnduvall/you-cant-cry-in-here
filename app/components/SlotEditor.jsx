'use client';

// ============================================================================
// SHARED EXERCISE SLOT EDITOR
// One exercise slot (or superset) with its set rows, used by the session/routine editor, the
// History 1RM calculator. Set values are edited through the shared pop-ups
// (SetValueEditorModal + PlateCalculatorModal) via callbacks, so each host decides where the
// edits are written.
// ============================================================================

import { INTENSITY_MODES, formatIntensity } from '../utils/intensity';
import { IntensityEditorModal } from './IntensityEditorModal';
import { SchemeEditorModal, schemeButtonLabel } from './SchemeEditorModal';
import { ExerciseNoteModal } from './ExerciseNoteModal';
import { getLastExerciseNote, getLastExerciseSetup, slotNote } from '../utils/exerciseMemory';
import { getProgram } from '../data/programs';
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const noopSubscribe = () => () => {};
import { SHARED_CELL_BORDER, UI } from '../styles/kineticTokens';
import {
  EXERCISE_LIBRARY,
  EXERCISE_MAP,
  SLOT_CATEGORIES,
  normalizeSlotCategory,
  isSupersetCategory,
  getFilteredExercisesForSlotInline,
  getAvailableMuscleGroupsForCategory,
  doesExerciseInteractWithMuscleGroup,
  stripEquipmentFromExerciseName,
  isBandEquipment,
  getSetBandColor,
  BAND_COLORS,
  BAND_COLOR_HEX,
  getBandParts,
  getExerciseEquipmentOptions,
  getAllEquipmentFilterOptions,
  getUniqueShortExerciseNames,
  findClosestExerciseInPool,
  normalizeMuscleGroupName
} from '../data/exerciseLibrary';
import { getVariationFamily } from '../data/exerciseVariations';
import { searchExercises } from '../utils/exerciseSearch';
import { parseExerciseSentence, describeSentence } from '../utils/exerciseSentence';
import { isBlockedError, speechSupported, startSpeech } from '../utils/speech';
export { searchExercises };
import {
  normalizeSetType,
  getBestHistory1RMInfo,
  exercise1RMInfoOfSets,
  oneRepMaxLabel,
  getLastLoggedSetsForExercise,
  getLastLoggedSessionForExercise,
  getSchemeUniformReps,
  getSetTimerMMSS,
  getLastLoggedTimerDisplay,
  getSupersetSchemes,
  SET_TYPES_LIST,
  withEffectiveLoad
} from '../utils/workoutEngine';
import { DeleteButton, DragNumberBadge } from './Controls';
import { usePointerReorder } from '../hooks/usePointerReorder';
import { useFillDrag } from '../hooks/useFillDrag';


// Per-exercise rest choices (seconds) for the REST box in the filter row
const EXERCISE_REST_OPTIONS = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
const formatRest = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export const headerSelectStyle = {
  width: '100%',
  minWidth: 0,
  height: '40px',
  boxSizing: 'border-box',
  fontSize: '12px',
  fontWeight: 500,
  padding: '0 4px 0 6px',
  // Filter surface (see .kinetic-filter-select): lighter than the set rows below
  backgroundColor: '#2A2A2A',
  color: '#FFFFFF',
  ...SHARED_CELL_BORDER,
  textTransform: 'uppercase',
  cursor: 'pointer'
};

const setCellStyle = cellBg => ({
  width: '100%',
  minWidth: 0,
  height: '44px',
  boxSizing: 'border-box',
  backgroundColor: cellBg,
  ...SHARED_CELL_BORDER,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '0 2px',
  whiteSpace: 'nowrap'
});

const cellLabelStyle = { fontSize: '11px', fontWeight: 500, color: '#9A9A9A', lineHeight: 1 };
// Set values (weight, reps, timer, band) are readouts: the label / number face (--cr-face-display)
const cellValueStyle = (color = '#FFFFFF', size = '15px') => ({
  fontFamily: 'var(--cr-face-display)',
  fontSize: size,
  fontWeight: 500,
  color,
  lineHeight: 1.2,
  marginTop: '1px'
});

const bottomBtnStyle = (bg, color) => ({
  height: '40px',
  boxSizing: 'border-box',
  padding: '0 4px',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  backgroundColor: bg,
  color,
  ...SHARED_CELL_BORDER,
  fontSize: '12px',
  fontWeight: 500,
  textTransform: 'uppercase',
  cursor: 'pointer'
});

const equipmentOf = ex => ex?.equipment || 'Bodyweight';

// Calculated 1RM of a list of sets: weight × (1 + (reps + RIR − 1) / 30) (1 rep = the weight), the estimate History
// uses for Personal Records and the weight pop-up uses for its 1RM box; 0 = no weights
// ({ value, calculated }: calculated = from a multi-rep set, shown with *)
// The exercise's calculated 1RM: the average over its working sets (each with its own reps and intensity)
// Bodyweight-type exercises count bodyweight (withEffectiveLoad); LAST comes from History already loaded
const best1RM = (sets, exId = null, option = null) =>
  exercise1RMInfoOfSets(exId ? withEffectiveLoad(exId, sets, option) : Array.isArray(sets) ? sets : [], exId);

// Set type dropdown labels (short enough for the set row's type column)
const SET_TYPE_LABELS = { Warmup: 'WARMUP', Working: 'WORKING', 'Top Out': 'TOP OUT', 'Burn Out': 'BURN OUT', '1 Rep Max': '1RM' };

// The results list scrolls, so it can hold plenty

// Each superset exercise is a Compound or Accessory pick; this value in its type menu ends the superset
const SUPERSET_HALF_CATEGORIES = ['Compound', 'Accessory'];

// Width of the lock button at the left of a set's type / weight / reps cell (6 px gap before the padlock)
const LOCK_COL_PX = 27;

// A sentence row inside the exercise card (the deload note)
const UI_SENTENCE_STRIP = {
  display: 'flex',
  flexDirection: 'column',
  gap: '2px',
  padding: '8px 12px',
  backgroundColor: '#1C1C1C',
  color: '#BDBDBD',
  fontSize: '12px',
  lineHeight: 1.4
};

// Four equal set cells (intensity shown) leave the type ~38 px beside its padlock: the cell shows a short form (the
// dropdown still lists the full names)
const SET_TYPE_SHORT_LABELS = { Warmup: 'WARM', Working: 'WORK', 'Top Out': 'TOP', 'Burn Out': 'BURN', '1 Rep Max': '1RM' };

// Padlock for the set type / weight / reps lock buttons (closed shackle = locked)
const LockIcon = ({ locked, color }) => (
  <svg width="15" height="18" viewBox="0 0 12 14" aria-hidden="true" style={{ flexShrink: 0 }}>
    <rect x="1" y="6" width="10" height="7.5" fill={color} />
    <path
      d={locked ? 'M3.5 6V4.2a2.5 2.5 0 0 1 5 0V6' : 'M3.5 6V4.2a2.5 2.5 0 0 1 5 0'}
      fill="none"
      stroke={color}
      strokeWidth="1.6"
    />
  </svg>
);

// A complete spoken request enters itself after this long with no new words
export const SPOKEN_ENTER_MS = 2000;

// The microphone button: lit white (black icon) while listening, otherwise its usual quiet state
const micButtonStyle = listening => ({
  width: '44px',
  border: 'none',
  borderRadius: '8px',
  backgroundColor: listening ? '#FFFFFF' : 'transparent',
  color: listening ? '#000000' : '#BDBDBD',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  transition: 'background-color 120ms ease-out, color 120ms ease-out'
});

// Microphone for spoken search
function MicGlyph() {
  return (
    <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
      <rect x="5" y="1" width="6" height="10" rx="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M2.5 8.5a5.5 5.5 0 0 0 11 0M8 14v3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function SearchGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="6.5" cy="6.5" r="5" fill="none" stroke="currentColor" strokeWidth="2" />
      <line x1="10.2" y1="10.2" x2="15" y2="15" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function PrBadge({ marginRight = '6px' }) {
  return (
    <span
      style={{
        backgroundColor: '#FFFFFF',
        color: '#000000',
        fontSize: '11px',
        fontWeight: 500,
        padding: '1px 5px',
        lineHeight: 1.2,
        marginRight,
        flexShrink: 0
      }}
    >
      PR
    </span>
  );
}

/**
 * Props
 * - slot: the workout slot ({ category, scheme, exerciseId, sets, supersetExerciseIds, ... })
 * - number: label on the header drag handle; headerTitle: its tooltip
 * - categories: category options (default all; the 1RM calculator excludes Superset)
 * - The pickers, equipment filter and search always cover the whole exercise library; the athlete's
 *   the Equipment page list only drives the default picks made by the hosts (see useWorkoutMutations).
 * - history: LAST in the weight pop-up (that set's weight in the last logged session of the exercise, 0 if never
 *   logged) and the 1RM box (PR). workoutId: the workout being edited, left out of LAST
 * - prFlags: [bool, bool] shows PR badges next to the exercise picker(s)
 * - onHeaderChange(changes): { category | muscleGroupFilter | scheme | exerciseId }. Supersets add
 *   supersetHalf (0 = A, 1 = B) to say which exercise changed. A half's type menu reads SUPERSET; picking another
 *   type sends { endSuperset: otherHalf, category } (that exercise stays, as that type; the other is removed).
 * - onRemove / removeLabel: grey ✕ at the card's top right (omit to hide it)
 * - onEditSetValue({ mode, exIdx, set, exercise, currentValue }): mode = type | increment | reps | timer
 * - onEditWeight({ exIdx, set, exercise, exerciseId, equipment, lastDisplay, showOneRepMax, setReps, prValue,
 *   prWorkoutId }): CURRENT weight pop-up; LAST and the 1RM box (PR / CURRENT, links to the PR's History entry)
 *   are shown there; no 1RM box for Timer sets
 * - onSetBandColor({ exIdx, set, color }): band exercises show RED / PURPLE instead of a weight; tapping the
 *   cell switches colour
 * - onChangeSetType({ exIdx, set, type }): the set row's type dropdown (without it: onEditSetValue mode 'type')
 * - onToggleDone({ exIdx, set }), onDeleteSet({ exIdx, set, exercise })
 * - onReorderSets(exIdx, fromIdx, toIdx), onInsertSet('top' | 'bottom')
 * - actionLabel / onAction / actionTone ('recalculate' | 'calculate'): third bottom button
 * - footer: optional node rendered between the sets and the bottom row
 * - onToggleSetLock({ exIdx, set, field: 'type' | 'weight' | 'reps' }): a lock at the left of each set's type, weight
 *   and reps (shown only with this callback). RECALCULATE never changes a locked value
 * - showIntensity + onChangeSetIntensity({ exIdx, set, intensity: { mode, value } }): programs other than Crying add
 *   an INTENSITY cell after reps (with its own lock, field 'intensity'); tapping it opens IntensityEditorModal (scale
 *   %1RM / RIR / RPE + value; changing the scale converts the value, see utils/intensity.js)
 */
export function SlotEditor({
  slot,
  number = 1,
  headerTitle = 'Drag to rearrange exercise',
  // Pointer-drag props for the exercise's numbered handle (from the host's usePointerReorder)
  dragHandleProps,
  categories = SLOT_CATEGORIES,
  history = [],
  workoutId = null,
  prFlags = [false, false],
  // Set ids that made a PR (History editor): their weight cell is tagged PR
  prSetIds = [],
  onHeaderChange,
  onRemove,
  removeLabel = 'Remove exercise',
  onEditSetValue,
  onEditWeight,
  onSetBandColor,
  onToggleDone,
  onDeleteSet,
  onReorderSets,
  onInsertSet,
  actionLabel = 'RECALCULATE',
  onAction,
  actionTone = 'recalculate',
  footer = null,
  onToggleSetLock,
  // Drag a weight / reps / timer cell over other rows to give them its value: ({ exIdx, set, field, value })
  onFillSetValue,
  // SKIP on the DELOAD note (plan this exercise at full strength today)
  onSkipDeload,
  // The session's rest (rest bar), shown in the REST box when this exercise has none of its own
  sessionRestSeconds = 90,
  onChangeSetType,
  showIntensity = false,
  onChangeSetIntensity,
  // SIMPLE mode (the session page's tabs): no 1RM box, no filter row (type / muscle / equipment / rest), no set type
  // cell and no RECALCULATE; the host also leaves out locks and intensity
  simple = false,
  // Live session: a card whose sets are all done mutes, so the remaining work stands out (not in a logged
  // workout, where every set is done)
  muteWhenDone = true,
  // A strip attached to the card's top edge (a synced session's YOU | @friend), inside its rounded corners
  topStrip = null,
  // The 1RM box's LAST / PR open the History workout they come from (openHistoryWorkout in page.js); none = not links
  onOpenHistoryWorkout = null,
  // COACH: the NOTE button beside RESET (saved with the workout; the last note shows the next time):
  // onChangeNote(notes: string[]) — one per exercise on the card
  onChangeNote = null
}) {
  // The NOTE pop-up is open
  const [noteOpen, setNoteOpen] = useState(false);
  // The INTENSITY pop-up: { exIdx, set, label } while open
  const [intensityTarget, setIntensityTarget] = useState(null);
  // The SCHEME pop-up (scheme + sets + reps) is open
  const [schemeOpen, setSchemeOpen] = useState(false);
  // Drag a set's numbered handle to reorder sets (pointer events: works with touch). Keys are 'exIdx:setIdx';
  // superset sets only move within their own exercise.
  const { handleProps: setHandleProps, rowDragStyle: setDragStyle } = usePointerReorder(
    (from, to) => {
      const [fromEx, fromIdx] = String(from).split(':').map(Number);
      const [toEx, toIdx] = String(to).split(':').map(Number);
      if (fromEx === toEx && fromIdx !== toIdx) onReorderSets?.(fromEx, fromIdx, toIdx);
    },
    { attribute: 'data-set-reorder', canDrop: (from, to) => from.split(':')[0] === to.split(':')[0], edgeTop: 190 }
  );
  // Drag to fill (useFillDrag): a padlock locks / unlocks every row it passes; a held weight / reps cell copies its
  // value. Written on release: locks only where they differ, values to sets not done and not locked for that field.
  const fillDrag = useFillDrag(({ exIdx, field, kind, from, to, payload }) => {
    const list = (isSupersetCategory(slot.category) ? slot.supersetSetsByExercise?.[exIdx] : slot.sets) || [];
    const lockKey = { weight: 'lockWeight', reps: 'lockReps', type: 'lockType', intensity: 'lockIntensity', timer: 'lockReps' }[field];
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
      const target = list[i];
      if (!target) continue;
      if (kind === 'lock') {
        const current = lockKey === 'lockType' || lockKey === 'lockReps' ? target[lockKey] ?? true : Boolean(target[lockKey]);
        if (current !== payload.target) onToggleSetLock?.({ exIdx, set: target, field });
      // (SIMPLE hides the padlocks, so a fill there writes over locked values too; done sets are never changed)
      } else if (i !== from && !target.completed && (simple || !target[lockKey])) {
        onFillSetValue?.({ exIdx, set: target, field, value: payload.value });
      }
    }
  });
  // A cell another cell's value is being dragged over: it shows that value, outlined
  const FILL_OUTLINE = { outline: '2px solid #FFFFFF', outlineOffset: '-2px' };
  const valueFillPreview = (exIdx, setIdx, field, st) => {
    const p = fillDrag.preview(exIdx, setIdx, field);
    if (!p || p.kind !== 'value') return null;
    const lockKey = field === 'weight' ? 'lockWeight' : 'lockReps';
    if (!p.isSource && (st.completed || (!simple && st[lockKey]))) return null;
    return p;
  };
  // Props that make a weight / reps / timer cell a fill source (not on done sets; needs the host's onFillSetValue)
  const valueFillProps = (exIdx, setIdx, field, st, value) =>
    onFillSetValue ? fillDrag.sourceProps({ exIdx, setIdx, field, kind: 'value', payload: { value }, disabled: st.completed }) : {};

  // null = search closed; { half, query } = the search box of that exercise (0 = A / single, 1 = B) is open
  const [search, setSearch] = useState(null);

  const normCat = normalizeSlotCategory(slot.category);
  const isSuperset = isSupersetCategory(normCat);
  const halves = isSuperset ? [0, 1] : [0];

  const supIds = isSuperset
    ? [
        slot.supersetExerciseIds?.[0] || slot.exerciseId || 'reverse_lunge',
        slot.supersetExerciseIds?.[1] || slot.secondaryExerciseId || 'front_flies'
      ]
    : [slot.exerciseId];
  const schemes = isSuperset ? getSupersetSchemes(slot) : [slot.scheme || '5x8'];
  // NOTE (COACH): this session's note per exercise, and the last one logged on it (the workout being edited left out)
  const noteHalves = onChangeNote
    ? halves.map(h => ({
        name: EXERCISE_MAP[supIds[h]]?.name || '',
        note: slotNote(slot, h),
        last: getLastExerciseNote(supIds[h], history, workoutId)
      }))
    : [];
  const noteState = { current: noteHalves.some(h => h.note), last: noteHalves.some(h => h.last) };

  // One picker per exercise. A superset is two full pickers (type, muscle, equipment, exercise, scheme).
  const pickerState = half => {
    const exId = supIds[half];
    const exObj = EXERCISE_MAP[exId] || EXERCISE_LIBRARY[0];
    let category = normCat;
    if (isSuperset) {
      const cat = normalizeSlotCategory(slot.supersetCategories?.[half] || exObj.category || 'Accessory');
      category = isSupersetCategory(cat) ? 'Accessory' : cat;
    }
    const availMuscles = getAvailableMuscleGroupsForCategory(category, '', []);
    const rawMuscle =
      normalizeMuscleGroupName(
        (isSuperset ? slot.supersetMuscleFilters?.[half] : slot.muscleGroupFilter) || exObj.muscleGroup || 'All Muscles'
      );
    const muscle = availMuscles.includes(rawMuscle) ? rawMuscle : 'All Muscles';
    // SIMPLE mode: the type doesn't matter (compound and accessory exercises alike; the slot keeps its own type)
    const poolFor = cat => getFilteredExercisesForSlotInline({ category: cat, muscleGroupFilter: muscle }, '', []);
    const typedPool =
      simple && !isSuperset
        ? [...new Map([...poolFor('Compound'), ...poolFor('Accessory')].map(ex => [ex.id, ex])).values()]
        : poolFor(category);
    const basePool = typedPool.filter(ex => !isSuperset || ex.id !== supIds[1 - half]);
    const pool = basePool.some(ex => ex.id === exId) ? basePool : [exObj, ...basePool];
    // The athlete's equipment choice for this exercise; must be one the exercise allows ("A / B" = either)
    const exEquipment = equipmentOptionsOf(exObj);
    const savedEquipment = isSuperset ? slot.supersetEquipmentFilters?.[half] : slot.equipmentFilter;
    const equipment = exEquipment.includes(savedEquipment) ? savedEquipment : exEquipment[0];
    return { exId, exObj, category, availMuscles, muscle, pool, equipment, scheme: schemes[half] };
  };

  // Equipment options of an exercise ("A / B" = either works)
  const equipmentOptionsOf = ex => getExerciseEquipmentOptions(ex);

  const sendHeaderChange = (half, changes) =>
    onHeaderChange?.(isSuperset ? { ...changes, supersetHalf: half } : changes);

  // Each exercise's scheme, set count and reps (the athlete's REPS choice, else the scheme's) for the SCHEME pop-up
  const schemeHalf = half => {
    const scheme = schemes[half] || schemes[0];
    const list = (isSuperset ? slot.supersetSetsByExercise?.[half] : slot.sets) || [];
    const sets = list.length;
    const typedReps = isSuperset ? slot.supersetTargetReps?.[half] : slot.targetReps;
    // Reps: the REPS choice, else what the working sets actually have when they agree, else the scheme's
    const workingReps = [...new Set(list.filter(st => normalizeSetType(st?.type) !== 'Warmup').map(st => Number(st?.reps) || 0))];
    const reps =
      Number(typedReps) > 0 ? Number(typedReps) : workingReps.length === 1 && workingReps[0] > 0 ? workingReps[0] : getSchemeUniformReps(scheme);
    return { name: stripEquipmentFromExerciseName(EXERCISE_MAP[supIds[half]]?.name || ''), scheme, sets, reps };
  };
  // A program plan label ("3 × 15–20") only while the sets still follow it: N working sets, reps within the range
  const planLabelFits = label => {
    const m = /^(\d+)\s*×\s*(\d+)(?:\s*[–-]\s*(\d+))?$/.exec(String(label || '').trim());
    if (!m) return true; // labels like "5 / 3 / 1+" or "1 × 5 (5RM)" aren't checked
    const n = Number(m[1]);
    const lo = Number(m[2]);
    const hi = Number(m[3] || m[2]);
    const working = (slot.sets || []).filter(st => normalizeSetType(st?.type) !== 'Warmup');
    return working.length === n && working.every(st => (Number(st?.reps) || 0) >= lo && (Number(st?.reps) || 0) <= hi);
  };
  // The scheme button: "5 × 8" / "PYRAMID"; a superset with different schemes shows both
  const schemeSummary = (() => {
    // A program day's exercise shows its plan ("3 × 5", "5 / 3 / 1+", "4 × 6–8") while its sets follow it
    if (slot.programmed?.label && slot.programRef && !slot.programOff && !isSuperset && planLabelFits(slot.programmed.label)) {
      return slot.programmed.label;
    }
    const labels = halves.map(h => {
      const { scheme, sets, reps } = schemeHalf(h);
      return schemeButtonLabel(scheme, sets, reps);
    });
    return labels.length > 1 && labels[0] !== labels[1] ? `A ${labels[0]} · B ${labels[1]}` : labels[0];
  })();

  // Superset sets alternate A1, B1, A2, B2, ...
  const rows = [];
  if (isSuperset) {
    const listA = slot.supersetSetsByExercise?.[0] || slot.sets || [];
    const listB = slot.supersetSetsByExercise?.[1] || slot.secondarySets || [];
    for (let i = 0; i < Math.max(listA.length, listB.length); i++) {
      if (listA[i]) rows.push({ exIdx: 0, exId: supIds[0], set: listA[i], setIdx: i, total: listA.length });
      if (listB[i]) rows.push({ exIdx: 1, exId: supIds[1], set: listB[i], setIdx: i, total: listB.length });
    }
  } else {
    (slot.sets || []).forEach((st, i, arr) =>
      rows.push({ exIdx: 0, exId: slot.exerciseId, set: st, setIdx: i, total: arr.length })
    );
  }

  // Search result → that exercise, its muscle group and its type (Compound / Accessory)
  const handleSearchPick = (half, ex) => {
    stopListening();
    setSearch(null);
    if (!ex) return;
    const current = pickerState(half);
    const exEquipment = equipmentOptionsOf(ex);
    // Equipment named in the search ("landmine row", "ez curl") wins, then the current choice, then the
    // exercise's first. A typed word counts when it is the whole equipment name or its first word ("ez").
    const lettersOnly = text => String(text || '').toLowerCase().replace(/[^a-z]/g, '');
    const typed = lettersOnly(search?.query);
    const typedWords = String(search?.query || '')
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter(word => word.length >= 2);
    const namedInSearch = exEquipment.find(
      eq =>
        (typed && typed.includes(lettersOnly(eq))) ||
        typedWords.includes(lettersOnly(String(eq).split(/[\s/-]+/)[0]))
    );
    // …then (a different exercise) the option it was last done with (utils/exerciseMemory.js)
    const remembered = ex.id !== supIds[half] ? getLastExerciseSetup(ex.id, history, workoutId)?.equipmentFilter : null;
    const changes = {
      exerciseId: ex.id,
      muscleGroupFilter: ex.muscleGroup || 'All Muscles',
      equipmentFilter:
        namedInSearch ||
        (remembered && exEquipment.includes(remembered) ? remembered : null) ||
        (exEquipment.includes(current.equipment) ? current.equipment : exEquipment[0])
    };
    const exCategory = normalizeSlotCategory(ex.category);
    const allowed = isSuperset ? SUPERSET_HALF_CATEGORIES : categories;
    // A Cluster keeps its type whatever exercise is picked; in SIMPLE mode every slot keeps its type (the program's)
    if (!simple && allowed.includes(exCategory) && exCategory !== current.category && current.category !== 'Cluster') changes.category = exCategory;
    sendHeaderChange(half, changes);
  };

  // A sentence typed or spoken in the search box ("bench press 5 x 6 with 1:30 rest", "superset pushdowns and curls
  // 3 x 12"): exercise(s), then the set count, the reps and the REST, each as its own change, in order
  const sentence = search?.query ? parseExerciseSentence(search.query) : null;
  const applySentence = (half, parsed) => {
    stopListening();
    setSearch(null);
    if (!parsed) return;
    if (parsed.superset) {
      const [a, b] = parsed.exercises;
      if (!isSuperset) onHeaderChange?.({ category: 'Superset' });
      onHeaderChange?.({ supersetExerciseIds: [a.id, b.id] });
      if (parsed.sets || parsed.reps) onHeaderChange?.({ sentenceShape: { sets: parsed.sets, reps: parsed.reps } });
    } else {
      // The exercise is always picked again, so the sets start fresh (their types and weights from the scheme)
      // before the set count and reps change — never copies of whatever was there (a 1 Rep Max set, say)
      handleSearchPick(half, parsed.exercises[0]);
      if (parsed.oneRepMax && !isSuperset) {
        // One max single: one 1 Rep Max set at your calculated 1RM (sets already done stay)
        onHeaderChange?.({ singleMax: true });
      } else if (parsed.scheme) {
        // A named scheme (Pyramid 1RM, Reverse Pyramid, Pyramid, Cluster): rebuilt on it, with its own sets and reps
        onHeaderChange?.({ sentenceShape: { scheme: parsed.scheme } });
      } else if (parsed.sets || parsed.reps) {
        // Rebuilt to that shape from scratch (the matching scheme when there is one) and weighed for those reps
        onHeaderChange?.({ sentenceShape: { sets: parsed.sets, reps: parsed.reps } });
      }
    }
    if (parsed.restSeconds) onHeaderChange?.({ customRestSeconds: parsed.restSeconds });
  };

  // Microphone (utils/speech.js: one recogniser for the whole app). It lights white while listening and goes back the
  // moment listening ends; what you say becomes the search text. It stops when an entry is picked or set up, when the
  // search closes, and when the card goes away.
  // (read after hydration: the server has no speech API, so the first render matches it)
  const SpeechRecognitionApi = useSyncExternalStore(noopSubscribe, speechSupported, () => false) || null;
  const [listening, setListening] = useState(false);
  const speechRef = useRef(null);
  // True while the search text came from speech (typing clears it): only spoken requests enter themselves
  const heardRef = useRef(false);
  // The browser or the phone refused the mic: say so in the search (no prompt ever appears then)
  const [micBlocked, setMicBlocked] = useState(false);
  const startListening = half => {
    speechRef.current?.stop();
    setMicBlocked(false);
    let session = null;
    session = startSpeech({
      onText: text => {
        if (speechRef.current !== session) return;
        heardRef.current = true;
        // Keeps a search opened by the mic shortcut keyboard-free (voice)
        setSearch(prev => ({ half, query: text, voice: prev?.voice }));
      },
      onEnd: error => {
        if (isBlockedError(error)) setMicBlocked(true);
        if (speechRef.current === session) {
          speechRef.current = null;
          setListening(false);
        }
      }
    });
    speechRef.current = session;
    setListening(Boolean(session));
  };
  const stopListening = () => {
    const session = speechRef.current;
    speechRef.current = null;
    session?.stop();
    setListening(false);
  };
  // A search opened by the mic shortcut has no keyboard (the box isn't focused, so it can't close on blur): a tap
  // anywhere outside it closes it
  useEffect(() => {
    if (!search?.voice) return undefined;
    const onDown = e => {
      if (!e.target?.closest?.(`[data-search-zone="${slot.id}"]`)) setSearch(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [search?.voice, slot.id]);
  // The microphone never outlives the search box, nor the card
  useEffect(() => {
    if (!search && speechRef.current) stopListening();
    if (!search) heardRef.current = false;
  }, [search]);
  // A complete spoken request (one that reads as a sentence: SET UP …) enters itself once nothing new has been heard
  // for SPOKEN_ENTER_MS — each new word restarts the wait; typing, or anything that isn't a whole request, doesn't
  useEffect(() => {
    if (!search?.query || !heardRef.current) return undefined;
    const parsed = parseExerciseSentence(search.query);
    if (!parsed) return undefined;
    const half = search.half;
    const timer = setTimeout(() => {
      if (heardRef.current) applySentence(half, parsed);
    }, SPOKEN_ENTER_MS);
    return () => clearTimeout(timer);
  }, [search?.query, search?.half]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      const session = speechRef.current;
      speechRef.current = null;
      session?.stop();
    },
    []
  );

  const searchResults = search?.query ? searchExercises(search.query) : [];

  // The exercises the filters (type, muscle group, equipment) allow for one half, with their short names
  // The exercises the filters allow, one entry per variation family (ex.variationOf): the current exercise, else
  // the family's Standard, else its best-known member stands for the family; the rest are in its VARIATIONS list
  const filteredExercises = half => {
    const { pool, equipment, exId } = pickerState(half);
    const all = pool.filter(ex => equipmentOptionsOf(ex).includes(equipment));
    const shortNames = getUniqueShortExerciseNames(all, equipment);
    const rank = ex =>
      (ex.id === exId ? 0 : 10) + (ex.variation === 'Standard' ? 0 : 4) + (ex.isPriority ? 0 : 2) + (String(ex.id).startsWith('exrx_') ? 1 : 0);
    const best = new Map();
    const familySize = new Map();
    all.forEach(ex => {
      if (!ex.variationOf) return;
      familySize.set(ex.variationOf, (familySize.get(ex.variationOf) || 0) + 1);
      const cur = best.get(ex.variationOf);
      if (!cur || rank(ex) < rank(cur)) best.set(ex.variationOf, ex);
    });
    const list = all.filter(ex => !ex.variationOf || best.get(ex.variationOf)?.id === ex.id);
    return {
      list,
      // How many of the family the filters allow (shown beside its entry)
      familyCountOf: ex => (ex.variationOf ? familySize.get(ex.variationOf) || 1 : 1),
      nameOf: ex => shortNames[ex.id] || stripEquipmentFromExerciseName(ex.name)
    };
  };

  // VARIATIONS of the exercise in one half: one entry per variation name across the whole library, each standing
  // for the member with this half's equipment if there is one (else the first), so picking one keeps the equipment
  // whenever it can
  const variationsOf = half => {
    const { exObj, equipment } = pickerState(half);
    if (!exObj?.variationOf) return [];
    const byName = new Map();
    EXERCISE_LIBRARY.forEach(ex => {
      if (ex.variationOf !== exObj.variationOf || !ex.variation) return;
      const fits = equipmentOptionsOf(ex).includes(equipment);
      const cur = byName.get(ex.variation);
      if (!cur || (fits && !cur.fits) || ex.id === exObj.id) byName.set(ex.variation, { ex, fits: fits || ex.id === exObj.id });
    });
    return [...byName.entries()]
      .map(([variation, { ex, fits }]) => ({ variation, ex, fits }))
      .sort((a, b) =>
        a.variation === 'Standard' ? -1 : b.variation === 'Standard' ? 1 : Number(b.fits) - Number(a.fits) || a.variation.localeCompare(b.variation)
      );
  };

  // Row 1: the exercise's name, which is also the search box. Tapping it lists the exercises the filters allow;
  // typing searches the whole library.
  const renderTitleCell = half => {
    const tag = isSuperset ? (half === 0 ? 'A' : 'B') : '';
    const ariaLabel = isSuperset ? `Exercise ${tag}: tap to search or change` : 'Exercise: tap to search or change';
    const { exObj, equipment } = pickerState(half);
    const { list, nameOf } = filteredExercises(half);
    const title = (list.some(ex => ex.id === exObj.id) ? nameOf(exObj) : stripEquipmentFromExerciseName(exObj.name)) || exObj.name;
    const showEquipment = equipment && equipment !== 'Bodyweight' && !isBandEquipment(equipment);
    const cellBase = {
      ...headerSelectStyle,
      gridColumn: '1 / 13',
      gridRow: 1,
      height: '44px',
      padding: '0 10px',
      fontSize: '14px'
    };
    if (search?.half !== half) {
      const showDelete = Boolean(onRemove) && half === 0;
      // 1RM box on the left of the row (same estimate as History's PRs and the weight pop-up's 1RM box):
      // LAST = last logged session of the exercise; NOW = this exercise's sets here; PR = best ever logged
      const exSets = (isSuperset ? slot.supersetSetsByExercise?.[half] : slot.sets) || [];
      const lastLogged = getLastLoggedSessionForExercise(exObj.id, history, workoutId);
      const lastSession = lastLogged?.sets || [];
      const lastDone = lastSession.filter(st => st && st.completed && Number(st.weight) > 0);
      const lastInfo = best1RM(lastDone.length > 0 ? lastDone : lastSession);
      // Timer sets count seconds, not reps
      const nowInfo = schemes[half] === 'Timer' ? { value: 0, calculated: false } : best1RM(exSets, exObj.id, equipment);
      const prInfoHeader = getBestHistory1RMInfo(exObj.id, history);
      const last1RM = lastInfo.value;
      const now1RM = nowInfo.value;
      const pr1RM = prInfoHeader.best;
      // * = calculated from reps (not lifted for 1 rep)
      const statCell = (label, value, color = '#BDBDBD', calculated = false, linkId = null) => {
        const link = value > 0 && linkId && onOpenHistoryWorkout ? linkId : null;
        const Cell = link ? 'button' : 'div';
        return (
        <Cell
          {...(link
            ? {
                type: 'button',
                className: 'kinetic-btn',
                'aria-label': `${label} ${oneRepMaxLabel(value, calculated)}: open that workout in History`,
                onClick: () => onOpenHistoryWorkout(link)
              }
            : {})}
          style={{
            border: 'none',
            backgroundColor: 'transparent',
            padding: 0,
            fontFamily: 'inherit',
            cursor: link ? 'pointer' : 'default',
            flex: '1 1 0',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            borderLeft: '1px solid var(--dp-color-rule)'
          }}
        >
          <span style={{ fontSize: '11px', fontWeight: 500, color: '#9A9A9A', lineHeight: 1 }}>{label}</span>
          {/* The asterisk hangs off the number's corner so three values still fit side by side */}
          <span
            aria-label={value > 0 ? oneRepMaxLabel(value, calculated) : 'none'}
            style={{ position: 'relative', fontSize: '13px', fontWeight: 500, color: value > 0 ? color : '#8A8A8A', lineHeight: 1.2, marginTop: '2px' }}
          >
            {value > 0 ? value : '—'}
            {value > 0 && calculated && (
              <span aria-hidden="true" style={{ position: 'absolute', left: '100%', top: '-3px', fontSize: '11px', lineHeight: 1 }}>
                *
              </span>
            )}
          </span>
        </Cell>
        );
      };
      return (
        <>
          <div style={{ position: 'relative', gridColumn: simple ? '1 / 13' : '5 / 13', gridRow: 1, minWidth: 0, display: 'flex' }}>
          <button
            type="button"
            aria-label={ariaLabel}
            onClick={() => setSearch({ half, query: '' })}
            style={{
              ...cellBase,
              gridColumn: 'auto',
              gridRow: 'auto',
              flex: '1 1 auto',
              minWidth: 0,
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: SpeechRecognitionApi ? '0 44px 0 8px' : '0 8px',
              fontSize: '13px',
              textAlign: 'left',
              overflow: 'hidden'
            }}
          >
            {tag && <span style={{ color: half === 0 ? 'var(--dp-color-accent)' : '#BDBDBD', flexShrink: 0 }}>{tag}</span>}
            {/* Up to two lines, then … */}
            <span
              style={{
                flex: '1 1 auto',
                minWidth: 0,
                overflow: 'hidden',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                lineHeight: 1.15,
                wordBreak: 'break-word',
                // The exercise's title is the card's one red element (red is one per component): in a superset only
                // A's title is red, B's is white
                color: half === 1 ? '#FFFFFF' : 'var(--cr-red-text)'
              }}
            >
              {title.toUpperCase()}
              {showEquipment && <span style={{ color: '#9A9A9A', fontSize: '11px' }}> · {equipment.toUpperCase()}</span>}
            </span>
            {prFlags[half] && <PrBadge marginRight="0" />}
            <span style={{ color: '#9A9A9A', display: 'flex', flexShrink: 0 }}>
              <SearchGlyph />
            </span>
          </button>
          {/* Shortcut: say the exercise straight away (opens the search and starts listening) */}
          {SpeechRecognitionApi && (
            <button
              type="button"
              className="kinetic-btn"
              aria-label="Say the exercise, e.g. bench press 5 sets of 6"
              onClick={() => {
                // voice: the search opens without focusing the box, so no keyboard comes up
                setSearch({ half, query: '', voice: true });
                startListening(half);
              }}
              style={{ ...micButtonStyle(false), position: 'absolute', right: showDelete ? '46px' : '2px', top: '2px', bottom: '2px' }}
            >
              <MicGlyph />
            </button>
          )}
          {/* Delete the exercise: a grey ✕ at the card's top right (the host asks first) */}
          {showDelete && (
            <button
              type="button"
              className="kinetic-btn"
              aria-label={removeLabel || 'Delete exercise'}
              onClick={() => onRemove()}
              style={{
                flex: '0 0 44px',
                width: '44px',
                height: '44px',
                border: 'none',
                borderLeft: '1px solid var(--dp-color-rule)',
                backgroundColor: '#1C1C1C',
                color: '#9A9A9A',
                fontSize: '16px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              ✕
            </button>
          )}
          </div>
          {!simple && (
          <div
            role="group"
            aria-label={`1 rep max (an asterisk means calculated from reps): last session ${last1RM ? oneRepMaxLabel(last1RM, lastInfo.calculated) : 'none'}, now ${now1RM ? oneRepMaxLabel(now1RM, nowInfo.calculated) : 'none'}, record ${pr1RM ? oneRepMaxLabel(pr1RM, prInfoHeader.calculated) : 'none'}`}
            style={{
              gridColumn: '1 / 5',
              gridRow: 1,
              height: '44px',
              boxSizing: 'border-box',
              backgroundColor: '#1C1C1C',
              ...SHARED_CELL_BORDER,
              display: 'flex',
              alignItems: 'stretch'
            }}
          >
            {statCell('LAST', last1RM, undefined, lastInfo.calculated, lastLogged?.workoutId)}
            {/* NOW turns green once it beats the record */}
            {statCell('NOW', now1RM, pr1RM > 0 && now1RM > pr1RM ? '#FFFFFF' : '#FFFFFF', nowInfo.calculated)}
            {statCell('PR', pr1RM, 'var(--dp-color-accent)', prInfoHeader.calculated, prInfoHeader.workoutId)}
          </div>
          )}
        </>
      );
    }
    return (
      <div data-search-zone={slot.id} style={{ position: 'relative', gridColumn: cellBase.gridColumn, gridRow: cellBase.gridRow, minWidth: 0 }}>
      <input
        type="search"
        aria-label={isSuperset ? `Search exercises (${tag})` : 'Search exercises'}
        placeholder={`SEARCH · ${title.toUpperCase()}`}
        // Opened by the mic shortcut (voice): no focus, so no keyboard
        autoFocus={!search.voice}
        // Tapping the box brings the keyboard, which takes over from the app's mic
        onFocus={() => {
          if (!search.voice) return;
          stopListening();
          setSearch(prev => (prev ? { ...prev, voice: false } : prev));
        }}
        enterKeyHint="search"
        // The OS's autocorrect "fixes" gym words (RDL, skullcrusher, pushdown); the search corrects typos itself
        // against the exercise library (utils/exerciseSearch.js correctQuery)
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        value={search.query}
        onChange={e => {
          heardRef.current = false;
          setSearch({ half, query: e.target.value });
        }}
        onBlur={() => setSearch(null)}
        onKeyDown={e => {
          if (e.key === 'Escape') setSearch(null);
          if (e.key === 'Enter' && sentence) {
            applySentence(half, sentence);
            return;
          }
          const first = search.query.trim() ? searchResults[0] : list[0];
          if (e.key === 'Enter' && first) handleSearchPick(half, first);
        }}
        style={{
          ...cellBase,
          cursor: 'text',
          outline: 'none',
          border: '2px solid var(--dp-color-accent)',
          textTransform: 'none',
          fontFamily: 'inherit',
          // 16 px so iOS doesn't zoom into the field
          fontSize: '16px',
          width: '100%',
          boxSizing: 'border-box',
          display: 'block',
          paddingRight: `${8 + (SpeechRecognitionApi ? 44 : 0) + (search.query ? 40 : 0)}px`
        }}
      />
      {/* Clear what was typed or heard (keeps the box open) */}
      {search.query && (
        <button
          type="button"
          className="kinetic-btn"
          aria-label="Clear the search"
          onPointerDown={e => e.preventDefault()}
          onMouseDown={e => e.preventDefault()}
          onClick={() => {
            heardRef.current = false;
            setSearch(prev => ({ half, query: '', voice: prev?.voice }));
          }}
          style={{
            position: 'absolute',
            right: SpeechRecognitionApi ? '46px' : '2px',
            top: '2px',
            bottom: '2px',
            width: '40px',
            border: 'none',
            background: 'transparent',
            color: '#BDBDBD',
            fontSize: '16px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          ✕
        </button>
      )}
      {SpeechRecognitionApi && (
        <button
          type="button"
          className="kinetic-btn"
          aria-label={listening ? 'Stop listening' : 'Say the exercise, e.g. bench press 5 sets of 6'}
          aria-pressed={listening}
          // Keep focus in the search box (it closes when it loses focus)
          onPointerDown={e => e.preventDefault()}
          onMouseDown={e => e.preventDefault()}
          onClick={() => (listening ? stopListening() : startListening(half))}
          style={{ ...micButtonStyle(listening), position: 'absolute', right: '2px', top: '2px', bottom: '2px' }}
        >
          <MicGlyph />
        </button>
      )}
      </div>
    );
  };

  const renderSearchResults = half => {
    if (search?.half !== half) return null;
    const currentId = supIds[half];
    const hintStyle = { padding: '12px', fontSize: '11px', fontWeight: 500, color: '#9A9A9A' };
    const typed = search.query.trim() !== '';
    const { list, nameOf } = filteredExercises(half);
    const results = typed ? searchResults : list;
    const { familyCountOf } = filteredExercises(half);
    // Untyped: the current exercise's VARIATIONS come first (tap one to switch), then the filters' list
    const variations = typed ? [] : variationsOf(half);
    const familyName = variations.length > 1 ? getVariationFamily(EXERCISE_MAP[currentId]?.variationOf)?.name : null;
    return (
      <div
        role="listbox"
        data-search-zone={slot.id}
        aria-label={typed ? 'Exercise search results' : 'Exercises matching the filters'}
        // Keep focus in the search box while a result is tapped
        onMouseDown={e => e.preventDefault()}
        style={{
          position: 'absolute',
          top: '44px',
          left: 0,
          right: 0,
          zIndex: 40,
          maxHeight: '300px',
          overflowY: 'auto',
          backgroundColor: '#000000',
          border: '2px solid var(--dp-color-accent)',
          boxShadow: '0 12px 24px rgba(0, 0, 0, 0.6)'
        }}
      >
        {micBlocked && (
          <div
            role="status"
            style={{
              padding: '12px',
              backgroundColor: '#1C1C1C',
              borderBottom: '1px solid var(--dp-color-rule)',
              color: 'var(--cr-red-text)',
              fontFamily: 'var(--dp-typography-face)',
              fontSize: '13px',
              lineHeight: 1.35
            }}
          >
            The microphone is blocked for this browser. Allow it in your phone&apos;s Settings, then try again.
          </div>
        )}
        {familyName && (
          <>
            <div style={{ ...hintStyle, padding: '8px 12px' }}>VARIATIONS · {familyName.toUpperCase()}</div>
            {variations.map(({ variation, ex, fits }) => (
              <button
                key={`var_${ex.id}`}
                type="button"
                role="option"
                aria-selected={ex.id === currentId}
                onClick={() => handleSearchPick(half, ex)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  width: '100%',
                  minHeight: '40px',
                  textAlign: 'left',
                  padding: '8px 12px',
                  backgroundColor: ex.id === currentId ? '#2A2A2A' : 'transparent',
                  border: 'none',
                  borderBottom: '1px solid var(--dp-color-rule)',
                  cursor: 'pointer'
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 500, color: '#FFFFFF', textTransform: 'uppercase' }}>
                  {variation}
                </span>
                {/* Only exists with other equipment: picking it switches the equipment too */}
                {!fits && (
                  <span style={{ fontSize: '11px', fontWeight: 500, color: '#9A9A9A', textTransform: 'uppercase', flexShrink: 0 }}>
                    {equipmentOf(ex)}
                  </span>
                )}
              </button>
            ))}
          </>
        )}
        {!typed && <div style={{ ...hintStyle, padding: '8px 12px' }}>MATCHING YOUR FILTERS · TYPE TO SEARCH ALL</div>}
        {typed && sentence && (
          <button
            type="button"
            role="option"
            aria-selected={false}
            onClick={() => applySentence(half, sentence)}
            style={{
              display: 'block',
              width: '100%',
              textAlign: 'left',
              padding: '10px 12px',
              backgroundColor: '#2A2A2A',
              border: 'none',
              borderBottom: '1px solid var(--dp-color-rule)',
              cursor: 'pointer'
            }}
          >
            <span style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: '#9A9A9A', letterSpacing: '0.1em' }}>
              SET UP
            </span>
            <span style={{ display: 'block', fontSize: '14px', fontWeight: 500, color: '#FFFFFF', marginTop: '2px' }}>
              {describeSentence(sentence, ex => stripEquipmentFromExerciseName(ex.name) === ex.name ? ex.name : `${stripEquipmentFromExerciseName(ex.name)} (${equipmentOf(ex)})`)}
            </span>
          </button>
        )}
        {results.length === 0 ? (
          sentence ? null : <div style={hintStyle}>NO MATCHING EXERCISES</div>
        ) : (
          results.map(ex => (
            <button
              key={ex.id}
              type="button"
              role="option"
              aria-selected={ex.id === currentId}
              onClick={() => handleSearchPick(half, ex)}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '9px 12px',
                backgroundColor: ex.id === currentId ? '#1E1E22' : 'transparent',
                border: 'none',
                borderBottom: '1px solid var(--dp-color-rule)',
                cursor: 'pointer'
              }}
            >
              <span style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#FFFFFF', textTransform: 'uppercase' }}>
                {typed ? stripEquipmentFromExerciseName(ex.name) : nameOf(ex)}
              </span>
              <span
                style={{
                  display: 'block',
                  fontSize: '11px',
                  fontWeight: 500,
                  color: '#9A9A9A',
                  textTransform: 'uppercase',
                  marginTop: '2px'
                }}
              >
                {[
                  equipmentOf(ex),
                  ex.muscleGroup,
                  ex.category,
                  !typed && familyCountOf(ex) > 1 ? `${familyCountOf(ex)} VARIATIONS` : null
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
          ))
        )}
      </div>
    );
  };

  // A SETS or REPS box in the scheme row: type a number (applied when the box loses focus, or on Enter).
  // Pyramids (and Timer reps) read a grey NA.

  // Row 1: exercise name / search. Row 2: TYPE | MUSCLE GROUP | EQUIPMENT. Row 3: SCHEME | SETS | REPS.
  // Supersets render this twice (A, B); their SETS count is for both exercises.
  const renderHeaderBlock = half => {
    const { exId, category, availMuscles, muscle, pool, equipment, scheme } = pickerState(half);
    // Every equipment type is always offered, whatever the type / muscle filters say
    const equipmentOptions = getAllEquipmentFilterOptions().includes(equipment)
      ? getAllEquipmentFilterOptions()
      : [equipment, ...getAllEquipmentFilterOptions()];
    const hasEquipment = (ex, eq) => equipmentOptionsOf(ex).includes(eq);
    const typeOptionsForPick = isSuperset ? SUPERSET_HALF_CATEGORIES : categories;

    // New equipment → keep the exercise if it allows it; otherwise the most similar exercise that uses it.
    // The muscle group is kept whenever possible: same type + same muscle group, then the same muscle group in
    // another type, then whatever the filters show, and only if none of those has the equipment, anywhere.
    const handleEquipmentChange = nextEquipment => {
      const current = EXERCISE_MAP[exId];
      if (hasEquipment(current, nextEquipment)) {
        sendHeaderChange(half, { equipmentFilter: nextEquipment });
        return;
      }
      const otherId = isSuperset ? supIds[1 - half] : null;
      const withEquipment = EXERCISE_LIBRARY.filter(
        ex =>
          ex.id !== otherId &&
          hasEquipment(ex, nextEquipment) &&
          typeOptionsForPick.includes(normalizeSlotCategory(ex.category))
      );
      const currentGroup = current?.muscleGroup;
      const tiers = [
        withEquipment.filter(ex => ex.muscleGroup === currentGroup && normalizeSlotCategory(ex.category) === category),
        withEquipment.filter(ex => ex.muscleGroup === currentGroup),
        pool.filter(ex => ex.id !== otherId && hasEquipment(ex, nextEquipment)),
        withEquipment
      ];
      const candidates = tiers.find(tier => tier.length > 0) || [];
      const next = EXERCISE_MAP[findClosestExerciseInPool(exId, candidates)];
      if (!next) return;
      const changes = { equipmentFilter: nextEquipment, exerciseId: next.id };
      // Keep the muscle filter (incl. umbrellas like Legs / All Muscles) unless the new exercise falls outside it
      if (!doesExerciseInteractWithMuscleGroup(next, muscle)) changes.muscleGroupFilter = next.muscleGroup || 'All Muscles';
      else changes.muscleGroupFilter = muscle;
      const nextCategory = normalizeSlotCategory(next.category);
      if (nextCategory !== category && category !== 'Cluster' && typeOptionsForPick.includes(nextCategory)) changes.category = nextCategory;
      sendHeaderChange(half, changes);
    };
    const tag = isSuperset ? (half === 0 ? 'A ' : 'B ') : '';
    // A superset's type menus read SUPERSET; picking any other type ends the superset: this exercise stays as a
    // normal exercise of that type and the other one is removed
    const typeOptions = isSuperset ? ['Superset', ...SUPERSET_HALF_CATEGORIES] : categories;
    return (
      <div
        key={half}
        style={{
          position: 'relative',
          display: 'grid',
          // 12 columns: row 1 = title (8) + 1RM box (4); row 2 = TYPE (4) | MUSCLE (3) | EQUIPMENT (3) | REST (2)
          gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
          gridTemplateRows: simple ? '44px' : '44px 40px',
          gap: 0,
          minWidth: 0,
          ...(half === 1 ? { borderTop: '1px solid var(--dp-color-rule)' } : {}),
          ...(half === supIds.length - 1 ? { borderBottom: '1px solid var(--dp-color-rule)' } : {})
        }}
      >
        {renderTitleCell(half)}

        {/* Row 2 (filters + REST): not in SIMPLE mode */}
        {!simple && (
        <>
        <select
          aria-label={`${tag}Exercise Category`.trim()}
          value={isSuperset ? 'Superset' : category}
          onChange={e => {
            if (isSuperset) {
              if (!isSupersetCategory(e.target.value)) onHeaderChange?.({ endSuperset: 1 - half, category: e.target.value });
              return;
            }
            sendHeaderChange(half, { category: e.target.value });
          }}
          className="kinetic-filter-select"
          style={{ ...headerSelectStyle, gridColumn: '1 / 5', gridRow: 2 }}
        >
          {typeOptions.map(cat => (
            <option key={cat} value={cat}>
              {cat.toUpperCase()}
            </option>
          ))}
        </select>

        <select
          aria-label={`${tag}Muscle Group Filter`.trim()}
          value={muscle}
          onChange={e => sendHeaderChange(half, { muscleGroupFilter: e.target.value })}
          className="kinetic-filter-select"
          style={{ ...headerSelectStyle, gridColumn: '5 / 8', gridRow: 2 }}
        >
          {availMuscles.map(mg => (
            <option key={mg} value={mg}>
              {mg.toUpperCase()}
            </option>
          ))}
        </select>

        <select
          aria-label={isSuperset ? `Superset Exercise ${half + 1} Equipment` : 'Exercise Equipment'}
          value={equipment}
          onChange={e => handleEquipmentChange(e.target.value)}
          className="kinetic-filter-select"
          style={{ ...headerSelectStyle, gridColumn: '8 / 11', gridRow: 2 }}
        >
          {equipmentOptions.map(eq => (
            <option key={eq} value={eq}>
              {eq.toUpperCase()}
            </option>
          ))}
        </select>

        {/* REST: this exercise's rest after a set (slot.customRestSeconds; empty = the session's rest bar setting,
            sessionRestSeconds). A readout — caps REST over the time it will actually rest — with the select invisible
            on top, so the number is always in view */}
        <div
          style={{
            ...headerSelectStyle,
            gridColumn: '11 / 13',
            gridRow: 2,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '1px',
            padding: '0 2px'
          }}
        >
          <span style={{ fontSize: '9px', fontWeight: 500, letterSpacing: '0.1em', color: '#9A9A9A', lineHeight: 1 }}>REST</span>
          <span style={{ fontSize: '15px', fontWeight: 500, color: '#FFFFFF', fontFamily: 'var(--cr-face-display)', lineHeight: 1.1 }}>
            {formatRest(slot.customRestSeconds || sessionRestSeconds || 90)}
          </span>
          <select
            aria-label={`Rest after each set of this exercise: ${slot.customRestSeconds ? formatRest(slot.customRestSeconds) : `the session rest, ${formatRest(sessionRestSeconds || 90)}`}`}
            value={slot.customRestSeconds || ''}
            onChange={e => onHeaderChange?.({ customRestSeconds: Number(e.target.value) || null })}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', fontSize: '16px' }}
          >
            <option value="">{`SESSION (${formatRest(sessionRestSeconds || 90)})`}</option>
            {EXERCISE_REST_OPTIONS.map(sec => (
              <option key={sec} value={sec}>
                {formatRest(sec)}
              </option>
            ))}
          </select>
        </div>
        </>
        )}

        {renderSearchResults(half)}
      </div>
    );
  };


  // A set's type, weight or reps cell with its own lock on the LEFT (set.lockType / lockWeight / lockReps).
  // RECALCULATE never changes a locked value; see handleRecalculateSlotWeights. Without onToggleSetLock the cell is
  // just the value.
  const withSetLock = (exIdx, st, field, cellBg, valueEl, setIdx = 0) => {
    if (!onToggleSetLock) {
      // No padlocks (SIMPLE): the cell itself shows a value fill — the held cell once it's ready to drag, and every
      // row it will fill (iPhones can't buzz from a web page, so this outline is the cue)
      const vfSimple = valueFillPreview(exIdx, setIdx, field, st);
      return vfSimple ? React.cloneElement(valueEl, { style: { ...valueEl.props.style, ...FILL_OUTLINE } }) : valueEl;
    }
    // Type and reps are locked by default (not set = locked; a padlock opened by hand is false)
    const ownLocked = Boolean({ weight: st.lockWeight, reps: st.lockReps ?? true, type: st.lockType ?? true, intensity: st.lockIntensity }[field]);
    // Dragging from a padlock: the rows it covers show the lock state they will get
    const lockPreview = fillDrag.preview(exIdx, setIdx, field);
    const lockFill = lockPreview?.kind === 'lock' ? lockPreview : null;
    const locked = lockFill ? lockFill.payload.target : ownLocked;
    const vf = valueFillPreview(exIdx, setIdx, field, st);
    // (the held cell too, as soon as it is ready to drag)
    const valueFill = vf || null;
    const label = field === 'weight' ? 'weight' : field === 'reps' ? 'reps' : field === 'intensity' ? 'intensity' : 'set type';
    // One box (the cell's border and background): the padlock sits inside on the left, the value fills the rest
    const innerValue = React.cloneElement(valueEl, {
      style: {
        ...valueEl.props.style,
        borderTop: 'none',
        borderLeft: 'none',
        borderRight: 'none',
        borderBottom: 'none',
        backgroundColor: 'transparent',
        width: 'auto',
        minWidth: 0,
        flex: '1 1 auto',
        paddingLeft: 0,
        paddingRight: 0
      }
    });
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'stretch',
          minWidth: 0,
          height: '44px',
          boxSizing: 'border-box',
          backgroundColor: cellBg,
          ...SHARED_CELL_BORDER,
          ...(lockFill || valueFill ? FILL_OUTLINE : null)
        }}
      >
        <button
          type="button"
          aria-pressed={ownLocked}
          aria-label={`${ownLocked ? 'Unlock' : 'Lock'} ${label} of set ${st.setNumber}. Hold, then drag up or down to do the same to other sets`}
          title={ownLocked ? `${label} locked: RECALCULATE won't change it` : `Lock ${label}`}
          // Touch / mouse: a tap toggles it on release; held still for LOCK_HOLD_MS, then dragged, it carries the same lock
          // state over other rows (useFillDrag); a scroll started on it changes nothing. The click event is only used by
          // the keyboard (detail 0).
          {...fillDrag.sourceProps({ exIdx, setIdx, field, kind: 'lock', payload: { target: !ownLocked } })}
          onClick={e => {
            if (e.detail === 0 && !fillDrag.consumeClick()) onToggleSetLock({ exIdx, set: st, field });
          }}
          style={{
            // The page still scrolls from a padlock: a drag across rows needs a held press first (useFillDrag)
            touchAction: 'pan-y',
            flex: `0 0 ${LOCK_COL_PX}px`,
            height: '100%',
            boxSizing: 'border-box',
            padding: '0 0 0 5px',
            border: 'none',
            backgroundColor: 'transparent',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start'
          }}
        >
          <LockIcon locked={locked} color={locked ? 'var(--dp-color-accent)' : '#8A8A8A'} />
        </button>
        {innerValue}
      </div>
    );
  };

  const renderSetRow = ({ exIdx, exId, set: st, setIdx }) => {
    const rowScheme = schemes[exIdx] || schemes[0];
    const isTimerScheme = rowScheme === 'Timer';
    // Band exercises are loaded by band colour (RED / PURPLE) instead of weight
    const isBandSet = isBandEquipment(pickerState(exIdx).equipment);
    const bandColor = getSetBandColor(st);
    const exObj = EXERCISE_MAP[exId] || EXERCISE_LIBRARY[0];
    const curType = normalizeSetType(st.type);
    // LAST = what this set weighed in the last logged session of the exercise (completed sets when there were
    // any; the same set number, else that session's last set). Never logged = 0.
    const lastSession = getLastLoggedSessionForExercise(exId, history, workoutId);
    const lastSessionSets = lastSession?.sets || [];
    // The weight pop-up names it by that session's date: "11/19 SET" (MM/DD)
    const lastDate = Number.isFinite(lastSession?.timeMs) && lastSession.timeMs > 0 ? new Date(lastSession.timeMs) : null;
    const lastDateLabel = lastDate
      ? `${String(lastDate.getMonth() + 1).padStart(2, '0')}/${String(lastDate.getDate()).padStart(2, '0')} SET`
      : 'LAST SET';
    const lastDoneSets = lastSessionSets.filter(s => s && s.completed && Number(s.weight) > 0);
    const lastPool = lastDoneSets.length > 0 ? lastDoneSets : lastSessionSets;
    const lastSet = lastPool[Math.min(setIdx, lastPool.length - 1)];
    const lastW = lastSet ? Math.max(0, Number(lastSet.weight) || 0) : 0;
    const timerMMSS = isTimerScheme ? st.timerStr ?? getSetTimerMMSS(st, true) : '';
    const lastTimerDisplay = isTimerScheme ? getLastLoggedTimerDisplay(exId, st, setIdx, lastW, history) : '';
    // Logged PR for the weight pop-up's 1RM box (and the History workout it came from)
    const prInfo = getBestHistory1RMInfo(exId, history);
    // A set without a stored number (older saves) shows its position
    const setNo = Number(st.setNumber) > 0 ? st.setNumber : setIdx + 1;
    const setNumText = isSuperset ? `${exIdx === 0 ? 'A' : 'B'}${setNo}` : `${setNo}`;
    // Done sets recede (a step darker than the tile); the ✓ circle fills white
    // Sets still to do sit darker; a done set lights up a step (the whole card mutes once every set is done)
    const cellBg = st.completed ? '#262626' : '#121212';
    // A set marked done (✓) stays where it is (no drag); locks on its values don't stop it moving
    const setLocked = Boolean(st.completed);
    // The sets after this one in the exercise that a pop-up's "ALSO SETS" may write to: not done, not locked
    const laterSetsFor = field => {
      const list = (isSuperset ? slot.supersetSetsByExercise?.[exIdx] : slot.sets) || [];
      const idx = list.findIndex(x => x?.id === st.id);
      if (idx < 0) return [];
      const lockKey = { weight: 'lockWeight', reps: 'lockReps', intensity: 'lockIntensity' }[field];
      return list
        .map((x, i) => ({ x, number: i + 1 }))
        .slice(idx + 1)
        .filter(({ x }) => x && !x.completed && !(lockKey && x[lockKey]))
        .map(({ x, number }) => ({ id: x.id, number, set: x }));
    };
    const editValue = (mode, currentValue) =>
      onEditSetValue?.({
        mode,
        exIdx,
        set: st,
        exercise: exObj,
        currentValue,
        laterSets: mode === 'reps' || mode === 'timer' ? laterSetsFor('reps') : []
      });

    return (
      <div
        key={`${exIdx}_${st.id}`}
        data-set-reorder={`${exIdx}:${setIdx}`}
        style={{
          display: 'grid',
          gridTemplateColumns: '34px minmax(0, 1fr) 34px',
          gap: 0,
          alignItems: 'stretch',
          backgroundColor: '#1C1C1C',
          // Held set lifts and follows the finger; the landing set is outlined
          ...setDragStyle(`${exIdx}:${setIdx}`)
        }}
      >
        <DragNumberBadge
          label={setNumText}
          color={isSuperset && exIdx === 0 ? 'var(--dp-color-accent)' : '#FFFFFF'}
          height="100%"
          bg={cellBg}
          // SIMPLE: sets aren't reordered (exercise cards still are), so the number is plain
          grip={!simple}
          title={simple ? `Set ${setNumText}` : setLocked ? 'Done set: untick it to move it' : 'Hold for a second, then drag to rearrange the set'}
          aria-label={simple ? `Set ${setNumText}` : setLocked ? `Set ${setNumText} is done and can't be moved` : `Hold, then drag to reorder set ${setNumText}`}
          {...setHandleProps(`${exIdx}:${setIdx}`, { disabled: setLocked || simple })}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 0, minWidth: 0 }}>
          {/* Superset: every set is labelled with its exercise (shortened name) so A and B sets are easy to tell apart */}
          {isSuperset && (
            <div
              style={{
                fontSize: '11px',
                fontWeight: 500,
                color: exIdx === 0 ? 'var(--dp-color-accent)' : '#BDBDBD',
                backgroundColor: cellBg,
                ...SHARED_CELL_BORDER,
                padding: '3px 8px',
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                lineHeight: 1.15
              }}
            >
              {`SUPERSET ${setIdx + 1} · ${exIdx === 0 ? 'A' : 'B'}: `}
              {stripEquipmentFromExerciseName(exObj.name)}
            </div>
          )}

          {/* Set Type, weight, REPS/TIMER, ✓ (LAST and the 1RM box live in the weight pop-up) */}
          <div
            style={{
              display: 'grid',
              // Set type, weight and reps share the width equally; with locks the ✓ is 40 px (13 px weights, 11 px types
              // so they fit beside their padlocks), else 52 px
              // + an INTENSITY cell after reps when the program uses intensity (not on Timer sets)
              // Every value cell is the same width, with a caps label over its value (TYPE, LB, REPS, the scale)
              gridTemplateColumns: `repeat(${(showIntensity && !isTimerScheme ? 4 : 3) - (simple ? 1 : 0)}, minmax(0, 1fr)) ${
                onToggleSetLock ? '40px' : '52px'
              }`,
              gap: 0,
              alignItems: 'stretch'
            }}
          >
            {/* Set type dropdown (with its lock): picking a type re-works the set's weight and reps
                (handleUpdateSetType); a locked type is kept by RECALCULATE */}
            {!simple && withSetLock(exIdx, st, 'type', cellBg,
            <div style={{ ...setCellStyle(cellBg), position: 'relative', overflow: 'hidden' }}>
              <span style={cellLabelStyle}>TYPE</span>
              <span
                style={{
                  ...cellValueStyle('#FFFFFF', onToggleSetLock ? '10px' : '11px'),
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  textTransform: 'uppercase'
                }}
              >
                {(showIntensity && !isTimerScheme ? SET_TYPE_SHORT_LABELS[curType] : SET_TYPE_LABELS[curType]) ||
                  String(curType).toUpperCase()}
              </span>
              {/* The dropdown covers the whole cell (invisible), so the cell itself is the tap target */}
              <select
                aria-label={`Set ${setNumText} type`}
                value={curType}
                onChange={e =>
                  onChangeSetType
                    ? onChangeSetType({ exIdx, set: st, type: e.target.value })
                    : editValue('type', e.target.value)
                }
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  opacity: 0,
                  cursor: 'pointer',
                  fontSize: '16px',
                  border: 'none',
                  appearance: 'none',
                  WebkitAppearance: 'none'
                }}
              >
                {SET_TYPES_LIST.map(type => (
                  <option key={type} value={type}>
                    {SET_TYPE_LABELS[type] || type.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>, setIdx
            )}

            {isBandSet ? (
            <button
              type="button"
              aria-label={`Band colour: ${bandColor}. Tap to switch`}
              onClick={() =>
                onSetBandColor?.({
                  exIdx,
                  set: st,
                  color: BAND_COLORS[(BAND_COLORS.indexOf(bandColor) + 1) % BAND_COLORS.length]
                })
              }
              style={{ ...setCellStyle(cellBg), cursor: 'pointer', overflow: 'hidden' }}
            >
              {/* The band's colour is a small swatch beside the label; the name is white text, so red text keeps
                  meaning "warning / overdue" (two bands: two swatches, "RED+PURPLE") */}
              <span style={{ ...cellLabelStyle, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                {getBandParts(bandColor).length > 1 ? 'BANDS' : 'BAND'}
                {getBandParts(bandColor).map(part => (
                  <span
                    key={part}
                    aria-hidden="true"
                    style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: BAND_COLOR_HEX[part] || '#FFFFFF', flexShrink: 0 }}
                  />
                ))}
              </span>
              <span style={{ ...cellValueStyle('#FFFFFF', getBandParts(bandColor).length > 1 ? '11px' : '15px'), whiteSpace: 'nowrap' }}>
                {getBandParts(bandColor).map(part => part.toUpperCase()).join('+')}
              </span>
            </button>
            ) : withSetLock(exIdx, st, 'weight', cellBg,
            <button
              type="button"
              aria-label={`Weight ${st.weight} lb${prSetIds.includes(st.id) ? ', the set that made the personal record' : ''}. Tap to change`}
              {...valueFillProps(exIdx, setIdx, 'weight', st, st.weight)}
              onClick={() =>
                !fillDrag.consumeClick() &&
                onEditWeight?.({
                  exIdx,
                  set: st,
                  exercise: exObj,
                  exerciseId: exObj.id,
                  equipment: pickerState(exIdx).equipment,
                  // The equivalent set of the last session: its weight × reps (timers: the time); never logged = —
                  lastDisplay: isTimerScheme ? lastTimerDisplay : lastSet ? `${lastW} × ${Number(lastSet.reps) || 0}` : '—',
                  lastLabel: lastDateLabel,
                  // Tapping it opens that session in History
                  lastWorkoutId: lastSet ? lastSession?.workoutId || null : null,
                  showOneRepMax: !isTimerScheme,
                  setReps: st.reps,
                  // This exercise's sets in the session, for the pop-up's CURRENT (session) 1RM
                  sessionSets: (isSuperset ? slot.supersetSetsByExercise?.[exIdx] : slot.sets) || [],
                  prValue: prInfo.best,
                  prCalculated: prInfo.calculated,
                  prWorkoutId: prInfo.workoutId,
                  laterSets: laterSetsFor('weight')
                })
              }
              style={{ ...setCellStyle(cellBg), cursor: 'pointer', overflow: 'hidden' }}
            >
              {/* The weight under its unit; the set that made a PR (History editor) carries a PR tag */}
              {prSetIds.includes(st.id) ? (
                <span style={{ ...cellLabelStyle, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  LB <PrBadge marginRight="0" />
                </span>
              ) : (
                <span style={cellLabelStyle}>LB</span>
              )}
              <span style={cellValueStyle('var(--dp-color-accent)', onToggleSetLock ? '12px' : '15px')}>
                {valueFillPreview(exIdx, setIdx, 'weight', st)?.payload.value ?? st.weight}
              </span>
            </button>, setIdx
            )}

            {(() => {
              const repsField = isTimerScheme ? 'timer' : 'reps';
              const repsPreview = valueFillPreview(exIdx, setIdx, repsField, st);
              const repsButton = (
                <button
                  type="button"
                  aria-label={isTimerScheme ? 'Timer' : 'Reps'}
                  {...valueFillProps(exIdx, setIdx, repsField, st, isTimerScheme ? timerMMSS : st.reps)}
                  onClick={() => !fillDrag.consumeClick() && editValue(isTimerScheme ? 'timer' : 'reps', isTimerScheme ? timerMMSS : st.reps)}
                  style={{
                    ...setCellStyle(cellBg),
                    color: '#FFFFFF',
                    cursor: 'pointer',
                    // (a timer has no lock wrapper: the outline goes on the cell itself)
                    ...(isTimerScheme && repsPreview ? FILL_OUTLINE : null)
                  }}
                >
                  <span style={cellLabelStyle}>{isTimerScheme ? 'TIMER' : 'REPS'}</span>
                  <span style={cellValueStyle('#FFFFFF', onToggleSetLock ? '13px' : '15px')}>
                    {repsPreview?.payload.value ?? (isTimerScheme ? timerMMSS : st.reps)}
                  </span>
                </button>
              );
              // Timers aren't recalculated, so they get no lock
              return isTimerScheme ? repsButton : withSetLock(exIdx, st, 'reps', cellBg, repsButton, setIdx);
            })()}

            {/* INTENSITY (programs other than Crying): the scale as its label, the value under it; tap = the pop-up
                (scale + value), the lock keeps it through RECALCULATE */}
            {showIntensity && !isTimerScheme && (() => {
              const intensity = st.intensity && st.intensity.mode ? st.intensity : null;
              const hasValue = intensity && intensity.value !== null && intensity.value !== undefined && intensity.value !== '';
              const modeLabel = (INTENSITY_MODES.find(m => m.id === intensity?.mode) || { label: 'INTENSITY' }).label;
              const intensityButton = (
                <button
                  type="button"
                  aria-label={`Intensity: ${hasValue ? formatIntensity(intensity.mode, intensity.value) : 'not set'}. Tap to change`}
                  onClick={() => setIntensityTarget({ exIdx, set: st, label: setNumText, laterSets: laterSetsFor('intensity'), exerciseId: exObj?.id })}
                  style={{ ...setCellStyle(cellBg), color: '#FFFFFF', cursor: 'pointer', overflow: 'hidden' }}
                >
                  <span style={{ ...cellLabelStyle, whiteSpace: 'nowrap' }}>{hasValue ? modeLabel : 'INT.'}</span>
                  <span style={{ ...cellValueStyle('#FFFFFF', onToggleSetLock ? '13px' : '15px'), whiteSpace: 'nowrap' }}>
                    {hasValue ? (intensity.mode === 'pct' ? `${intensity.value}%` : intensity.value) : '—'}
                  </span>
                </button>
              );
              return withSetLock(exIdx, st, 'intensity', cellBg, intensityButton, setIdx);
            })()}

            <button
              type="button"
              aria-label="Mark set complete"
              aria-pressed={Boolean(st.completed)}
              onClick={() => onToggleDone?.({ exIdx, set: st })}
              style={{
                width: '100%',
                height: '44px',
                boxSizing: 'border-box',
                padding: 0,
                backgroundColor: cellBg,
                ...SHARED_CELL_BORDER,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {/* Circular check: outlined until done, then a white fill with a black tick */}
              <span
                aria-hidden="true"
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: '50%',
                  boxSizing: 'border-box',
                  border: st.completed ? 'none' : '1.5px solid #4A4A4A',
                  backgroundColor: st.completed ? '#FFFFFF' : 'transparent',
                  color: st.completed ? '#000000' : '#8A8A8A',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '15px',
                  fontWeight: 500
                }}
              >
                ✓
              </span>
            </button>
          </div>

        </div>

        <DeleteButton
          label="Delete set"
          variant="outline"
          fill
          style={{ color: '#9A9A9A' }}
          onClick={() => onDeleteSet?.({ exIdx, set: st, exercise: exObj })}
        />
      </div>
    );
  };

  // Every set of the exercise done: the card mutes (grey, faded) so the session's remaining work stands out.
  // Not while a pop-up inside it is open (a filter would also catch the fixed-position pop-up).
  const allSetsDone = (() => {
    const lists = isSuperset ? slot.supersetSetsByExercise || [] : [slot.sets || []];
    const sets = lists.flat().filter(Boolean);
    return sets.length > 0 && sets.every(st => st.completed);
  })();
  const muted = muteWhenDone && allSetsDone && !search && !schemeOpen;

  return (
    // The exercise card: one graphite tile (14 px corners, no outer border); its cells are divided by hairlines
    // While the exercise search is open the card doesn't clip, so the results list can spill past its bottom edge
    <div
      style={{
        backgroundColor: '#1C1C1C',
        borderRadius: '14px',
        overflow: search ? 'visible' : 'hidden',
        ...(muted ? { filter: 'grayscale(1)', opacity: 0.5 } : {}),
        transition: 'opacity 160ms ease-out'
      }}
    >
      {schemeOpen && (
        <SchemeEditorModal
          isSuperset={isSuperset}
          halves={halves.map(schemeHalf)}
          programNote={
            slot.programmed
              ? `${getProgram(slot.programmed.program).label} · Week ${slot.programmed.week}`
              : null
          }
          onClose={() => setSchemeOpen(false)}
          onApply={changes => {
            // In order: the scheme (rebuilds the sets), then the set count, then the reps
            changes.forEach(c => {
              if (c.scheme) sendHeaderChange(c.half, { scheme: c.scheme });
              if (c.setCount) sendHeaderChange(c.half, { setCount: c.setCount });
              if (c.targetReps) sendHeaderChange(c.half, { targetReps: c.targetReps });
            });
            setSchemeOpen(false);
          }}
        />
      )}
      {intensityTarget && (
        <IntensityEditorModal
          title={`SET ${intensityTarget.label} INTENSITY`}
          reps={intensityTarget.set.reps}
          exerciseId={intensityTarget.exerciseId}
          intensity={intensityTarget.set.intensity}
          onClose={() => setIntensityTarget(null)}
          laterSets={intensityTarget.laterSets}
          onApply={(next, alsoLater) => {
            onChangeSetIntensity?.({ exIdx: intensityTarget.exIdx, set: intensityTarget.set, intensity: next });
            if (alsoLater) {
              (intensityTarget.laterSets || []).forEach(later =>
                onChangeSetIntensity?.({ exIdx: intensityTarget.exIdx, set: later.set, intensity: next })
              );
            }
            setIntensityTarget(null);
          }}
        />
      )}
      {topStrip}
      {/* Header: drag handle + exercise picker(s), full width */}
      <div style={{ display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr)', gap: 0, alignItems: 'stretch' }}>
        <DragNumberBadge
          label={number}
          color="var(--dp-color-accent)"
          height="100%"
          bg="#1C1C1C"
          title={headerTitle}
          aria-label={`Drag to reorder exercise ${number}`}
          {...(dragHandleProps || {})}
        />
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>{halves.map(renderHeaderBlock)}</div>
      </div>

      {/* Deload (no new 1RM in 30 days): this session is planned 10 % lighter; SKIP plans it at full strength */}
      {slot.deload && (
        <div
          style={{
            ...UI_SENTENCE_STRIP,
            flexDirection: 'row',
            alignItems: 'center',
            gap: '12px',
            borderTop: '1px solid var(--dp-color-rule)'
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minWidth: 0 }}>
            <span style={{ fontSize: '10px', fontWeight: 500, letterSpacing: '0.1em', color: '#FFFFFF' }}>DELOAD</span>
            <span>No new 1RM in 30 days, so today is 10% lighter at the same reps. Back to normal next time.</span>
          </div>
          {onSkipDeload && (
            <button
              type="button"
              className="kinetic-btn"
              onClick={onSkipDeload}
              style={{ ...UI.secondaryBtnCenter, width: 'auto', flex: '0 0 auto', minHeight: '44px', minWidth: '64px', padding: '0 14px' }}
            >
              SKIP
            </button>
          )}
        </div>
      )}
      {/* Sets */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {rows.map(renderSetRow)}

        {footer}

        {/* SCHEME ▾ · RESET (sets are added / removed in the scheme pop-up); deleting the exercise is the ✕ at the top right */}
        <div
          style={{
            display: 'grid',
            // Equal-width buttons. SIMPLE: + 1 ROW | SUPERSET; otherwise SCHEME | RESET
            gridTemplateColumns: `repeat(${!simple && onChangeNote ? 3 : 2}, minmax(0, 1fr))`,
            gap: 0
          }}
        >
          {simple ? (
            <>
              {/* SIMPLE: + 1 ROW adds a set (a copy of the last; in a superset, one of each exercise) */}
              <button
                type="button"
                className="kinetic-btn"
                onClick={() => sendHeaderChange(0, { setCount: ((isSuperset ? slot.supersetSetsByExercise?.[0] : slot.sets) || []).length + 1 })}
                style={bottomBtnStyle('#1C1C1C', '#FFFFFF')}
              >
                + 1 ROW
              </button>
              {/* SUPERSET pairs this exercise with a second one (picked for you; tap its name to change it); UNPAIR keeps
                  the first exercise on its own */}
              <button
                type="button"
                className="kinetic-btn"
                // Pairing rebuilds the exercise, so it's only offered before a set is done (done sets are kept)
                disabled={rows.some(r => r.set?.completed)}
                aria-label={
                  rows.some(r => r.set?.completed)
                    ? 'Pair before any set is done'
                    : isSuperset
                      ? 'Unpair: keep the first exercise on its own'
                      : 'Superset: pair with a second exercise'
                }
                onClick={() =>
                  isSuperset
                    ? onHeaderChange?.({
                        endSuperset: 1,
                        category: normalizeSlotCategory(EXERCISE_MAP[supIds[0]]?.category) === 'Compound' ? 'Compound' : 'Accessory'
                      })
                    : onHeaderChange?.({ category: 'Superset' })
                }
                style={bottomBtnStyle('#1C1C1C', '#FFFFFF')}
              >
                {isSuperset ? 'UNPAIR' : 'SUPERSET'}
              </button>
            </>
          ) : (
          /* The scheme (sets × reps, or its name): opens the SCHEME pop-up */
          <button
            type="button"
            className="kinetic-btn"
            aria-label={`Scheme: ${schemeSummary}. Tap to change scheme, sets and reps`}
            onClick={() => setSchemeOpen(true)}
            style={{ ...bottomBtnStyle('#1C1C1C', '#FFFFFF'), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{schemeSummary}</span>
            <span aria-hidden="true" style={{ color: '#9A9A9A', fontSize: '10px' }}>▾</span>
          </button>
          )}
          {!simple && (
          <button
            type="button"
            className="kinetic-btn"
            onClick={() => onAction?.()}
            style={actionTone === 'calculate' ? bottomBtnStyle('#FFFFFF', '#000000') : bottomBtnStyle('#1C1C1C', '#FFFFFF')}
          >
            {actionLabel}
          </button>
          )}
          {/* COACH: NOTE (this session's, else the last one logged); opens the note pop-up */}
          {!simple && onChangeNote && (
            <button
              type="button"
              className="kinetic-btn"
              aria-label={noteState.current ? "Note: edit this session's note" : noteState.last ? 'Note: read the last note' : 'Add a note'}
              onClick={() => setNoteOpen(true)}
              style={bottomBtnStyle('#1C1C1C', noteState.current || noteState.last ? '#FFFFFF' : '#9A9A9A')}
            >
              {noteState.current ? 'NOTE ✓' : noteState.last ? 'LAST NOTE' : '+ NOTE'}
            </button>
          )}
        </div>
      </div>
      {noteOpen && (
        <ExerciseNoteModal
          halves={noteHalves}
          onClose={() => setNoteOpen(false)}
          onSave={notes => {
            onChangeNote?.(notes);
            setNoteOpen(false);
          }}
        />
      )}
    </div>
  );
}
