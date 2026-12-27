const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildYtDlpArgs,
  buildSubtitleArgs,
  buildPrintArgs,
  getAgeGateExtraArgs,
  normalizeEncoding,
  normalizeWhisperModel,
  ALLOWED_BROWSERS,
} = require('../backend/downloader/ytDlpArgs');

const basis = {
  url: 'https://www.youtube.com/watch?v=abc',
  outputFolder: 'C:/Downloads',
  playlistMode: 'single-video',
};

/** Value of the argument after the flag, or undefined. */
const valueOf = (args, flag) => {
  const i = args.indexOf(flag);
  return i === -1 ? undefined : args[i + 1];
};

test('MP4: format chain with height limit and fallbacks', () => {
  const args = buildYtDlpArgs({ ...basis, format: 'mp4', quality: '1080' });
  assert.equal(
    valueOf(args, '--format'),
    'bestvideo*[height<=1080]+bestaudio/best[height<=1080]/bestvideo*+bestaudio/best',
  );
  assert.equal(valueOf(args, '--merge-output-format'), 'mp4');
  assert.ok(args.includes('--embed-subs'));
  assert.ok(args.includes('--embed-metadata'));
  assert.ok(args.includes('--embed-chapters'));
  assert.ok(args.includes('--no-playlist'));
  assert.equal(args[args.length - 1], basis.url, 'the URL is always at the end');
  assert.equal(args[args.length - 2], '--', '-- precedes the URL so it is never read as an option');
});

test('MP4 without a quality request takes the best format', () => {
  const args = buildYtDlpArgs({ ...basis, format: 'mp4', quality: 'best' });
  assert.equal(valueOf(args, '--format'), 'bestvideo*+bestaudio/best');
});

test('MP3: audio extraction with quality', () => {
  const args = buildYtDlpArgs({ ...basis, format: 'mp3', audioQuality: '5' });
  assert.equal(valueOf(args, '--format'), 'bestaudio/best');
  assert.ok(args.includes('--extract-audio'));
  assert.equal(valueOf(args, '--audio-format'), 'mp3');
  assert.equal(valueOf(args, '--audio-quality'), '5');
  assert.ok(!args.includes('--merge-output-format'));
});

test('audio-raw downloads audio without re-encode (Whisper preparation)', () => {
  const args = buildYtDlpArgs({ ...basis, format: 'audio-raw' });
  assert.equal(valueOf(args, '--format'), 'bestaudio/best');
  assert.ok(!args.includes('--extract-audio'));
});

test('direct video links skip the metadata rewrite, pages do not', () => {
  const embeds = (url, extra) =>
    buildYtDlpArgs({ ...basis, format: 'mp4', url, ...extra }).filter((a) =>
      a.startsWith('--embed'),
    );
  assert.deepEqual(embeds('https://cdn.example/film_6660k.mp4?token=1'), []);
  assert.deepEqual(embeds('https://cdn.example/film.MP4', { embedCoverArt: true }), [
    '--embed-thumbnail',
  ]);
  assert.equal(embeds('https://example.com/watch?file=a.mp4').length, 3);
  assert.equal(embeds('https://cdn.example/live.m3u8').length, 3);
  assert.equal(embeds('ytsearch1:film.mp4').length, 3);
});

test('aria2c fills direct links from the start, other sites keep the default', () => {
  const aria = (url) =>
    buildYtDlpArgs({ ...basis, format: 'mp4', url, aria2Path: 'aria2c' }).find((a) =>
      a.startsWith('aria2c:'),
    );
  assert.match(aria('https://cdn.example/film.mp4'), /-k 16M --stream-piece-selector=inorder/);
  assert.equal(aria(basis.url), 'aria2c:-x 16 -s 16 -k 1M');
});

test('cover art is only embedded on request', () => {
  assert.ok(!buildYtDlpArgs({ ...basis, format: 'mp3' }).includes('--embed-thumbnail'));
  assert.ok(
    buildYtDlpArgs({ ...basis, format: 'mp3', embedCoverArt: true }).includes('--embed-thumbnail'),
  );
  assert.ok(
    buildYtDlpArgs({ ...basis, format: 'mp4', embedCoverArt: true }).includes('--embed-thumbnail'),
  );
});

test('playlist modes set the matching flags', () => {
  assert.ok(buildYtDlpArgs({ ...basis, format: 'mp4' }).includes('--no-playlist'));
  const kombiniert = buildYtDlpArgs({ ...basis, format: 'mp4', playlistMode: 'playlist-combined' });
  assert.ok(kombiniert.includes('--yes-playlist'));
  assert.equal(valueOf(kombiniert, '--concat-playlist'), 'always');
  const einzeln = buildYtDlpArgs({ ...basis, format: 'mp4', playlistMode: 'playlist-items' });
  assert.ok(einzeln.includes('--yes-playlist'));
  assert.ok(!einzeln.includes('--concat-playlist'));
});

