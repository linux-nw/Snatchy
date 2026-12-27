/**
 * Calms the remaining time. yt-dlp and aria2c calculate it from the speed of the
 * moment, so every short dip makes it jump. Here the pace is averaged instead.
 *
 * Loaded as a plain script by index.html and via require() in the tests.
 */

// How long a change in speed takes to show up (time constant of the average).
const ETA_SMOOTH_MS = 20000;
// The first seconds are ramp-up and say little about the rest.
const ETA_WARMUP_MS = 3000;

const createEtaEstimator = () => {
  const items = new Map();
  return {
    /** @returns {number|undefined} calmed seconds, undefined while still unknown */
    update: (id, { percent, etaSeconds }, now) => {
      let item = items.get(id);
      // Percent falls back: the next file (audio after video, next playlist entry).
      if (!item || percent < item.percent - 5) {
        item = { since: now };
        items.set(id, item);
      }
      item.percent = percent;
      if (etaSeconds > 0 && percent < 100) {
        const pace = (100 - percent) / etaSeconds; // percent per second
        const weight = item.pace ? 1 - Math.exp(-(now - item.at) / ETA_SMOOTH_MS) : 1;
        item.pace = (item.pace || 0) + weight * (pace - (item.pace || 0));
        item.at = now;
      }
      if (!item.pace || now - item.since < ETA_WARMUP_MS) return undefined;
      return (100 - percent) / item.pace;
    },
    remove: (id) => items.delete(id),
  };
};

/** Coarser steps for long times, so that the display does not pretend precision. */
const roundEta = (seconds) => {
  const step = seconds >= 600 ? 60 : seconds >= 60 ? 10 : seconds >= 15 ? 5 : 1;
  return Math.max(1, Math.round(seconds / step) * step);
};

if (typeof module !== 'undefined')
  module.exports = { ETA_SMOOTH_MS, ETA_WARMUP_MS, createEtaEstimator, roundEta };
