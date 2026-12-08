const { core, mpv, menu, sidebar, utils, file, event, preferences } = iina;

const FFMPEG = utils.fileInPath("/opt/homebrew/bin/ffmpeg")
  ? "/opt/homebrew/bin/ffmpeg"
  : utils.fileInPath("/usr/local/bin/ffmpeg")
    ? "/usr/local/bin/ffmpeg"
    : "ffmpeg";

const FALLBACK_EDITORS = [
  "/Applications/FilmCraft.app",
  "/Applications/Shotcut.app",
  "/Applications/Kdenlive.app",
  "/Applications/LosslessCut.app",
];

let inPoint = null;
let outPoint = null;
let lastOutput = null;
let busy = false;

function resolveEditorApp() {
  const configured = preferences.get("editorApp");
  if (configured && file.exists(configured)) return configured;
  for (const app of FALLBACK_EDITORS) {
    if (file.exists(app)) return app;
  }
  return configured || "/Applications/FilmCraft.app";
}

function editorName(appPath) {
  const base = appPath.split("/").pop() || "Editor";
  return base.replace(/\.app$/i, "");
}

function fmt(sec) {
  if (sec == null || !isFinite(sec)) return "--:--.--";
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = (s % 60).toFixed(2).padStart(5, "0");
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${r}`
    : `${String(m).padStart(2, "0")}:${r}`;
}

function fmtTag(sec) {
  return fmt(sec).replace(/:/g, "-").replace(/\./g, "_");
}

function getLocalPath() {
  if (core.status.isNetworkResource) return null;
  let p = mpv.getString("path");
  if (!p) return null;
  if (p.startsWith("file://")) {
    try {
      p = decodeURIComponent(p.slice(7));
    } catch (_) {
      p = p.slice(7);
    }
  }
  return p;
}

function splitPath(p) {
  const slash = p.lastIndexOf("/");
  const dir = slash >= 0 ? p.slice(0, slash) : ".";
  const name = slash >= 0 ? p.slice(slash + 1) : p;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : ".mp4";
  return { dir, stem, ext };
}

function pushState(statusText) {
  const pos = core.status.position;
  const dur = core.status.duration;
  const p = getLocalPath();
  const ed = resolveEditorApp();
  sidebar.postMessage("state", {
    file: p ? p.split("/").pop() : "No local file",
    editorName: editorName(ed),
    hasFile: !!p,
    pos: pos ?? 0,
    dur: dur ?? 0,
    posStr: fmt(pos),
    durStr: fmt(dur),
    inPoint,
    outPoint,
    inStr: fmt(inPoint),
    outStr: fmt(outPoint),
    busy,
    lastOutput,
    statusText: statusText ?? null,
  });
}

function setIn() {
  const pos = core.status.position;
  if (pos == null) return;
  inPoint = pos;
  if (outPoint != null && outPoint <= inPoint) outPoint = null;
  core.osd(`Trim In: ${fmt(inPoint)}`);
  pushState(`In set to ${fmt(inPoint)}`);
}

function setOut() {
  const pos = core.status.position;
  if (pos == null) return;
  outPoint = pos;
  if (inPoint != null && inPoint >= outPoint) inPoint = 0;
  core.osd(`Trim Out: ${fmt(outPoint)}`);
  pushState(`Out set to ${fmt(outPoint)}`);
}

function clearRange() {
  inPoint = null;
  outPoint = null;
  core.osd("Trim range cleared");
  pushState("Range cleared");
}

async function runFfmpeg(args, outPath, label) {
  if (busy) {
    core.osd("Already exporting...");
    return;
  }
  busy = true;
  core.osd(`${label}...`);
  pushState(`${label}...`);
  try {
    const res = await utils.exec(FFMPEG, [
      "-y", "-hide_banner", "-loglevel", "error",
      ...args,
      outPath,
    ]);
    busy = false;
    if (res.status === 0) {
      lastOutput = outPath;
      core.osd(`Saved: ${outPath.split("/").pop()}`);
      pushState(`Saved ${outPath.split("/").pop()}`);
    } else {
      core.osd(`Export failed (exit ${res.status})`);
      pushState(`Error: ${(res.stderr || "").slice(0, 140)}`);
    }
  } catch (err) {
    busy = false;
    core.osd("FFmpeg exec error");
    pushState(`Error: ${String(err)}`);
  }
}

async function exportTrim(accurate) {
  const p = getLocalPath();
  if (!p) {
    core.osd("Open a local video first");
    return;
  }
  const dur = core.status.duration ?? 0;
  const start = inPoint ?? 0;
  const end = outPoint ?? dur;
  if (end <= start + 0.05) {
    core.osd("Set valid In / Out points first");
    return;
  }
  const { dir, stem, ext } = splitPath(p);
  const tag = `${fmtTag(start)}_${fmtTag(end)}`;
  const outExt = accurate ? ".mp4" : ext;
  const suffix = accurate ? "trim_exact" : "trim";
  const outPath = `${dir}/${stem}_${suffix}_${tag}${outExt}`;

  const args = accurate
    ? [
        "-ss", start.toFixed(3),
        "-to", end.toFixed(3),
        "-i", p,
        "-c:v", "h264_videotoolbox",
        "-b:v", "10M",
        "-c:a", "aac",
        "-b:a", "192k",
        "-movflags", "+faststart",
      ]
    : [
        "-ss", start.toFixed(3),
        "-to", end.toFixed(3),
        "-i", p,
        "-c", "copy",
        "-avoid_negative_ts", "make_zero",
      ];

  await runFfmpeg(args, outPath, accurate ? "Encoding exact trim" : "Lossless trimming");
}

async function splitAtPlayhead() {
  const p = getLocalPath();
  const pos = core.status.position;
  const dur = core.status.duration;
  if (!p || pos == null || dur == null || pos <= 0.1 || pos >= dur - 0.1) {
    core.osd("Seek inside the clip to split");
    return;
  }
  if (busy) return;
  const { dir, stem, ext } = splitPath(p);
  const part1 = `${dir}/${stem}_part1${ext}`;
  const part2 = `${dir}/${stem}_part2${ext}`;
  busy = true;
  core.osd(`Splitting at ${fmt(pos)}...`);
  pushState(`Splitting at ${fmt(pos)}...`);
  const r1 = await utils.exec(FFMPEG, [
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", p, "-to", pos.toFixed(3), "-c", "copy", part1,
  ]);
  const r2 = await utils.exec(FFMPEG, [
    "-y", "-hide_banner", "-loglevel", "error",
    "-ss", pos.toFixed(3), "-i", p, "-c", "copy", "-avoid_negative_ts", "make_zero", part2,
  ]);
  busy = false;
  if (r1.status === 0 && r2.status === 0) {
    lastOutput = part1;
    core.osd("Split saved (part1 + part2)");
    pushState("Saved part1 + part2");
  } else {
    core.osd("Split failed");
    pushState(`Split error: ${(r1.stderr || r2.stderr || "").slice(0, 120)}`);
  }
}

async function muteVideo() {
  const p = getLocalPath();
  if (!p) return;
  const { dir, stem, ext } = splitPath(p);
  await runFfmpeg(["-i", p, "-c:v", "copy", "-an"], `${dir}/${stem}_muted${ext}`, "Removing audio");
}

async function extractAudio() {
  const p = getLocalPath();
  if (!p) return;
  const { dir, stem } = splitPath(p);
  await runFfmpeg(["-i", p, "-vn", "-c:a", "aac", "-b:a", "192k"], `${dir}/${stem}_audio.m4a`, "Extracting audio");
}

async function openInEditor() {
  const p = getLocalPath();
  if (!p) {
    core.osd("No local file to edit");
    return;
  }
  const ed = resolveEditorApp();
  const name = editorName(ed);
  core.pause();
  core.osd(`Opening in ${name}...`);
  pushState(`Launching ${name}...`);
  const isFilmCraft = /filmcraft\.app$/i.test(ed);
  const openArgs = isFilmCraft ? ["-n", "-a", ed, "--args", p] : ["-a", ed, p];
  const res = await utils.exec("/usr/bin/open", openArgs);
  if (res.status !== 0) {
    core.osd(`Could not launch ${name}`);
    pushState(`Launch error: ${res.stderr}`);
  }
}

// Sidebar setup
sidebar.loadFile("sidebar.html");
sidebar.onMessage("ready", () => pushState());
sidebar.onMessage("refresh", () => pushState());
sidebar.onMessage("set-in", setIn);
sidebar.onMessage("set-out", setOut);
sidebar.onMessage("clear", clearRange);
sidebar.onMessage("jump-in", () => { if (inPoint != null) core.seekTo(inPoint); });
sidebar.onMessage("jump-out", () => { if (outPoint != null) core.seekTo(outPoint); });
sidebar.onMessage("trim-lossless", () => exportTrim(false));
sidebar.onMessage("trim-exact", () => exportTrim(true));
sidebar.onMessage("split", splitAtPlayhead);
sidebar.onMessage("mute", muteVideo);
sidebar.onMessage("extract-audio", extractAudio);
sidebar.onMessage("open-editor", openInEditor);
sidebar.onMessage("reveal-last", () => { if (lastOutput) file.showInFinder(lastOutput); });
sidebar.onMessage("open-last", () => { if (lastOutput) core.open(lastOutput); });

// Menu + hotkeys
menu.addItem(menu.item("Open in Video Editor (FilmCraft)", openInEditor, { keyBinding: "Meta+e" }));
menu.addItem(menu.item("Toggle Quick Edit Sidebar", () => { sidebar.show(); pushState(); }, { keyBinding: "Meta+Shift+e" }));
menu.addItem(menu.separator());
menu.addItem(menu.item("Set Trim In-Point", setIn, { keyBinding: "Ctrl+i" }));
menu.addItem(menu.item("Set Trim Out-Point", setOut, { keyBinding: "Ctrl+o" }));
menu.addItem(menu.item("Export Lossless Trim", () => exportTrim(false), { keyBinding: "Ctrl+Shift+e" }));
menu.addItem(menu.item("Export Frame-Accurate Trim (VideoToolbox)", () => exportTrim(true)));
menu.addItem(menu.item("Split at Playhead (Lossless)", splitAtPlayhead));
menu.addItem(menu.separator());
menu.addItem(menu.item("Mute Video (Lossless)", muteVideo));
menu.addItem(menu.item("Extract Audio (.m4a)", extractAudio));

event.on("iina.file-loaded", () => {
  inPoint = null;
  outPoint = null;
  pushState("Ready");
});
