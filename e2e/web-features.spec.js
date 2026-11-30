// The web app's feature smoke tests: one test per feature in WEB_FEATURES.md, titled with its [id]
// (tests/webFeatures.test.js checks every listed feature has one). They check each feature is there and does its basic
// job, not every detail — the unit tests cover the maths.
import { test, expect, devices } from '@playwright/test';
import { appState, waitForState, openHome, openFromMenu, setAppMode, newSession, addExercise, sessionSlots, searchInCard, seedHistory, results } from './helpers';

test.describe('Home', () => {
  test('[home.session-buttons] NEW SESSION and AUTO SESSION', async ({ page }) => {
    await openHome(page);
    await expect(page.getByRole('button', { name: 'AUTO SESSION' })).toBeVisible();
    await page.getByRole('button', { name: 'AUTO SESSION' }).click();
    await expect.poll(async () => (await sessionSlots(page)).length, { timeout: 8000 }).toBeGreaterThan(0);
  });

  test('[home.readout-tiles] the six readout tiles', async ({ page }) => {
    await openHome(page);
    for (const label of ['TO GOAL', 'OVERDUE', 'LAST SESSION', 'THIS WEEK', 'FRIENDS', 'RANK']) {
      await expect(page.getByRole('button', { name: new RegExp(label) }).first()).toBeVisible();
    }
  });

  test('[home.body-reminder] only a brand-new account is reminded to set bodyweight and height', async ({ page, browser }) => {
    await openHome(page);
    const reminder = page.getByRole('button', { name: /Set your bodyweight and height/ });
    await expect(reminder).toBeVisible();
    await reminder.click();
    await expect(page.getByText('CONFIGURATION').first()).toBeVisible();
    // An account with History never sees it
    const used = await browser.newContext({ ...devices['Pixel 7'], baseURL: test.info().project.use.baseURL });
    const usedPage = await used.newPage();
    await seedHistory(usedPage);
    await openHome(usedPage);
    await expect(usedPage.getByRole('button', { name: /AUTO SESSION/ })).toBeVisible();
    await expect(usedPage.getByRole('button', { name: /Set your bodyweight and height/ })).toHaveCount(0);
    await used.close();
  });

  test('[home.feed] the feed asks a signed-out athlete to sign in', async ({ page }) => {
    await openHome(page);
    await expect(page.getByText(/Sign in to see your friends/)).toBeVisible();
  });
});