test('impersonation and browser cookies are optional', () => {
  const ohne = buildYtDlpArgs({ ...basis, format: 'mp4', cookiesBrowser: 'none' });
  assert.ok(!ohne.includes('--impersonate'));
  assert.ok(!ohne.includes('--cookies-from-browser'));

  const mit = buildYtDlpArgs({
    ...basis,
    format: 'mp4',
    impersonate: true,
    cookiesBrowser: 'firefox',
  });
  assert.equal(valueOf(mit, '--impersonate'), 'chrome');
  assert.equal(valueOf(mit, '--cookies-from-browser'), 'firefox');
});

test('age-gate bypass exists only for YouTube', () => {
  assert.deepEqual(getAgeGateExtraArgs('https://www.youtube.com/watch?v=abc'), [
    '--extractor-args',
    'youtube:skip=age_gate',
  ]);
  assert.deepEqual(getAgeGateExtraArgs('https://youtu.be/abc'), [
    '--extractor-args',
    'youtube:skip=age_gate',
  ]);
  assert.equal(getAgeGateExtraArgs('https://example.com/video'), null);
});

test('subtitle arguments stay unchanged', () => {
  const args = buildSubtitleArgs({
    url: basis.url,
    subLangs: 'de.*',
    outputFolder: 'C:/Downloads',
    cookiesBrowser: 'chrome',
    impersonate: true,
  });
  assert.ok(args.includes('--skip-download'));
  assert.ok(args.includes('--write-subs'));
  assert.ok(args.includes('--write-auto-subs'));
  assert.equal(valueOf(args, '--sub-langs'), 'de.*');
  assert.equal(valueOf(args, '--sub-format'), 'vtt/srt/best');
  assert.equal(valueOf(args, '--cookies-from-browser'), 'chrome');
  assert.equal(args[args.length - 1], basis.url);
  assert.equal(args[args.length - 2], '--');
});

test('metadata fetch uses --print', () => {
  const args = buildPrintArgs({
    field: '%(thumbnail)s',
    url: basis.url,
    impersonate: true,
    cookiesBrowser: 'edge',
  });
  assert.ok(args.includes('--skip-download') && args.includes('--no-playlist'));
  assert.equal(valueOf(args, '--print'), '%(thumbnail)s');
  assert.equal(valueOf(args, '--impersonate'), 'chrome');
  assert.equal(valueOf(args, '--cookies-from-browser'), 'edge');
  assert.equal(args[args.length - 1], basis.url);
  assert.equal(args[args.length - 2], '--');
});

test('yt-dlp always prints UTF-8, otherwise titles lose characters like "ß"', () => {
  const lists = [
    buildYtDlpArgs(basis),
    buildSubtitleArgs({ ...basis, subLangs: 'de' }),
    buildPrintArgs({ field: '%(title)s', url: basis.url }),
  ];
  for (const args of lists) assert.equal(valueOf(args, '--encoding'), 'utf-8');
});

test('inputs are limited to allowed values', () => {
  assert.equal(normalizeEncoding('cp1252'), 'cp1252');
  assert.equal(normalizeEncoding('quatsch'), 'utf-8');
  assert.equal(normalizeEncoding('system'), 'system');
  assert.equal(normalizeWhisperModel('small'), 'small');
  assert.equal(normalizeWhisperModel('riesig'), 'base');
  assert.equal(ALLOWED_BROWSERS.has('firefox'), true);
  assert.equal(ALLOWED_BROWSERS.has('netscape'), false);
});

test('ytsearch input comes after -- and never as an option', () => {
  const eingabe = 'ytsearch5:katzen videos';
  const args = buildYtDlpArgs({ ...basis, url: eingabe });
  assert.equal(args[args.length - 1], eingabe);
  assert.equal(args[args.length - 2], '--');
  assert.equal(args.filter((a) => a === '--').length, 1, 'exactly one --');
});

test('extra arguments come before --, otherwise yt-dlp reads them as links', () => {
  const args = buildYtDlpArgs({ ...basis, extraArgs: ['--force-generic-extractor'] });
  assert.ok(args.indexOf('--force-generic-extractor') < args.indexOf('--'));
  assert.deepEqual(args.slice(-2), ['--', basis.url]);
});

test('a scan only prints JSON, its file replaces the link afterwards', () => {
  const scan = buildYtDlpArgs({ ...basis, scan: true });
  assert.ok(scan.includes('--dump-single-json') && scan.includes('--flat-playlist'));
  assert.deepEqual(scan.slice(-2), ['--', basis.url]);
  const load = buildYtDlpArgs({ ...basis, infoFile: 'C:/tmp/1.json' });
  assert.deepEqual(load.slice(-2), ['--load-info-json', 'C:/tmp/1.json']);
  assert.ok(!load.includes(basis.url));
});

test('the chat of a live stream is not loaded as subtitles', () => {
  const args = buildYtDlpArgs({ ...basis, format: 'mp4' });
  assert.equal(valueOf(args, '--compat-options'), 'no-live-chat');
});

test('a given file name is not read as a template', () => {
  const args = buildYtDlpArgs({ ...basis, format: 'mp3', fileName: '100% %(id)s' });
  assert.equal(valueOf(args, '--output'), '100%% %%(id)s.%(ext)s');
  assert.equal(valueOf(buildYtDlpArgs(basis), '--output'), '%(title).180B.%(ext)s');
});
