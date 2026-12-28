# Changelog

All notable changes to Snatchy are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.2.1] - 2026-12-28

### Added

- Failed downloads show the whole error message, and a button copies it together with the complete log. Tokens in links and the user folder are removed.

### Changed

- The speed display is always white instead of taking the color of the chosen format.
- The sign above the link field keeps showing the chosen format when a link is in.
- The formats sit in a common frame, the chosen one is a filled segment.
- Settings headings have a small vertical bar in front.
- The title bar buttons show a rounded surface on hover instead of filling the full height.

### Removed

- The setting for the encoding of file names. It had no effect, names are always UTF-8.

### Fixed

- Log lines with an encoded link are no longer mistaken for progress and missing in the log.
- Copy buttons work again, the app was not allowed to write to the clipboard.
- The fallback for difficult pages also runs when a site refuses the page to yt-dlp.
- The error message names the real reason instead of the advice to impersonate a browser, which Snatchy already does.
- Downloads no longer fail when aria2c exits with an error. They are repeated with the downloader of yt-dlp.
- Downloads no longer fail when the browser cookies cannot be read, for example while Chrome is running. Firefox and Edge are tried next, then the download runs without cookies.
- Titles with characters like "ß", umlauts, Japanese or emoji are shown correctly, and their files can be opened from the history.

## [1.2.0] - 2026-12-27

### Added

- Optional duration display: elapsed and remaining time in the queue, total time in the history. Off by default.
- Pasted lists that mix titles and links: each title becomes the display name of its link, text without a link is ignored.
- Playlists as separate videos go into a folder named after the playlist. Private or deleted entries are skipped and counted in the history.
- Status "Wird gescannt" until the first data arrives. The next links in the queue are scanned ahead and start faster.
- Keyboard shortcuts and a help page (F1).
- The queue shows whether picture or sound is loading when a site delivers them as two files.

### Changed

- Podcast episodes go into a folder named after the podcast, the files are named after the episodes.
- The whole window takes the color of the chosen format, every entry the color of its own category. Podcast episodes have their own color and icon.
- One notification per playlist or pasted list, after its last file.
- The duration starts with the first data. The remaining time is based on the average pace of about 20 seconds instead of the speed of the moment.

### Fixed

- The quality shown for podcasts is the one that is used.
- Live streams are recorded. Before, the download got stuck on the live chat.
- The fallbacks for age-restricted videos and unknown sites work again; their options were read as links.
- The maximize button shows the restore icon while the window is maximized.
- Spaces and line breaks around a pasted link no longer matter.
- The paste button works again; reading the clipboard was blocked.

## [1.1.0] - 2026-12-27

### Added

- Release workflow: a version tag on main builds the Windows installers and publishes them as a GitHub release.
- Two downloads run in parallel. Each one is its own job, so cancelling one leaves the other alone; merging and metadata no longer block the next download.
- Optional speed display above the queue: total speed, peak, utilization of the line and a graph. Calculated locally, off by default.
- Enter in the link field starts the download.
- Halftone sign on the start view: shows the chosen format and turns into the Snatchy mark once a link is in.

### Changed

- Calmer start view: one link field with a single action, one row of options, and one muted color per format.
- Settings are a side sheet with plain rows, grouped by topic.
- Removing a history entry no longer deletes the file on disk. The button has to be held to confirm.
- Large direct links start faster, and the next download starts shortly before a running one ends.
- Bundled yt-dlp and ffmpeg updated to current builds.
- Reworked interface: new icon, a monochrome palette with a moss green accent, a centered start view while idle, and status and settings in the title bar instead of a status bar.
- Code moved into `frontend/` and `backend/`, design system export archived in `docs/design/`. No change in behaviour.
- ESLint and Prettier added; the code base is formatted with the shared settings.
- Releases ship an NSIS installer and an MSI package. The portable build is no longer part of a release; `npm run dist:portable` still builds it locally.

## 1.0.0 - 2026-10-06

### Added

- First release: Windows installer with bundled yt-dlp, ffmpeg, deno and aria2c.

[Unreleased]: https://github.com/linux-nw/Snatchy/compare/v1.2.1...main
[1.2.1]: https://github.com/linux-nw/Snatchy/releases/tag/v1.2.1
[1.2.0]: https://github.com/linux-nw/Snatchy/releases/tag/v1.2.0
[1.1.0]: https://github.com/linux-nw/Snatchy/releases/tag/v1.1.0
