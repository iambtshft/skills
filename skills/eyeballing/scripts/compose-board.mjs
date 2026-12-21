#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash, randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const IS_WINDOWS = process.platform === "win32";

const CANVAS_BG = "#14171d";
const BORDER_COLOR = "#2d333f";
const DEFAULT_HEADER_BG = "#1f2430";
const DEFAULT_HEADER_FG = "#e6edf3";
const REF_HEADER_BG = "#4a3314";
const REF_HEADER_FG = "#ffdf9e";
const UI_HEADER_BG = "#17324d";
const UI_HEADER_FG = "#d2ecff";
const AB_HEADER_BG = "#232836";
const AB_HEADER_FG = "#e6edf3";

function commandExists(cmd, versionFlags = ["-version", "--version"], { isCliShim = false } = {}) {
  if (IS_WINDOWS && isCliShim) {
    const where = spawnSync("where.exe", [cmd], { encoding: "utf8", timeout: 4000 });
    return !where.error && where.status === 0;
  }
  for (const flag of versionFlags) {
    const res = spawnSync(cmd, [flag], { encoding: "utf8", timeout: 4000 });
    if (!res.error && res.status === 0) return true;
  }
  return false;
}

export function probeBackends({ forceNone = false } = {}) {
  if (forceNone) {
    return { magick: null, ffmpeg: null, ffprobe: null, font: null, node: process.version };
  }
  // Never probe `convert` on Windows: `System32\convert.exe` is the FAT-to-NTFS disk utility.
  const magick = commandExists("magick", ["-version"])
    ? "magick"
    : !IS_WINDOWS && commandExists("convert", ["-version"])
      ? "convert"
      : null;
  const ffmpeg = commandExists("ffmpeg", ["-version"]) ? "ffmpeg" : null;
  const ffprobe = commandExists("ffprobe", ["-version"]) ? "ffprobe" : null;
  const font = magick ? resolveFont(magick) : null;
  return { magick, ffmpeg, ffprobe, font, node: process.version };
}

export function probeEnvironment({
  forceNone = false,
  configPath = path.join(os.homedir(), ".agents", "eyeballing.md"),
} = {}) {
  const board = probeBackends({ forceNone });
  const clis = forceNone
    ? { claude: false, codex: false, agy: false, gemini: false }
    : {
        claude: commandExists("claude", ["--version"], { isCliShim: true }),
        codex: commandExists("codex", ["--version"], { isCliShim: true }),
        agy: commandExists("agy", ["--version"], { isCliShim: true }),
        gemini: commandExists("gemini", ["--version"], { isCliShim: true }),
      };

  const missingOptional = [];
  if (!board.magick) {
    missingOptional.push({
      dep: "imagemagick",
      impact: "Labeled board stitching (strip, grid, ref-vs-ui, ab --stitch) falls back to ffmpeg or individual files",
      install: {
        macos: "brew install imagemagick",
        linux: "sudo apt install imagemagick",
        windows: "winget install ImageMagick.ImageMagick",
      },
    });
  }
  if (!board.ffmpeg || !board.ffprobe) {
    missingOptional.push({
      dep: "ffmpeg",
      impact: "Motion 6x3 contact sheets unavailable (static boards unaffected)",
      install: {
        macos: "brew install ffmpeg",
        linux: "sudo apt install ffmpeg",
        windows: "winget install Gyan.FFmpeg",
      },
    });
  }

  const resolvedConfig = path.resolve(configPath);
  return {
    platform: process.platform,
    node: board.node,
    board: {
      magick: board.magick,
      ffmpeg: board.ffmpeg,
      ffprobe: board.ffprobe,
      font: board.font,
    },
    clis,
    config: {
      path: resolvedConfig,
      exists: fs.existsSync(resolvedConfig),
    },
    missingOptional,
  };
}

function runOrThrow(cmd, args) {
  const res = spawnSync(cmd, args, { encoding: "utf8" });
  if (res.error) {
    throw new Error(`${cmd} failed to start: ${res.error.message}`);
  }
  if (res.status !== 0) {
    const detail = (res.stderr || res.stdout || "").trim();
    throw new Error(`${cmd} exited ${res.status}: ${detail}`);
  }
  return res.stdout;
}

const WIN_FONTS_DIR = path.join(process.env.WINDIR || "C:\\Windows", "Fonts");

