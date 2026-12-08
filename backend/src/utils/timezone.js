'use strict';

/**
 * Calendar keys in a configured IANA timezone.
 * Daily usage automatically starts fresh after local midnight because
 * the period key changes (e.g. 2026-12-07 → 2026-12-08). Prior rows are kept.
 */

function dailyKeyInTimezone(timeZone, date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function monthlyKeyInTimezone(timeZone, date = new Date()) {
  const day = dailyKeyInTimezone(timeZone, date);
  return day.slice(0, 7);
}

/**
 * Approximate ms until next local midnight in the given timezone.
 */
function msUntilNextMidnight(timeZone, date = new Date()) {
  const day = dailyKeyInTimezone(timeZone, date);
  // Probe forward in 1-minute steps until the calendar day changes (safe & simple)
  let probe = new Date(date.getTime());
  for (let i = 0; i < 60 * 26; i += 1) {
    probe = new Date(probe.getTime() + 60 * 1000);
    if (dailyKeyInTimezone(timeZone, probe) !== day) {
      return probe.getTime() - date.getTime();
    }
  }
  return 24 * 60 * 60 * 1000;
}

module.exports = {
  dailyKeyInTimezone,
  monthlyKeyInTimezone,
  msUntilNextMidnight,
};
