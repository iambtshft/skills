import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  composeMotionSheet,
  composePanels,
  detectRasterFormat,
  isPathInside,
  parseFlags,
  probeBackends,
  probeEnvironment,
  splitPairSpec,
  stageBlindAB,
} from "../../skills/eyeballing/scripts/compose-board.mjs";

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../skills/eyeballing/scripts/compose-board.mjs"
);

// Minimal valid 1x1 PNG (RGBA #3b82f6) for zero-dependency test fixtures.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
  "base64"
);

// Minimal 2-frame animated GIF89a (1x1) to verify `[0]` frame-0 decoding in ImageMagick.
const ANIMATED_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" +
    "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "eyeballing-test-"));
}

test("symlinked entrypoint executes CLI subcommands normally", () => {
  const tmp = makeTmpDir();
  try {
    const linkPath = path.join(tmp, "compose-board-link.mjs");
    try {
      fs.symlinkSync(SCRIPT, linkPath);
    } catch (err) {
      if (process.platform === "win32" && err.code === "EPERM") return;
      throw err;
    }
    const res = spawnSync(process.execPath, [linkPath, "probe", "--backend=fallback"], {
      encoding: "utf8",
    });
    assert.equal(res.status, 0, res.stderr);
    const payload = JSON.parse(res.stdout);
    assert.equal(payload.board.magick, null);
    assert.equal(payload.board.ffmpeg, null);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("isPathInside rejects ..private.json bypass and case-variant paths on case-insensitive OS", () => {
  const tmp = makeTmpDir();
  try {
    const evidenceDir = path.join(tmp, "Evidence");
    assert.equal(isPathInside(evidenceDir, path.join(evidenceDir, "..private.json")), true);
    assert.equal(isPathInside(evidenceDir, path.join(evidenceDir, "sub", "a.json")), true);
    assert.equal(isPathInside(evidenceDir, path.join(tmp, "private.json")), false);
    if (process.platform === "darwin" || process.platform === "win32") {
      assert.equal(isPathInside(evidenceDir, path.join(tmp, "evidence", "unmask.json")), true);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("stageBlindAB enforces isolation, mtime normalization, hard-link & dangling-symlink protection", () => {
  const tmp = makeTmpDir();
  try {
    const b1 = path.join(tmp, "before-1.png");
    const a1 = path.join(tmp, "after-1.png");
    const b2 = path.join(tmp, "before-2.png");
    const a2 = path.join(tmp, "after-2.png");
    fs.writeFileSync(b1, Buffer.concat([TINY_PNG, Buffer.from("B1")]));
    fs.writeFileSync(a1, Buffer.concat([TINY_PNG, Buffer.from("A1")]));
    fs.writeFileSync(b2, Buffer.concat([TINY_PNG, Buffer.from("B2")]));
    fs.writeFileSync(a2, Buffer.concat([TINY_PNG, Buffer.from("A2")]));
    fs.utimesSync(b1, 1_700_000_000, 1_700_000_000);
    fs.utimesSync(a1, 1_700_050_000, 1_700_050_000);

    const evidenceDir = path.join(tmp, "evidence");
    assert.throws(
      () =>
        stageBlindAB({
          evidenceDir,
          unmaskOut: path.join(evidenceDir, "..private.json"),
          pairs: [{ slug: "home", before: b1, after: a1 }],
          seed: "s",
          backend: "fallback",
        }),
      /Refusing to write unmask map inside evidence directory/
    );

    const hardLink = path.join(tmp, "hardlinked-unmask.json");
    fs.linkSync(b1, hardLink);
    assert.throws(
      () =>
        stageBlindAB({
          evidenceDir,
          unmaskOut: hardLink,
          pairs: [{ slug: "home", before: b1, after: a1 }],
          seed: "s",
          backend: "fallback",
          force: true,
        }),
      /Refusing to overwrite hard-linked input file/
    );

    const dangling = path.join(tmp, "dangling-unmask.json");
    try {
      fs.symlinkSync(path.join(tmp, "does-not-exist.txt"), dangling);
      assert.throws(
        () =>
          stageBlindAB({
            evidenceDir,
            unmaskOut: dangling,
            pairs: [{ slug: "home", before: b1, after: a1 }],
            seed: "s",
            backend: "fallback",
            force: true,
          }),
        /Refusing to write through symbolic link/
      );
    } catch (err) {
      if (!(process.platform === "win32" && err.code === "EPERM")) throw err;
    }

    const unmaskOut = path.join(tmp, "private-unmask.json");
    const res = stageBlindAB({
      evidenceDir,
      unmaskOut,
      pairs: [
        { slug: "home", before: b1, after: a1 },
        { slug: "settings", before: b2, after: a2 },
      ],
      stitch: false,
      seed: "deterministic-seed",
      backend: "fallback",
    });

    assert.equal(res.stitched, false);
    const statA = fs.statSync(path.join(evidenceDir, "variant-a-01-home.png"));
    const statB = fs.statSync(path.join(evidenceDir, "variant-b-01-home.png"));
    assert.equal(statA.mtimeMs, statB.mtimeMs);

    const unmask = JSON.parse(fs.readFileSync(unmaskOut, "utf8"));
    assert.equal(unmask.pairs.length, 2);
    for (const pair of unmask.pairs) {
      assert.ok(["before", "after"].includes(pair.variantA));
      assert.notEqual(pair.variantA, pair.variantB);
    }

    assert.throws(
      () =>
        stageBlindAB({
          evidenceDir,
          unmaskOut: path.join(tmp, "other-unmask.json"),
          pairs: [{ slug: "home", before: b1, after: a1 }],
          backend: "fallback",
        }),
      /non-empty evidence directory/
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("detectRasterFormat rejects disguised SVG or non-raster files", () => {
  const tmp = makeTmpDir();
  try {
    const fakeSvg = path.join(tmp, "evil.png");
    fs.writeFileSync(fakeSvg, '<svg xmlns="http://www.w3.org/2000/svg"></svg>', "utf8");
    assert.throws(() => detectRasterFormat(fakeSvg), /Unsupported or non-raster image format/);

    const realPng = path.join(tmp, "ok.png");
    fs.writeFileSync(realPng, TINY_PNG);
    assert.equal(detectRasterFormat(realPng).magickPrefix, "png");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("composePanels fallback rejects symlinked board-index.md and preserves unique indices", () => {
  const tmp = makeTmpDir();
  try {
    const p1 = path.join(tmp, "01.png");
    const p2 = path.join(tmp, "02.png");
    fs.writeFileSync(p1, TINY_PNG);
    fs.writeFileSync(p2, TINY_PNG);

    const outPath = path.join(tmp, "flow.png");
    const fallbackDir = path.join(tmp, "fallback");
    const res = composePanels({
      items: [
        { label: "Linear", path: p1, prefix: "ref" },
        { label: "Linear", path: p2, prefix: "ref" },
      ],
      cols: 2,
      outPath,
      fallbackDir,
      title: "Refs",
      backend: "fallback",
    });

    assert.equal(res.backend, "fallback-copy");
    assert.equal(res.files.length, 2);
    assert.notEqual(res.files[0], res.files[1]);

    const poisonedDir = path.join(tmp, "poisoned-fallback");
    fs.mkdirSync(poisonedDir);
    const victim = path.join(tmp, "victim.txt");
    fs.writeFileSync(victim, "KEEP", "utf8");
    try {
      fs.symlinkSync(victim, path.join(poisonedDir, "board-index.md"));
      assert.throws(
        () =>
          composePanels({
            items: [{ label: "Linear", path: p1 }],
            cols: 1,
            outPath,
            fallbackDir: poisonedDir,
            backend: "fallback",
            force: true,
          }),
        /Refusing to write through symbolic link/
      );
      assert.equal(fs.readFileSync(victim, "utf8"), "KEEP");
    } catch (err) {
      if (!(process.platform === "win32" && err.code === "EPERM")) throw err;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("parseFlags supports --flag=value and CLI rejects invalid bounds and empty labels", () => {
  const parsed = parseFlags(["--cols=3", "--stitch", "--title=My Board", "a=1.png"]);
  assert.equal(parsed.cols, "3");
  assert.equal(parsed.stitch, true);
  assert.equal(parsed.title, "My Board");
  assert.deepEqual(parsed._, ["a=1.png"]);

  const tmp = makeTmpDir();
  try {
    const p = path.join(tmp, "a.png");
    fs.writeFileSync(p, TINY_PNG);
    const badCols = spawnSync(
      process.execPath,
      [SCRIPT, "grid", "--cols=0", "--out", path.join(tmp, "g.png"), `A=${p}`],
      { encoding: "utf8" }
    );
    assert.notEqual(badCols.status, 0);
    assert.match(badCols.stderr, /--cols must be between 1 and 12/);

    const badLabel = spawnSync(
      process.execPath,
      [SCRIPT, "strip", "--out", path.join(tmp, "s.png"), `   =${p}`],
      { encoding: "utf8" }
    );
    assert.notEqual(badLabel.status, 0);
    assert.match(badLabel.stderr, /Label cannot be empty/);

    const badDur = spawnSync(
      process.execPath,
      [SCRIPT, "motion", "--in", p, "--out", path.join(tmp, "m.png"), "--duration=0"],
      { encoding: "utf8" }
    );
    assert.notEqual(badDur.status, 0);
    assert.match(badDur.stderr, /--duration must be > 0/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("strip, grid (--gap 0), animated GIF, and ref-vs-ui work across available backends", () => {
  const tmp = makeTmpDir();
  try {
    const backends = probeBackends();
    const tall = path.join(tmp, "users-[id]-tall.png");
    const wide = path.join(tmp, "users-[id]-wide.png");
    const animGif = path.join(tmp, "anim.gif");
    fs.writeFileSync(animGif, ANIMATED_GIF);

    if (backends.magick) {
      spawnSync(backends.magick, ["-size", "400x800", "xc:#223344", `png:${tall}`], { encoding: "utf8" });
      spawnSync(backends.magick, ["-size", "600x400", "xc:#334455", `png:${wide}`], { encoding: "utf8" });
    } else {
      fs.writeFileSync(tall, TINY_PNG);
      fs.writeFileSync(wide, TINY_PNG);
    }

    const stripOut = path.join(tmp, "strip.png");
    const stripRes = spawnSync(
      process.execPath,
      [
        SCRIPT,
        "strip",
        "--gap=0",
        "--title",
        "Flow Strip",
        "--out",
        stripOut,
        "--fallback-dir",
        path.join(tmp, "strip-fb"),
        `1. Tall=${tall}`,
        `2. Wide=${wide}`,
        `3. Gif=${animGif}`,
      ],
      { encoding: "utf8" }
    );
    assert.equal(stripRes.status, 0, stripRes.stderr);

    if (backends.ffmpeg) {
      const ffOut = path.join(tmp, "strip-ff.png");
      const ffRes = spawnSync(
        process.execPath,
        [SCRIPT, "strip", "--backend=ffmpeg", "--out", ffOut, `1. Tall=${tall}`, `2. Wide=${wide}`],
        { encoding: "utf8" }
      );
      assert.equal(ffRes.status, 0, ffRes.stderr);
      assert.ok(fs.existsSync(ffOut));
      assert.ok(fs.existsSync(`${ffOut}.labels.md`));
    }

    const refOut = path.join(tmp, "compare.png");
    const refRes = spawnSync(
      process.execPath,
      [
        SCRIPT,
        "ref-vs-ui",
        "--ref",
        `Linear=${tall}`,
        "--ui",
        `Ours=${wide}`,
        "--out",
        refOut,
        "--fallback-dir",
        path.join(tmp, "ref-fb"),
      ],
      { encoding: "utf8" }
    );
    assert.equal(refRes.status, 0, refRes.stderr);
    const payload = JSON.parse(refRes.stdout);
    if (backends.magick && backends.font) {
      assert.ok(fs.existsSync(refOut));
      assert.equal(payload.out, refOut);
    } else {
      assert.equal(payload.backend, "fallback-copy");
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("motion contact sheet validates container extension and start bounds", () => {
  const backends = probeBackends();
  if (!backends.ffmpeg || !backends.ffprobe) return;
  const tmp = makeTmpDir();
  try {
    const fakePlaylist = path.join(tmp, "playlist.m3u8");
    fs.writeFileSync(fakePlaylist, "#EXTM3U\n", "utf8");
    assert.throws(
      () => composeMotionSheet({ inputPath: fakePlaylist, outPath: path.join(tmp, "x.png") }),
      /Unsupported video container extension/
    );

    const clip = path.join(tmp, "clip.mp4");
    const mk = spawnSync(
      backends.ffmpeg,
      ["-y", "-f", "lavfi", "-i", "testsrc=duration=0.4:size=240x160:rate=30", "-pix_fmt", "yuv420p", clip],
      { encoding: "utf8" }
    );
    assert.equal(mk.status, 0, mk.stderr);

    const sheet = path.join(tmp, "sheet.png");
    const res = composeMotionSheet({ inputPath: clip, outPath: sheet, cols: 3, rows: 2 });
    assert.ok(fs.existsSync(res.out));
    assert.ok(fs.statSync(res.out).size > 0);

    assert.throws(
      () => composeMotionSheet({ inputPath: clip, outPath: path.join(tmp, "bad.png"), start: 10 }),
      /--start .* must be less than video duration/
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("probeEnvironment reports config presence and missing optional deps cleanly", () => {
  const tmp = makeTmpDir();
  try {
    const missingConfig = path.join(tmp, "eyeballing.md");
    const envMissing = probeEnvironment({ forceNone: true, configPath: missingConfig });
    assert.equal(envMissing.config.exists, false);
    assert.equal(envMissing.board.magick, null);
    assert.equal(envMissing.board.ffmpeg, null);
    assert.deepEqual(
      envMissing.missingOptional.map((m) => m.dep),
      ["imagemagick", "ffmpeg"]
    );
    assert.ok(envMissing.missingOptional.every((m) => m.install.windows));

    fs.writeFileSync(missingConfig, "# Eyeballing Config\nmode: native-subagent\n", "utf8");
    const envPresent = probeEnvironment({ forceNone: true, configPath: missingConfig });
    assert.equal(envPresent.config.exists, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("splitPairSpec handles POSIX, pipe-delimited, Windows drive-letter paths, and rejects malformed specs", () => {
  assert.deepEqual(splitPairSpec("home=/tmp/a.png|/tmp/b.png"), {
    slug: "home",
    beforeRaw: "/tmp/a.png",
    afterRaw: "/tmp/b.png",
  });
  assert.deepEqual(splitPairSpec("home=C:\\tmp\\a.png|D:\\tmp\\b.png"), {
    slug: "home",
    beforeRaw: "C:\\tmp\\a.png",
    afterRaw: "D:\\tmp\\b.png",
  });
  assert.deepEqual(splitPairSpec("home:C:\\tmp\\a.png:D:\\tmp\\b.png"), {
    slug: "home",
    beforeRaw: "C:\\tmp\\a.png",
    afterRaw: "D:\\tmp\\b.png",
  });
  assert.deepEqual(splitPairSpec("home:/tmp/a.png:/tmp/b.png"), {
    slug: "home",
    beforeRaw: "/tmp/a.png",
    afterRaw: "/tmp/b.png",
  });
  assert.throws(() => splitPairSpec("a|b=c.png"), /Expected '--pair/);
});