const CANDIDATE_FONTS = [
  "/System/Library/Fonts/SFNS.ttf",
  "/System/Library/Fonts/Helvetica.ttc",
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
  "/usr/share/fonts/TTF/DejaVuSans.ttf",
  path.join(WIN_FONTS_DIR, "segoeui.ttf"),
  path.join(WIN_FONTS_DIR, "arial.ttf"),
];

// Homebrew ImageMagick on macOS often ships with an empty `type.xml`, failing unless `-font` is explicit.
function resolveFont(magickCmd) {
  for (const candidate of CANDIDATE_FONTS) {
    if (fs.existsSync(candidate)) return candidate;
  }
  const res = spawnSync(magickCmd, ["-list", "font"], { encoding: "utf8" });
  if (!res.error && res.status === 0) {
    const match = res.stdout.match(/^\s*Font:\s*(\S+)/m);
    if (match) return match[1];
  }
  return null;
}

// Escape ImageMagick `-annotate` format escapes (`%`, `\`) and prevent leading `@` file reads.
function escapeMagickText(text) {
  const safe = String(text).replace(/\\/g, "\\\\").replace(/%/g, "%%");
  return safe.startsWith("@") ? ` ${safe}` : safe;
}

function slugify(text) {
  return (
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "panel"
  );
}

function parseLabeledInput(raw) {
  const idx = raw.indexOf("=");
  if (idx <= 0 || idx === raw.length - 1) {
    throw new Error(`Expected '<label>=<path>', got: ${raw}`);
  }
  const label = raw.slice(0, idx).trim();
  const filePath = path.resolve(raw.slice(idx + 1).trim());
  if (!fs.existsSync(filePath)) {
    throw new Error(`Input file not found: ${filePath}`);
  }
  return { label, path: filePath };
}

export function splitPairSpec(raw) {
  if (raw.includes("|") && raw.includes("=")) {
    const eq = raw.indexOf("=");
    const slug = raw.slice(0, eq).trim();
    const rest = raw.slice(eq + 1);
    const bar = rest.indexOf("|");
    return {
      slug,
      beforeRaw: rest.slice(0, bar).trim(),
      afterRaw: rest.slice(bar + 1).trim(),
    };
  }
  const firstColon = raw.indexOf(":");
  if (firstColon > 0) {
    const slug = raw.slice(0, firstColon).trim();
    const rest = raw.slice(firstColon + 1);
    // Split on ':' that is NOT a Windows drive-letter colon (e.g. `C:\` or `C:/`).
    const sepIndices = [];
    for (let i = 0; i < rest.length; i += 1) {
      if (rest[i] !== ":") continue;
      const isDriveColon =
        i >= 1 &&
        /[A-Za-z]/.test(rest[i - 1]) &&
        (i === 1 || rest[i - 2] === ":") &&
        (rest[i + 1] === "\\" || rest[i + 1] === "/");
      if (!isDriveColon) sepIndices.push(i);
    }
    if (sepIndices.length === 1) {
      const sep = sepIndices[0];
      return {
        slug,
        beforeRaw: rest.slice(0, sep).trim(),
        afterRaw: rest.slice(sep + 1).trim(),
      };
    }
  }
  throw new Error(
    `Expected '--pair slug=before.png|after.png' or 'slug:before.png:after.png', got: ${raw}`
  );
}

function parsePair(raw) {
  const { slug, beforeRaw, afterRaw } = splitPairSpec(raw);
  if (!slug || !beforeRaw || !afterRaw) {
    throw new Error(`Incomplete --pair specification: ${raw}`);
  }
  const before = path.resolve(beforeRaw);
  const after = path.resolve(afterRaw);
  if (!fs.existsSync(before)) throw new Error(`Before file not found: ${before}`);
  if (!fs.existsSync(after)) throw new Error(`After file not found: ${after}`);
  return { slug: slugify(slug), before, after };
}

