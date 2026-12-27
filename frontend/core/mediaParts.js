/**
 * Sites like YouTube deliver picture and sound as two files. Progress and remaining
 * time start over with the second one, so the queue names the part.
 *
 * Loaded as a plain script by index.html and via require() in the tests.
 */

/** "[info] abc: Downloading 1 format(s): 394+251" -> ["394", "251"], other lines -> null */
const parseFormatIds = (line) => {
  const match = line.match(/^\[info\] .*Downloading \d+ format\(s\): (\S+)/);
  return match ? match[1].split('+') : null;
};

/**
 * @param {string} filename  e.g. "Title.f394.mp4", as yt-dlp names the single parts
 * @param {string[]} [formatIds]
 * @returns {string|null} label, null if the file is not one of two parts
 */
const partLabel = (filename, formatIds) => {
  if (!formatIds || formatIds.length !== 2) return null;
  const index = formatIds.findIndex((id) => filename.includes(`.f${id}.`));
  // The format selection always asks for the picture first, see ytDlpArgs.js.
  return index === -1 ? null : ['Teil 1 von 2: Bild', 'Teil 2 von 2: Ton'][index];
};

if (typeof module !== 'undefined') module.exports = { parseFormatIds, partLabel };