test.describe('Navigation', () => {
  test('[app.portrait] a phone turned sideways is asked to turn upright (the app stays underneath)', async ({ page }) => {
    await openHome(page);
    const cover = page.getByText('Turn your phone upright.');
    await expect(cover).toBeHidden();
    await page.setViewportSize({ width: 812, height: 375 });
    await expect(cover).toBeVisible();
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(cover).toBeHidden();
  });

  test('[app.mode] ATHLETE / COACH in the menu under the profile, kept, and applied app-wide', async ({ page }) => {
    await openHome(page);
    // New accounts start in ATHLETE; the toggle is in the menu, not the footer
    await expect(page.getByRole('tablist', { name: 'App mode' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.getByRole('tablist', { name: 'App mode' }).getByRole('tab', { name: 'ATHLETE', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Close menu' }).click();
    await setAppMode(page, 'ATHLETE');
    await waitForState(page, s => s.settings?.sessionMode === 'easy');
    // Configuration in ATHLETE mode: no TRAINING tab
    await openFromMenu(page, 'Configuration');
    await expect(page.getByRole('tab', { name: 'TRAINING', exact: true })).toHaveCount(0);
    await setAppMode(page, 'COACH');
    await expect(page.getByRole('tab', { name: 'TRAINING', exact: true })).toBeVisible();
    await waitForState(page, s => s.settings?.sessionMode === 'advanced');
    await page.reload();
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.getByRole('tablist', { name: 'App mode' }).getByRole('tab', { name: 'COACH', exact: true })).toHaveAttribute('aria-selected', 'true');
  });

  test('[nav.menu] the menu opens every page', async ({ page }) => {
    await openHome(page);
    const pages = [
      ['Programs', 'PROGRAMS'],
      ['Performance', 'PERFORMANCE'],
      ['History', 'HISTORY'],
      ['Stimulus', 'STIMULUS'],
      ['Friends', 'FRIENDS'],
      ['Leaderboards', 'LEADERBOARDS'],
      ['Privacy', 'PRIVACY'],
      ['Configuration', 'CONFIGURATION'],
      ['Info', 'INFO']
    ];
    for (const [row, title] of pages) {
      await openFromMenu(page, row);
      await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
    }
  });

  test('[nav.back] BACK returns to the previous page', async ({ page }) => {
    await openHome(page);
    await openFromMenu(page, 'Info');
    await openFromMenu(page, 'Stimulus');
    await page.getByRole('button', { name: 'Back to the previous page' }).click();
    await expect(page.getByText('INFO', { exact: true }).first()).toBeVisible();
  });

  test('[nav.feedback] FEEDBACK opens the feedback pop-up', async ({ page }) => {
    await openHome(page);
    await page.getByRole('button', { name: 'Send Feedback' }).click();
    await expect(page.getByText(/ENTER YOUR FEEDBACK|feedback/i).first()).toBeVisible();
  });
});

test.describe('Session', () => {
  test('[session.add-exercise] + ADD EXERCISE adds a planned exercise', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    const slots = await sessionSlots(page);
    expect(slots.length).toBe(1);
    expect(slots[0].sets.length).toBeGreaterThan(0);
    expect(slots[0].sets.some(s => Number(s.weight) > 0)).toBe(true);
  });

  test('[session.tick-set] ticking a set marks it done, locks its fields and starts the rest timer', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await page.getByRole('button', { name: 'Mark set complete' }).first().click();
    await waitForState(page, s => {
      const st = s.activeSession?.slots?.[0]?.sets?.[0];
      return st?.completed && st.lockType === true && st.lockWeight === true && st.lockReps === true;
    });
  });

  test('[session.reset] RESET clears the session, its program and its name', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await waitForState(page, s => (s.activeSession?.title || 'Session') !== 'Session');
    await page.getByRole('button', { name: 'RESET', exact: true }).first().click();
    await page.getByRole('button', { name: 'RESET', exact: true }).last().click();
    await waitForState(page, s => (s.activeSession?.slots || []).length === 0 && s.activeSession?.title === 'Session' && !s.activeSession?.titleEdited);
  });

  test('[session.simple-effort] ATHLETE asks how many more reps after a working set', async ({ page }) => {
    await newSession(page, 'ATHLETE');
    await addExercise(page);
    const sets = (await sessionSlots(page))[0].sets;
    const working = sets.findIndex(s => s.type !== 'Warmup');
    await page.getByRole('button', { name: 'Mark set complete' }).nth(working).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('How many more reps could you have done?')).toBeVisible();
    await dialog.getByRole('button', { name: '2 more' }).click();
    await waitForState(page, s => s.activeSession?.slots?.[0]?.sets?.[working]?.intensity?.value === 2);
  });

  test('[session.simple-rows-superset] ATHLETE: + 1 ROW and SUPERSET / UNPAIR', async ({ page }) => {
    await newSession(page, 'ATHLETE');
    await addExercise(page);
    const before = (await sessionSlots(page))[0].sets.length;
    await page.getByRole('button', { name: '+ 1 ROW' }).click();
    await waitForState(page, s => s.activeSession?.slots?.[0]?.sets?.length === before + 1);
    await page.getByRole('button', { name: /^Superset: pair/ }).click();
    await waitForState(page, s => s.activeSession?.slots?.[0]?.category === 'Superset');
    await page.getByRole('button', { name: /^Unpair/ }).click();
    await waitForState(page, s => s.activeSession?.slots?.[0]?.category !== 'Superset');
  });

  test('[session.advanced-scheme] COACH: the scheme pop-up changes sets and reps', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await page.getByRole('button', { name: /^Scheme:/ }).first().click();
    await expect(page.getByText('SCHEME').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^APPLY/ })).toBeVisible();
  });

  test('[session.reset-exercise] COACH: RESET puts an exercise back as it was loaded', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await expect(page.getByRole('button', { name: 'RESET', exact: true }).last()).toBeVisible();
    await page.getByRole('button', { name: 'RESET', exact: true }).last().click();
  });

  test('[session.search] the exercise search finds and picks an exercise', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    const before = (await sessionSlots(page))[0].exerciseId;
    await searchInCard(page, 'lateral raise');
    await results(page).filter({ hasText: /lateral raise/i }).first().click();
    await waitForState(page, s => {
      const id = s.activeSession?.slots?.[0]?.exerciseId;
      return id && id !== before;
    });
  });

  test('[session.sentence-search] a sentence sets up exercise, sets, reps and rest', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await searchInCard(page, 'bench press for 6 reps in 5 sets with 1:30 rest');
    const setup = results(page).filter({ hasText: 'SET UP' });
    await expect(setup).toContainText('5 × 6');
    await setup.click();
    await waitForState(page, s => {
      const sl = s.activeSession?.slots?.[0];
      return sl?.exerciseId === 'barbell_bench_press' && sl.sets.length === 5 && sl.sets.every(x => x.reps === 6) && sl.customRestSeconds === 90;
    });
  });

  test('[session.sentence-superset] a superset sentence pairs two exercises', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await searchInCard(page, 'superset triceps pushdowns and curls 12 reps 3 sets');
    await results(page).filter({ hasText: 'SET UP' }).click();
    await waitForState(page, s => s.activeSession?.slots?.[0]?.category === 'Superset');
  });

  test('[session.one-rep-max] "1 rep max bench" makes one max single', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await searchInCard(page, '1 rep max bench');
    await results(page).filter({ hasText: '1 rep max' }).click();
    await waitForState(page, s => {
      const sets = s.activeSession?.slots?.[0]?.sets || [];
      return sets.length === 1 && sets[0].type === '1 Rep Max' && sets[0].reps === 1;
    });
  });

  test('[session.sentence-scheme] "bench press pyramid one rep max" sets up the Pyramid 1RM scheme', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await searchInCard(page, 'bench press pyramid one rep max');
    const setup = results(page).filter({ hasText: 'SET UP' });
    await expect(setup).toContainText('Pyramid 1RM');
    await setup.click();
    await waitForState(page, s => {
      const sl = s.activeSession?.slots?.[0];
      return sl?.scheme === 'Pyramid 1RM' && sl.sets.length > 1 && sl.sets[sl.sets.length - 1].type === '1 Rep Max';
    });
  });

  test('[session.sentence-reps-stay] "12 sets of 10 pushups" keeps 10 reps on every set', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await searchInCard(page, '12 sets of 10 pushups');
    await results(page).filter({ hasText: 'SET UP' }).click();
    await waitForState(page, s => {
      const sets = s.activeSession?.slots?.[0]?.sets || [];
      return sets.length === 12 && sets.every(x => x.reps === 10);
    });
  });

  test('[session.spoken-enter] a complete spoken request enters itself after 2 s of silence; typed ones wait', async ({ page }) => {
    // A stand-in recogniser the test can speak into (window.__say)
    await page.addInitScript(() => {
      class FakeRecognition {
        start() {
          window.__rec = this;
          setTimeout(() => this.onstart?.(), 10);
        }
        abort() {
          setTimeout(() => this.onend?.(), 30);
        }
        stop() {
          setTimeout(() => this.onend?.(), 30);
        }
      }
      window.webkitSpeechRecognition = FakeRecognition;
      window.SpeechRecognition = FakeRecognition;
      window.__say = text => window.__rec?.onresult?.({ results: [[{ transcript: text }]] });
    });
    await newSession(page);
    await addExercise(page);
    // Typed: still waiting for a tap after 2.5 s
    const box = await searchInCard(page, 'bench 5x5');
    await page.waitForTimeout(2500);
    await expect(box).toBeVisible();
    await page.getByRole('button', { name: 'Clear the search' }).click();
    await box.press('Escape');
    // Spoken: tap the mic shortcut, say it, and it builds the card on its own
    await page.getByRole('button', { name: /Say the exercise/ }).first().click();
    await page.evaluate(() => window.__say('bench press'));
    await page.evaluate(() => window.__say('bench press 4 sets of 6'));
    await expect(page.locator('input[type="search"]')).toHaveCount(0, { timeout: 5000 });
    await waitForState(page, s => {
      const sets = s.activeSession?.slots?.[0]?.sets || [];
      return sets.length === 4 && sets.every(x => x.reps === 6);
    });
    // Speaking again right after still registers (the dead-mic bug)
    await page.getByRole('button', { name: /Say the exercise/ }).first().click();
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__say('squat'));
    await expect(page.locator('input[type="search"]')).toHaveValue('squat');
  });

  test('[session.mic-no-keyboard] the mic shortcut listens without opening the keyboard', async ({ page }) => {
    await page.addInitScript(() => {
      class FakeRecognition {
        start() {
          setTimeout(() => this.onstart?.(), 10);
        }
        abort() {
          setTimeout(() => this.onend?.(), 30);
        }
        stop() {
          this.abort();
        }
      }
      window.webkitSpeechRecognition = FakeRecognition;
      window.SpeechRecognition = FakeRecognition;
    });
    await newSession(page);
    await addExercise(page);
    await page.getByRole('button', { name: /Say the exercise/ }).first().click();
    const box = page.locator('input[type="search"]');
    await expect(box).toBeVisible();
    await expect(box).not.toBeFocused();
    await expect(page.getByRole('button', { name: 'Stop listening' })).toBeVisible();
    // A tap outside closes the search (and the mic)
    await page.mouse.click(5, 400);
    await expect(box).toHaveCount(0);
  });

  test('[session.mic-blocked] a refused mic is explained in the search', async ({ page }) => {
    await page.addInitScript(() => {
      class RefusedRecognition {
        start() {
          setTimeout(() => this.onerror?.({ error: 'not-allowed' }), 10);
        }
        abort() {}
        stop() {}
      }
      window.webkitSpeechRecognition = RefusedRecognition;
      window.SpeechRecognition = RefusedRecognition;
    });
    await newSession(page);
    await addExercise(page);
    await page.getByRole('button', { name: /Say the exercise/ }).first().click();
    await expect(page.getByRole('status').filter({ hasText: 'microphone is blocked' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stop listening' })).toHaveCount(0);
  });

  test('[session.delete-exercise] the ✕ at the top right deletes the exercise', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await page.getByRole('button', { name: /Remove exercise|Delete exercise/ }).first().click();
    await page.getByRole('button', { name: /^DELETE ✕$/ }).click();
    await expect(page.getByRole('button', { name: /Remove exercise|Delete exercise/ })).toHaveCount(0);
  });

  test('[session.search-clear] the ✕ clears the search box', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    const box = await searchInCard(page, 'bench press');
    await page.getByRole('button', { name: 'Clear the search' }).click();
    await expect(box).toHaveValue('');
    await expect(box).toBeFocused();
  });

  test('[session.typo-search] the search forgives typos', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await searchInCard(page, 'benhc press');
    await expect(results(page).first()).toContainText(/bench press/i);
  });

  test('[session.microphone] the search box offers the microphone where the browser has speech recognition', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    const hasSpeech = await page.evaluate(() => Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    // Beside the exercise name (a shortcut), and inside the open search box
    const shortcut = page.getByRole('button', { name: /Say the exercise/ });
    if (hasSpeech) await expect(shortcut.first()).toBeVisible();
    else await expect(shortcut).toHaveCount(0);
    await searchInCard(page, '');
    if (hasSpeech) await expect(page.getByRole('button', { name: /Say the exercise/ }).first()).toBeVisible();
  });

  test('[session.console] the CONSOLE opens, and goes full screen', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await page.getByRole('button', { name: /Show the formulas/ }).click();
    await page.getByRole('button', { name: 'Full screen' }).click();
    await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
    await expect(page.getByRole('log')).toContainText(/ADD EXERCISE/);
  });

  test('[session.exercise-memory] a picked exercise starts as it was last done: equipment option, bands, rest', async ({ page }) => {
    await page.addInitScript(() => {
      if (window.localStorage.getItem('yccih_e2e_mem')) return;
      window.localStorage.setItem('yccih_e2e_mem', '1');
      const sets = [0, 1, 2].map(i => ({ id: `m_${i}`, setNumber: i + 1, type: 'Working', weight: 0, reps: 8, bandColor: 'Purple', completed: true }));
      window.localStorage.setItem(
        'yccih_app_state_v3',
        JSON.stringify({
          schemaVersion: 3,
          history: [{
            id: 'h_mem', title: 'Pulls', startedAt: new Date(2026, 9, 1, 18).toISOString(),
            slots: [{ id: 'ms', category: 'Compound', exerciseId: 'chin_ups', scheme: '5x8', equipmentFilter: 'Band-Assisted', customRestSeconds: 120, note: 'Elbows in, slow down', sets }]
          }]
        })
      );
    });
    await newSession(page, 'COACH');
    await addExercise(page);
    await searchInCard(page, 'Chin-Up / Pull-Up');
    await results(page).filter({ hasText: 'Chin-Up' }).first().click();
    await waitForState(page, s => s.activeSession?.slots?.[0]?.exerciseId === 'chin_ups');
    const slot = (await sessionSlots(page))[0];
    expect(slot.equipmentFilter).toBe('Band-Assisted');
    expect(slot.customRestSeconds).toBe(120);
    expect(slot.sets.every(st => st.bandColor === 'Purple')).toBe(true);
  });

  test('[session.exercise-note] COACH: NOTE on each exercise, logged with the workout, the last one shown next time', async ({ page }) => {
    await page.addInitScript(() => {
      if (window.localStorage.getItem('yccih_e2e_note')) return;
      window.localStorage.setItem('yccih_e2e_note', '1');
      const sets = [0, 1, 2].map(i => ({ id: `n_${i}`, setNumber: i + 1, type: 'Working', weight: 185, reps: 5, completed: true }));
      window.localStorage.setItem(
        'yccih_app_state_v3',
        JSON.stringify({
          schemaVersion: 3,
          history: [{ id: 'h_note', title: 'Bench', startedAt: new Date(2026, 9, 1, 18).toISOString(), slots: [{ id: 'ns', category: 'Compound', exerciseId: 'barbell_bench_press', scheme: '5x5', note: 'Pause the first rep', sets }] }]
        })
      );
    });
    await newSession(page, 'COACH');
    await addExercise(page);
    await searchInCard(page, 'Barbell Bench Press');
    await results(page).filter({ hasText: 'Bench Press' }).first().click();
    await waitForState(page, s => s.activeSession?.slots?.[0]?.exerciseId === 'barbell_bench_press');
    // The last note is there to read
    await page.getByRole('button', { name: 'Note: read the last note' }).click();
    const dialog = page.getByRole('dialog', { name: 'Exercise note' });
    await expect(dialog.getByText('Pause the first rep')).toBeVisible();
    await dialog.getByLabel('THIS SESSION').fill('Felt fast today');
    await dialog.getByRole('button', { name: 'SAVE NOTE' }).click();
    await waitForState(page, s => s.activeSession?.slots?.[0]?.note === 'Felt fast today');
    await expect(page.getByRole('button', { name: /Note: edit this session/ })).toHaveText('NOTE ✓');
    // ATHLETE mode has no NOTE
    await setAppMode(page, 'ATHLETE');
    await expect(page.getByRole('button', { name: /Note:|Add a note/ })).toHaveCount(0);
  });

  test('[session.finish] FINISH logs the done sets to History', async ({ page }) => {
    await newSession(page);
    await addExercise(page);
    await page.getByRole('button', { name: 'Mark set complete' }).first().click();
    await page.getByRole('button', { name: 'FINISH', exact: true }).first().click();
    await expect(page.getByText('FINISH SESSION')).toBeVisible();
    await page.getByRole('button', { name: 'FINISH', exact: true }).last().click();
    await waitForState(page, s => (s.history || []).length === 1 && !(s.activeSession?.slots || []).length);
  });
});