function isPathInside(parentDir, candidatePath) {
  const rel = path.relative(path.resolve(parentDir), path.resolve(candidatePath));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function writeFallbackPanels({ items, fallbackDir, title }) {
  fs.mkdirSync(fallbackDir, { recursive: true });
  const files = [];
  const indexLines = [title ? `# ${title}` : "# Review Board Panels", ""];
  items.forEach((item, idx) => {
    const ext = path.extname(item.path) || ".png";
    const prefix = item.prefix || String(idx + 1).padStart(2, "0");
    const destName = `${prefix}-${slugify(item.label)}${ext}`;
    const destPath = path.join(fallbackDir, destName);
    fs.copyFileSync(item.path, destPath);
    files.push(destPath);
    const roleNote = item.role ? ` (${item.role})` : "";
    indexLines.push(`- \`${destName}\` - ${item.label}${roleNote}`);
  });
  const indexPath = path.join(fallbackDir, "board-index.md");
  fs.writeFileSync(indexPath, indexLines.join("\n") + "\n", "utf8");
  return { backend: "fallback-copy", files, index: indexPath };
}

function composeWithMagick({
  magickCmd,
  items,
  cols,
  outPath,
  title,
  gap = 24,
  maxPanelWidth = 1100,
  maxPanelHeight = 1400,
}) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const font = resolveFont(magickCmd);
  const fontArgs = font ? ["-font", font] : [];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eyeballing-magick-"));
  try {
    const panelPaths = items.map((item, idx) => {
      const panelOut = path.join(tmpDir, `panel-${idx}.png`);
      const headerBg = item.headerBg || DEFAULT_HEADER_BG;
      const headerFg = item.headerFg || DEFAULT_HEADER_FG;
      const args = [
        item.path,
        "-auto-orient",
        "-resize",
        `${maxPanelWidth}x${maxPanelHeight}>`,
      ];
      if (font) {
        args.push(
          "-background",
          headerBg,
          "-gravity",
          "North",
          "-splice",
          "0x44",
          ...fontArgs,
          "-fill",
          headerFg,
          "-pointsize",
          "18",
          "-gravity",
          "NorthWest",
          "-annotate",
          "+14+11",
          escapeMagickText(item.label)
        );
      }
      args.push("-bordercolor", BORDER_COLOR, "-border", "2", panelOut);
      runOrThrow(magickCmd, args);
      return panelOut;
    });

    const rowPaths = [];
    for (let start = 0; start < panelPaths.length; start += cols) {
      const slice = panelPaths.slice(start, start + cols);
      const rowOut = path.join(tmpDir, `row-${rowPaths.length}.png`);
      if (slice.length === 1) {
        fs.copyFileSync(slice[0], rowOut);
      } else {
        const args = ["-background", CANVAS_BG, "-gravity", "North"];
        slice.forEach((p, idx) => {
          if (idx > 0) args.push("-size", `${gap}x1`, `xc:${CANVAS_BG}`);
          args.push(p);
        });
        args.push("+append", rowOut);
        runOrThrow(magickCmd, args);
      }
      rowPaths.push(rowOut);
    }

    const finalArgs = ["-background", CANVAS_BG, "-gravity", "West"];
    rowPaths.forEach((rowPath, idx) => {
      if (idx > 0) finalArgs.push("-size", `1x${gap}`, `xc:${CANVAS_BG}`);
      finalArgs.push(rowPath);
    });
    finalArgs.push("-append", "-bordercolor", CANVAS_BG, "-border", String(gap));

    if (title && font) {
      finalArgs.push(
        "-background",
        CANVAS_BG,
        "-gravity",
        "North",
        "-splice",
        "0x52",
        ...fontArgs,
        "-fill",
        DEFAULT_HEADER_FG,
        "-pointsize",
        "24",
        "-gravity",
        "NorthWest",
        "-annotate",
        `+${gap}+14`,
        escapeMagickText(title)
      );
    }
    finalArgs.push(outPath);
    runOrThrow(magickCmd, finalArgs);
    return { backend: magickCmd, out: outPath, font: font || null };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function composeWithFfmpeg({ items, cols, outPath, maxPanelWidth = 1100 }) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const rows = Math.ceil(items.length / cols);
  const args = ["-y"];
  items.forEach((item) => args.push("-i", item.path));

  const cellW = Math.min(maxPanelWidth, Math.floor(3200 / cols));
  const filters = [];
  items.forEach((_, idx) => {
    filters.push(
      `[${idx}:v]scale=${cellW}:-2:force_original_aspect_ratio=decrease,pad=${cellW}:ih:(ow-iw)/2:0:color=${CANVAS_BG}[p${idx}]`
    );
  });

  if (rows === 1 && items.length > 1) {
    const inputs = items.map((_, i) => `[p${i}]`).join("");
    filters.push(`${inputs}hstack=inputs=${items.length}[out]`);
  } else if (items.length === 1) {
    filters.push(`[p0]copy[out]`);
  } else {
    const layout = [];
    for (let i = 0; i < items.length; i += 1) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = c === 0 ? "0" : Array.from({ length: c }, (_, k) => `w${k}`).join("+");
      const y = r === 0 ? "0" : Array.from({ length: r }, (_, k) => `h${k * cols}`).join("+");
      layout.push(`${x}_${y}`);
    }
    const inputs = items.map((_, i) => `[p${i}]`).join("");
    filters.push(
      `${inputs}xstack=inputs=${items.length}:layout=${layout.join("|")}:fill=${CANVAS_BG}[out]`
    );
  }

  args.push("-filter_complex", filters.join(";"), "-map", "[out]", "-frames:v", "1", outPath);
  runOrThrow("ffmpeg", args);
  return { backend: "ffmpeg", out: outPath };
}

