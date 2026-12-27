/**
 * Adds up the speed of all running downloads for the speed display.
 * Values stay in the app, nothing is sent anywhere.
 *
 * Loaded as a plain script by index.html and via require() in the tests.
 */

// Without a new value for this long a download no longer counts, e.g. while
// ffmpeg merges the file.
const SPEED_STALE_MS = 5000;

const createSpeedMeter = () => {
  const current = new Map();
  let peak = 0;
  return {
    update: (id, bytesPerSecond, now) =>
      current.set(id, { mbit: (bytesPerSecond * 8) / 1e6, at: now }),
    remove: (id) => current.delete(id),
    /** @returns {{mbit: number, peak: number}} total and highest total so far, in Mbit/s */
    sample: (now) => {
      let mbit = 0;
      for (const entry of current.values()) {
        if (now - entry.at <= SPEED_STALE_MS) mbit += entry.mbit;
      }
      peak = Math.max(peak, mbit);
      return { mbit, peak };
    },
  };
};

/** Utilization in percent of the line (or of the peak if no line speed is set). */
const speedUtilization = (mbit, peak, lineMbit) => {
  const reference = lineMbit > 0 ? lineMbit : peak;
  return reference > 0 ? Math.min(100, Math.round((mbit / reference) * 100)) : 0;
};

if (typeof module !== 'undefined')
  module.exports = { SPEED_STALE_MS, createSpeedMeter, speedUtilization };
