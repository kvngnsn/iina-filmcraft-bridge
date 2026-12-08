# IINA FilmCraft Bridge

A lightweight (~200-line) [IINA](https://iina.io/) plugin that bridges fast native `libmpv` video playback with quick in-player FFmpeg cuts and 1-keystroke handoff to [FilmCraft](https://github.com/storytold/filmcraft) (with automatic fallback to Shotcut, Kdenlive, or LosslessCut).

No Electron bloat, no background daemon, zero extra idle RAM.

## What it does

- **Viewer + quick editor in one window:** Open any video in IINA (~80 MB RAM, hardware-accelerated `libmpv`), press `⇧⌘E` to reveal the dark **Edit** sidebar (or use hotkeys directly) for instant lossless trimming, splitting, muting, and audio extraction via local `ffmpeg`.
- **1-keystroke escalation to a full NLE:** Press `⌘E` to pause playback and pass the exact file straight into **FilmCraft** (or Shotcut / Kdenlive / LosslessCut if installed).
- **Frame-accurate hardware trim:** Optional Apple Silicon VideoToolbox (`h264_videotoolbox`) export when keyframe-aligned lossless cutting is not exact enough.

## Shortcuts

| Shortcut | Action |
|---|---|
| `⌘E` | Pause playback and open the current video in FilmCraft (or configured editor) |
| `⇧⌘E` | Open the **Edit** sidebar inside IINA |
| `⌃I` | Set trim **In** point at current playhead |
| `⌃O` | Set trim **Out** point at current playhead |
| `⌃⇧E` | Export lossless trim (`ffmpeg -c copy`) beside the source file |

Sidebar actions also include **Exact HW Trim** (`h264_videotoolbox`), **Split Here** (lossless 2-part split at playhead), **Mute Video**, **Extract Audio (.m4a)**, **Reveal Export**, and **Play Export**.

## Prerequisites

- macOS with **IINA 1.4+** (`brew install --cask iina`)
- **FFmpeg** (`brew install ffmpeg`)
- Optional full timeline editor: [FilmCraft](https://github.com/storytold/filmcraft) (default), or Shotcut / Kdenlive / LosslessCut

## Install

### Option 1: Install from GitHub inside IINA (easiest)

1. Open **IINA → Settings → Plugins**.
2. Click **Install from GitHub…** and enter:
   ```
   kvngnsn/iina-filmcraft-bridge
   ```
3. Or download `iina-filmcraft-bridge.iinaplgz` from [Releases](https://github.com/kvngnsn/iina-filmcraft-bridge/releases) and double-click it.

### Option 2: Link from a local clone

```bash
git clone https://github.com/kvngnsn/iina-filmcraft-bridge.git
/Applications/IINA.app/Contents/MacOS/iina-plugin link ./iina-filmcraft-bridge
```

## Changing the Target Editor

By default, the plugin checks `/Applications/FilmCraft.app` first and automatically falls back to `Shotcut.app`, `Kdenlive.app`, or `LosslessCut.app`. You can override `editorApp` in the plugin's preferences if your editor lives elsewhere.

## License

MIT
