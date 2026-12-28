const test = require('node:test');
const assert = require('node:assert/strict');

const {
  runDownloadCascade,
  buildFailureMessage,
  withCookieFallback,
  withAria2Fallback,
} = require('../backend/downloader/YtDlpDownloader');

const KANDIDATEN = [
  { command: 'yt-dlp', argsPrefix: [] },
  { command: 'python', argsPrefix: ['-m', 'yt_dlp'] },
];

const optionen = {
  url: 'https://www.youtube.com/watch?v=abc',
  format: 'mp4',
  outputFolder: 'C:/Downloads',
  playlistMode: 'single-video',
  playwrightFallback: false,
};

const mediaFuer = (url) => ({ sourceUrl: url, mediaUrl: url, provider: 'yt-dlp' });

/**
 * Builds a runDownload replacement that records the calls and returns
 * the next result from `verlauf` on each call (Error = throw).
 */
const fakeRunner = (verlauf) => {
  const aufrufe = [];
  let i = 0;
  const runDownload = async (candidate, opts, runOpts) => {
    aufrufe.push({ command: candidate.command, url: opts.url, ...runOpts });
    const ergebnis = verlauf[Math.min(i++, verlauf.length - 1)];
    if (ergebnis instanceof Error) throw ergebnis;
    return ergebnis;
  };
  return { runDownload, aufrufe };
};

const fehler = (message, code) => Object.assign(new Error(message), code ? { code } : {});

test('Stage 1: success with the first candidate, no further stages', async () => {
  const { runDownload, aufrufe } = fakeRunner(['C:/Downloads/video.mp4']);
  const logs = [];
  const result = await runDownloadCascade({
    media: mediaFuer(optionen.url),
    options: optionen,
    deps: { impersonateAvailable: true, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    log: (l) => logs.push(l),
  });

  assert.equal(result.ok, true);
  assert.equal(result.filePath, 'C:/Downloads/video.mp4');
  assert.equal(result.candidate.command, 'yt-dlp');
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0].impersonate, true);
  assert.match(logs[0], /^\[Stufe 1\/5\] Starte mit yt-dlp \(Impersonation: chrome\)$/);
});

