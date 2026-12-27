/**
 * Formats durations for the queue and the history.
 *
 * Loaded as a plain script by index.html and via require() in the tests.
 */

/** Seconds -> "0:07", "1:05" or "1:02:03" */
const formatDuration = (seconds) => {
  const total = Math.max(0, Math.round(seconds));
  const pad = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(total % 60)}`
    : `${minutes}:${pad(total % 60)}`;
};

if (typeof module !== 'undefined') module.exports = { formatDuration };
