/**
 * Turns the text from the link field into downloads.
 *
 * Loaded as a plain script by index.html and via require() in the tests.
 */

// A new entry starts at every link (or yt-dlp search) that follows whitespace.
const ENTRY_START = /(?<!\S)(?=https?:\/\/|ytsearch\d*:)/i;

const cleanTitle = (text) =>
  text
    .replace(/\s+/g, ' ')
    .replace(/[\s:–-]+$/, '')
    .trim();

/**
 * Accepts one link, several links, and lists that mix titles and links. Text
 * before the first link means "title, then link"; a list that starts with a link
 * and ends with text means "link, then title". Text that fits neither is dropped.
 *
 * @param {string} text
 * @returns {Array<{url: string, title: string}>} title is '' if there is none.
 *   Text without any link comes back as one entry, so the backend can report it.
 */
const parseLinkInput = (text) => {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];

  const parts = trimmed.split(ENTRY_START);
  const isEntry = (part) => part.search(ENTRY_START) === 0;
  const lead = isEntry(parts[0]) ? '' : cleanTitle(parts.shift());
  if (parts.length === 0) return [{ url: trimmed, title: '' }];

  const entries = parts.map((part) => {
    // The text of a search belongs to the search and is no title.
    if (/^ytsearch/i.test(part)) return { url: part.trim(), after: '' };
    const [url] = part.match(/^\S+/);
    return { url, after: cleanTitle(part.slice(url.length)) };
  });

  const titleFirst = lead !== '';
  const titleLast = !titleFirst && entries[entries.length - 1].after !== '';
  return entries.map(({ url, after }, i) => {
    if (titleFirst) return { url, title: i === 0 ? lead : entries[i - 1].after };
    return { url, title: titleLast ? after : '' };
  });
};

if (typeof module !== 'undefined') module.exports = { parseLinkInput };
