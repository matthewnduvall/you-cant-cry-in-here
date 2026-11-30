'use client';

// COACH mode: an exercise's NOTE (the NOTE button beside RESET on the exercise card). Shows the last note written on
// this exercise in History (with its date) and this session's note, typed. SAVE stores it on the exercise
// (slot.note, a superset's halves in slot.supersetNotes) and it is logged with the workout, so it shows here the
// next time the exercise is in a session. Closes only through its buttons.

import React, { useState } from 'react';
import { UI } from '../styles/kineticTokens';
import { useModalScrollLock } from '../hooks/useModalScrollLock';
import { formatDateYMD } from '../data/exerciseLibrary';

export const NOTE_MAX_CHARS = 1000;

/**
 * halves: [{ name, note, last: { text, dateMs } | null }] — one per exercise on the card (two for a superset).
 * onSave(notes: string[]) with one note per half.
 */
export function ExerciseNoteModal({ halves = [], onSave, onClose }) {
  useModalScrollLock(true);
  const [drafts, setDrafts] = useState(() => halves.map(h => h.note || ''));
  const changed = drafts.some((d, i) => d.trim() !== String(halves[i]?.note || '').trim());
  return (
    <div style={{ ...UI.modalBackdrop, zIndex: 90 }}>
      <div role="dialog" aria-label="Exercise note" onClick={e => e.stopPropagation()} style={UI.modalCard('420px')}>
        <div style={UI.modalHeader}>
          <span>NOTE</span>
          <button type="button" aria-label="Close" onClick={onClose} style={UI.closeXBtn}>
            ✕
          </button>
        </div>
        {halves.map((h, i) => (
          <div key={i} style={{ marginBottom: '14px' }}>
            <div style={{ ...UI.sentence, color: '#FFFFFF', fontWeight: 500, marginBottom: '8px' }}>{h.name}</div>
            <div style={{ ...UI.capsLabel, marginBottom: '4px' }}>
              {h.last ? `LAST NOTE · ${formatDateYMD(h.last.dateMs)}` : 'LAST NOTE'}
            </div>
            <div
              style={{
                ...UI.sentence,
                color: h.last ? '#BDBDBD' : '#8A8A8A',
                backgroundColor: '#1C1C1C',
                borderRadius: '10px',
                padding: '10px 12px',
                marginBottom: '10px',
                whiteSpace: 'pre-wrap',
                maxHeight: '140px',
                overflowY: 'auto'
              }}
            >
              {h.last ? h.last.text : 'No note on this exercise yet.'}
            </div>
            <label style={{ ...UI.capsLabel, display: 'block', marginBottom: '4px' }} htmlFor={`exercise-note-${i}`}>
              THIS SESSION
            </label>
            <textarea
              id={`exercise-note-${i}`}
              value={drafts[i]}
              maxLength={NOTE_MAX_CHARS}
              rows={4}
              placeholder="Cues, setup, how it felt…"
              onChange={e => {
                const value = e.target.value;
                setDrafts(prev => prev.map((d, j) => (j === i ? value : d)));
              }}
              style={{ ...UI.field, width: '100%', boxSizing: 'border-box', resize: 'vertical', minHeight: '96px', lineHeight: 1.4 }}
            />
          </div>
        ))}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
          <button type="button" className="kinetic-btn" onClick={onClose} style={UI.secondaryBtnCenter}>
            CANCEL
          </button>
          <button
            type="button"
            className="kinetic-btn"
            disabled={!changed}
            onClick={() => onSave?.(drafts.map(d => d.trim()))}
            style={{ ...UI.primaryBtn, opacity: changed ? 1 : 0.4 }}
          >
            SAVE NOTE
          </button>
        </div>
      </div>
    </div>
  );
}

export default ExerciseNoteModal;
