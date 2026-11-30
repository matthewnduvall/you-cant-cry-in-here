'use client';

import React, { useState, useEffect } from 'react';
import { UI } from '../../styles/kineticTokens';
import { formatDateYMD } from '../../data/exerciseLibrary';

// ============================================================================
// VIEW: HOME SCREEN
// ============================================================================

// The count of routines friends sent you that are still waiting (Routines row)
function CountBadge({ count }) {
  if (!(count > 0)) return null;
  return (
    <span
      aria-label={`${count} new`}
      style={{
        minWidth: '22px',
        height: '22px',
        padding: '0 7px',
        boxSizing: 'border-box',
        borderRadius: '11px',
        backgroundColor: 'var(--cr-red)',
        color: '#FFFFFF',
        fontSize: '12px',
        fontWeight: 600,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0
      }}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

export function HomeView({
  colors,
  user,
  oneRepMaxes = {},
  history = [],
  hasActiveSession,
  handleOpenNewSession,
  handleOpenNewAutoSession,
  setCurrentView,
  setRoutineSelectReturnView,
  friendsList,
  pendingIncomingRequests,
  // Your muscle groups' stimulus status (the OVERDUE tile)
  muscleStimulusStatus = {},
  // Routines friends sent you, still waiting (the INBOX tile)
  receivedRoutineCount = 0,
  // The TO GOAL tile: lb still to go to the strength class goal over the Big 3 + OHP you have logged (null = none
  // logged) and the class's name
  goalToGoLbs = null,
  goalClassName = '',
  // Which lifts the goal adds up ('BIG 3 + OHP', or 'BIG 3' for the 1000 LB CLUB)
  goalLiftsLabel = 'BIG 3 + OHP',
  // A lift in that total is estimated from a related lift (~ on the value)
  goalEstimated = false,
  // The TODAY panel while a session is open: { title, done, total } (sets)
  activeSessionSummary = null,
  // Bodyweight / height not entered yet: a reminder line under the session buttons (opens Configuration)
  bodyMetricsSet = true,
  onOpenBodyMetrics,
  // LAST SESSION opens that workout in History (onOpenWorkout(id)); THIS WEEK opens History filtered to the last
  // 7 days (onOpenThisWeek)
  onOpenWorkout,
  onOpenThisWeek,
  // RANK tile: { rank, of } on the BIG 3 / BW board, or null (getBig3BwRank)
  rank = null,
  // The FRIENDS tile: the Friends page on its INBOX tab while messages wait (onOpenInbox), else on FRIENDS
  onOpenInbox,
  onOpenFriends,
  // TO GOAL opens the Performance page on its PROGRESS tab
  onOpenProgress,
  // Below the tiles: CHALLENGES and FEED (SocialFeedSection, built in page.js)
  belowTiles = null
}) {
  // "Now" for LAST SESSION / THIS WEEK (read after mount: never Date.now() in render)
  const [nowMs, setNowMs] = useState(null);
  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  // ---- Home's readouts (each tile opens its page) ----
  const workoutMs = w => (typeof w?.startedAt === 'number' ? w.startedAt : Date.parse(w?.startedAt || '')) || 0;
  const loggedTimes = (history || [])
    .filter(w => w && w.loadedRoutineTitle !== 'PERSONAL RECORD')
    .map(workoutMs)
    .filter(t => t > 0);
  // Calendar days in local time (a session at 6 pm yesterday is "1D AGO" at 9 am today, not "TODAY"); sessions dated
  // after today (a typed future date) don't count
  const DAY = 24 * 60 * 60 * 1000;
  const dayStart = ms => {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const todayStart = nowMs ? dayStart(nowMs) : null;
  const pastTimes = todayStart === null ? [] : loggedTimes.filter(t => dayStart(t) <= todayStart);
  const lastMs = pastTimes.length > 0 ? Math.max(...pastTimes) : 0;
  // The workout LAST SESSION opens
  const lastWorkoutId = lastMs
    ? (history || []).find(w => w && w.loadedRoutineTitle !== 'PERSONAL RECORD' && workoutMs(w) === lastMs)?.id || null
    : null;
  const lastAgoDays = todayStart !== null && lastMs ? Math.max(0, Math.round((todayStart - dayStart(lastMs)) / DAY)) : null;
  // Today and the 6 days before it
  const thisWeek = todayStart === null ? null : pastTimes.filter(t => dayStart(t) >= todayStart - 6 * DAY).length;
  // Muscle groups: overdue first, then the longest since trained (never-trained last)
  const statusEntries = Object.entries(muscleStimulusStatus || {});
  const overdue = statusEntries
    .filter(([, st]) => /OVERDUE/.test(st?.label || ''))
    .sort(([, a], [, b]) => (b?.daysAgo || 0) - (a?.daysAgo || 0))
    .map(([g]) => g);
  const requestCount = (pendingIncomingRequests || []).length;
  // Accepted friends (the FRIENDS tile)
  const friendCount = (friendsList || []).filter(f => f?.id).length;
  const inboxTotal = requestCount + (receivedRoutineCount || 0);
  const open = view => {
    setRoutineSelectReturnView(null);
    setCurrentView(view);
  };
  const tiles = [
    {
      id: 'goal',
      label: 'TO GOAL',
      value: goalToGoLbs === null ? '—' : goalToGoLbs === 0 ? 'DONE' : `${goalEstimated ? '~' : ''}${goalToGoLbs}`,
      unit: goalToGoLbs > 0 ? 'LB' : '',
      // The same number as TO GO on Performance's STRENGTH CLASS GOAL row (goal total − latest total)
      sub: goalToGoLbs === null ? 'LOG A BIG 3 LIFT' : `${goalLiftsLabel} · ${(goalClassName || 'GOAL').toUpperCase()}`,
      view: 'history',
      // The Performance page on its PROGRESS tab (the chart and the class goal row)
      onClick: onOpenProgress || null
    },
    {
      id: 'overdue',
      label: 'OVERDUE',
      value: String(overdue.length),
      unit: overdue.length === 1 ? 'MUSCLE' : 'MUSCLES',
      sub: overdue.length > 0 ? overdue.slice(0, 2).join(' · ').toUpperCase() : 'ALL ON SCHEDULE',
      // the screen's red: something needs training
      alert: overdue.length > 0,
      view: 'stimulus_map'
    },
    {
      id: 'last',
      label: 'LAST SESSION',
      value: lastAgoDays === null ? '—' : lastAgoDays === 0 ? 'TODAY' : String(lastAgoDays),
      unit: lastAgoDays > 0 ? 'D AGO' : '',
      sub: lastMs ? formatDateYMD(new Date(lastMs)) : 'NOTHING LOGGED YET',
      view: 'history_log',
      onClick: lastWorkoutId && onOpenWorkout ? () => onOpenWorkout(lastWorkoutId) : null
    },
    {
      id: 'week',
      label: 'THIS WEEK',
      value: thisWeek === null ? '—' : String(thisWeek),
      unit: thisWeek === 1 ? 'SESSION' : 'SESSIONS',
      sub: 'LAST 7 DAYS',
      view: 'history_log',
      onClick: onOpenThisWeek || null
    },
    {
      // Your friends; opens the Friends page on FRIENDS, or on its INBOX while messages wait (the red pill counts them:
      // friend requests + routines friends sent)
      id: 'friends',
      label: 'FRIENDS',
      value: user ? String(friendCount) : '—',
      unit: user ? (friendCount === 1 ? 'FRIEND' : 'FRIENDS') : '',
      sub: !user
        ? 'SIGN IN TO ADD FRIENDS'
        : inboxTotal > 0
          ? [
              requestCount > 0 ? `${requestCount} ${requestCount === 1 ? 'REQUEST' : 'REQUESTS'}` : null,
              receivedRoutineCount > 0 ? `${receivedRoutineCount} ${receivedRoutineCount === 1 ? 'ROUTINE' : 'ROUTINES'}` : null
            ]
              .filter(Boolean)
              .join(' · ')
          : friendCount > 0
            ? 'SEE FRIENDS'
            : 'FIND ATHLETES',
      badge: inboxTotal,
      view: 'social',
      onClick: inboxTotal > 0 ? onOpenInbox || null : onOpenFriends || null
    },
    {
      // Your place on the BIG 3 / BW leaderboard; opens the Leaderboards page
      id: 'rank',
      label: 'RANK',
      value: rank ? `#${rank.rank}` : '—',
      unit: rank ? `OF ${rank.of}` : '',
      sub: !user ? 'SIGN IN TO RANK' : !rank ? 'LOG THE BIG 3' : rank.of === 1 ? 'BIG 3 DOTS · ADD FRIENDS' : 'BIG 3 DOTS',
      view: 'leaderboards'
    }
  ];

  return (
    <div>
      {/* No big title on Home (the locked header already says YOU CAN'T CRY IN HERE): the session buttons, then the
          readouts. The page's heading is kept for screen readers. */}
      <h1
        style={{
          position: 'absolute', width: '1px', height: '1px', margin: '-1px', padding: 0, overflow: 'hidden',
          clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0
        }}
      >
        You can&apos;t cry in here
      </h1>

      {/* The session buttons: NEW / CURRENT SESSION is Home's one red action; AUTO SESSION is graphite (no TODAY
          title or description for now) */}
      <section aria-label="Session" style={{ padding: '12px var(--dp-spacing-gutter) 0' }}>
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: activeSessionSummary ? '1fr' : '1fr 1fr', gap: '8px' }}>
            <button
              type="button"
              onClick={handleOpenNewSession}
              className="kinetic-btn"
              style={{ ...UI.primaryBtnCenter, minHeight: '52px' }}
            >
              {hasActiveSession ? 'CURRENT SESSION' : 'NEW SESSION'}
            </button>
            {!activeSessionSummary && (
              <button type="button" onClick={handleOpenNewAutoSession} className="kinetic-btn" style={{ ...UI.secondaryBtnCenter, minHeight: '52px' }}>
                AUTO SESSION
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Until bodyweight and height are entered (goals, standards and bodyweight lifts use them): one line that opens
          Configuration → BODY METRICS */}
      {!bodyMetricsSet && (
        <div style={{ padding: '8px var(--dp-spacing-gutter) 0' }}>
          <button
            type="button"
            className="kinetic-btn"
            onClick={() => onOpenBodyMetrics?.()}
            style={{
              width: '100%',
              minHeight: '44px',
              padding: '10px 14px',
              border: 'none',
              borderRadius: '12px',
              backgroundColor: '#1C1C1C',
              color: '#BDBDBD',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              textAlign: 'left',
              cursor: 'pointer',
              ...UI.sentence,
              fontSize: '13px'
            }}
          >
            <span>Set your bodyweight and height to get your goals and starting weights right.</span>
            <span aria-hidden="true" style={{ color: '#9A9A9A' }}>›</span>
          </button>
        </div>
      )}

      {/* READOUTS: each tile is a number worth tapping (it opens its page); no list of pages here (the menu has those) */}
      <section
        aria-label="Your training at a glance"
        style={{ padding: '8px var(--dp-spacing-gutter) 12px', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}
      >
        {tiles.map(t => (
          <button
            key={t.id}
            type="button"
            className="kinetic-btn"
            onClick={() => (t.onClick ? t.onClick() : open(t.view))}
            aria-label={`${t.label}: ${t.value} ${t.unit}. ${t.sub}`.replace(/\s+/g, ' ')}
            style={{
              position: 'relative',
              minHeight: '92px',
              padding: '12px',
              boxSizing: 'border-box',
              backgroundColor: '#1C1C1C',
              border: 'none',
              borderRadius: '12px',
              color: '#FFFFFF',
              fontFamily: 'inherit',
              textAlign: 'left',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              cursor: 'pointer'
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', width: '100%' }}>
              <span style={UI.capsLabel}>{t.label}</span>
              <CountBadge count={t.badge} />
            </span>
            <span>
              <span style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                <span style={{ fontSize: '26px', fontWeight: 300, lineHeight: 1.1, color: t.alert ? 'var(--cr-red-text)' : '#FFFFFF' }}>{t.value}</span>
                {t.unit && <span style={{ ...UI.capsLabel, fontSize: '10px' }}>{t.unit}</span>}
              </span>
              <span style={{ display: 'block', marginTop: '2px', fontSize: '10px', fontWeight: 500, letterSpacing: '0.08em', color: '#8A8A8A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {t.sub}
              </span>
            </span>
          </button>
        ))}
      </section>

      {/* CHALLENGES and FEED (the social side of the app lives here for now) */}
      {belowTiles}
    </div>
  );
}

export default HomeView;

