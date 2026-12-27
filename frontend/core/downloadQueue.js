/**
 * Decides which waiting downloads may start next.
 *
 * Loaded as a plain script by index.html (the renderer is not bundled) and via
 * require() in the tests.
 */

// A second download uses bandwidth that a single one often leaves idle.
// More than two raises the risk of being blocked by the site.
const MAX_PARALLEL_DOWNLOADS = 2;

// Entries being finished (merging, metadata) need the disk, not the line, and
// free their slot. If this many pile up, new downloads wait.
const MAX_FINISHING = 2;

// yt-dlp needs about 5 s until the first byte arrives. The next download
// therefore starts when a running one is this close to its end.
// Small files (playlists, audio tracks) say nothing about the end of the download.
const START_AHEAD_SECONDS = 6;
const START_AHEAD_MIN_BYTES = 50e6;
const isEnding = (d) =>
  d.status === 'downloading' &&
  d.progress >= 90 &&
  d.totalBytes >= START_AHEAD_MIN_BYTES &&
  typeof d.etaSeconds === 'number' &&
  d.etaSeconds <= START_AHEAD_SECONDS;

/**
 * @param {Array<{id: number, url: string, format: string, status: string}>} downloads
 * @param {Set<number>} activeIds  Entries already handed to the backend
 * @param {number} [max]
 * @returns {Array} Entries to start now, oldest first
 */
const pickNextDownloads = (downloads, activeIds, max = MAX_PARALLEL_DOWNLOADS) => {
  const running = downloads.filter((d) => activeIds.has(d.id));
  const finishing = running.filter((d) => d.status === 'finishing').length;
  if (finishing >= MAX_FINISHING) return [];
  // At most one entry starts ahead of time.
  const used = activeIds.size - finishing - (running.some(isEnding) ? 1 : 0);
  const picked = [];
  const waiting = downloads
    .filter((d) => d.status === 'queued' && !activeIds.has(d.id))
    .sort((a, b) => a.id - b.id);

  for (const item of waiting) {
    if (used + picked.length >= max) break;
    const busy = [...running, ...picked];
    // Same link twice (e.g. as MP4 and MP3) would share temporary files.
    if (busy.some((d) => d.url === item.url)) continue;
    // Whisper uses the whole CPU/GPU, so only one transcript at a time.
    if (item.format === 'transcript' && busy.some((d) => d.format === 'transcript')) continue;
    picked.push(item);
  }
  return picked;
};

// Waiting downloads are scanned ahead so that they start without a pause. Only the
// next few: stream links expire. One at a time, to not look like a bot to the site.
const SCAN_AHEAD = 3;

/** @returns {Object|null} waiting entry to scan now */
const pickNextScan = (downloads, activeIds) => {
  if (downloads.some((d) => d.scan === 'running')) return null;
  return (
    downloads
      .filter((d) => d.status === 'queued' && !activeIds.has(d.id) && d.format !== 'transcript')
      .sort((a, b) => a.id - b.id)
      .slice(0, SCAN_AHEAD)
      .find((d) => !d.scan) || null
  );
};

if (typeof module !== 'undefined')
  module.exports = { MAX_PARALLEL_DOWNLOADS, MAX_FINISHING, pickNextDownloads, pickNextScan };