export function composePanels({
  items,
  cols,
  outPath,
  fallbackDir,
  title,
  gap = 24,
  maxPanelWidth = 1100,
  forceNoNative = false,
}) {
  const backends = probeBackends({ forceNone: forceNoNative });
  if (backends.magick) {
    return composeWithMagick({
      magickCmd: backends.magick,
      items,
      cols,
      outPath,
      title,
      gap,
      maxPanelWidth,
    });
  }
  if (backends.ffmpeg) {
    const result = composeWithFfmpeg({ items, cols, outPath, maxPanelWidth });
    const legendPath = `${outPath}.labels.md`;
    const lines = [title ? `# ${title}` : "# Panel Labels", ""];
    items.forEach((item, idx) => lines.push(`${idx + 1}. ${item.label}`));
    fs.writeFileSync(legendPath, lines.join("\n") + "\n", "utf8");
    return { ...result, legend: legendPath };
  }
  const destDir = fallbackDir || path.join(path.dirname(outPath), `${path.parse(outPath).name}-panels`);
  return writeFallbackPanels({ items, fallbackDir: destDir, title });
}

function chooseFlip(seed) {
  if (seed === undefined || seed === null) {
    return randomInt(2) === 1;
  }
  const digest = createHash("sha256").update(String(seed)).digest();
  return (digest[0] & 1) === 1;
}

export function stageBlindAB({
  evidenceDir,
  unmaskOut,
  pairs,
  stitch = false,
  seed = undefined,
  forceNoNative = false,
}) {
  if (!pairs.length) {
    throw new Error("At least one --pair is required.");
  }
  const resolvedEvidence = path.resolve(evidenceDir);
  const resolvedUnmask = path.resolve(unmaskOut);
  if (isPathInside(resolvedEvidence, resolvedUnmask)) {
    throw new Error(
      `Refusing to write unmask map inside evidence directory: ${resolvedUnmask} is inside ${resolvedEvidence}`
    );
  }

  fs.mkdirSync(resolvedEvidence, { recursive: true });
  fs.mkdirSync(path.dirname(resolvedUnmask), { recursive: true });

  const swap = chooseFlip(seed);
  const variantA = swap ? "after" : "before";
  const variantB = swap ? "before" : "after";
  const backends = probeBackends({ forceNone: forceNoNative });
  const canStitch = stitch && Boolean(backends.magick || backends.ffmpeg);

  const outputFiles = [];
  const unmaskPairs = [];

  pairs.forEach((pair, idx) => {
    const num = String(idx + 1).padStart(2, "0");
    const fileA = swap ? pair.after : pair.before;
    const fileB = swap ? pair.before : pair.after;

    if (canStitch) {
      const outFile = path.join(resolvedEvidence, `ab-${num}-${pair.slug}.png`);
      composePanels({
        items: [
          { label: "Variant A", path: fileA, headerBg: AB_HEADER_BG, headerFg: AB_HEADER_FG },
          { label: "Variant B", path: fileB, headerBg: AB_HEADER_BG, headerFg: AB_HEADER_FG },
        ],
        cols: 2,
        outPath: outFile,
        title: `Blind Comparison - ${pair.slug}`,
        maxPanelWidth: 1200,
        forceNoNative,
      });
      outputFiles.push(outFile);
      unmaskPairs.push({ index: idx + 1, slug: pair.slug, files: [outFile], before: pair.before, after: pair.after });
    } else {
      const extA = path.extname(fileA) || ".png";
      const extB = path.extname(fileB) || ".png";
      const destA = path.join(resolvedEvidence, `variant-a-${num}-${pair.slug}${extA}`);
      const destB = path.join(resolvedEvidence, `variant-b-${num}-${pair.slug}${extB}`);
      fs.copyFileSync(fileA, destA);
      fs.copyFileSync(fileB, destB);
      outputFiles.push(destA, destB);
      unmaskPairs.push({
        index: idx + 1,
        slug: pair.slug,
        files: [destA, destB],
        before: pair.before,
        after: pair.after,
      });
    }
  });

  const unmaskPayload = {
    createdAt: new Date().toISOString(),
    variantA,
    variantB,
    stitched: canStitch,
    pairs: unmaskPairs,
  };
  fs.writeFileSync(resolvedUnmask, JSON.stringify(unmaskPayload, null, 2) + "\n", "utf8");

  return {
    backend: canStitch ? backends.magick || backends.ffmpeg : "copy",
    stitched: canStitch,
    evidenceDir: resolvedEvidence,
    unmaskOut: resolvedUnmask,
    files: outputFiles,
  };
}

