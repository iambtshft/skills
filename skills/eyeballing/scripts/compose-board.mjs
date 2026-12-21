#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash, randomInt } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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
const SUBPROCESS_TIMEOUT_MS = 30_000;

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

const BOOLEAN_FLAGS = new Set(["stitch", "no-native-tools", "force"]);
const REPEATABLE_FLAGS = new Set(["pair", "ref", "ui"]);

function findOnPath(cmd) {
  if (IS_WINDOWS) {
    const where = spawnSync("where.exe", [cmd], { encoding: "utf8", timeout: 4000 });
    return !where.error && where.status === 0;
  }
  const pathEnv = process.env.PATH || "";
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, cmd);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return true;
    } catch {
      // Skip non-executable or missing entries while scanning PATH.
    }
  }
  return false;
}

// Homebrew ImageMagick on macOS often ships with an empty `type.xml`, failing unless `-font` is explicit.
function resolveFont(magickCmd) {
  for (const candidate of CANDIDATE_FONTS) {
    if (fs.existsSync(candidate)) return candidate;
  }
  const res = spawnSync(magickCmd, ["-list", "font"], { encoding: "utf8", timeout: 4000 });
  if (!res.error && res.status === 0) {
    const match = res.stdout.match(/^\s*Font:\s*(\S+)/m);
    if (match) return match[1];
  }
  return null;
}

export function probeBackends({ forceNone = false } = {}) {
  if (forceNone) {
    return { magick: null, ffmpeg: null, ffprobe: null, font: null, node: process.version };
  }
  // Never probe `convert` on Windows: `System32\convert.exe` is the FAT-to-NTFS disk utility.
  const magick = findOnPath("magick")
    ? "magick"
    : !IS_WINDOWS && findOnPath("convert")
      ? "convert"
      : null;
  const ffmpeg = findOnPath("ffmpeg") ? "ffmpeg" : null;
  const ffprobe = findOnPath("ffprobe") ? "ffprobe" : null;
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
        claude: findOnPath("claude"),
        codex: findOnPath("codex"),
        agy: findOnPath("agy"),
        gemini: findOnPath("gemini"),
      };

  const missingOptional = [];
  if (!board.magick || !board.font) {
    missingOptional.push({
      dep: "imagemagick",
      impact: "Labeled board stitching (strip, grid, ref-vs-ui, ab --stitch) falls back to individual labeled files",
      install: {
        macos: "brew install imagemagick",
        linux: "sudo apt install imagemagick fonts-dejavu-core",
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
  const res = spawnSync(cmd, args, { encoding: "utf8", timeout: SUBPROCESS_TIMEOUT_MS });
  if (res.error) {
    throw new Error(`${cmd} failed to start: ${res.error.message}`);
  }
  if (res.status !== 0) {
    const detail = (res.stderr || res.stdout || "").trim();
    throw new Error(`${cmd} exited ${res.status}: ${detail}`);
  }
  return res.stdout;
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

function parseIntInRange(raw, name, min, max) {
  if (!/^-?\d+$/.test(String(raw).trim())) {
    throw new Error(`--${name} must be an integer between ${min} and ${max} (got ${raw})`);
  }
  const value = Number.parseInt(String(raw).trim(), 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`--${name} must be between ${min} and ${max} (got ${raw})`);
  }
  return value;
}

function parseFloatInRange(raw, name, { min = null, exclusiveMin = null, max = null } = {}) {
  const value = Number(String(raw).trim());
  if (!Number.isFinite(value)) {
    throw new Error(`--${name} must be a finite number (got ${raw})`);
  }
  if (min !== null && value < min) {
    throw new Error(`--${name} must be >= ${min} (got ${raw})`);
  }
  if (exclusiveMin !== null && value <= exclusiveMin) {
    throw new Error(`--${name} must be > ${exclusiveMin} (got ${raw})`);
  }
  if (max !== null && value > max) {
    throw new Error(`--${name} must be <= ${max} (got ${raw})`);
  }
  return value;
}

export function canonicalizePath(targetPath) {
  const resolved = path.resolve(targetPath);
  const trailing = [];
  let cursor = resolved;
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    trailing.unshift(path.basename(cursor));
    cursor = parent;
  }
  const realBase = fs.existsSync(cursor) ? fs.realpathSync(cursor) : cursor;
  return trailing.length ? path.join(realBase, ...trailing) : realBase;
}

export function isPathInside(parentDir, candidatePath) {
  const realParent = canonicalizePath(parentDir);
  const realCandidate = canonicalizePath(candidatePath);
  const rel = path.relative(realParent, realCandidate);
  if (rel === "") return true;
  if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return false;
  return true;
}

export function detectRasterFormat(filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    throw new Error(`Input file not found: ${filePath}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Input must be a regular file: ${filePath}`);
  }
  const buf = Buffer.alloc(12);
  const fd = fs.openSync(filePath, "r");
  let bytesRead = 0;
  try {
    bytesRead = fs.readSync(fd, buf, 0, 12, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (bytesRead >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: ".png", magickPrefix: "png" };
  }
  if (bytesRead >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: ".jpg", magickPrefix: "jpeg" };
  }
  if (
    bytesRead >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: ".webp", magickPrefix: "webp" };
  }
  if (
    bytesRead >= 6 &&
    (buf.subarray(0, 6).toString("ascii") === "GIF87a" || buf.subarray(0, 6).toString("ascii") === "GIF89a")
  ) {
    return { ext: ".gif", magickPrefix: "gif" };
  }
  throw new Error(`Unsupported or non-raster image format (expected PNG, JPEG, WebP, or GIF): ${filePath}`);
}

