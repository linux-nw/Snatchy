// One-time migration of the localStorage keys from ytx-* to snatchy-*.
// Reads every old key, stores the value under the new name (an
// already existing new value wins) and then deletes the old one.
// TODO: Can be removed once all installations have been started once.
(() => {
  try {
    const legacyKeys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('ytx-')) legacyKeys.push(key);
    }
    legacyKeys.forEach((oldKey) => {
      const newKey = 'snatchy-' + oldKey.slice('ytx-'.length);
      if (localStorage.getItem(newKey) === null) {
        localStorage.setItem(newKey, localStorage.getItem(oldKey));
      }
      localStorage.removeItem(oldKey);
    });
  } catch {
    /* localStorage not available: nothing to migrate */
  }
})();

// Speed display above the queue. Own component, so that only this part
// re-renders every second and not the whole app.
const SPEED_SAMPLES = 60;
const SpeedPanel = ({ meter, lineMbit }) => {
  const [samples, setSamples] = React.useState([]);
  const [peak, setPeak] = React.useState(0);
  React.useEffect(() => {
    const tick = () => {
      const s = meter.sample(Date.now());
      setPeak(s.peak);
      setSamples((prev) => [...prev, s.mbit].slice(-SPEED_SAMPLES));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [meter]);

  const mbit = samples.length ? samples[samples.length - 1] : 0;
  const percent = speedUtilization(mbit, peak, lineMbit);
  const top = Math.max(lineMbit || 0, peak, 1);
  const points = samples
    .map((v, i) => `${SPEED_SAMPLES - samples.length + i},${(30 - (v / top) * 28).toFixed(1)}`)
    .join(' ');
  return (
    <div className="speed-panel">
      <div className="speed-now">
        <span className="speed-value">
          {Math.round(mbit)} <small>Mbit/s</small>
        </span>
        <span className="speed-sub">
          {(mbit / 8).toFixed(1).replace('.', ',')} MB/s · Höchstwert {Math.round(peak)} Mbit/s
        </span>
      </div>
      <svg
        className="speed-graph"
        viewBox={`0 0 ${SPEED_SAMPLES - 1} 31`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {samples.length > 1 && (
          <polygon
            points={`${SPEED_SAMPLES - samples.length},31 ${points} ${SPEED_SAMPLES - 1},31`}
          />
        )}
        <polyline points={points} />
      </svg>
      <div className="speed-load">
        <span className="speed-value">
          {percent} <small>%</small>
        </span>
        <span className="speed-sub">
          {lineMbit > 0 ? `von ${lineMbit} Mbit/s` : 'vom Höchstwert'}
        </span>
      </div>
      <div className="speed-bar">
        <div style={{ width: percent + '%' }} />
      </div>
    </div>
  );
};

// Time since the start of a download. Own component for the same reason.
const Elapsed = ({ since }) => {
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return formatDuration((now - since) / 1000);
};

const getSnatchyAPI = () => {
  if (!window.snatchy) {
    const noopListen = () => () => {};
    window.snatchy = {
      getState: async () => ({ defaultDownloadFolder: 'Downloads', platform: 'browser' }),
      setTheme: async () => ({ ok: true }),
      selectFolder: async () => null,
      startDownload: async () => ({ ok: false, error: 'Download ist nur in Electron verfügbar.' }),
      scanDownload: async () => ({ ok: false }),
      cancelDownload: async () => ({ ok: true }),
      openFolder: async () => ({ ok: true }),
      openFile: async () => ({ ok: true }),
      resolvePodcast: async () => ({ ok: false, error: 'Nur in Electron verfügbar.' }),
      onStarted: noopListen,
      onInfo: noopListen,
      onRecording: noopListen,
      onProgress: noopListen,
      onLog: noopListen,
      onFinishing: noopListen,
      onCompleted: noopListen,
      onFailed: noopListen,
    };
  }
  return window.snatchy;
};

const { Button, IconButton, Spinner } = window.VelaDesignSystem_f6c677 || {};
const { Switch, Select } = window.VelaDesignSystem_f6c677 || {};

if (!window.VelaDesignSystem_f6c677) {
  console.warn('Vela Design System Bundle nicht geladen');
}

const { useState, useEffect, useLayoutEffect, useCallback, useRef } = React;

// Extract the file name from a yt-dlp log entry (best effort)
function parseFilenameFromLog(line) {
  let match = line.match(/Merging formats into "(.+?)"/);
  if (!match) match = line.match(/Destination:\s*(.+)$/);
  if (!match) match = line.match(/\[download\]\s+(.+?) has already been downloaded/);
  if (!match) return null;
  const full = match[1].trim();
  const parts = full.split(/[\\/]/);
  return parts[parts.length - 1] || full;
}

// History timestamp in the format TT.MM.JJ:HH.MM (fixed desired format, not locale-dependent).
function formatHistoryTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${pad(d.getFullYear() % 100)}:${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

// Episode date in the episode selection dialog: bring the raw RSS date ("Wed, 02 Jul 2026 ...")
// into a short, readable format; show unparsable values unchanged.
function formatPubDate(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// File type tag. Its color comes from the category of the entry, see styles.css.
const FILE_TAGS = { transcript: 'TXT', audio: 'MP3', video: 'MP4' };

// Color and icon of an entry. Podcast episodes are plain MP3 downloads otherwise.
const categoryOf = (item) => item.category || item.format;

function CategoryIcon({ item }) {
  const Icon =
    { transcript: IconText, audio: IconAudio, podcast: IconPodcast }[categoryOf(item)] || IconVideo;
  return <Icon />;
}

// Heuristic: does the URL look like a playlist/collection? Covers the common
// platforms (not just YouTube) without asking yt-dlp:
//  - YouTube:    ?list=… / &list=… / &index=… / /playlist
//  - SoundCloud: /sets/
//  - Bandcamp/Spotify/Vimeo: /album/ , /showcase/
//  - generic:    the word "playlist", /series/
// For 100% certainty yt-dlp would have to be probed - deliberately immediate & offline here.
function looksLikePlaylist(url) {
  if (!url) return false;
  return /(\bplaylist\b)|([?&](list|playlist)=)|([?&]index=\d)|(\/sets\/)|(\/albums?\/)|(\/showcase\/)|(\/series\/)/i.test(
    url,
  );
}

// Heuristic: does the URL look like a podcast RSS feed? Covers the
// common hosting providers (hostname often starts with "feeds."/"feed.")
// as well as typical path/extension patterns - without querying the feed itself,
// purely for the format preselection in the UI.
function looksLikePodcastFeed(url) {
  if (!url) return false;
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (!/^https?:$/i.test(u.protocol)) return false;
  const host = u.hostname.replace(/^www\./, '');
  if (/^feeds?\./i.test(host)) return true;
  if (/(^|\.)(anchor\.fm|libsyn\.com|feedburner\.com|feedpress\.me)$/i.test(host)) return true;
  if (/\.(xml|rss)(\?|$)/i.test(u.pathname)) return true;
  if (/\/(rss|feed)(\/|\.xml)?$/i.test(u.pathname)) return true;
  return false;
}

// Detects the platform from the hostname for the small badge next to the
// URL bar - purely cosmetic/informational, changes nothing about the download itself
// (it runs through the same yt-dlp pipeline for all). For SoundCloud/Bandcamp
// additionally a hint that downloads there are often allowed by the creator themselves.
const PLATFORMS = [
  { id: 'youtube', label: 'YouTube', re: /(^|\.)youtube\.com$|^youtu\.be$/i },
  { id: 'twitch', label: 'Twitch', re: /(^|\.)twitch\.tv$/i },
  { id: 'tiktok', label: 'TikTok', re: /(^|\.)tiktok\.com$/i },
  { id: 'instagram', label: 'Instagram', re: /(^|\.)instagram\.com$/i },
  { id: 'twitter', label: 'X / Twitter', re: /(^|\.)(twitter\.com|x\.com)$/i },
  { id: 'facebook', label: 'Facebook', re: /(^|\.)facebook\.com$|^fb\.watch$/i },
  { id: 'reddit', label: 'Reddit', re: /(^|\.)reddit\.com$/i },
  { id: 'vimeo', label: 'Vimeo', re: /(^|\.)vimeo\.com$/i },
  { id: 'dailymotion', label: 'Dailymotion', re: /(^|\.)dailymotion\.com$/i },
  { id: 'bilibili', label: 'Bilibili', re: /(^|\.)bilibili\.com$/i },
  {
    id: 'soundcloud',
    label: 'SoundCloud',
    re: /(^|\.)soundcloud\.com$/i,
    note: 'Download hier oft vom Künstler erlaubt',
  },
  {
    id: 'bandcamp',
    label: 'Bandcamp',
    re: /\.bandcamp\.com$/i,
    note: 'Download hier oft vom Künstler erlaubt',
  },
];

function detectPlatform(url) {
  if (!url) return null;
  let host;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
  return PLATFORMS.find((p) => p.re.test(host)) || null;
}

function IconDownload() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function IconRetry() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 2v6h-6" />
      <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
      <path d="M3 22v-6h6" />
      <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
    </svg>
  );
}

function IconPlay() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polygon points="6 3 20 12 6 21 6 3" />
    </svg>
  );
}

function IconFolder() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function IconVideo() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m22 8-6 4 6 4V8z" />
      <rect width="14" height="12" x="2" y="6" rx="2" />
    </svg>
  );
}

function IconAudio() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}

function IconText() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="16" y2="17" />
      <line x1="8" y1="9" x2="10" y2="9" />
    </svg>
  );
}

function IconPodcast() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 11a8 8 0 0 1 16 0" />
      <path d="M6.5 11a5.5 5.5 0 0 1 11 0" />
      <circle cx="12" cy="11" r="2" />
      <path d="M12 13v3" />
      <path d="M9 20h6" />
    </svg>
  );
}

function IconClose() {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <line x1="0" y1="0" x2="10" y2="10" />
      <line x1="10" y1="0" x2="0" y2="10" />
    </svg>
  );
}