export function composeMotionSheet({
  inputPath,
  outPath,
  cols = 6,
  rows = 3,
  start = 0,
  duration = null,
  thumbWidth = 360,
  title = "",
  forceNoNative = false,
}) {
  const resolvedIn = path.resolve(inputPath);
  if (!fs.existsSync(resolvedIn)) {
    throw new Error(`Input video not found: ${resolvedIn}`);
  }
  const backends = probeBackends({ forceNone: forceNoNative });
  if (!backends.ffmpeg) {
    throw new Error("ffmpeg is required for 'motion' contact sheet generation.");
  }

  let effectiveDuration = duration;
  if (effectiveDuration === null) {
    const probed = runOrThrow("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      resolvedIn,
    ]).trim();
    const total = Number.parseFloat(probed);
    if (!Number.isFinite(total) || total <= 0) {
      throw new Error(`Unable to determine video duration from ffprobe output: ${probed}`);
    }
    effectiveDuration = Math.max(0.1, total - start);
  }

  const totalFrames = cols * rows;
  const fps = totalFrames / effectiveDuration;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const args = ["-y"];
  if (start > 0) args.push("-ss", String(start));
  args.push(
    "-t",
    String(effectiveDuration),
    "-i",
    resolvedIn,
    "-vf",
    `fps=${fps.toFixed(4)},scale=${thumbWidth}:-2:flags=lanczos,tile=${cols}x${rows}:padding=6:margin=16:color=${CANVAS_BG}`,
    "-frames:v",
    "1",
    outPath
  );
  runOrThrow("ffmpeg", args);

  if (title && backends.magick) {
    const font = resolveFont(backends.magick);
    if (font) {
      runOrThrow(backends.magick, [
        outPath,
        "-background",
        CANVAS_BG,
        "-gravity",
        "North",
        "-splice",
        "0x48",
        "-font",
        font,
        "-fill",
        DEFAULT_HEADER_FG,
        "-pointsize",
        "22",
        "-gravity",
        "NorthWest",
        "-annotate",
        "+16+12",
        escapeMagickText(title),
        outPath,
      ]);
    }
  }

  return {
    backend: "ffmpeg",
    out: path.resolve(outPath),
    frames: totalFrames,
    start,
    duration: effectiveDuration,
  };
}

function parseFlags(argv) {
  const flags = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok.startsWith("--")) {
      const key = tok.slice(2);
      if (key === "stitch" || key === "no-native-tools") {
        flags[key] = true;
      } else {
        const val = argv[++i];
        if (val === undefined) throw new Error(`Missing value for --${key}`);
        if (key === "pair" || key === "ref" || key === "ui") {
          flags[key] = flags[key] || [];
          flags[key].push(val);
        } else {
          flags[key] = val;
        }
      }
    } else {
      flags._.push(tok);
    }
  }
  return flags;
}

