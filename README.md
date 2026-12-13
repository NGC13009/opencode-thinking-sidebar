# opencode-thinking-sidebar

[![npm version](https://img.shields.io/npm/v/opencode-thinking-sidebar)](https://www.npmjs.com/package/opencode-thinking-sidebar)
[![license](https://img.shields.io/badge/license-GPL--3.0--only-blue)](LICENSE)

English | [简体中文](README.zh-CN.md)

An OpenCode 2.x TUI plugin that streams the model's reasoning into the session sidebar while it thinks.

Because Open Code’s official team still hasn’t built a scrolling dynamic thinking card, I made one myself. I couldn’t add it directly to the main display area, so I put it in the sidebar instead—it works well enough as a stopgap.

It supports smooth auto-follow at the bottom and manual scrolling to view.

![title](title.png)

## Requirements

- OpenCode 2.x (uses `setup`, `data.on`, and `ui.slot` from `@opencode/plugin/tui`)
- A visible sidebar: with the default `session.sidebar: "auto"`, OpenCode shows it when the terminal is wide enough; otherwise open it from the command palette with **Show sidebar**
- A model or provider that actually emits reasoning

## Install

```bash
opencode plugin add opencode-thinking-sidebar
```

The command registers the plugin in `~/.config/opencode/cli.json`. To configure it manually:

```json
{
  "plugins": ["opencode-thinking-sidebar"]
}
```

TUI-only plugins stay active when the TUI is connected to a remote server.

## Usage

- Let the model think: the sidebar shows the reasoning as it streams.
- Run `/thinking-sidebar` in the prompt to show or hide the panel. Hiding unregisters the slot, so the sidebar looks exactly as if the plugin were not loaded.
- The visibility state lives in TUI memory: it survives a plugin hot reload and resets to visible when the TUI exits.

## Options

Pass options through the object form in `cli.json`; every option is optional.

```json
{
  "plugins": [
    {
      "package": "opencode-thinking-sidebar",
      "options": {
        "height": -1,
        "maxChars": 1000000
      }
    }
  ]
}
```

| Option | Default | Range | Description |
| --- | ---: | ---: | --- |
| `height` | `-1` | `-1`, 3–30 | `-1` fills the sidebar's remaining space; a row count pins the panel height |
| `maxChars` | `1000000` | 500–1000000 | Number of trailing characters kept per session |

## How it works

The state machine lives in `src/state.ts` and is keyed by `sessionID`:

- `session.reasoning.started`, or an `ordinal` change: start a new round and clear the old text
- `session.reasoning.delta`: append by `assistantMessageID` + `ordinal`; stale or out-of-order fragments are dropped
- `session.reasoning.ended`: finalize with the full text, mark the round `done`, and flush immediately; later deltas for the same round are ignored

Rendering lives in `src/tui.tsx`:

- Claims the `append` position of `sidebar.content`, so the panel follows other `append` contributions; their order follows the plugin enable order
- The `/thinking-sidebar` slash command controls visibility: hiding unregisters the slot, showing registers it again
- Uses a bottom-following `scrollbox`: reasoning text still arrives at the normal cadence, but a separate controller advances the scroll offset one row at a time
- While auto-following, keeps a two-row buffer above the bottom; the initial speed comes from the average content rate over the fill phase, then it is re-estimated every 2 s; speed is capped at 30 rows/s and changes by no more than 18%
- Scrolling up pauses the follow and hands the position to the reader; returning to the bottom or starting a new round resumes it
- Measures the sidebar's visible content area and sizes the panel to the space left below other entries, re-measuring when the terminal or sidebar layout changes
- Coalesces streaming fragments every 60 ms so each token does not trigger a full text layout

## Limitations

- No effect while the sidebar is hidden: OpenCode hides it on narrow terminals and plugins cannot force it open
- OpenCode 2.x only; reasoning state lives in TUI memory and is cleared when the TUI exits
- Reasoning produced before the plugin loads is not backfilled
- Nothing is shown when the model or provider does not emit reasoning
- The panel is its own scroll area, so the mouse wheel over it scrolls the reasoning text instead of the outer sidebar
- Each flush re-lays out the whole retained text: roughly 1 ms at 40k characters, 5 ms at 200k, and ~28 ms at the 1M default. Real reasoning stays far below that, so this only shows up in extreme cases; lower `maxChars` if it does

## Development

```bash
bun install
bun test
bunx tsc --noEmit
```

| File | Responsibility |
| --- | --- |
| `src/tui.tsx` | Plugin entry: event subscriptions, slot and slash command registration, panel rendering |
| `src/state.ts` | Pure state machine: merge, reset, truncate, and evict sessions |
| `src/follow.ts` | Smooth-follow controller: advances the scroll offset a row at a time from the measured content rate |
| `test/state.test.ts` | Unit tests for the state machine |
| `test/tui.test.ts` | Tests for panel visibility and slot registration |
| `test/follow.test.ts` | Tests for follow speed, step size, and buffering |
| `test/layout.test.ts` | Layout test for auto-fitting the panel to the sidebar |
| `test/autofit.test.tsx` | Component test for refitting the panel when the sidebar's free space changes |
| `test/scroll.test.tsx` | Component test for the smooth follow during streaming |

To test a local checkout, point `cli.json` at the directory instead of the published package.

The design behind the smooth follow is written up in [docs/如何实现更丝滑的滚动.md](docs/如何实现更丝滑的滚动.md).

## License

GPL-3.0-only. See [LICENSE](LICENSE).