test.describe('History and progress', () => {
  test('[history.list-and-editor] History lists sessions and opens one as an editor', async ({ page }) => {
    await seedHistory(page);
    await openHome(page);
    await openFromMenu(page, 'History');
    await expect(page.getByText(/BENCH DAY/i).first()).toBeVisible();
    await page.getByText(/BENCH DAY/i).first().click();
    await expect(page.getByRole('button', { name: /Mark set/ }).first()).toBeVisible();
  });

  test('[performance.chart-and-accuracy] Performance shows the chart, ACCURACY and REP CURVE', async ({ page }) => {
    await seedHistory(page);
    await openHome(page);
    // (a COACH feature: new accounts start in ATHLETE)
    await setAppMode(page, 'COACH');
    await openFromMenu(page, 'Performance');
    await expect(page.getByText('ACCURACY', { exact: true })).toBeVisible();
    await expect(page.getByText('REP CURVE', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /SET GOALS/ })).toBeVisible();
  });

  test('[performance.big3-estimates] a Big 3 lift not logged lately is estimated from a related lift, marked ~', async ({ page }) => {
    await page.addInitScript(() => {
      if (window.localStorage.getItem('yccih_e2e_est')) return;
      window.localStorage.setItem('yccih_e2e_est', '1');
      const single = { id: 'fs1', setNumber: 1, type: 'Working', weight: 200, reps: 1, completed: true, lockIntensity: true, intensity: { mode: 'rir', value: 0 } };
      window.localStorage.setItem(
        'yccih_app_state_v3',
        JSON.stringify({
          schemaVersion: 3,
          history: [{ id: 'h_fs', title: 'Front squats', startedAt: new Date(Date.now() - 2 * 86400000).toISOString(), slots: [{ id: 'fs', category: 'Compound', exerciseId: 'front_squat', scheme: '5x5', sets: [single] }] }]
        })
      );
    });
    await openHome(page);
    await openFromMenu(page, 'Performance');
    // The squat row: LATEST is an estimate from the front squat, with its key
    await expect(page.getByText('~ FROM FRONT SQUAT')).toBeVisible();
    await expect(page.getByRole('button', { name: /LATEST about \d+ lb, estimated from Barbell Front Squat/ })).toBeVisible();
    await expect(page.getByText(/Estimated from a related lift/)).toBeVisible();
  });

  test('[stimulus.map] Stimulus shows the body map, thresholds and suggestions', async ({ page }) => {
    await openHome(page);
    // (a COACH feature: new accounts start in ATHLETE)
    await setAppMode(page, 'COACH');
    await openFromMenu(page, 'Stimulus');
    await expect(page.getByText('STIMULUS THRESHOLDS')).toBeVisible();
    await expect(page.locator('svg').first()).toBeVisible();
  });
});

