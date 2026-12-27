# Snatchy

**Status:** 🟢 Active · Version 1.2.0

Desktop app for Windows to download video, audio, transcripts and podcast episodes via yt-dlp.

**Name:** "To snatch" means to grab. Snatchy grabs videos and music.

---

## Download

Get the newest version from [Releases](https://github.com/linux-nw/Snatchy/releases/latest): `Snatchy-<version>-x64.exe` is the installer, `Snatchy-<version>-x64.msi` the same app as an MSI package.

Windows SmartScreen may show "Unknown publisher" on first launch because the file is not signed. Click "More info" and then "Run anyway" to start it.

---

## Usage

1. Paste a link to a video or a playlist, or several links, one per line.
2. Choose Video (MP4), Audio (MP3), Transcript (TXT) or Podcast (RSS feed).
3. Press Enter or click the button. Downloads run in a queue, two at a time; progress and history are shown in the app.

A playlist gets its own folder. Press F1 for help and all keyboard shortcuts.

Included in the installer, you do not have to install any of these yourself: yt-dlp, ffmpeg, deno and aria2c.

Optional and not included:

- Playwright Chromium for sites yt-dlp cannot handle directly: `npx playwright install chromium`
- Whisper for transcripts of videos without subtitles (needs Python): `pip install -U openai-whisper`

---

## Build from source

Requirements: Windows, Node.js 22.13 or newer.

```bash
npm ci
npm run fetch-binaries   # once: bundled programs with SHA-256 check
npm start                # development
npm run lint             # ESLint and Prettier
npm test                 # tests
npm run dist             # installers in dist/
```

`.github/workflows/release.yml` builds the installers for an annotated version tag on main and publishes them as a release.

---

## Repo structure

```
frontend/      UI (renderer page, styles, design tokens)
backend/       main process, preload, resolvers, downloader
assets/        icons, fonts, bundled React
scripts/       renderer build, bundled program download, syntax check
tests/         tests
docs/design/   archived design system export
```

How the resolver pipeline works and how to add a site is described in `ARCHITECTURE.md`.

---

## Privacy

No telemetry, no account. The optional speed display is calculated locally and sent nowhere. Downloads go directly between your computer and the respective site.

---

## License

[PolyForm Noncommercial 1.0.0](LICENSE). Personal and non-commercial use is free. For commercial use, please get in touch.
