'use strict';

const { runtime } = require('../config/runtime');
const { dailyKeyInTimezone, msUntilNextMidnight } = require('../utils/timezone');

let timer = null;
let lastDayKey = null;

/**
 * Schedules a tick at each local midnight (USAGE_TIMEZONE / AppSettings).
 * Usage "reset" is achieved by switching the daily period key — historical
 * UsageCounter and GenerationJob rows are never deleted.
 * Never rotates provider tokens or free accounts.
 */
function onDayRollover(previousKey, nextKey) {
  console.log(
    `[daily-reset] Usage window rolled over (${runtime.usageTimezone}): ${previousKey} → ${nextKey}. ` +
      'New daily counters start at 0; history preserved. No provider tokens were changed.'
  );
}

function scheduleNext() {
  const delay = Math.max(1000, msUntilNextMidnight(runtime.usageTimezone));
  timer = setTimeout(() => {
    const previous = lastDayKey;
    const next = dailyKeyInTimezone(runtime.usageTimezone);
    if (previous && previous !== next) {
      onDayRollover(previous, next);
    }
    lastDayKey = next;
    scheduleNext();
  }, delay);
  if (typeof timer.unref === 'function') timer.unref();
}

function startDailyResetWatcher() {
  lastDayKey = dailyKeyInTimezone(runtime.usageTimezone);
  console.log(
    `[daily-reset] watching midnight in ${runtime.usageTimezone} (current day key: ${lastDayKey})`
  );
  scheduleNext();
}

function stopDailyResetWatcher() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

module.exports = { startDailyResetWatcher, stopDailyResetWatcher };