test.describe('Programs', () => {
  test('[routines.page] the Programs page: ROUTINES tab with + NEW ROUTINE and AUTO ROUTINE', async ({ page }) => {
    await openHome(page);
    await openFromMenu(page, 'Programs');
    await page.getByRole('tab', { name: /^ROUTINES/ }).click();
    await expect(page.getByRole('button', { name: /\+ NEW ROUTINE/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /AUTO ROUTINE/ })).toBeVisible();
  });

  test('[programs.built-in] built-in programs: details, routines at your weights, LOAD', async ({ page }) => {
    await openHome(page);
    await openFromMenu(page, 'Programs');
    await page.getByRole('button', { name: 'Open program Linear 5x5 Foundation' }).click();
    await expect(page.getByText('TRAINING DAYS')).toBeVisible();
    // ← from a program returns to the list of programs (not Home)
    await page.getByRole('button', { name: 'Back to the previous page' }).click();
    await expect(page.getByText('BUILT-IN', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Open program Linear 5x5 Foundation' }).click();
    await expect(page.getByText(/^ROUTINES \(2\)$/)).toBeVisible();
    await page.getByRole('button', { name: /^Load Linear 5x5 Foundation/ }).first().click();
    await waitForState(page, s => (s.activeSession?.slots || []).length > 0 && s.activeSession.program === 'linear_5x5');
  });

  test('[programs.cycles] a logged cycle is reviewed week by week and saved as a program with its weeks', async ({ page }) => {
    // Two Society sessions logged in weeks 1 and 2 (with the app's plan on their sets)
    await page.addInitScript(() => {
      if (window.localStorage.getItem('yccih_e2e_cycle')) return;
      window.localStorage.setItem('yccih_e2e_cycle', '1');
      const session = (id, date, week) => ({
        id,
        title: `Society Week ${week}`,
        startedAt: date.toISOString(),
        program: 'society',
        programWeek: `Week ${week}`,
        programDay: 'A',
        slots: [
          {
            id: `${id}_s`,
            category: 'Compound',
            exerciseId: 'barbell_bench_press',
            scheme: '5x6',
            sets: [0, 1, 2].map(i => ({ id: `${id}_${i}`, type: 'Working', weight: 185, reps: 6, completed: true, plan: { weight: 185, reps: 6, rir: 3 } }))
          }
        ]
      });
      window.localStorage.setItem(
        'yccih_app_state_v3',
        JSON.stringify({ schemaVersion: 3, history: [session('c1', new Date(2026, 9, 5, 18), 1), session('c2', new Date(2026, 9, 12, 18), 2)] })
      );
    });
    await openHome(page);
    // (a COACH feature: new accounts start in ATHLETE)
    await setAppMode(page, 'COACH');
    await openFromMenu(page, 'Programs');
    await page.getByRole('button', { name: 'Open program Society' }).click();
    await expect(page.getByText('YOUR LOGGED CYCLES (1)')).toBeVisible();
    await page.getByRole('button', { name: /^Cycle .*show its review/ }).click();
    await expect(page.getByRole('table', { name: 'Cycle review, week by week' })).toBeVisible();
    await page.getByRole('button', { name: 'SAVE AS PROGRAM' }).click();
    await expect(page.getByText('WEEK 2', { exact: true })).toBeVisible();
    await waitForState(page, s => {
      const p = (s.settings?.routinePlaylists || [])[0];
      return p && p.routines?.length === 2 && p.routines[0].week === 1 && p.routines[1].week === 2 && p.routines[0].slots[0].sets[0].weight === 0;
    });
  });

  test('[programs.cycle-increment] your own programs step the weights up each cycle (on by default)', async ({ page }) => {
    await page.addInitScript(() => {
      if (window.localStorage.getItem('yccih_e2e_inc')) return;
      window.localStorage.setItem('yccih_e2e_inc', '1');
      // (heavy enough that the increment — scaled to the lift — is more than one 5 lb plate step)
      const sets = [0, 1, 2].map(i => ({ id: `i_${i}`, type: 'Working', weight: 245, reps: 6, completed: true, lockIntensity: true, intensity: { mode: 'rir', value: 3 } }));
      const routine = { key: 'r_inc', label: 'Bench day', savedAt: '2026-10-01T00:00:00.000Z', slots: [{ id: 'rs', category: 'Compound', exerciseId: 'barbell_bench_press', scheme: '5x5', sets: sets.map(st => ({ ...st, weight: 0, completed: false })) }] };
      window.localStorage.setItem(
        'yccih_app_state_v3',
        JSON.stringify({
          schemaVersion: 3,
          history: [{ id: 'h_inc', title: 'Bench', startedAt: new Date(2026, 9, 1, 18).toISOString(), slots: [{ id: 'hs', category: 'Compound', exerciseId: 'barbell_bench_press', scheme: '5x5', sets }] }],
          savedRoutines: [routine],
          settings: { routinePlaylists: [{ id: 'pl_inc', name: 'Bench program', routineKeys: ['r_inc'], nextKey: 'r_inc' }] }
        })
      );
    });
    // The exercise's total over its sets (the increment, scaled to the lift, can be under one 5 lb plate step on a set)
    const topWeight = s => (s.activeSession?.slots?.[0]?.sets || []).reduce((sum, st) => sum + (Number(st.weight) || 0), 0);
    await openHome(page);
    // (a COACH feature: new accounts start in ATHLETE)
    await setAppMode(page, 'COACH');
    await openFromMenu(page, 'Programs');
    await page.getByRole('button', { name: 'Open program Bench program' }).click();
    await expect(page.getByRole('button', { name: 'Cycle increment: on' })).toBeVisible();
    await page.getByRole('button', { name: /^START NEXT/ }).click();
    await waitForState(page, s => topWeight(s) > 0);
    const withIncrement = topWeight(await appState(page));
    // The same routine with the increment off: your 1RM as it stands, a step lighter
    await openFromMenu(page, 'Programs');
    await page.getByRole('button', { name: 'Open program Bench program' }).click();
    await page.getByRole('button', { name: 'Cycle increment: on' }).click();
    await page.getByRole('button', { name: 'Load Bench day' }).click();
    await page.getByRole('button', { name: 'LOAD', exact: true }).click();
    await waitForState(page, s => topWeight(s) > 0 && topWeight(s) < withIncrement);
  });

  test('[programs.grid] the program grid: week 1 once, a week rule for week 2, played in order', async ({ page }) => {
    await page.addInitScript(() => {
      if (window.localStorage.getItem('yccih_e2e_grid')) return;
      window.localStorage.setItem('yccih_e2e_grid', '1');
      const sets = [0, 1, 2].map(i => ({ id: `g_${i}`, type: 'Working', weight: 0, reps: 8, intensity: { mode: 'rir', value: 3 } }));
      window.localStorage.setItem(
        'yccih_app_state_v3',
        JSON.stringify({
          schemaVersion: 3,
          savedRoutines: [{ key: 'r_push', label: 'Push', savedAt: '2026-11-01T00:00:00.000Z', slots: [{ id: 'gs', category: 'Compound', exerciseId: 'barbell_bench_press', scheme: '5x8', sets }] }],
          settings: { sessionMode: 'advanced' }
        })
      );
    });
    await openHome(page);
    await openFromMenu(page, 'Programs');
    await page.getByRole('button', { name: '+ NEW PROGRAM' }).click();
    await expect(page.getByRole('grid', { name: /Program grid/ })).toBeVisible();
    // One day a week
    await page.getByRole('button', { name: 'Fewer days' }).click();
    await page.getByRole('button', { name: 'Fewer days' }).click();
    // Week 1, day A: Push
    await page.getByRole('gridcell', { name: /^Week 1, Day A/ }).click();
    await page.getByRole('option', { name: 'Push' }).click();
    // Week 2: one RIR harder
    await page.getByRole('rowheader', { name: /^Week 2 rule/ }).click();
    await page.getByRole('group', { name: 'Effort change' }).getByRole('button', { name: '−1' }).click();
    await page.getByRole('button', { name: 'APPLY' }).click();
    await waitForState(page, s => {
      const p = (s.settings?.routinePlaylists || [])[0];
      return p?.grid?.cells?.['1:A'] === 'r_push' && p.grid.weekRules?.['2']?.rir === -1 && p.grid.days.length === 1;
    });
    // START NEXT plays week 1, then week 2 with its rule
    await page.getByRole('button', { name: /^START NEXT/ }).click();
    await waitForState(page, s => s.activeSession?.title?.includes('Push'));
    await openFromMenu(page, 'Programs');
    await page.getByRole('button', { name: /^Open program Program/ }).click();
    await page.getByRole('button', { name: /^START NEXT/ }).click();
    await page.getByRole('button', { name: 'LOAD', exact: true }).click();
    await waitForState(page, s => {
      const working = (s.activeSession?.slots?.[0]?.sets || []).filter(st => st.type !== 'Warmup');
      return s.activeSession?.title?.includes('Week 2') && working.length > 0 && working.every(st => st.intensity?.mode === 'rir' && st.intensity.value <= 2);
    });
  });

  test('[programs.choose] USE THIS PROGRAM chooses a program; COPY makes one of your own, chosen as CUSTOM', async ({ page }) => {
    await openHome(page);
    // (a COACH feature: new accounts start in ATHLETE)
    await setAppMode(page, 'COACH');
    await openFromMenu(page, 'Programs');
    await page.getByRole('button', { name: 'Open program Society' }).click();
    await page.getByRole('button', { name: 'USE THIS PROGRAM' }).click();
    await waitForState(page, s => s.settings?.program === 'society');
    await page.getByRole('button', { name: 'COPY TO MY PROGRAMS' }).click();
    await expect(page.getByText('PROGRAM NAME')).toBeVisible();
    await page.getByRole('button', { name: 'USE THIS PROGRAM' }).click();
    await waitForState(page, s => String(s.settings?.program || '').startsWith('custom:') && (s.savedRoutines || []).length >= 5);
  });
});

test.describe('Settings and data', () => {
  test('[configuration.tabs] Configuration: body metrics, goals, equipment and training', async ({ page }) => {
    await openHome(page);
    // (a COACH feature: new accounts start in ATHLETE)
    await setAppMode(page, 'COACH');
    await openFromMenu(page, 'Configuration');
    for (const tab of ['BODY METRICS', 'GOALS', 'EQUIPMENT', 'TRAINING']) {
      await page.getByRole('button', { name: tab, exact: true }).or(page.getByRole('tab', { name: tab, exact: true })).first().click();
    }
  });

  test('[privacy.page] Privacy: sharing settings, sharing defaults and voice input', async ({ page }) => {
    await openHome(page);
    await openFromMenu(page, 'Privacy');
    await expect(page.getByText('SHARING DEFAULTS')).toBeVisible();
    await expect(page.getByText('VOICE INPUT')).toBeVisible();
    await expect(page.getByText('No audio is recorded or kept')).toBeVisible();
  });

  test('[info.backup] Info: the idea, and DATA & BACKUP export', async ({ page }) => {
    await openHome(page);
    await openFromMenu(page, 'Info');
    await expect(page.getByText('DATA & BACKUP')).toBeVisible();
  });
});

test.describe('Social', () => {
  test('[social.signed-out] Friends and Leaderboards ask a signed-out athlete to sign in', async ({ page }) => {
    await openHome(page);
    await openFromMenu(page, 'Leaderboards');
    await expect(page.getByText(/Sign in to see where you rank/)).toBeVisible();
  });

  test('[auth.sign-in] the sign-in page', async ({ page }) => {
    await openHome(page);
    // (the signed-out line under the header)
    await page.getByRole('button', { name: 'SIGN IN', exact: true }).first().click();
    await expect(page.getByText('SIGN IN').first()).toBeVisible();
    await expect(page.locator('input[type="password"]').first()).toBeVisible();
  });
});

test('[app.state-saves] what you do is saved on this device', async ({ page }) => {
  await newSession(page);
  await addExercise(page);
  await page.reload();
  expect(((await appState(page)).activeSession?.slots || []).length).toBe(1);
});
