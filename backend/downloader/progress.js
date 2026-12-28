/**
 * Parses progress lines of yt-dlp (own --progress-template) and aria2c.
 */

const UNITS = {
  '': 1,
  K: 1e3,
  M: 1e6,
  G: 1e9,
  T: 1e12,
  Ki: 1024,
  Mi: 1024 ** 2,
  Gi: 1024 ** 3,
  Ti: 1024 ** 4,
};

/** "8.8MiB/s" or "512KiB" -> bytes; unknown values -> 0 */
const parseBytes = (text) => {
  const match = String(text || '')
    .trim()
    .match(/^(\d+(?:\.\d+)?)\s*([KMGT]i?)?B(?:\/s)?$/);
  return match ? Number.parseFloat(match[1]) * UNITS[match[2] || ''] : 0;
};

// [#627915 56MiB/129MiB(43%) CN:16 DL:22MiB ETA:3s]
const ARIA2_LINE =
  /^\[#\w+ ([\d.]+[KMGT]?i?B)\/([\d.]+[KMGT]?i?B)\((\d+)%\)(?:.*? DL:([\d.]+[KMGT]?i?B))?(?:.*? ETA:(\w+))?/;

/** Bytes -> "4,8 GB", decimal units like the speed display (1 MB = 1,000,000 bytes) */
const formatBytes = (bytes) => {
  if (!(bytes > 0)) return '';
  const [size, unit] = bytes >= 1e9 ? [1e9, 'GB'] : bytes >= 1e6 ? [1e6, 'MB'] : [1e3, 'KB'];
  return `${(bytes / size).toFixed(1).replace('.', ',')} ${unit}`;
};
const formatSpeed = (bytes) => (bytes > 0 ? `${formatBytes(bytes)}/s` : '');

/** "1m5s" (aria2c) or "01:05" (yt-dlp) -> seconds, unknown -> null */
const parseEta = (text) => {
  const value = String(text || '').trim();
  if (/^\d+(:\d+)+$/.test(value))
    return value.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!value || !match) return null;
  return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
};

const parseProgressLine = (line) => {
  const aria2 = line.trim().match(ARIA2_LINE);
  if (aria2) {
    const [, downloaded, total, percent, speed, eta] = aria2;
    return {
      percent: Number.parseFloat(percent),
      downloaded: formatBytes(parseBytes(downloaded)),
      total: formatBytes(parseBytes(total)),
      totalBytes: parseBytes(total),
      speed: formatSpeed(parseBytes(speed)),
      bytesPerSecond: parseBytes(speed),
      eta: eta || '',
      etaSeconds: parseEta(eta),
    };
  }

  // The percent signs in links (%22) are no progress.
  if (/^(ERROR|WARNING):|:\/\//.test(line)) return null;
  const percentMatch = line.match(/(\d+(?:\.\d+)?)%/);
  if (!percentMatch) return null;
  const parts = line.split('|').map((part) => part.trim());
  return {
    percent: Number.parseFloat(percentMatch[1]),
    downloaded: formatBytes(parseBytes(parts[1])),
    total: formatBytes(parseBytes(parts[2])),
    totalBytes: parseBytes(parts[2]),
    speed: formatSpeed(parseBytes(parts[3])),
    bytesPerSecond: parseBytes(parts[3]),
    eta: parts[4] || '',
    etaSeconds: parseEta(parts[4]),
  };
};

// First line of yt-dlp's post-processing: all data is downloaded, only ffmpeg
// and the disk are busy from here on.
const isFinishingLine = (line) =>
  /^\[(Merger|Metadata|ExtractAudio|EmbedSubtitle|EmbedThumbnail|Fixup\w*|VideoRemuxer|MoveFiles)\]/.test(
    line,
  );

// Status line of ffmpeg. yt-dlp hands live streams to it; there is no percentage.
const isRecordingLine = (line) => /^(frame=|size=).*\btime=/.test(line.trim());

module.exports = {
  parseBytes,
  formatBytes,
  parseEta,
  parseProgressLine,
  isFinishingLine,
  isRecordingLine,
};