function assertSafeOutputFile(outPath, inputPaths = [], { force = false } = {}) {
  const canonicalOut = canonicalizePath(outPath);
  for (const inp of inputPaths) {
    if (canonicalizePath(inp) === canonicalOut) {
      throw new Error(`Refusing to overwrite input file: ${outPath}`);
    }
  }
  if (fs.existsSync(outPath)) {
    const lstat = fs.lstatSync(outPath);
    if (lstat.isDirectory()) {
      throw new Error(`Output path is a directory: ${outPath}`);
    }
    if (lstat.isSymbolicLink()) {
      throw new Error(`Refusing to write through symbolic link: ${outPath}`);
    }
    if (!force) {
      throw new Error(`Refusing to overwrite existing file (pass --force to replace): ${outPath}`);
    }
  }
}

function moveTempToOutput(tmpOut, finalOut, { force = false } = {}) {
  fs.mkdirSync(path.dirname(finalOut), { recursive: true });
  const mode = force ? 0 : fs.constants.COPYFILE_EXCL;
  fs.copyFileSync(tmpOut, finalOut, mode);
}

function parseLabeledInput(raw) {
  const idx = raw.indexOf("=");
  if (idx <= 0 || idx === raw.length - 1) {
    throw new Error(`Expected '<label>=<path>', got: ${raw}`);
  }
  const label = raw.slice(0, idx).trim();
  const filePath = path.resolve(raw.slice(idx + 1).trim());
  const format = detectRasterFormat(filePath);
  return { label, path: filePath, format };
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
  detectRasterFormat(before);
  detectRasterFormat(after);
  return { slug: slugify(slug), before, after };
}

function writeFallbackPanels({ items, fallbackDir, title, force = false }) {
  const resolvedDir = path.resolve(fallbackDir);
  if (fs.existsSync(resolvedDir)) {
    const existing = fs.readdirSync(resolvedDir);
    if (existing.length > 0 && !force) {
      throw new Error(
        `Refusing to write into non-empty fallback directory (pass --force to replace): ${resolvedDir}`
      );
    }
  }
  fs.mkdirSync(resolvedDir, { recursive: true });
  const files = [];
  const indexLines = [title ? `# ${title}` : "# Review Board Panels", ""];
  items.forEach((item, idx) => {
    const fmt = item.format || detectRasterFormat(item.path);
    const num = String(idx + 1).padStart(2, "0");
    const prefix = item.prefix ? `${item.prefix}-${num}` : num;
    const destName = `${prefix}-${slugify(item.label)}${fmt.ext}`;
    const destPath = path.join(resolvedDir, destName);
    assertSafeOutputFile(destPath, items.map((i) => i.path), { force });
    fs.copyFileSync(item.path, destPath, force ? 0 : fs.constants.COPYFILE_EXCL);
    files.push(destPath);
    const roleNote = item.role ? ` (${item.role})` : "";
    indexLines.push(`- \`${destName}\` - ${item.label}${roleNote}`);
  });
  const indexPath = path.join(resolvedDir, "board-index.md");
  fs.writeFileSync(indexPath, indexLines.join("\n") + "\n", { encoding: "utf8", flag: force ? "w" : "wx" });
  return { backend: "fallback-copy", files, index: indexPath };
}