test('Stage 1: missing yt-dlp leads to the next candidate', async () => {
  const { runDownload, aufrufe } = fakeRunner([
    fehler('yt-dlp wurde nicht gefunden.', 'ENOENT'),
    'C:/Downloads/video.mp4',
  ]);
  const result = await runDownloadCascade({
    media: mediaFuer(optionen.url),
    options: optionen,
    deps: { impersonateAvailable: false, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
  });

  assert.equal(result.ok, true);
  assert.deepEqual(
    aufrufe.map((a) => a.command),
    ['yt-dlp', 'python'],
  );
});

test('no yt-dlp found at all: ENOENT is preserved', async () => {
  const { runDownload } = fakeRunner([fehler('nicht gefunden', 'ENOENT')]);
  const result = await runDownloadCascade({
    media: mediaFuer(optionen.url),
    options: optionen,
    deps: { impersonateAvailable: false, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
  });

  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'ENOENT');
  assert.match(
    buildFailureMessage(result.error, { options: optionen, deps: {} }),
    /yt-dlp wurde nicht gefunden/,
  );
});

test('Stages 2 and 3: age-gate bypass, then without impersonation', async () => {
  const { runDownload, aufrufe } = fakeRunner([
    fehler('ERROR: Sign in to confirm your age'),
    fehler('ERROR: Sign in to confirm your age'),
    'C:/Downloads/video.mp4',
  ]);
  const logs = [];
  const result = await runDownloadCascade({
    media: mediaFuer('https://www.youtube.com/watch?v=abc'),
    options: optionen,
    deps: { impersonateAvailable: true, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    log: (l) => logs.push(l),
  });

  assert.equal(result.ok, true);
  assert.equal(aufrufe.length, 3);
  assert.deepEqual(aufrufe[1].extraArgs, ['--extractor-args', 'youtube:skip=age_gate']);
  assert.equal(aufrufe[2].impersonate, false);
  assert.ok(logs.some((l) => l.startsWith('[Stufe 2/5]')));
  assert.ok(logs.some((l) => l.startsWith('[Stufe 3/5]')));
});

test('without a known age-gate bypass stage 2 is skipped', async () => {
  const { runDownload, aufrufe } = fakeRunner([
    fehler('HTTP Error 410: Gone'),
    'C:/Downloads/video.mp4',
  ]);
  const logs = [];
  await runDownloadCascade({
    media: mediaFuer('https://beispiel.example/video/1'),
    options: optionen,
    deps: { impersonateAvailable: true, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    log: (l) => logs.push(l),
  });

  assert.equal(aufrufe.length, 2);
  assert.ok(!logs.some((l) => l.startsWith('[Stufe 2/5]')));
  assert.ok(logs.some((l) => l.startsWith('[Stufe 3/5]')));
});

test('without impersonation stages 2 and 3 are dropped', async () => {
  const { runDownload, aufrufe } = fakeRunner([fehler('HTTP Error 403: Forbidden')]);
  const logs = [];
  const result = await runDownloadCascade({
    media: mediaFuer('https://www.youtube.com/watch?v=abc'),
    options: optionen,
    deps: { impersonateAvailable: false, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    log: (l) => logs.push(l),
  });

  assert.equal(result.ok, false);
  assert.equal(aufrufe.length, 1);
  assert.ok(!logs.some((l) => l.startsWith('[Stufe 2/5]') || l.startsWith('[Stufe 3/5]')));
});

test('Stage 4 only applies on Unsupported URL', async () => {
  const { runDownload, aufrufe } = fakeRunner([
    fehler('ERROR: Unsupported URL: https://beispiel.example/video/1'),
    fehler('ERROR: Unsupported URL: https://beispiel.example/video/1'),
    'C:/Downloads/video.mp4',
  ]);
  const logs = [];
  const result = await runDownloadCascade({
    media: mediaFuer('https://beispiel.example/video/1'),
    options: optionen,
    deps: { impersonateAvailable: true, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    log: (l) => logs.push(l),
  });

  assert.equal(result.ok, true);
  assert.deepEqual(aufrufe[2].extraArgs, ['--force-generic-extractor']);
  assert.ok(logs.some((l) => l.startsWith('[Stufe 4/5]')));
});

test('Stage 5 uses the resolved stream URL', async () => {
  const nichtUnterstuetzt = fehler('ERROR: Unsupported URL: https://beispiel.example/video/1');
  const { runDownload, aufrufe } = fakeRunner([
    nichtUnterstuetzt,
    nichtUnterstuetzt,
    nichtUnterstuetzt,
    'C:/Downloads/video.mp4',
  ]);
  const logs = [];
  const result = await runDownloadCascade({
    media: mediaFuer('https://beispiel.example/video/1'),
    options: { ...optionen, playwrightFallback: true },
    deps: { impersonateAvailable: true, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    resolveStream: async () => ({
      sourceUrl: 'https://beispiel.example/video/1',
      mediaUrl: 'https://cdn.beispiel.example/stream.m3u8',
      provider: 'playwright',
    }),
    log: (l) => logs.push(l),
  });

  assert.equal(result.ok, true);
  assert.equal(aufrufe[3].url, 'https://cdn.beispiel.example/stream.m3u8');
  assert.ok(logs.some((l) => l.startsWith('[Stufe 5/5]')));
});

test('Stage 5 stays off when the fallback is not enabled', async () => {
  let gefragt = false;
  const { runDownload } = fakeRunner([fehler('ERROR: Unsupported URL: x')]);
  const result = await runDownloadCascade({
    media: mediaFuer('https://beispiel.example/video/1'),
    options: { ...optionen, playwrightFallback: false },
    deps: { impersonateAvailable: false, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    resolveStream: async () => {
      gefragt = true;
      return null;
    },
  });

  assert.equal(result.ok, false);
  assert.equal(gefragt, false);
});

test('no stream found gives the matching message', async () => {
  const nichtUnterstuetzt = fehler('ERROR: Unsupported URL: x');
  const { runDownload } = fakeRunner([nichtUnterstuetzt]);
  const result = await runDownloadCascade({
    media: mediaFuer('https://beispiel.example/video/1'),
    options: { ...optionen, playwrightFallback: true },
    deps: { impersonateAvailable: false, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    resolveStream: async () => null,
  });

  assert.equal(result.ok, false);
  assert.equal(
    buildFailureMessage(result.error, { options: optionen, deps: {} }),
    'Seite nicht unterstützt (JS-Rendering, kein Stream gefunden).',
  );
});

test('Error message: unsupported site with hint about the fallback', () => {
  const message = buildFailureMessage(fehler('ERROR: Unsupported URL: x'), {
    options: { playwrightFallback: false },
    deps: { ffmpegAvailable: true },
  });
  assert.match(message, /wird von yt-dlp nicht unterstützt/);
  assert.match(message, /Playwright-Fallback in den Einstellungen aktivieren/);

  const ohneHinweis = buildFailureMessage(fehler('ERROR: Unsupported URL: x'), {
    options: { playwrightFallback: true },
    deps: { ffmpegAvailable: true },
  });
  assert.doesNotMatch(ohneHinweis, /Playwright-Fallback in den Einstellungen/);
});

test('Error message: missing ffmpeg and block tips', () => {
  const message = buildFailureMessage(fehler('HTTP Error 403: Forbidden'), {
    options: { playwrightFallback: false },
    deps: { ffmpegAvailable: false },
  });
  assert.match(message, /ffmpeg wurde nicht gefunden/);
  assert.match(message, /Browser-Impersonation aktivieren/);
});

test('Error message: Playwright setup error is passed through', () => {
  const setupFehler = Object.assign(
    new Error('Playwright nicht installiert. Bitte ausführen: npm install playwright'),
    {
      code: 'EXTRACTION_FAILED',
      details: { setup: 'PLAYWRIGHT_MISSING' },
    },
  );
  assert.equal(
    buildFailureMessage(setupFehler, { options: {}, deps: {} }),
    'Playwright nicht installiert. Bitte ausführen: npm install playwright',
  );
});

test('Stage 5 also runs when stage 4 fails with a different message', async () => {
  // Exactly the case from practice: stage 4 finds an embedded video and
  // fails at it; the message has nothing to do with "Unsupported URL" any more.
  // The browser stage must still get its turn.
  let aufruf = 0;
  const aufrufe = [];
  const result = await runDownloadCascade({
    media: mediaFuer('https://beispiel.example/video/1'),
    options: { ...optionen, playwrightFallback: true },
    deps: { impersonateAvailable: false, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload: async (_c, opts, runOpts) => {
      aufrufe.push({ url: opts.url, ...runOpts });
      aufruf++;
      if (aufruf === 1) throw fehler('ERROR: Unsupported URL: https://beispiel.example/video/1');
      if (aufruf === 2) throw fehler('[youtube] Su1LOpjvdZ4: This video is not available');
      return 'C:/Downloads/video.mp4';
    },
    resolveStream: async () => ({
      sourceUrl: 'https://beispiel.example/video/1',
      mediaUrl: 'https://cdn.beispiel.example/stream.m3u8',
    }),
  });

  assert.equal(result.ok, true);
  assert.equal(aufrufe.length, 3);
  assert.deepEqual(aufrufe[1].extraArgs, ['--force-generic-extractor']);
  assert.equal(aufrufe[2].url, 'https://cdn.beispiel.example/stream.m3u8');
});

test('without a hint of a missing extractor stages 4 and 5 stay off', async () => {
  let gefragt = false;
  const { runDownload, aufrufe } = fakeRunner([fehler('HTTP Error 403: Forbidden')]);
  const result = await runDownloadCascade({
    media: mediaFuer('https://beispiel.example/video/1'),
    options: { ...optionen, playwrightFallback: true },
    deps: { impersonateAvailable: false, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    resolveStream: async () => {
      gefragt = true;
      return null;
    },
  });

  assert.equal(result.ok, false);
  assert.equal(aufrufe.length, 1);
  assert.equal(gefragt, false);
});

test('a cancellation stops the cascade instead of starting the next stage', async () => {
  let abgebrochen = false;
  const aufrufe = [];
  const result = await runDownloadCascade({
    media: mediaFuer('https://www.youtube.com/watch?v=abc'),
    options: optionen,
    deps: { impersonateAvailable: true, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload: async (_c, opts) => {
      aufrufe.push(opts.url);
      abgebrochen = true; // the user clicks Cancel during the download
      throw fehler('yt-dlp wurde mit Code 1 beendet.');
    },
    isCancelled: () => abgebrochen,
  });

  assert.equal(result.ok, false);
  assert.equal(aufrufe.length, 1, 'no further stage after the cancellation');
});

test('after a cancellation no further yt-dlp candidate is tried', async () => {
  let abgebrochen = false;
  const aufrufe = [];
  await runDownloadCascade({
    media: mediaFuer('https://www.youtube.com/watch?v=abc'),
    options: optionen,
    deps: { impersonateAvailable: false, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload: async (candidate) => {
      aufrufe.push(candidate.command);
      abgebrochen = true;
      throw fehler('yt-dlp wurde nicht gefunden.', 'ENOENT');
    },
    isCancelled: () => abgebrochen,
  });

  assert.deepEqual(aufrufe, ['yt-dlp']);
});

test('the downloader layer uses the media URL, not the source URL', async () => {
  const { runDownload, aufrufe } = fakeRunner(['C:/Downloads/folge1.mp3']);
  await runDownloadCascade({
    media: {
      sourceUrl: 'https://feeds.example.com/show',
      providerUrl: 'https://cdn.example.com/folge1.mp3',
      mediaUrl: 'https://cdn.example.com/folge1.mp3',
      provider: 'direct',
    },
    options: { ...optionen, format: 'mp3' },
    deps: { impersonateAvailable: false, ffmpegAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
  });

  assert.equal(aufrufe[0].url, 'https://cdn.example.com/folge1.mp3');
});

test('Unreadable browser cookies: other browsers first, then without', async () => {
  const used = [];
  const run = withCookieFallback(
    async (candidate, options) => {
      used.push(options.cookiesBrowser);
      if (options.cookiesBrowser !== 'none') {
        throw new Error('Could not copy Chrome cookie database. See ...');
      }
      return 'video.mp4';
    },
    () => {},
  );
  assert.equal(await run({}, { cookiesBrowser: 'chrome' }), 'video.mp4');
  await run({}, { cookiesBrowser: 'chrome' });
  assert.deepEqual(used, ['chrome', 'firefox', 'edge', 'none', 'none']);
});

test('The downloader layer exports everything main.js takes from it', () => {
  const layer = require('../backend/downloader');
  const source = require('node:fs').readFileSync(require.resolve('../backend/main.js'), 'utf8');
  const [, names] = source.match(/const \{([^}]*)\} = require\('\.\/downloader'\);/);
  for (const name of names
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)) {
    assert.notEqual(layer[name], undefined, name);
  }
});

test('aria2c fails: repeated with the downloader of yt-dlp, later attempts stay with it', async () => {
  const used = [];
  const run = withAria2Fallback(
    async (candidate, options, runOpts) => {
      used.push([options.aria2Path, runOpts.extraArgs]);
      if (options.aria2Path) throw new Error('aria2c exited with code 1');
      return 'video.mp4';
    },
    () => {},
  );
  assert.equal(await run({}, { aria2Path: 'aria2c' }, { extraArgs: ['-x'] }), 'video.mp4');
  await run({}, { aria2Path: 'aria2c' }, {});
  assert.deepEqual(used, [
    ['aria2c', ['-x']],
    [null, ['-x', '--no-continue']],
    [null, ['--no-continue']],
  ]);
});

test('Error message: the cookie hint only appears where a login could help', () => {
  const context = { options: {}, deps: { ffmpegAvailable: true }, cookiesFailed: true };
  assert.doesNotMatch(buildFailureMessage(fehler('aria2c exited with code 1'), context), /Cookies/);
  assert.match(buildFailureMessage(fehler('Sign in to confirm'), context), /Firefox/);
});

test('Error of the impersonated attempt wins over the advice to impersonate', async () => {
  const { runDownload } = fakeRunner([
    fehler('ERROR: Unable to download video data'),
    fehler('Cloudflare anti-bot challenge; try again with --extractor-args "generic:impersonate"'),
  ]);
  const result = await runDownloadCascade({
    media: { mediaUrl: 'https://example.com/v', sourceUrl: 'https://example.com/v' },
    options: { ...optionen, url: 'https://example.com/v' },
    deps: { impersonateAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
  });
  assert.equal(result.ok, false);
  assert.match(result.error.message, /Unable to download video data/);
});

test('Failure report holds the whole log without tokens and user folder', () => {
  const { buildFailureReport } = require('../backend/downloader');
  const report = buildFailureReport({
    message: 'kaputt',
    lines: ['erste Zeile', 'Destination: C:\\Users\\me\\x.mp4', 'https://a.b/c?token=geheim&v=1'],
    facts: { Snatchy: '1.2.0', Link: undefined },
    home: 'C:\\Users\\me',
  });
  assert.match(report, /^Snatchy: 1\.2\.0\n\nFehler: kaputt/);
  assert.match(report, /erste Zeile\nDestination: ~\\x\.mp4/);
  assert.doesNotMatch(report, /geheim|Link:/);
});

test('Error message: a missing page points to the link, not to cookies', () => {
  const message = buildFailureMessage(fehler('HTTP Error 404: Not Found'), {
    options: {},
    deps: { ffmpegAvailable: true },
    cookiesFailed: true,
  });
  assert.match(message, /404.*Link im Browser prüfen/);
  assert.doesNotMatch(message, /Cookies|yt-dlp aktualisieren/);
});

test('Browser stage also runs when the site refuses the page to yt-dlp', async () => {
  const fail = () => fehler('Unable to download webpage: HTTP Error 404: Not Found');
  const { runDownload, aufrufe } = fakeRunner([fail(), fail(), 'C:/Downloads/video.mp4']);
  const result = await runDownloadCascade({
    media: { mediaUrl: 'https://example.com/v', sourceUrl: 'https://example.com/v' },
    options: { ...optionen, url: 'https://example.com/v', playwrightFallback: true },
    deps: { impersonateAvailable: true },
    candidates: KANDIDATEN,
    runDownload,
    resolveStream: async () => ({ mediaUrl: 'https://cdn.example.com/v.m3u8' }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.stage, 'browser-session');
  assert.equal(aufrufe.length, 3);
});
