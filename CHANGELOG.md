# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Sticky-bottom follow in the reasoning panel: it tracks new text while the reader is at the bottom, pauses after scrolling up, and resumes at the bottom or when a new round starts.
- Auto-fitting panel height: the default `height: -1` fills the sidebar space left below other entries and re-measures when the terminal or sidebar layout changes.

### Changed

- `maxChars` default raised from 4,000 to 1,000,000, and its accepted range from 500–40,000 to 500–1,000,000.
- `height` now defaults to `-1` (auto); positive values still pin the panel to a fixed 3–30 rows.

## [0.1.0] - 2026-12-13

### Added

- TUI-only plugin that streams the model's reasoning into the session sidebar, at the `append` position of `sidebar.content`.
- Per-session state machine keyed by `sessionID`: handles `session.reasoning.started`, `delta`, and `ended`; drops stale or out-of-order fragments, truncates retained text, and evicts old sessions.
- `/thinking-sidebar` slash command to show or hide the panel by registering or unregistering the slot; visibility survives a plugin hot reload.
- Streamed fragments are coalesced every 60 ms to avoid re-laying out the whole text on every token.
- Options `height` (default 10 rows) and `maxChars` (default 4,000; range 500–40,000).
- English and Simplified Chinese documentation, unit and layout tests, and GitHub Actions CI.

[Unreleased]: https://github.com/NGC13009/opencode-thinking-sidebar/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/NGC13009/opencode-thinking-sidebar/releases/tag/v0.1.0