function composeWithMagick({
  magickCmd,
  font,
  items,
  cols,
  outPath,
  title,
  gap = 24,
  maxPanelWidth = 1100,
  maxPanelHeight = 1400,
  force = false,
}) {
  assertSafeOutputFile(outPath, items.map((i) => i.path), { force });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eyeballing-magick-"));
  try {
    const limits = ["-limit", "memory", "512MiB", "-limit", "map", "512MiB", "-limit", "time", "30"];
    const panelPaths = items.map((item, idx) => {
      const fmt = item.format || detectRasterFormat(item.path);
      const safeInput = path.join(tmpDir, `in-${idx}${fmt.ext}`);
      fs.copyFileSync(item.path, safeInput);
      const panelOut = path.join(tmpDir, `panel-${idx}.png`);
      const headerBg = item.headerBg || DEFAULT_HEADER_BG;
      const headerFg = item.headerFg || DEFAULT_HEADER_FG;
      runOrThrow(magickCmd, [
        ...limits,
        `${fmt.magickPrefix}:${safeInput}`,
        "-auto-orient",
        "-resize",
        `${maxPanelWidth}x${maxPanelHeight}>`,
        "-background",
        headerBg,
        "-gravity",
        "North",
        "-splice",
        "0x44",
        "-font",
        font,
        "-fill",
        headerFg,
        "-pointsize",
        "18",
        "-gravity",
        "NorthWest",
        "-annotate",
        "+14+11",
        escapeMagickText(item.label),
        "-bordercolor",
        BORDER_COLOR,
        "-border",
        "2",
        `png:${panelOut}`,
      ]);
      return panelOut;
    });

    const rowPaths = [];
    for (let start = 0; start < panelPaths.length; start += cols) {
      const slice = panelPaths.slice(start, start + cols);
      const rowOut = path.join(tmpDir, `row-${rowPaths.length}.png`);
      if (slice.length === 1) {
        fs.copyFileSync(slice[0], rowOut);
      } else {
        const args = [...limits, "-background", CANVAS_BG, "-gravity", "North"];
        slice.forEach((p, idx) => {
          if (idx > 0) args.push("-size", `${gap}x1`, `xc:${CANVAS_BG}`);
          args.push(`png:${p}`);
        });
        args.push("+append", `png:${rowOut}`);
        runOrThrow(magickCmd, args);
      }
      rowPaths.push(rowOut);
    }

    const tmpOut = path.join(tmpDir, "final.png");
    const finalArgs = [...limits, "-background", CANVAS_BG, "-gravity", "West"];
    rowPaths.forEach((rowPath, idx) => {
      if (idx > 0) finalArgs.push("-size", `1x${gap}`, `xc:${CANVAS_BG}`);
      finalArgs.push(`png:${rowPath}`);
    });
    finalArgs.push("-append", "-bordercolor", CANVAS_BG, "-border", String(gap));

    if (title) {
      finalArgs.push(
        "-background",
        CANVAS_BG,
        "-gravity",
        "North",
        "-splice",
        "0x52",
        "-font",
        font,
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
    finalArgs.push(`png:${tmpOut}`);
    runOrThrow(magickCmd, finalArgs);
    moveTempToOutput(tmpOut, outPath, { force });
    return { backend: magickCmd, out: outPath, font };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function composeWithFfmpeg({
  items,
  cols,
  outPath,
  maxPanelWidth = 1100,
  maxPanelHeight = 900,
  gap = 24,
  force = false,
}) {
  assertSafeOutputFile(outPath, items.map((i) => i.path), { force });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eyeballing-ffmpeg-"));
  try {
    const cellW = Math.max(64, Math.floor(Math.min(maxPanelWidth, Math.floor(3200 / cols)) / 2) * 2);
    const cellH = Math.max(64, Math.floor(maxPanelHeight / 2) * 2);
    const args = ["-y", "-protocol_whitelist", "file"];
    const filters = [];

    items.forEach((item, idx) => {
      const fmt = item.format || detectRasterFormat(item.path);
      const safeInput = path.join(tmpDir, `in-${idx}${fmt.ext}`);
      fs.copyFileSync(item.path, safeInput);
      args.push("-f", "image2", "-pattern_type", "none", "-i", safeInput);
      // Fit within cellW x cellH without upscaling, then pad to identical box so hstack/xstack never fail or overlap.
      filters.push(
        `[${idx}:v]scale='min(iw,${cellW})':'min(ih,${cellH})':force_original_aspect_ratio=decrease,` +
          `pad=${cellW}:${cellH}:(ow-iw)/2:(oh-ih)/2:color=${CANVAS_BG},setsar=1[p${idx}]`
      );
    });

    if (items.length === 1) {
      filters.push("[p0]copy[out]");
    } else {
      const layout = [];
      for (let i = 0; i < items.length; i += 1) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        layout.push(`${c * (cellW + gap)}_${r * (cellH + gap)}`);
      }
      const inputs = items.map((_, i) => `[p${i}]`).join("");
      filters.push(
        `${inputs}xstack=inputs=${items.length}:layout=${layout.join("|")}:fill=${CANVAS_BG}[out]`
      );
    }

    const tmpOut = path.join(tmpDir, "final.png");
    args.push("-filter_complex", filters.join(";"), "-map", "[out]", "-frames:v", "1", tmpOut);
    runOrThrow("ffmpeg", args);
    moveTempToOutput(tmpOut, outPath, { force });
    return { backend: "ffmpeg", out: outPath };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function composePanels({
  items,
  cols,
  outPath,
  fallbackDir,
  title,
  gap = 24,
  maxPanelWidth = 1100,
  maxPanelHeight = 1400,
  backend = "auto",
  requireLabels = false,
  forceNoNative = false,
  force = false,
}) {
  const effectiveBackend = forceNoNative ? "fallback" : backend;
  if (!["auto", "magick", "ffmpeg", "fallback"].includes(effectiveBackend)) {
    throw new Error(`--backend must be auto, magick, ffmpeg, or fallback (got ${effectiveBackend})`);
  }
  const normalizedItems = items.map((item) => ({
    ...item,
    format: item.format || detectRasterFormat(item.path),
  }));
  const backends = probeBackends({ forceNone: effectiveBackend === "fallback" });

  if (effectiveBackend === "magick") {
    if (!backends.magick || !backends.font) {
      throw new Error("Requested --backend magick requires ImageMagick and a usable system font.");
    }
    return composeWithMagick({
      magickCmd: backends.magick,
      font: backends.font,
      items: normalizedItems,
      cols,
      outPath,
      title,
      gap,
      maxPanelWidth,
      maxPanelHeight,
      force,
    });
  }

  if (effectiveBackend === "ffmpeg") {
    if (requireLabels) {
      throw new Error("Labeled comparison boards require ImageMagick + font; use --backend auto or fallback.");
    }
    if (!backends.ffmpeg) {
      throw new Error("Requested --backend ffmpeg requires ffmpeg on PATH.");
    }
    const result = composeWithFfmpeg({
      items: normalizedItems,
      cols,
      outPath,
      maxPanelWidth,
      maxPanelHeight: Math.min(maxPanelHeight, 900),
      gap,
      force,
    });
    const legendPath = `${outPath}.labels.md`;
    assertSafeOutputFile(legendPath, normalizedItems.map((i) => i.path), { force });
    const lines = [title ? `# ${title}` : "# Panel Labels", ""];
    normalizedItems.forEach((item, idx) => lines.push(`${idx + 1}. ${item.label}`));
    fs.writeFileSync(legendPath, lines.join("\n") + "\n", { encoding: "utf8", flag: force ? "w" : "wx" });
    return {
      ...result,
      legend: legendPath,
      warning: "ffmpeg backend renders panels without in-image labels; pass legend alongside image",
    };
  }

  if (effectiveBackend === "auto" && backends.magick && backends.font) {
    return composeWithMagick({
      magickCmd: backends.magick,
      font: backends.font,
      items: normalizedItems,
      cols,
      outPath,
      title,
      gap,
      maxPanelWidth,
      maxPanelHeight,
      force,
    });
  }

  if (effectiveBackend === "auto" && !requireLabels && backends.ffmpeg) {
    const result = composeWithFfmpeg({
      items: normalizedItems,
      cols,
      outPath,
      maxPanelWidth,
      maxPanelHeight: Math.min(maxPanelHeight, 900),
      gap,
      force,
    });
    const legendPath = `${outPath}.labels.md`;
    assertSafeOutputFile(legendPath, normalizedItems.map((i) => i.path), { force });
    const lines = [title ? `# ${title}` : "# Panel Labels", ""];
    normalizedItems.forEach((item, idx) => lines.push(`${idx + 1}. ${item.label}`));
    fs.writeFileSync(legendPath, lines.join("\n") + "\n", { encoding: "utf8", flag: force ? "w" : "wx" });
    return {
      ...result,
      legend: legendPath,
      warning: "ffmpeg backend renders panels without in-image labels; pass legend alongside image",
    };
  }

  const destDir = fallbackDir || path.join(path.dirname(outPath), `${path.parse(outPath).name}-panels`);
  return writeFallbackPanels({ items: normalizedItems, fallbackDir: destDir, title, force });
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
  backend = "auto",
  forceNoNative = false,
  force = false,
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
  const allInputs = pairs.flatMap((p) => [p.before, p.after]);
  assertSafeOutputFile(resolvedUnmask, allInputs, { force });

  if (fs.existsSync(resolvedEvidence)) {
    const stat = fs.lstatSync(resolvedEvidence);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error(`Evidence directory must be a real directory: ${resolvedEvidence}`);
    }
    if (fs.readdirSync(resolvedEvidence).length > 0) {
      throw new Error(
        `Refusing to reuse non-empty evidence directory (prevents prior-round leakage): ${resolvedEvidence}`
      );
    }
  }

  const effectiveBackend = forceNoNative ? "fallback" : backend;
  const backends = probeBackends({ forceNone: effectiveBackend === "fallback" });
  const canStitch =
    stitch &&
    effectiveBackend !== "fallback" &&
    effectiveBackend !== "ffmpeg" &&
    Boolean(backends.magick && backends.font);

  fs.mkdirSync(resolvedEvidence, { recursive: true });
  fs.mkdirSync(path.dirname(resolvedUnmask), { recursive: true });

  const outputFiles = [];
  const unmaskPairs = [];

  pairs.forEach((pair, idx) => {
    const beforeFmt = detectRasterFormat(pair.before);
    const afterFmt = detectRasterFormat(pair.after);
    const num = String(idx + 1).padStart(2, "0");
    const pairSeed = seed !== undefined && seed !== null ? `${seed}:${pair.slug}:${idx}` : undefined;
    const swap = chooseFlip(pairSeed);
    const variantA = swap ? "after" : "before";
    const variantB = swap ? "before" : "after";
    const fileA = swap ? pair.after : pair.before;
    const fileB = swap ? pair.before : pair.after;
    const fmtA = swap ? afterFmt : beforeFmt;
    const fmtB = swap ? beforeFmt : afterFmt;

    if (canStitch) {
      const outFile = path.join(resolvedEvidence, `ab-${num}-${pair.slug}.png`);
      composePanels({
        items: [
          { label: "Variant A", path: fileA, format: fmtA, headerBg: AB_HEADER_BG, headerFg: AB_HEADER_FG },
          { label: "Variant B", path: fileB, format: fmtB, headerBg: AB_HEADER_BG, headerFg: AB_HEADER_FG },
        ],
        cols: 2,
        outPath: outFile,
        title: `Blind Comparison - ${pair.slug}`,
        maxPanelWidth: 1200,
        backend: "magick",
        requireLabels: true,
        force: false,
      });
      outputFiles.push(outFile);
      unmaskPairs.push({
        index: idx + 1,
        slug: pair.slug,
        variantA,
        variantB,
        files: [outFile],
        before: pair.before,
        after: pair.after,
      });
    } else {
      const destA = path.join(resolvedEvidence, `variant-a-${num}-${pair.slug}${fmtA.ext}`);
      const destB = path.join(resolvedEvidence, `variant-b-${num}-${pair.slug}${fmtB.ext}`);
      fs.copyFileSync(fileA, destA, fs.constants.COPYFILE_EXCL);
      fs.copyFileSync(fileB, destB, fs.constants.COPYFILE_EXCL);
      outputFiles.push(destA, destB);
      unmaskPairs.push({
        index: idx + 1,
        slug: pair.slug,
        variantA,
        variantB,
        files: [destA, destB],
        before: pair.before,
        after: pair.after,
      });
    }
  });

  const unmaskPayload = {
    createdAt: new Date().toISOString(),
    stitched: canStitch,
    pairs: unmaskPairs,
  };
  fs.writeFileSync(resolvedUnmask, JSON.stringify(unmaskPayload, null, 2) + "\n", {
    encoding: "utf8",
    flag: force ? "w" : "wx",
  });

  return {
    backend: canStitch ? backends.magick : "copy",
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
  force = false,
}) {
  const resolvedIn = path.resolve(inputPath);
  const resolvedOut = path.resolve(outPath);
  if (!fs.existsSync(resolvedIn) || !fs.statSync(resolvedIn).isFile()) {
    throw new Error(`Input video not found or not a regular file: ${resolvedIn}`);
  }
  assertSafeOutputFile(resolvedOut, [resolvedIn], { force });

  const backends = probeBackends({ forceNone: forceNoNative });
  if (!backends.ffmpeg) {
    throw new Error("ffmpeg is required for 'motion' contact sheet generation.");
  }

  let effectiveDuration = duration;
  if (effectiveDuration === null) {
    if (!backends.ffprobe) {
      throw new Error("ffprobe is required when --duration is omitted.");
    }
    const probed = runOrThrow("ffprobe", [
      "-v",
      "error",
      "-protocol_whitelist",
      "file",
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
    if (start >= total) {
      throw new Error(`--start (${start}s) must be less than video duration (${total}s).`);
    }
    effectiveDuration = total - start;
  }

  const totalFrames = cols * rows;
  const fps = totalFrames / effectiveDuration;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eyeballing-motion-"));
  try {
    const tmpOut = path.join(tmpDir, "motion.png");
    const args = ["-y", "-protocol_whitelist", "file"];
    if (start > 0) args.push("-ss", String(start));
    args.push(
      "-t",
      String(effectiveDuration),
      "-i",
      resolvedIn,
      "-vf",
      `fps=${fps.toFixed(4)},scale='min(iw,${thumbWidth})':-2:flags=lanczos,tile=${cols}x${rows}:padding=6:margin=16:color=${CANVAS_BG}`,
      "-frames:v",
      "1",
      tmpOut
    );
    runOrThrow("ffmpeg", args);

    if (!fs.existsSync(tmpOut) || fs.statSync(tmpOut).size === 0) {
      throw new Error("ffmpeg produced no motion contact sheet output.");
    }

    if (title && backends.magick && backends.font) {
      const titledOut = path.join(tmpDir, "motion-titled.png");
      runOrThrow(backends.magick, [
        "-limit",
        "memory",
        "512MiB",
        "-limit",
        "time",
        "30",
        `png:${tmpOut}`,
        "-background",
        CANVAS_BG,
        "-gravity",
        "North",
        "-splice",
        "0x48",
        "-font",
        backends.font,
        "-fill",
        DEFAULT_HEADER_FG,
        "-pointsize",
        "22",
        "-gravity",
        "NorthWest",
        "-annotate",
        "+16+12",
        escapeMagickText(title),
        `png:${titledOut}`,
      ]);
      moveTempToOutput(titledOut, resolvedOut, { force });
    } else {
      moveTempToOutput(tmpOut, resolvedOut, { force });
    }

    return {
      backend: "ffmpeg",
      out: resolvedOut,
      frames: totalFrames,
      start,
      duration: effectiveDuration,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function parseFlags(argv) {
  const flags = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === "--") {
      flags._.push(...argv.slice(i + 1));
      break;
    }
    if (!tok.startsWith("--")) {
      flags._.push(tok);
      continue;
    }
    const eq = tok.indexOf("=");
    const key = eq !== -1 ? tok.slice(2, eq) : tok.slice(2);
    if (BOOLEAN_FLAGS.has(key)) {
      if (eq !== -1) {
        const boolRaw = tok.slice(eq + 1).toLowerCase();
        if (boolRaw !== "true" && boolRaw !== "false") {
          throw new Error(`Invalid boolean value for --${key}: ${boolRaw}`);
        }
        flags[key] = boolRaw === "true";
      } else {
        flags[key] = true;
      }
      continue;
    }
    const val = eq !== -1 ? tok.slice(eq + 1) : argv[++i];
    if (val === undefined) throw new Error(`Missing value for --${key}`);
    if (REPEATABLE_FLAGS.has(key)) {
      flags[key] = flags[key] || [];
      flags[key].push(val);
    } else {
      flags[key] = val;
    }
  }
  return flags;
}

function usage() {
  return [
    "Usage: node compose-board.mjs <subcommand> [options]",
    "Subcommands:",
    "  probe                                                Report backends, vision CLIs, and user config",
    "  strip --out <png> [--title <t>] <label=path>...      Horizontal left-to-right flow strip",
    "  grid --out <png> [--cols 2] [--title <t>] <l=p>...   Labeled component/state contact grid",
    "  ref-vs-ui --out <png> --ref <l=p> --ui <l=p>         Benchmark reference vs. subject UI board",
    "  ab --evidence-dir <d> --unmask-out <json> --pair ... Shuffled blind A/B staging (+ optional --stitch)",
    "  motion --in <vid> --out <png> [--cols 6] [--rows 3]  Motion transition contact sheet via ffmpeg",
    "Common flags:",
    "  --backend auto|magick|ffmpeg|fallback  --force  --fallback-dir <dir>",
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
  const backend = flags.backend || "auto";
  const force = Boolean(flags.force);

  if (cmd === "probe") {
    const opts = { forceNone: forceNoNative || backend === "fallback" };
    if (flags.config) opts.configPath = flags.config;
    console.log(JSON.stringify(probeEnvironment(opts), null, 2));
    return 0;
  }

  if (cmd === "strip" || cmd === "grid") {
    if (!flags.out) throw new Error("--out is required");
    if (!flags._.length) throw new Error("At least one <label>=<path> argument is required");
    const items = flags._.map(parseLabeledInput);
    const cols =
      cmd === "strip"
        ? items.length
        : parseIntInRange(flags.cols ?? "2", "cols", 1, 12);
    const gap = parseIntInRange(flags.gap ?? "24", "gap", 0, 200);
    const maxPanelWidth = cmd === "strip" ? Math.min(950, Math.floor(3200 / Math.max(1, cols))) : 1100;
    const result = composePanels({
      items,
      cols,
      outPath: path.resolve(flags.out),
      fallbackDir: flags["fallback-dir"] ? path.resolve(flags["fallback-dir"]) : undefined,
      title: flags.title || "",
      gap,
      maxPanelWidth,
      backend,
      requireLabels: false,
      forceNoNative,
      force,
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
        format: parsed.format,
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
        format: parsed.format,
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
      backend,
      requireLabels: true,
      forceNoNative,
      force,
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
      backend,
      forceNoNative,
      force,
    });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  if (cmd === "motion") {
    if (!flags.in || !flags.out) throw new Error("--in and --out are required.");
    const cols = parseIntInRange(flags.cols ?? "6", "cols", 1, 12);
    const rows = parseIntInRange(flags.rows ?? "3", "rows", 1, 12);
    const start = parseFloatInRange(flags.start ?? "0", "start", { min: 0 });
    const duration =
      flags.duration !== undefined
        ? parseFloatInRange(flags.duration, "duration", { exclusiveMin: 0, max: 600 })
        : null;
    const thumbWidth = parseIntInRange(flags["thumb-width"] ?? "360", "thumb-width", 64, 1920);
    const result = composeMotionSheet({
      inputPath: flags.in,
      outPath: flags.out,
      cols,
      rows,
      start,
      duration,
      thumbWidth,
      title: flags.title || "",
      forceNoNative: forceNoNative || backend === "fallback",
      force,
    });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  throw new Error(`Unknown subcommand: ${cmd}`);
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exitCode = 1;
  }
}
