'use strict';
/** Turns titles into file and folder names that Windows accepts. */

const MAX_LENGTH = 120;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

const safeName = (title, fallback = 'Playlist') => {
  const name = Array.from(
    String(title || '')
      // eslint-disable-next-line no-control-regex -- control characters are not allowed in names
      .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]+/g, '_')
      .replace(/\s+/g, ' '),
  )
    .slice(0, MAX_LENGTH)
    .join('')
    // Also turns "." and ".." into nothing, so the folder never leaves its parent.
    .replace(/^[\s.]+|[\s.]+$/g, '');
  if (!name) return fallback;
  return RESERVED.test(name) ? `_${name}` : name;
};

/**
 * File names for all episodes of a feed. Equal titles get a number, otherwise the
 * second file would count as already downloaded. Feeds list the newest episode first;
 * counting from the oldest keeps the names when new episodes appear.
 * @param {string[]} titles
 * @returns {string[]}
 */
const episodeFileNames = (titles) => {
  const used = new Set();
  return [...titles]
    .reverse()
    .map((title) => {
      const name = safeName(title, 'Folge');
      let unique = name;
      for (let n = 2; used.has(unique.toLowerCase()); n += 1) {
        unique = `${name.slice(0, MAX_LENGTH - 8).trim()} (${n})`;
      }
      used.add(unique.toLowerCase());
      return unique;
    })
    .reverse();
};

module.exports = { safeName, episodeFileNames };
