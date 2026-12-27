# Changelog

All notable changes to Snatchy are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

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

[Unreleased]: https://github.com/linux-nw/Snatchy/compare/v1.1.0...main
[1.1.0]: https://github.com/linux-nw/Snatchy/releases/tag/v1.1.0