function usage() {
  return [
    "Usage: node compose-board.mjs <subcommand> [options]",
    "Subcommands:",
    "  probe                                                Report available backends (magick, ffmpeg, node)",
    "  strip --out <png> [--title <t>] <label=path>...      Horizontal left-to-right flow strip",
    "  grid --out <png> [--cols 2] [--title <t>] <l=p>...   Labeled component/state contact grid",
    "  ref-vs-ui --out <png> --ref <l=p> --ui <l=p>         Benchmark reference vs. subject UI board",
    "  ab --evidence-dir <d> --unmask-out <json> --pair ... Shuffled blind A/B staging (+ optional --stitch)",
    "  motion --in <vid> --out <png> [--cols 6] [--rows 3]  Motion transition contact sheet via ffmpeg",
  ].join("\n");
}

function main(argv) {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "-h" || cmd === "--help") {
    console.log(usage());
    return 0;
  }
  const flags = parseFlags(rest);
  const forceNoNative = Boolean(flags["no-native-tools"]);

  if (cmd === "probe") {
    const opts = { forceNone: forceNoNative };
    if (flags.config) opts.configPath = flags.config;
    console.log(JSON.stringify(probeEnvironment(opts), null, 2));
    return 0;
  }

  if (cmd === "strip" || cmd === "grid") {
    if (!flags.out) throw new Error("--out is required");
    if (!flags._.length) throw new Error("At least one <label>=<path> argument is required");
    const items = flags._.map(parseLabeledInput);
    const cols = cmd === "strip" ? items.length : Number.parseInt(flags.cols || "2", 10);
    const maxPanelWidth = cmd === "strip" ? Math.min(950, Math.floor(3200 / Math.max(1, cols))) : 1100;
    const result = composePanels({
      items,
      cols,
      outPath: path.resolve(flags.out),
      fallbackDir: flags["fallback-dir"] ? path.resolve(flags["fallback-dir"]) : undefined,
      title: flags.title || "",
      gap: Number.parseInt(flags.gap || "24", 10),
      maxPanelWidth,
      forceNoNative,
    });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  if (cmd === "ref-vs-ui") {
    if (!flags.out) throw new Error("--out is required");
    const refs = (flags.ref || []).map((raw) => {
      const parsed = parseLabeledInput(raw);
      return {
        label: `REFERENCE: ${parsed.label}`,
        path: parsed.path,
        role: "REFERENCE - benchmark only",
        prefix: "ref",
        headerBg: REF_HEADER_BG,
        headerFg: REF_HEADER_FG,
      };
    });
    const uis = (flags.ui || []).map((raw) => {
      const parsed = parseLabeledInput(raw);
      return {
        label: `SUBJECT UI: ${parsed.label}`,
        path: parsed.path,
        role: "SUBJECT UI",
        prefix: "ui",
        headerBg: UI_HEADER_BG,
        headerFg: UI_HEADER_FG,
      };
    });
    if (!refs.length || !uis.length) {
      throw new Error("Both --ref <label=path> and --ui <label=path> are required.");
    }
    const items = [...refs, ...uis];
    const result = composePanels({
      items,
      cols: Math.min(items.length, 2),
      outPath: path.resolve(flags.out),
      fallbackDir: flags["fallback-dir"] ? path.resolve(flags["fallback-dir"]) : undefined,
      title: flags.title || "Reference Benchmark vs. Subject UI",
      maxPanelWidth: 1200,
      forceNoNative,
    });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  if (cmd === "ab") {
    if (!flags["evidence-dir"] || !flags["unmask-out"]) {
      throw new Error("--evidence-dir and --unmask-out are required.");
    }
    const pairs = (flags.pair || []).map(parsePair);
    const result = stageBlindAB({
      evidenceDir: flags["evidence-dir"],
      unmaskOut: flags["unmask-out"],
      pairs,
      stitch: Boolean(flags.stitch),
      seed: flags.seed,
      forceNoNative,
    });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  if (cmd === "motion") {
    if (!flags.in || !flags.out) throw new Error("--in and --out are required.");
    const result = composeMotionSheet({
      inputPath: flags.in,
      outPath: flags.out,
      cols: Number.parseInt(flags.cols || "6", 10),
      rows: Number.parseInt(flags.rows || "3", 10),
      start: Number.parseFloat(flags.start || "0"),
      duration: flags.duration !== undefined ? Number.parseFloat(flags.duration) : null,
      thumbWidth: Number.parseInt(flags["thumb-width"] || "360", 10),
      title: flags.title || "",
      forceNoNative,
    });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  throw new Error(`Unknown subcommand: ${cmd}`);
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exitCode = 1;
  }
}