function IconMinimize() {
  return (
    <svg
      width="10"
      height="1"
      viewBox="0 0 10 1"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
    >
      <line x1="0" y1=".5" x2="10" y2=".5" />
    </svg>
  );
}

function IconMaximize() {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x=".5" y=".5" width="9" height="9" fill="none" />
    </svg>
  );
}

function IconRestore() {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x=".5" y="2.5" width="7" height="7" />
      <path d="M2.5 2.5v-2h7v7h-2" />
    </svg>
  );
}

function IconWarn() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <line x1="12" x2="12" y1="9" y2="13" />
      <line x1="12" x2="12.01" y1="17" y2="17" />
    </svg>
  );
}

function IconHelp() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4" />
      <line x1="12" x2="12.01" y1="17.5" y2="17.5" />
    </svg>
  );
}

function IconGear() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

// Confirm dialog: the button has to be held, the red fill shows the progress.
function ConfirmRemove({ target, onCancel, onConfirm }) {
  const [holding, setHolding] = React.useState(false);
  React.useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  React.useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(onConfirm, 1100);
    return () => clearTimeout(timer);
  }, [holding]);
  const isKey = (e) => e.key === ' ' || e.key === 'Enter';
  return (
    <div className="confirm-back" onClick={onCancel}>
      <div className="confirm" role="alertdialog" onClick={(e) => e.stopPropagation()}>
        <p className="confirm-title">
          {target === 'all' ? 'Ganzen Verlauf leeren?' : 'Eintrag aus dem Verlauf entfernen?'}
        </p>
        {target !== 'all' && <p className="confirm-name">{target.filename}</p>}
        <p className="confirm-text">Deine Dateien bleiben auf der Platte.</p>
        <div className="confirm-actions">
          <button className="confirm-cancel" onClick={onCancel} autoFocus>
            Abbrechen
          </button>
          <button
            className={`confirm-hold${holding ? ' holding' : ''}`}
            onPointerDown={(e) => e.button === 0 && setHolding(true)}
            onPointerUp={() => setHolding(false)}
            onPointerLeave={() => setHolding(false)}
            onKeyDown={(e) => isKey(e) && !e.repeat && setHolding(true)}
            onKeyUp={(e) => isKey(e) && setHolding(false)}
            onBlur={() => setHolding(false)}
          >
            <span>{target === 'all' ? 'Halten zum Leeren' : 'Halten zum Entfernen'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// Halftone sign above the link field: shows the chosen format and turns into the
// Snatchy mark as soon as a link is in. A shape says for a point (origin in the
// middle) whether it is empty (0), format color (1) or chalk (2).
const SIGN_W = 28;
const SIGN_H = 19;
const SIGN_BARS = [2.5, 5.5, 8.5, 4.5, 9.5, 6.5, 3.5];
const SIGN_LINES = [24, 18, 24, 11];
const SIGN_SHAPES = {
  video: (x, y) => (x > -7 && Math.abs(y) < (9.5 - x) * 0.55 ? 1 : 0),
  audio: (x, y) => ((x + 13) % 4 < 2 && Math.abs(y) < SIGN_BARS[Math.floor((x + 13) / 4)] ? 1 : 0),
  transcript: (x, y) =>
    (y + 8.5) % 5 < 2 && x > -12 && x + 12 < SIGN_LINES[Math.floor((y + 8.5) / 5)] ? 1 : 0,
  podcast: (x, y) => {
    const d = Math.hypot(x + 8.5, y - 8.5);
    const arc = x > -8.5 && y < 8.5 && (Math.abs(d - 9.3) < 1.3 || Math.abs(d - 15.6) < 1.3);
    return arc || Math.hypot(x + 6.2, y - 6.2) < 2.3 ? 1 : 0;
  },
  ready: (x, y) => {
    if (y < -8.5 || Math.abs(x) > (8.5 - y) * 0.64) return 0;
    const cut = y + 2.5 + x * 0.35;
    return Math.abs(cut) < 0.8 ? 0 : cut < 0 ? 2 : 1;
  },
};
// Dots on an edge are only partly covered and get smaller, which smooths the outline.
const SIGN_DOTS = Object.fromEntries(
  Object.entries(SIGN_SHAPES).map(([name, shape]) => [
    name,
    Array.from({ length: SIGN_W * SIGN_H }, (_, i) => {
      const hits = Array.from({ length: 16 }, (_, k) =>
        shape(
          (i % SIGN_W) - SIGN_W / 2 + ((k % 4) + 0.5) / 4,
          Math.floor(i / SIGN_W) - SIGN_H / 2 + (Math.floor(k / 4) + 0.5) / 4,
        ),
      ).filter(Boolean);
      const size = Math.sqrt(hits.length / 16);
      return { size: size < 0.4 ? 0 : size, chalk: hits[0] === 2 };
    }),
  ]),
);
const FormatSign = React.memo(({ shape }) => (
  <div className="sign">
    {SIGN_DOTS[shape].map((dot, i) => (
      <i
        key={i}
        className={dot.chalk ? 'chalk' : undefined}
        style={{ transform: `scale(${dot.size})`, transitionDelay: `${(i % SIGN_W) * 6}ms` }}
      />
    ))}
  </div>
));

function Row({ title, hint, children }) {
  return (
    <div className="set-row">
      <div className="set-text">
        <span>{title}</span>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

const FORMAT_KEYS = ['video', 'audio', 'transcript', 'podcast'];
const SHORTCUTS = [
  ['Strg + V', 'Link einfügen, egal wo du gerade bist'],
  ['Enter', 'Download starten (im Linkfeld)'],
  ['Strg + L', 'Ins Linkfeld springen'],
  ['Strg + 1 bis 4', 'Video, Audio, Transkript, Podcast'],
  ['Strg + O', 'Download-Ordner öffnen'],
  ['Strg + Komma', 'Einstellungen'],
  ['F1', 'Diese Hilfe'],
  ['Esc', 'Fenster schließen'],
];

const HelpText = ({ title, children }) => (
  <section className="set-group">
    <h3>{title}</h3>
    {children}
  </section>
);

function HelpContent() {
  return (
    <div className="settings help">
      <HelpText title="So geht's">
        <p>
          Link einfügen, Format wählen, Enter. Mehrere Links gehen auch auf einmal. Stehen Titel
          dabei, zeigt Snatchy sie als Namen an.
        </p>
      </HelpText>
      <HelpText title="Tastenkürzel">
        <dl className="help-keys">
          {SHORTCUTS.map(([keys, text]) => (
            <div key={keys}>
              <dt>{keys}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </HelpText>
      <HelpText title="Formate">
        <p>
          <b>Video</b> speichert MP4, <b>Audio</b> speichert MP3.
        </p>
        <p>
          <b>Transkript</b> speichert den gesprochenen Text. Gibt es keine Untertitel, schreibt
          Whisper mit. Das musst du extra installieren.
        </p>
        <p>
          <b>Podcast</b> braucht den Link zum RSS-Feed. Danach wählst du die Folgen aus. Sie landen
          in einem Ordner mit dem Namen des Podcasts.
        </p>
      </HelpText>
      <HelpText title="Playlists">
        <p>
          Bei einem Playlist-Link wählst du, was geladen wird. <b>Getrennte Videos</b> landen in
          einem Ordner mit dem Namen der Playlist. <b>Ein langes Video</b> ist eine einzelne Datei.
        </p>
        <p>
          Die Benachrichtigung kommt erst, wenn alles fertig ist. Private oder gelöschte Videos
          werden übersprungen und im Verlauf gezählt.
        </p>
      </HelpText>
      <HelpText title="Was der Status bedeutet">
        <p>
          <b>Wird gescannt</b>: Snatchy liest Titel und Formate. Die nächsten Links in der
          Warteschlange werden schon vorher gescannt und starten dann schneller.
        </p>
        <p>
          <b>Wird fertiggestellt</b>: Alles ist geladen, Bild und Ton werden zusammengefügt.
        </p>
        <p>
          <b>Livestream</b>: Snatchy nimmt auf, bis der Stream endet. Ein Dauerstream endet nie.
          Beim Entfernen bricht die Aufnahme ab, es bleibt höchstens eine unfertige Datei.
        </p>
      </HelpText>
      <HelpText title="Dauer und Restzeit">
        <p>
          Die Anzeige schaltest du in den Einstellungen ein. Die Zeit läuft ab dem ersten geladenen
          Byte, der Scan zählt nicht mit.
        </p>
        <p>
          Die Restzeit rechnet mit dem Tempo der letzten rund 20 Sekunden. Sie gilt für die aktuelle
          Datei.
        </p>
        <p>
          Bei YouTube kommen Bild und Ton oft als zwei Dateien. Dann steht <b>Teil 1 von 2: Bild</b>{' '}
          oder <b>Teil 2 von 2: Ton</b> dabei, und Fortschritt und Restzeit beginnen beim Ton neu.
        </p>
      </HelpText>
      <HelpText title="Wenn etwas nicht klappt">
        <p>
          <b>Login oder Altersschranke:</b> In den Einstellungen den Browser wählen, in dem du
          angemeldet bist, und ihn vorher schließen.
        </p>
        <p>
          <b>Seite nicht unterstützt:</b> Den Fallback für schwierige Seiten einschalten. Er braucht
          Playwright.
        </p>
        <p>
          <b>Abgebrochen:</b> Auf das Pfeilsymbol am Eintrag klicken, um es noch einmal zu
          versuchen.
        </p>
      </HelpText>
    </div>
  );
}

function VelaApp() {
  const [url, setUrl] = useState('');
  const [format, setFormat] = useState('video');
  const [quality, setQuality] = useState('best');
  const [transcriptLang, setTranscriptLang] = useState('auto');
  const [whisperModel, setWhisperModel] = useState('base');
  const [playlistMode, setPlaylistMode] = useState('single');
  const [downloads, setDownloads] = useState([]);
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('snatchy-history') || '[]');
    } catch {
      return [];
    }
  });
  const [expandedHistoryId, setExpandedHistoryId] = useState(null);
  const [copiedHistoryId, setCopiedHistoryId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [launchKey, setLaunchKey] = useState(0);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [folder, setFolder] = useState('');
  const [autoStart, setAutoStart] = useState(true);
  const [notifications, setNotifications] = useState(true);
  const [openAfter, setOpenAfter] = useState(false);
  const [openFileAfter, setOpenFileAfter] = useState(false);
  const [encoding, setEncoding] = useState('utf-8');
  const [cookiesBrowser, setCookiesBrowser] = useState('none');
  const [playwrightFallback, setPlaywrightFallback] = useState(false);
  const [coverArt, setCoverArt] = useState('default');
  const [theme, setTheme] = useState('dark');
  // Speed display: off by default. lineMbit is a string so the field can be empty.
  const [showSpeed, setShowSpeed] = useState(false);
  const [lineMbit, setLineMbit] = useState('');
  const [showDuration, setShowDuration] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [etaEstimator] = useState(createEtaEstimator);
  const [batches] = useState(createBatches);
  const [speedMeter] = useState(createSpeedMeter);
  // Podcast episode selection: null = closed, otherwise { feedUrl, loading, error, episodes }.
  const [podcastPicker, setPodcastPicker] = useState(null);
  // Adjustable number for the "First N" / "Last N" quick selection in the episode dialog.
  // Kept as a string (not a number) so the field really stays empty
  // when cleared instead of jumping to "0".
  const [episodeCountInput, setEpisodeCountInput] = useState('5');
  // Backend dependencies (default true so no warning flashes before the check)
  const [deps, setDeps] = useState({ ytDlpAvailable: true, ffmpegAvailable: true });

  const snatchy = getSnatchyAPI();

  const links = parseLinkInput(url);
  // The episode dialog handles one feed at a time.
  const isFeed = links.length === 1 && looksLikePodcastFeed(links[0].url);
  // Gray out formats that cannot match the pasted URL: for a
  // detected RSS feed video/audio/transcript are impossible, for every
  // other URL podcast is impossible. Empty field -> no restriction.
  const disabledFormats = !url.trim()
    ? []
    : isFeed
      ? ['video', 'audio', 'transcript']
      : ['podcast'];
  const changeFormat = (v) => {
    setFormat(v);
    if (v === 'video') setQuality('best');
    else if (v === 'audio' || v === 'podcast') setQuality('256k');
  };

  // Id of the currently running download (for backend events)
  const activeIdsRef = useRef(new Set());
  // Keep the current folder available for event handlers
  const folderRef = useRef(folder);
  useEffect(() => {
    folderRef.current = folder;
  }, [folder]);
  // Mirror notification setting + download list for event handlers
  const notificationsRef = useRef(notifications);
  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);
  const openAfterRef = useRef(openAfter);
  useEffect(() => {
    openAfterRef.current = openAfter;
  }, [openAfter]);
  const openFileAfterRef = useRef(openFileAfter);
  useEffect(() => {
    openFileAfterRef.current = openFileAfter;
  }, [openFileAfter]);
  const downloadsRef = useRef(downloads);
  useEffect(() => {
    downloadsRef.current = downloads;
  }, [downloads]);

  useEffect(() => {
    const init = async () => {
      const savedTheme = localStorage.getItem('snatchy-theme') || 'dark';
      setTheme(savedTheme);
      document.body.dataset.theme = savedTheme;

      const savedAuto = localStorage.getItem('snatchy-auto-start');
      if (savedAuto !== null) setAutoStart(savedAuto === 'true');
      const savedNotif = localStorage.getItem('snatchy-notifications');
      if (savedNotif !== null) setNotifications(savedNotif === 'true');
      const savedOpenAfter = localStorage.getItem('snatchy-open-after');
      if (savedOpenAfter !== null) setOpenAfter(savedOpenAfter === 'true');
      const savedOpenFileAfter = localStorage.getItem('snatchy-open-file-after');
      if (savedOpenFileAfter !== null) setOpenFileAfter(savedOpenFileAfter === 'true');
      setShowSpeed(localStorage.getItem('snatchy-show-speed') === 'true');
      setLineMbit(localStorage.getItem('snatchy-line-mbit') || '');
      setShowDuration(localStorage.getItem('snatchy-show-duration') === 'true');
      const savedEncoding = localStorage.getItem('snatchy-encoding');
      if (savedEncoding) setEncoding(savedEncoding);
      const savedCookies = localStorage.getItem('snatchy-cookies-browser');
      if (savedCookies) setCookiesBrowser(savedCookies);
      const savedPw = localStorage.getItem('snatchy-playwright-fallback');
      if (savedPw !== null) setPlaywrightFallback(savedPw === 'true');
      const savedCoverArt = localStorage.getItem('snatchy-cover-art');
      if (savedCoverArt) setCoverArt(savedCoverArt);
      const savedModel = localStorage.getItem('snatchy-whisper-model');
      if (savedModel) setWhisperModel(savedModel);
      const savedLang = localStorage.getItem('snatchy-transcript-lang');
      if (savedLang) setTranscriptLang(savedLang);

      try {
        const state = await snatchy.getState();
        setMaximized(!!state.maximized);
        const savedFolder = localStorage.getItem('snatchy-output-folder');
        if (savedFolder) {
          setFolder(savedFolder);
        } else {
          setFolder(state.defaultDownloadFolder || 'Downloads');
        }
        setDeps({
          ytDlpAvailable: state.ytDlpAvailable !== false,
          ffmpegAvailable: state.ffmpegAvailable !== false,
        });
      } catch (e) {
        console.error('Initialisierung fehlgeschlagen:', e);
      }
    };
    init();
  }, []);

  useEffect(() => {
    document.body.dataset.theme = theme;
    localStorage.setItem('snatchy-theme', theme);
    snatchy.setTheme(theme);
  }, [theme, snatchy]);

  useEffect(() => {
    if (folder) localStorage.setItem('snatchy-output-folder', folder);
  }, [folder]);
  useEffect(() => {
    localStorage.setItem('snatchy-auto-start', String(autoStart));
  }, [autoStart]);
  useEffect(() => {
    localStorage.setItem('snatchy-notifications', String(notifications));
  }, [notifications]);
  useEffect(() => {
    localStorage.setItem('snatchy-open-after', String(openAfter));
  }, [openAfter]);
  useEffect(() => {
    localStorage.setItem('snatchy-open-file-after', String(openFileAfter));
  }, [openFileAfter]);
  useEffect(() => {
    localStorage.setItem('snatchy-show-speed', String(showSpeed));
  }, [showSpeed]);
  useEffect(() => {
    localStorage.setItem('snatchy-line-mbit', lineMbit);
  }, [lineMbit]);
  useEffect(() => {
    localStorage.setItem('snatchy-show-duration', String(showDuration));
  }, [showDuration]);
  useEffect(() => window.electron.onMaximizedChange(setMaximized), []);
  useEffect(() => {
    localStorage.setItem('snatchy-encoding', encoding);
  }, [encoding]);
  useEffect(() => {
    localStorage.setItem('snatchy-cookies-browser', cookiesBrowser);
  }, [cookiesBrowser]);
  useEffect(() => {
    localStorage.setItem('snatchy-playwright-fallback', String(playwrightFallback));
  }, [playwrightFallback]);
  useEffect(() => {
    localStorage.setItem('snatchy-cover-art', coverArt);
  }, [coverArt]);
  useEffect(() => {
    localStorage.setItem('snatchy-whisper-model', whisperModel);
  }, [whisperModel]);
  useEffect(() => {
    localStorage.setItem('snatchy-transcript-lang', transcriptLang);
  }, [transcriptLang]);
  useEffect(() => {
    localStorage.setItem('snatchy-history', JSON.stringify(history));
  }, [history]);

  // Adapt the format automatically to the pasted URL so that no nonsensical
  // combination (e.g. podcast format with a YouTube link) remains.
  // If the URL looks like an RSS feed -> switch to podcast, otherwise away
  // from podcast back to video (the other three formats stay as they were).
  useEffect(() => {
    if (!url.trim()) return;
    if (isFeed && format !== 'podcast') {
      changeFormat('podcast');
    } else if (!isFeed && format === 'podcast') {
      setFormat('video');
      setQuality('1080p');
    }
  }, [url]);

  // Short "Saved" hint in the settings on every change -
  // skipped on first mount (loading the saved values is not a "save").
  const settingsMountedRef = useRef(false);
  const settingsSavedTimeoutRef = useRef(null);
  useEffect(() => {
    if (!settingsMountedRef.current) {
      settingsMountedRef.current = true;
      return;
    }
    setSettingsSaved(true);
    clearTimeout(settingsSavedTimeoutRef.current);
    settingsSavedTimeoutRef.current = setTimeout(() => setSettingsSaved(false), 1800);
    return () => clearTimeout(settingsSavedTimeoutRef.current);
  }, [
    showSpeed,
    lineMbit,
    showDuration,
    folder,
    autoStart,
    notifications,
    openAfter,
    openFileAfter,
    encoding,
    cookiesBrowser,
    playwrightFallback,
    coverArt,
    whisperModel,
    transcriptLang,
  ]);

  // Result of a scan: name, and for playlists the number of entries.
  const applyInfo = (id, info) =>
    setDownloads((prev) =>
      prev.map((d) =>
        d.id === id
          ? {
              ...d,
              filename: d.displayNameLocked || !info.title ? d.filename : info.title,
              // The files of a playlist would otherwise overwrite its name.
              displayNameLocked: d.displayNameLocked || !!(info.playlist && info.title),
              isLive: info.isLive,
              playlistCount: info.playlist ? info.playlist.count : undefined,
            }
          : d,
      ),
    );

  // One entry of a batch is through. With the last one the notification appears and
  // the folder opens.
  const settle = (item, result, last) => {
    const totals = batches.settle(item.batch, item.id, result, last && last.outputFolder);
    if (!totals || totals.done === 0) return;
    const target = totals.folder || folderRef.current;
    const single = totals.done + totals.failed === 1 && last;
    if (notificationsRef.current && typeof Notification !== 'undefined') {
      try {
        const failed = totals.failed ? `, ${totals.failed} fehlgeschlagen` : '';
        const n = new Notification(
          single ? 'Snatchy: Download abgeschlossen' : 'Snatchy: Downloads abgeschlossen',
          {
            body: single ? last.body : `${totals.done} fertig${failed}`,
            icon: new URL('../assets/icons/icon-512.png', window.location.href).href,
          },
        );
        // Click on the notification opens the finished file, or the folder for several.
        n.onclick = () =>
          single && last.filePath ? snatchy.openFile(last.filePath) : snatchy.openFolder(target);
      } catch {
        /* Notification not available */
      }
    }
    if (openAfterRef.current) snatchy.openFolder(target);
  };

  useEffect(() => {
    const updateItem = (id, patch) => {
      setDownloads((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    };

    // The time starts with the first data, not with the scan before it.
    const markLoading = (id, patch) =>
      setDownloads((prev) =>
        prev.map((d) =>
          d.id === id
            ? { ...d, status: 'downloading', startedAt: d.startedAt || Date.now(), ...patch }
            : d,
        ),
      );

    const unsubscribeInfo = snatchy.onInfo(({ id, info }) => applyInfo(id, info));
    const unsubscribeRecording = snatchy.onRecording(({ id }) => {
      // ffmpeg reports several times a second, once is enough.
      const item = downloadsRef.current.find((d) => d.id === id);
      if (item && !item.recording) markLoading(id, { recording: true });
    });

    const unsubscribeProgress = snatchy.onProgress((progress) => {
      if (progress.percent === undefined) return;
      speedMeter.update(progress.id, progress.bytesPerSecond || 0, Date.now());
      // Also back from "finishing" if a fallback stage downloads again.
      markLoading(progress.id, {
        etaSmooth: etaEstimator.update(progress.id, progress, Date.now()),
        progress: progress.percent,
        speed: progress.speed || undefined,
        eta: progress.eta || undefined,
        etaSeconds: progress.etaSeconds,
        totalBytes: progress.totalBytes,
        filesize: progress.total || undefined,
      });
    });

    const unsubscribeLog = snatchy.onLog(({ id, line }) => {
      console.log('[Backend]', line);
      // Mark the Whisper phase so that the row shows an indeterminate progress.
      if (/^\[Whisper\]/.test(line)) markLoading(id, { transcribing: true });
      const position = line.match(/^\[download\] Downloading item (\d+) of (\d+)/);
      if (position) {
        // yt-dlp reads the page of every playlist entry before loading it.
        speedMeter.remove(id);
        etaEstimator.remove(id);
        updateItem(id, {
          status: 'scanning',
          progress: 0,
          speed: undefined,
          filesize: undefined,
          etaSmooth: undefined,
          part: null,
          playlistIndex: Number(position[1]),
          playlistCount: Number(position[2]),
        });
      }
      const formatIds = parseFormatIds(line);
      if (formatIds) updateItem(id, { formatIds, part: null });
      const file = parseFilenameFromLog(line);
      if (file) {
        setDownloads((prev) =>
          prev.map((d) => {
            const part = d.id === id ? partLabel(file, d.formatIds) : null;
            return part && part !== d.part
              ? { ...d, part, progress: 0, speed: undefined, etaSmooth: undefined }
              : d;
          }),
        );
      }
      // For podcast episodes the clean episode title stays, instead of being
      // overwritten by the (often more technical) file name from the enclosure link.
      const activeItem = downloadsRef.current.find((d) => d.id === id);
      if (activeItem && activeItem.displayNameLocked) return;
      if (file) updateItem(id, { filename: file });
    });

    const unsubscribeFinishing = snatchy.onFinishing(({ id }) => {
      speedMeter.remove(id);
      const item = downloadsRef.current.find((d) => d.id === id);
      // A playlist in one entry goes on with its next video, a transcript with
      // Whisper: both keep their slot.
      if (!item || item.format === 'transcript' || item.playlistCount) return;
      updateItem(id, { status: 'finishing', speed: undefined, eta: undefined });
    });

    const unsubscribeCompleted = snatchy.onCompleted((payload) => {
      const id = payload.id;
      speedMeter.remove(id);
      etaEstimator.remove(id);
      activeIdsRef.current.delete(id);
      const item = downloadsRef.current.find((d) => d.id === id);
      // Finished file: video/MP3 path or - for transcripts - the .txt file.
      const targetPath = payload && (payload.filePath || payload.transcriptPath);
      const outputFolder = payload.outputFolder || folderRef.current;
      const files =
        payload.playlist && !payload.playlist.combined
          ? { count: payload.playlist.count, failed: payload.playlist.failed }
          : null;
      if (item) {
        const parts = files ? ` · ${files.count - files.failed} Dateien` : '';
        settle(item, 'done', {
          body: (item.filename || item.url) + parts,
          outputFolder,
          filePath: files ? null : targetPath,
        });
      }
      if (openFileAfterRef.current && targetPath && !files) {
        snatchy.openFile(targetPath);
      }
      // Completed downloads move into the history immediately instead of staying
      // in the queue as "done".
      setDownloads((prev) => prev.filter((d) => d.id !== id));
      if (item) {
        const entry = {
          id: item.id,
          url: item.url,
          filename: item.filename,
          format: item.format,
          category: item.category,
          completedAt: Date.now(),
          durationMs: item.startedAt ? Date.now() - item.startedAt : undefined,
          outputFolder,
          files,
          filePath: payload && payload.filePath,
          transcriptText: payload && payload.transcriptText,
          transcriptPath: payload && payload.transcriptPath,
          thumbnailUrl: payload && payload.thumbnailUrl,
        };
        setHistory((prev) => [entry, ...prev].slice(0, 20));
      }
    });

    const unsubscribeFailed = snatchy.onFailed(({ id, message }) => {
      console.error('Download fehlgeschlagen:', message);
      speedMeter.remove(id);
      etaEstimator.remove(id);
      activeIdsRef.current.delete(id);
      const item = downloadsRef.current.find((d) => d.id === id);
      if (item) settle(item, 'failed');
      setDownloads((prev) =>
        prev.map((d) =>
          d.id === id
            ? { ...d, status: 'error', speed: undefined, eta: undefined, error: message }
            : d,
        ),
      );
    });

    return () => {
      unsubscribeInfo();
      unsubscribeRecording();
      unsubscribeProgress();
      unsubscribeLog();
      unsubscribeFinishing();
      unsubscribeCompleted();
      unsubscribeFailed();
    };
  }, [snatchy]);

  const downloadOptions = (item) => ({
    id: item.id,
    url: item.url,
    format: item.format === 'audio' ? 'mp3' : item.format === 'transcript' ? 'transcript' : 'mp4',
    quality: item.format === 'video' ? String(item.quality).replace(/p$/i, '') : undefined,
    audioQuality:
      item.format === 'audio' && item.quality ? String(item.quality).toUpperCase() : undefined,
    lang: item.format === 'transcript' ? item.lang || 'auto' : undefined,
    whisperModel: item.whisperModel || 'base',
    playlistMode:
      item.playlistMode === 'single'
        ? 'single-video'
        : item.playlistMode === 'combined'
          ? 'playlist-combined'
          : 'playlist-items',
    outputFolder: folderRef.current,
    subfolder: item.subfolder,
    fileName: item.fileName,
    encoding: item.encoding || 'utf-8',
    cookiesBrowser: item.cookiesBrowser || 'none',
    playwrightFallback: !!item.playwrightFallback,
    // Applies to all formats: video (MP4), audio/podcast episodes (MP3, real
    // embedding) and transcript (TXT, preview in the history only).
    embedCoverArt: item.coverArt === 'thumbnail',
  });

  const startItem = useCallback(
    (item) => {
      activeIdsRef.current.add(item.id);
      setDownloads((prev) =>
        prev.map((d) =>
          d.id === item.id
            ? {
                ...d,
                status: 'scanning',
                progress: 0,
                etaSeconds: undefined,
                etaSmooth: undefined,
                startedAt: undefined,
                recording: false,
                part: null,
                transcribing: false,
              }
            : d,
        ),
      );

      const options = downloadOptions(item);

      snatchy
        .startDownload(options)
        .then((result) => {
          if (!result.ok) {
            // Usually download:failed was first; settling twice has no effect.
            settle(item, 'failed');
            setDownloads((prev) =>
              prev.map((d) =>
                d.id === item.id ? { ...d, status: 'error', error: result.error } : d,
              ),
            );
            activeIdsRef.current.delete(item.id);
          }
        })
        .catch((err) => {
          console.error('Backend Exception:', err);
          settle(item, 'failed');
          setDownloads((prev) =>
            prev.map((d) => (d.id === item.id ? { ...d, status: 'error', error: String(err) } : d)),
          );
          activeIdsRef.current.delete(item.id);
        });
    },
    [snatchy],
  );

  // Process the queue, see core/downloadQueue.js for the rules
  useEffect(() => {
    pickNextDownloads(downloads, activeIdsRef.current).forEach(startItem);
    const next = pickNextScan(downloads, activeIdsRef.current);
    if (!next) return;
    const setScan = (scan) =>
      setDownloads((prev) => prev.map((d) => (d.id === next.id ? { ...d, scan } : d)));
    setScan('running');
    snatchy
      .scanDownload(downloadOptions(next))
      .catch(() => ({ ok: false }))
      .then((result) => {
        if (result.ok) applyInfo(next.id, result.info);
        setScan(result.ok ? 'done' : 'failed');
      });
  }, [downloads, startItem]);

  // Resolve the podcast RSS feed and open the episode selection dialog. The actual
  // download only starts when the user confirms in the dialog - until then
  // nothing is added to the queue.
  const openPodcastPicker = useCallback(
    (feedUrl) => {
      setPodcastPicker({ feedUrl, loading: true, error: null, episodes: [] });
      snatchy
        .resolvePodcast(feedUrl)
        .then((result) => {
          setPodcastPicker((prev) => {
            if (!prev || prev.feedUrl !== feedUrl) return prev; // closed/replaced in the meantime
            if (!result.ok) return { ...prev, loading: false, error: result.error };
            return {
              ...prev,
              loading: false,
              title: result.title,
              episodes: result.episodes.map((ep, idx) => ({ ...ep, idx, selected: true })),
            };
          });
        })
        .catch((err) => {
          setPodcastPicker((prev) =>
            prev && prev.feedUrl === feedUrl
              ? { ...prev, loading: false, error: String(err) }
              : prev,
          );
        });
    },
    [snatchy],
  );

  const closePodcastPicker = useCallback(() => setPodcastPicker(null), []);

  const toggleEpisode = useCallback((idx) => {
    setPodcastPicker((prev) =>
      prev
        ? {
            ...prev,
            episodes: prev.episodes.map((ep) =>
              ep.idx === idx ? { ...ep, selected: !ep.selected } : ep,
            ),
          }
        : prev,
    );
  }, []);

  const selectAllEpisodes = useCallback((selected) => {
    setPodcastPicker((prev) =>
      prev ? { ...prev, episodes: prev.episodes.map((ep) => ({ ...ep, selected })) } : prev,
    );
  }, []);

  // Feeds usually list episodes newest first - "First N" = start of the
  // list (newest), "Last N" = end of the list (oldest). n=0 is explicitly
  // allowed (selects nothing) instead of being forced up to at least 1.
  const selectFirstN = useCallback((n) => {
    setPodcastPicker((prev) => {
      if (!prev) return prev;
      const count = Math.max(0, Math.min(n, prev.episodes.length));
      return { ...prev, episodes: prev.episodes.map((ep, i) => ({ ...ep, selected: i < count })) };
    });
  }, []);

  const selectLastN = useCallback((n) => {
    setPodcastPicker((prev) => {
      if (!prev) return prev;
      const total = prev.episodes.length;
      const count = Math.max(0, Math.min(n, total));
      return {
        ...prev,
        episodes: prev.episodes.map((ep, i) => ({ ...ep, selected: i >= total - count })),
      };
    });
  }, []);

  // Confirmation: only add the selected episodes to the queue
  // (audio, URL = direct enclosure link -> runs through the normal MP3
  // pipeline, yt-dlp downloads directly linked audio files directly).
  const confirmPodcastPicker = useCallback(() => {
    setPodcastPicker((prev) => {
      if (!prev) return prev;
      const selected = prev.episodes.filter((ep) => ep.selected);
      if (selected.length === 0) return prev;
      const base = Date.now();
      const newDownloads = selected.map((ep, i) => ({
        id: base + i,
        batch: base,
        url: ep.audioUrl,
        filename: ep.title,
        displayNameLocked: true,
        format: 'audio',
        category: 'podcast',
        subfolder: prev.title,
        fileName: ep.fileName,
        quality,
        encoding,
        cookiesBrowser,
        playwrightFallback,
        coverArt,
        status: autoStart ? 'queued' : 'paused',
        progress: 0,
        filesize: undefined,
        speed: undefined,
        eta: undefined,
      }));
      if (autoStart) newDownloads.forEach((d) => batches.open(base, d.id));
      setDownloads((dl) => [...newDownloads, ...dl]);
      return null;
    });
  }, [quality, encoding, cookiesBrowser, playwrightFallback, coverArt, autoStart]);

  // Add download(s) to the queue, one entry per link. See core/linkInput.js for
  // the accepted forms.
  const addDownload = useCallback(() => {
    const entries = parseLinkInput(url);
    if (entries.length === 0) return;

    if (format === 'podcast') {
      openPodcastPicker(entries[0].url);
      setUrl('');
      return;
    }

    const base = Date.now();
    const newDownloads = entries.map((entry, i) => ({
      id: base + i,
      batch: base,
      url: entry.url,
      filename: entry.title || entry.url,
      displayNameLocked: entry.title !== '',
      format,
      quality,
      lang: transcriptLang,
      whisperModel,
      playlistMode,
      encoding,
      cookiesBrowser,
      playwrightFallback,
      coverArt,
      status: autoStart ? 'queued' : 'paused',
      progress: 0,
      filesize: undefined,
      speed: undefined,
      eta: undefined,
    }));

    if (autoStart) newDownloads.forEach((d) => batches.open(base, d.id));
    setDownloads((prev) => [...newDownloads, ...prev]);
    setUrl('');
  }, [
    url,
    format,
    quality,
    transcriptLang,
    whisperModel,
    playlistMode,
    encoding,
    cookiesBrowser,
    playwrightFallback,
    coverArt,
    autoStart,
    openPodcastPicker,
  ]);

  // Remove download (cancel the active download first)
  const removeDownload = (id) => {
    activeIdsRef.current.delete(id);
    snatchy.cancelDownload(id); // also ends a scan that runs ahead
    speedMeter.remove(id);
    etaEstimator.remove(id);
    const item = downloads.find((d) => d.id === id);
    if (item) settle(item, 'removed');
    setDownloads((prev) => prev.filter((d) => d.id !== id));
  };

  const queueDownload = (id) => {
    const item = downloads.find((d) => d.id === id);
    if (item) batches.open(item.batch, id);
    setDownloads((prev) =>
      prev.map((d) =>
        d.id === id
          ? { ...d, status: 'queued', progress: 0, error: undefined, scan: undefined }
          : d,
      ),
    );
  };

  const openFolder = () => {
    snatchy.openFolder(folder);
  };

  // Keyboard shortcuts, listed in SHORTCUTS. No dependency list: the handler always
  // needs the current state.
  useEffect(() => {
    const onKey = (e) => {
      if (removeTarget) return; // the confirm dialog has its own keys
      if (e.key === 'Escape') {
        if (showHelp) setShowHelp(false);
        else if (podcastPicker) closePodcastPicker();
        else setShowSettings(false);
        return;
      }
      if (podcastPicker) return;
      const ctrl = e.ctrlKey && !e.altKey && !e.shiftKey;
      const key = e.key.toLowerCase();
      if (key === 'f1' || (ctrl && key === ',')) {
        e.preventDefault();
        setShowHelp(key === 'f1');
        setShowSettings(key !== 'f1');
        return;
      }
      if (!ctrl || showHelp || showSettings) return;
      const field = document.querySelector('.vurl-inp');
      if (key === 'v') {
        // Only move the focus, the browser then pastes into the field itself.
        if (!/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) field.focus();
      } else if (key === 'l') {
        e.preventDefault();
        field.select();
        field.focus();
      } else if (key === 'o') {
        e.preventDefault();
        openFolder();
      } else if (/^[1-4]$/.test(key)) {
        e.preventDefault();
        const next = FORMAT_KEYS[key - 1];
        if (!disabledFormats.includes(next) && next !== format) changeFormat(next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const chooseFolder = async () => {
    const selected = await snatchy.selectFolder();
    if (selected) {
      setFolder(selected);
    }
  };

  // Remove failed ones from the queue (active/waiting stay)
  const clearErrors = () => {
    setDownloads((prev) => prev.filter((d) => d.status !== 'error'));
  };

  // Removing only forgets the history entry. Files on disk are never touched.
  const [removeTarget, setRemoveTarget] = useState(null); // entry | 'all' | null
  const [toast, setToast] = useState('');
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2400);
    return () => clearTimeout(timer);
  }, [toast]);

  const removeHistoryEntry = (id) => setRemoveTarget(history.find((h) => h.id === id));
  const clearHistory = () => setRemoveTarget('all');
  const confirmRemove = () => {
    const all = removeTarget === 'all';
    setHistory((prev) => (all ? [] : prev.filter((h) => h.id !== removeTarget.id)));
    setExpandedHistoryId(null);
    setRemoveTarget(null);
    setToast(all ? 'Verlauf geleert' : 'Aus dem Verlauf entfernt');
  };

  const copyTranscript = (id, text) => {
    navigator.clipboard.writeText(text || '').then(() => {
      setCopiedHistoryId(id);
      setTimeout(() => setCopiedHistoryId((current) => (current === id ? null : current)), 1800);
    });
  };

  const activeCount = downloads.filter((d) =>
    ['scanning', 'downloading', 'finishing', 'queued'].includes(d.status),
  ).length;
  const completedCount = history.length;

  const qualityOptions =
    format === 'video'
      ? [
          { value: 'best', label: 'Beste verfügbare' },
          { value: '480p', label: '480p SD' },
          { value: '720p', label: '720p HD' },
          { value: '1080p', label: '1080p FHD' },
          { value: '2160p', label: '4K UHD' },
        ]
      : [
          { value: '128k', label: '128 kbps' },
          { value: '192k', label: '192 kbps' },
          { value: '256k', label: '256 kbps' },
          { value: '320k', label: '320 kbps (best)' },
        ];

  // Language options for the transcript (subtitle selection or Whisper language).
  // Default is "Automatic": the language is detected by AI (Whisper detects
  // it itself unless a fixed language is given).
  const langOptions = [
    { value: 'auto', label: 'Automatisch erkennen (empfohlen)' },
    { value: 'de', label: 'Deutsch' },
    { value: 'en', label: 'English' },
    { value: 'es', label: 'Español' },
    { value: 'fr', label: 'Français' },
    { value: 'it', label: 'Italiano' },
    { value: 'pt', label: 'Português' },
    { value: 'all', label: 'Alle (Untertitel)' },
  ];

  function DownloadItem({ download }) {
    const pct = Math.min(100, Math.max(0, download.progress));
    const isTranscript = download.format === 'transcript';
    // Whisper provides no percentage value -> indeterminate (running) bar.
    const indeterminate =
      download.status === 'queued' ||
      download.status === 'paused' ||
      download.status === 'finishing' ||
      download.status === 'scanning' ||
      download.recording ||
      (isTranscript && download.transcribing);
    const downloadingLabel = isTranscript
      ? download.transcribing
        ? 'Transkribiere (Whisper)…'
        : 'Transkript wird erstellt…'
      : download.recording
        ? 'Livestream wird aufgenommen'
        : download.speed
          ? `${Math.round(pct)}% · ${download.speed}`
          : `${Math.round(pct)}%`;
    const label =
      download.status === 'queued'
        ? download.scan === 'running'
          ? 'Wird vorab gescannt…'
          : download.scan === 'done'
            ? download.isLive
              ? 'Bereit · Livestream'
              : 'Bereit, wartet'
            : 'In Warteschlange'
        : download.status === 'scanning'
          ? isTranscript
            ? 'Suche Untertitel…'
            : 'Wird gescannt…'
          : download.status === 'paused'
            ? 'Angehalten'
            : download.status === 'downloading'
              ? downloadingLabel
              : download.status === 'finishing'
                ? 'Wird fertiggestellt…'
                : download.status === 'error'
                  ? 'Fehlgeschlagen'
                  : download.status;

    const fillClass = download.status === 'error' ? 'fe' : indeterminate ? 'fq' : 'fv';

    return (
      <div className={`vdlr vdlr-live is-${download.status}`} data-category={categoryOf(download)}>
        <div className="vdlr-ico">
          <CategoryIcon item={download} />
        </div>
        <div className="vdlr-body">
          <div className="vdlr-name" title={download.error || download.filename}>
            {download.filename}
          </div>
          <div className="vdlr-meta">
            {download.playlistCount > 0 && (
              <span className="vdlr-time">
                {download.playlistIndex
                  ? `Video ${download.playlistIndex} von ${download.playlistCount}`
                  : `${download.playlistCount} Videos`}
              </span>
            )}
            {download.filesize && <span className="vdlr-size">{download.filesize}</span>}
            {download.part && download.status === 'downloading' && (
              <span className="vdlr-time">{download.part}</span>
            )}
            <span className={`vdlr-st st-${download.status}`}>{label}</span>
            {showDuration &&
              download.startedAt &&
              ['scanning', 'downloading', 'finishing'].includes(download.status) && (
                <span className="vdlr-time">
                  <Elapsed since={download.startedAt} />
                  {download.status === 'downloading' &&
                    !download.transcribing &&
                    download.etaSmooth > 0 &&
                    ` · noch ca. ${formatDuration(roundEta(download.etaSmooth))}`}
                </span>
              )}
          </div>
          <div className="vdlr-track">
            <div
              className={`vdlr-fill ${fillClass}`}
              style={indeterminate ? { width: '100%' } : { width: pct + '%' }}
            />
          </div>
          {download.status === 'error' && download.error && (
            <div className="vdlr-err" title={download.error}>
              {download.error}
            </div>
          )}
        </div>
        <div className="vdlr-btns">
          {download.status === 'error' && (
            <IconButton aria-label="Wiederholen" onClick={() => queueDownload(download.id)}>
              <IconRetry />
            </IconButton>
          )}
          {download.status === 'paused' && (
            <IconButton aria-label="Starten" onClick={() => queueDownload(download.id)}>
              <IconPlay />
            </IconButton>
          )}
          <IconButton aria-label="Entfernen" onClick={() => removeDownload(download.id)}>
            <IconTrash />
          </IconButton>
        </div>
      </div>
    );
  }

  // History entry: completed download, for transcripts with a collapsible
  // text field for direct copying (file is additionally kept saved).
  function HistoryItem({ entry }) {
    const isTranscript = entry.format === 'transcript';
    const expanded = expandedHistoryId === entry.id;
    const time = formatHistoryTime(entry.completedAt);

    const canToggle = isTranscript && !!entry.transcriptText;
    const toggle = () => setExpandedHistoryId(expanded ? null : entry.id);

    return (
      <div className="vhist-item" data-category={categoryOf(entry)}>
        <div className="vdlr">
          <div
            className={`vdlr-clickzone${canToggle ? ' vdlr-toggleable' : ''}`}
            onClick={canToggle ? toggle : undefined}
          >
            <div className="vdlr-ico">
              {entry.thumbnailUrl ? (
                <img className="vdlr-thumb" src={entry.thumbnailUrl} alt="" />
              ) : (
                <CategoryIcon item={entry} />
              )}
            </div>
            <div className="vdlr-body">
              <div className="vdlr-name" title={entry.filename}>
                {entry.filename}
              </div>
              <div className="vdlr-meta">
                <span className="vhist-time">{time}</span>
                <span className="vhist-tag">{FILE_TAGS[entry.format] || 'MP4'}</span>
                {entry.files && (
                  <span className="vdlr-time">
                    {entry.files.failed
                      ? `${entry.files.count - entry.files.failed} von ${entry.files.count} Dateien`
                      : `${entry.files.count} Dateien`}
                  </span>
                )}
                {showDuration && entry.durationMs > 0 && (
                  <span className="vdlr-time" title="Gesamtdauer">
                    Dauer {formatDuration(entry.durationMs / 1000)}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="vdlr-btns">
            {canToggle && (
              <IconButton
                aria-label={expanded ? 'Text ausblenden' : 'Text anzeigen'}
                onClick={toggle}
              >
                <IconText />
              </IconButton>
            )}
            <IconButton
              aria-label="Ordner öffnen"
              onClick={() => snatchy.openFolder(entry.outputFolder)}
            >
              <IconFolder />
            </IconButton>
            <IconButton
              aria-label="Aus Verlauf entfernen"
              onClick={() => removeHistoryEntry(entry.id)}
            >
              <IconTrash />
            </IconButton>
          </div>
        </div>
        {expanded && canToggle && (
          <div className="vtxt-panel">
            <textarea
              className="vtxt-area"
              readOnly
              value={entry.transcriptText}
              onFocus={(e) => e.target.select()}
            />
            <div className="vtxt-actions">
              <Button
                variant="neutral"
                onClick={() => copyTranscript(entry.id, entry.transcriptText)}
              >
                Text kopieren
              </Button>
              {copiedHistoryId === entry.id && <span className="vtxt-copied">Kopiert!</span>}
            </div>
          </div>
        )}
      </div>
    );
  }

  const InputCard = () => {
    const platform = detectPlatform(links[0]?.url);
    const idle = downloads.length === 0;
    // Clicking download bumps the key, so the arrow icon is remounted and
    // replays its "launch" animation from the start every time.
    const launch = () => {
      setLaunchKey((k) => k + 1);
      addDownload();
    };
    return (
      <div className="command">
        {/* One bar: paste while empty, download once a link is in. */}
        {UrlBar({
          value: url,
          onChange: setUrl,
          onPaste: (text) => setUrl(text),
          onSubmit: launch,
          placeholder: format === 'podcast' ? 'Podcast-Feed einfügen …' : 'Link einfügen …',
          action: url.trim() ? (
            <Button variant="primary" onClick={launch} className="snatch-cta">
              <span key={launchKey} className={`cta-ico${launchKey > 0 ? ' fire' : ''}`}>
                <IconDownload />
              </span>
              {format === 'podcast'
                ? 'Folgen auswählen'
                : autoStart
                  ? 'Herunterladen'
                  : 'Zur Warteschlange'}
            </Button>
          ) : null,
        })}
        <div className="opts-row">
          {FormatToggle({
            value: format,
            disabled: disabledFormats,
            onChange: changeFormat,
          })}
          {format !== 'transcript' && (
            <div className="quality-select">
              <Select value={quality} onChange={setQuality} options={qualityOptions} />
            </div>
          )}
          <div className="opts-spacer" />
          {platform && platform.note && <div className="platform-badge">{platform.note}</div>}
          <div className="dest">
            <button className="dest-btn" onClick={chooseFolder} title={`${folder} – ändern`}>
              <IconFolder />
              <span>{(folder || 'Downloads').split(/[\\/]/).filter(Boolean).pop()}</span>
            </button>
            <button className="dest-btn" onClick={openFolder}>
              Öffnen
            </button>
          </div>
        </div>
        {links.some((link) => looksLikePlaylist(link.url)) && (
          <div className="pl-anim">
            {PlaylistMode({ mode: playlistMode, onChange: setPlaylistMode })}
          </div>
        )}
        <div className="collapse" inert={idle ? undefined : ''}>
          <div className="collapse-inner">
            {history.length > 0 && (
              <div className="idle-history">
                <div className="dl-header">
                  <span className="dl-htitle">Zuletzt geladen</span>
                  <span className="dl-count">{history.length}</span>
                  <div style={{ flex: 1 }} />
                  <button className="dl-clear" onClick={clearHistory}>
                    Verlauf leeren
                  </button>
                </div>
                <div className="dl-list">
                  {history.map((h) => (
                    <React.Fragment key={h.id}>{HistoryItem({ entry: h })}</React.Fragment>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Empty state: plain left-aligned text that says what to do next.
  const EmptyState = ({ title, text }) => (
    <div className="empty">
      <p className="empty-title">{title}</p>
      <p className="empty-text">{text}</p>
    </div>
  );

  // Main view: command bar and queue on the left, history on the right.
  // Without downloads the input sits vertically centered (the spacers above and
  // below grow); once something is queued they shrink with an animation, the
  // input slides up and the list opens below it.
  const DownloadsTab = () => (
    <div className={`layout${downloads.length === 0 ? ' is-idle' : ''}`}>
      <main className={`workspace${downloads.length === 0 ? ' is-idle' : ''}`} data-format={format}>
        <div className="ws-spacer ws-top" aria-hidden="true">
          <FormatSign shape={url.trim() ? 'ready' : format} />
        </div>
        {InputCard()}
        {(!deps.ytDlpAvailable || !deps.ffmpegAvailable) && (
          <div className="dep-warning">
            <IconWarn />
            <span>
              {!deps.ytDlpAvailable
                ? 'yt-dlp wurde nicht gefunden. Ohne yt-dlp im PATH sind keine Downloads möglich – bitte installieren (z. B. "pip install yt-dlp") und neu starten.'
                : 'ffmpeg wurde nicht gefunden. Für das Zusammenführen von MP4 und die MP3-Konvertierung wird ffmpeg benötigt – bitte installieren und neu starten.'}
            </span>
          </div>
        )}
        <section className="dl-section dl-queue" aria-hidden={downloads.length === 0}>
          {downloads.length > 0 && (
            <>
              <div className="dl-header">
                <span className="dl-htitle">Warteschlange</span>
                <span className="dl-count">{downloads.length}</span>
                <div style={{ flex: 1 }} />
                {downloads.some((d) => d.status === 'error') && (
                  <button className="dl-clear" onClick={clearErrors}>
                    Fehlgeschlagene entfernen
                  </button>
                )}
              </div>
              {showSpeed && <SpeedPanel meter={speedMeter} lineMbit={Number(lineMbit) || 0} />}
              <div className="dl-list">
                {downloads.map((d) => (
                  <React.Fragment key={d.id}>{DownloadItem({ download: d })}</React.Fragment>
                ))}
              </div>
            </>
          )}
        </section>
        <div className="ws-spacer ws-bottom" aria-hidden="true" />
      </main>
      <aside className="dl-section history-rail" inert={downloads.length === 0 ? '' : undefined}>
        <div className="dl-header">
          <span className="dl-htitle">Verlauf</span>
          {history.length > 0 && <span className="dl-count">{history.length}</span>}
          <div style={{ flex: 1 }} />
          {history.length > 0 && (
            <button className="dl-clear" onClick={clearHistory}>
              Verlauf leeren
            </button>
          )}
        </div>
        {history.length === 0 ? (
          EmptyState({
            title: 'Noch nichts fertig',
            text: 'Abgeschlossene Downloads erscheinen hier, mit Zugriff auf den Ordner.',
          })
        ) : (
          <div className="dl-list">
            {history.map((h) => (
              <React.Fragment key={h.id}>{HistoryItem({ entry: h })}</React.Fragment>
            ))}
          </div>
        )}
      </aside>
    </div>
  );

  // Settings: one list, grouped by topic. Label on the left, control on the right.
  const SettingsTab = () => (
    <div className="settings">
      <section className="set-group">
        <h3>Downloads</h3>
        <div className="set-row">
          <div className="set-text">
            <span>Speicherort</span>
            <small title={folder}>{folder}</small>
          </div>
          <button className="set-btn" onClick={chooseFolder}>
            Ändern
          </button>
        </div>
        <Row title="Sofort starten">
          <Switch checked={autoStart} onChange={setAutoStart} label="Sofort starten" />
        </Row>
        <Row title="Danach Ordner öffnen">
          <Switch checked={openAfter} onChange={setOpenAfter} label="Danach Ordner öffnen" />
        </Row>
        <Row title="Danach Datei öffnen">
          <Switch checked={openFileAfter} onChange={setOpenFileAfter} label="Danach Datei öffnen" />
        </Row>
        <Row title="Benachrichtigung">
          <Switch checked={notifications} onChange={setNotifications} label="Benachrichtigung" />
        </Row>
      </section>
      <section className="set-group">
        <h3>Tempo</h3>
        <Row title="Tempo anzeigen" hint="Graph über der Warteschlange, bleibt lokal">
          <Switch checked={showSpeed} onChange={setShowSpeed} label="Tempo anzeigen" />
        </Row>
        {showSpeed && (
          <Row title="Deine Leitung" hint="Leer: Vergleich mit dem Höchstwert">
            <span className="set-unit">
              <input
                value={lineMbit}
                inputMode="numeric"
                placeholder="250"
                aria-label="Leitung in Mbit/s"
                onChange={(e) => setLineMbit(e.target.value.replace(/\D/g, '').slice(0, 5))}
              />
              Mbit/s
            </span>
          </Row>
        )}
      </section>
      <section className="set-group">
        <h3>Dauer</h3>
        <Row title="Dauer anzeigen" hint="Laufzeit und Restzeit, im Verlauf die Gesamtdauer">
          <Switch checked={showDuration} onChange={setShowDuration} label="Dauer anzeigen" />
        </Row>
      </section>
      <section className="set-group">
        <h3>Dateien</h3>
        <Row title="Cover-Bild">
          <Select
            value={coverArt}
            onChange={setCoverArt}
            options={[
              { value: 'default', label: 'Keins' },
              { value: 'thumbnail', label: 'Video-Thumbnail' },
            ]}
          />
        </Row>
        <Row title="Dateinamen">
          <Select
            value={encoding}
            onChange={setEncoding}
            options={[
              { value: 'utf-8', label: 'UTF-8' },
              { value: 'cp1252', label: 'Windows-1252' },
              { value: 'system', label: 'System' },
            ]}
          />
        </Row>
      </section>
      <section className="set-group">
        <h3>Transkript</h3>
        <Row title="Sprache">
          <Select value={transcriptLang} onChange={setTranscriptLang} options={langOptions} />
        </Row>
        <Row title="Whisper-Modell" hint="Größer heißt genauer und langsamer">
          <Select
            value={whisperModel}
            onChange={setWhisperModel}
            options={[
              { value: 'tiny', label: 'tiny, sehr schnell' },
              { value: 'base', label: 'base, empfohlen' },
              { value: 'small', label: 'small, genauer' },
              { value: 'medium', label: 'medium, langsam' },
              { value: 'large', label: 'large, sehr langsam' },
            ]}
          />
        </Row>
      </section>
      <section className="set-group">
        <h3>Für Problemfälle</h3>
        <Row title="Browser-Cookies" hint="Bei Login oder Altersschranke, Browser vorher schließen">
          <Select
            value={cookiesBrowser}
            onChange={setCookiesBrowser}
            options={[
              { value: 'none', label: 'Keine' },
              ...[
                'Chrome',
                'Firefox',
                'Edge',
                'Brave',
                'Opera',
                'Vivaldi',
                'Chromium',
                'Whale',
              ].map((name) => ({ value: name.toLowerCase(), label: name })),
            ]}
          />
        </Row>
        <Row title="Fallback für schwierige Seiten" hint="Experimentell und langsamer">
          <Switch
            checked={playwrightFallback}
            onChange={setPlaywrightFallback}
            label="Fallback für schwierige Seiten"
          />
        </Row>
      </section>
    </div>
  );

  // Podcast episode selection dialog: appears after resolving the RSS feed,
  // before anything is added to the queue. Allows single selection,
  // All/None and a customizable "First N"/"Last N" quick selection.
  const PodcastPickerModal = () => {
    if (!podcastPicker) return null;
    const { loading, error, episodes } = podcastPicker;
    const selectedCount = episodes.filter((ep) => ep.selected).length;
    // Only for display/logic of the First/Last buttons - the input field itself
    // stays empty as long as the user has not entered anything (no forced "0").
    const episodeCount = Number(episodeCountInput) || 0;

    return (
      <div className="settings-overlay" onClick={closePodcastPicker}>
        <div className="podpick-content" onClick={(e) => e.stopPropagation()}>
          <div className="podpick-header">
            <span className="podpick-title">
              <IconPodcast /> Folgen auswählen
            </span>
            <IconButton aria-label="Schließen" onClick={closePodcastPicker}>
              <IconClose />
            </IconButton>
          </div>

          {loading && (
            <div className="podpick-status">
              <Spinner size="sm" color="primary" /> Feed wird geladen …
            </div>
          )}

          {!loading && error && (
            <div className="podpick-status podpick-status-error">
              <IconWarn /> {error}
            </div>
          )}

          {!loading && !error && (
            <>
              <div className="podpick-toolbar">
                <div className="podpick-count-line">
                  {selectedCount} von {episodes.length}
                </div>
                <div className="podpick-toolbar-row">
                  <div className="podpick-toolbar-group">
                    <button className="podpick-chip" onClick={() => selectAllEpisodes(true)}>
                      Alle auswählen
                    </button>
                    <button className="podpick-chip" onClick={() => selectAllEpisodes(false)}>
                      Alle abwählen
                    </button>
                  </div>
                  <div className="podpick-toolbar-group">
                    <button className="podpick-chip" onClick={() => selectFirstN(episodeCount)}>
                      Erste {episodeCount}
                    </button>
                    <button className="podpick-chip" onClick={() => selectLastN(episodeCount)}>
                      Letzte {episodeCount}
                    </button>
                    <input
                      className="podpick-count-inp"
                      type="number"
                      min="0"
                      value={episodeCountInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        // Allow digits only; empty stays empty (no forced "0").
                        if (raw === '' || /^\d+$/.test(raw)) {
                          setEpisodeCountInput(raw);
                        }
                      }}
                      aria-label="Anzahl für Erste/Letzte"
                    />
                  </div>
                </div>
              </div>

              <div className="podpick-list">
                {episodes.map((ep) => (
                  <label key={ep.idx} className={`podpick-row${ep.selected ? ' checked' : ''}`}>
                    <span className="podpick-check" aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </span>
                    <input
                      type="checkbox"
                      checked={ep.selected}
                      onChange={() => toggleEpisode(ep.idx)}
                      hidden
                    />
                    <div className="podpick-row-body">
                      <div className="podpick-row-title">{ep.title}</div>
                      {ep.pubDate && (
                        <div className="podpick-row-date">{formatPubDate(ep.pubDate)}</div>
                      )}
                    </div>
                  </label>
                ))}
              </div>

              <div className="podpick-footer">
                <div style={{ flex: 1 }} />
                <Button variant="neutral" onClick={closePodcastPicker}>
                  Abbrechen
                </Button>
                <Button
                  variant="primary"
                  disabled={selectedCount === 0}
                  onClick={confirmPodcastPicker}
                >
                  <IconDownload /> {selectedCount} Folge{selectedCount === 1 ? '' : 'n'}{' '}
                  herunterladen
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  // Format toggle (video / audio / transcript) with a sliding marker that
  // slides over the intermediate segments on change (always green, no color change per format).
  // Position/width are measured from the real button rects (offsetLeft/-Width),
  // instead of being computed from an equal-thirds assumption - labels have different lengths
  // (e.g. "Transkript" vs. "Audio"), a grid with 1fr columns does not reliably balance that in the
  // shrink-to-fit container and makes the marker drift.
  function FormatToggle({ value, onChange, disabled }) {
    const isSelected = (mode) => value === mode;
    const isDisabled = (mode) => !!disabled && disabled.includes(mode);
    const btnRefs = useRef({});
    const [indicator, setIndicator] = useState({ left: 0, width: 0 });

    useLayoutEffect(() => {
      const btn = btnRefs.current[value];
      if (!btn) return;
      setIndicator({ left: btn.offsetLeft, width: btn.offsetWidth });
    }, [value]);

    // Grayed-out formats do not match the pasted URL (e.g. podcast with
    // a YouTube link, or video/audio/transcript with an RSS feed) -
    // click is disabled instead of just being visually dimmed.
    const disabledTitle = 'Passt nicht zur eingefügten URL';

    return (
      <div className="vft" role="group">
        <div
          className="vft-indicator"
          style={{ transform: `translateX(${indicator.left}px)`, width: `${indicator.width}px` }}
        />
        <button
          ref={(el) => {
            btnRefs.current.video = el;
          }}
          className={`vft-btn vid${isSelected('video') ? ' on' : ''}${isDisabled('video') ? ' vft-disabled' : ''}`}
          disabled={isDisabled('video')}
          title={isDisabled('video') ? disabledTitle : undefined}
          onClick={() => onChange('video')}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m22 8-6 4 6 4V8z" />
            <rect width="14" height="12" x="2" y="6" rx="2" />
          </svg>
          Video
        </button>
        <button
          ref={(el) => {
            btnRefs.current.audio = el;
          }}
          className={`vft-btn aud${isSelected('audio') ? ' on' : ''}${isDisabled('audio') ? ' vft-disabled' : ''}`}
          disabled={isDisabled('audio')}
          title={isDisabled('audio') ? disabledTitle : undefined}
          onClick={() => onChange('audio')}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>
          Audio
        </button>
        <button
          ref={(el) => {
            btnRefs.current.transcript = el;
          }}
          className={`vft-btn tns${isSelected('transcript') ? ' on' : ''}${isDisabled('transcript') ? ' vft-disabled' : ''}`}
          disabled={isDisabled('transcript')}
          title={isDisabled('transcript') ? disabledTitle : undefined}
          onClick={() => onChange('transcript')}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <path d="M14 2v6h6" />
            <line x1="8" y1="13" x2="16" y2="13" />
            <line x1="8" y1="17" x2="16" y2="17" />
          </svg>
          Transkript
        </button>
        <button
          ref={(el) => {
            btnRefs.current.podcast = el;
          }}
          className={`vft-btn pod${isSelected('podcast') ? ' on' : ''}${isDisabled('podcast') ? ' vft-disabled' : ''}`}
          disabled={isDisabled('podcast')}
          title={isDisabled('podcast') ? disabledTitle : undefined}
          onClick={() => onChange('podcast')}
        >
          <IconPodcast />
          Podcast <span className="vft-tag">RSS</span>
        </button>
      </div>
    );
  }

  function PlaylistMode({ mode, onChange }) {
    const opts = [
      {
        v: 'single',
        icon: (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m22 8-6 4 6 4V8z" />
            <rect width="14" height="12" x="2" y="6" rx="2" />
          </svg>
        ),
        name: 'Nur dieses Video',
        desc: 'Playlist ignorieren',
      },
      {
        v: 'split',
        icon: (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="2" y="3" width="20" height="4" rx="1" />
            <rect x="2" y="10" width="20" height="4" rx="1" />
            <rect x="2" y="17" width="20" height="4" rx="1" />
          </svg>
        ),
        name: 'Getrennte Videos',
        desc: 'Jeder Titel als eigene Datei',
      },
      {
        v: 'combined',
        icon: (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M7 3v18" />
            <path d="M17 3v18" />
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M3 7.5h4" />
            <path d="M3 12h18" />
            <path d="M3 16.5h4" />
            <path d="M17 7.5h4" />
            <path d="M17 16.5h4" />
          </svg>
        ),
        name: 'Ein langes Video',
        desc: 'Ganze Playlist zu einer Datei',
      },
    ];
    return (
      <div className="vpm">
        <span className="vpm-lbl">Playlist Modus</span>
        <div className="vpm-opts">
          {opts.map((o) => (
            <div
              key={o.v}
              className={`vpm-opt${mode === o.v ? ' vpm-active' : ''}`}
              onClick={() => onChange(o.v)}
              role="radio"
              aria-checked={mode === o.v}
            >
              <div className="vpm-ico">{o.icon}</div>
              <div>
                <div className="vpm-name">{o.name}</div>
                <div className="vpm-desc">{o.desc}</div>
              </div>
              <div className="vpm-dot">
                <div className="vpm-dot-in" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  function UrlBar({ value, onChange, onPaste, onSubmit, placeholder, action }) {
    const filled = value && value.length > 0;
    const handlePaste = async (e) => {
      // Move focus to the text field, otherwise Enter would press the paste button again.
      const field = e.currentTarget.closest('.vurl').querySelector('.vurl-inp');
      if (field) field.focus();
      try {
        // Same as the browser does for Ctrl+V: a single-line field would otherwise
        // drop line breaks and glue the lines of a list together.
        const text = (await navigator.clipboard.readText()).replace(/\s+/g, ' ').trim();
        if (onChange) onChange(text);
        if (onPaste) onPaste(text);
      } catch {
        if (onPaste) onPaste('');
      }
    };
    // A click anywhere in the field (except the paste button) should focus the text field,
    // not just a click directly on the narrow <input> area.
    const focusInput = (e) => {
      if (e.target.closest('button')) return;
      if (e.target.classList.contains('vurl-inp')) return; // do not disturb native click positioning
      e.preventDefault();
      const input = e.currentTarget.querySelector('.vurl-inp');
      if (input) input.focus();
    };
    return (
      <div className={`vurl${filled ? ' filled' : ''}`} onMouseDown={focusInput}>
        <input
          className="vurl-inp"
          value={value}
          onChange={(e) => onChange && onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onSubmit) onSubmit();
          }}
          placeholder={placeholder || 'Video- oder Playlist-URL einfügen...'}
          spellCheck={false}
          autoComplete="off"
        />
        {filled && (
          <button className="vurl-clr" onClick={() => onChange && onChange('')} aria-label="Clear">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
        {action || (
          <button className="vurl-paste" onClick={handlePaste}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect width="8" height="4" x="8" y="2" rx="1" />
              <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
            </svg>
            Einfügen
          </button>
        )}
      </div>
    );
  }

  const TitleBar = () => (
    <div className="titlebar">
      <div className="tb-brand">
        <img
          className="tb-icon"
          src="../assets/icons/icon-512.png"
          alt=""
          width="20"
          height="20"
          draggable="false"
        />
        <span className="tb-name">Snatchy</span>
      </div>
      <div className="tb-space" />
      <div className={`tb-status${activeCount > 0 ? ' busy' : ''}`}>
        <span className="tb-status-dot" />
        {activeCount > 0 ? `${activeCount} aktiv` : 'Bereit'}
        <span className="tb-status-sep" />
        <span className="tb-status-done">{completedCount} fertig</span>
      </div>
      <button
        className="tb-btn"
        onClick={() => setShowHelp(true)}
        aria-label="Hilfe"
        title="Hilfe (F1)"
      >
        <IconHelp />
      </button>
      <button
        className="tb-btn"
        onClick={() => setShowSettings(true)}
        aria-label="Einstellungen"
        title="Einstellungen (Strg + Komma)"
      >
        <IconGear />
      </button>
      <div className="tb-wc">
        <button className="tc" title="Minimieren" onClick={() => window.electron.minimize()}>
          <IconMinimize />
        </button>
        <button
          className="tc"
          title={maximized ? 'Verkleinern' : 'Maximieren'}
          onClick={() => window.electron.maximize()}
        >
          {maximized ? <IconRestore /> : <IconMaximize />}
        </button>
        <button className="tc tc-x" title="Schließen" onClick={() => window.electron.close()}>
          <IconClose />
        </button>
      </div>
    </div>
  );

  return (
    <div className="app">
      {TitleBar()}
      <div className="content">{DownloadsTab()}</div>
      {showSettings && (
        <div className="settings-overlay" onClick={() => setShowSettings(false)}>
          <div className="settings-overlay-content" onClick={(e) => e.stopPropagation()}>
            <header className="set-head">
              <h2>Einstellungen</h2>
              <span className={`settings-saved${settingsSaved ? ' show' : ''}`}>Gespeichert</span>
              <IconButton aria-label="Schließen" onClick={() => setShowSettings(false)}>
                <IconClose />
              </IconButton>
            </header>
            {SettingsTab()}
          </div>
        </div>
      )}
      {showHelp && (
        <div className="settings-overlay" onClick={() => setShowHelp(false)}>
          <div className="settings-overlay-content" onClick={(e) => e.stopPropagation()}>
            <header className="set-head">
              <h2>Hilfe</h2>
              <IconButton aria-label="Schließen" onClick={() => setShowHelp(false)}>
                <IconClose />
              </IconButton>
            </header>
            <HelpContent />
          </div>
        </div>
      )}
      {podcastPicker && PodcastPickerModal()}
      {removeTarget && (
        <ConfirmRemove
          target={removeTarget}
          onCancel={() => setRemoveTarget(null)}
          onConfirm={confirmRemove}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polyline points="7 12.5 10.5 16 17 9" />
          </svg>
          {toast}
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<VelaApp />);

if (typeof window.electron === 'undefined') {
  window.electron = {
    minimize: () => window.ipcRenderer && window.ipcRenderer.send('window:minimize'),
    maximize: () => window.ipcRenderer && window.ipcRenderer.send('window:maximize'),
    close: () => window.ipcRenderer && window.ipcRenderer.send('window:close'),
    onMaximizedChange: () => () => {},
  };
}
