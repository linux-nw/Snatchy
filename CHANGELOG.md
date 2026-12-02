# Changelog

All notable changes to Snatchy are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Release workflow: a version tag on main builds the Windows installers and publishes them as a GitHub release.

### Changed

- Reworked interface: new icon, a monochrome palette with a moss green accent, a centered start view while idle, and status and settings in the title bar instead of a status bar.
- Code moved into `frontend/` and `backend/`, design system export archived in `docs/design/`. No change in behaviour.
- ESLint and Prettier added; the code base is formatted with the shared settings.
- Releases ship an NSIS installer and an MSI package. The portable build is no longer part of a release; `npm run dist:portable` still builds it locally.

## [1.0.0] - 2026-10-06

### Added

- First release: Windows installer with bundled yt-dlp, ffmpeg, deno and aria2c.

[Unreleased]: https://github.com/linux-nw/Snatchy/compare/v1.0.0...dev
[1.0.0]: https://github.com/linux-nw/Snatchy/releases/tag/v1.0.0
