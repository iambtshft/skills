import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  composePanels,
  probeBackends,
  probeEnvironment,
  splitPairSpec,
  stageBlindAB,
} from "./compose-board.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "compose-board.mjs");

// Minimal valid 1x1 PNG (RGBA #3b82f6) for zero-dependency test fixtures.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
  "base64"
);

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "eyeballing-test-"));
}

test("stageBlindAB rejects unmask path inside evidence dir", () => {
  const tmp = makeTmpDir();
  try {
    const before = path.join(tmp, "before.png");
    const after = path.join(tmp, "after.png");
    fs.writeFileSync(before, TINY_PNG);
    fs.writeFileSync(after, TINY_PNG);
    const evidenceDir = path.join(tmp, "evidence");

    assert.throws(
      () =>
        stageBlindAB({
          evidenceDir,
          unmaskOut: path.join(evidenceDir, "unmask.json"),
          pairs: [{ slug: "home", before, after }],
          seed: "fixed",
          forceNoNative: true,
        }),
      /Refusing to write unmask map inside evidence directory/
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("stageBlindAB isolates neutral files and writes private unmask mapping", () => {
  const tmp = makeTmpDir();
  try {
    const before = path.join(tmp, "raw-before.png");
    const after = path.join(tmp, "raw-after.png");
    fs.writeFileSync(before, Buffer.concat([TINY_PNG, Buffer.from("BEFORE")]));
    fs.writeFileSync(after, Buffer.concat([TINY_PNG, Buffer.from("AFTER")]));

    const evidenceDir = path.join(tmp, "evidence");
    const unmaskOut = path.join(tmp, "private-unmask.json");

    const res = stageBlindAB({
      evidenceDir,
      unmaskOut,
      pairs: [{ slug: "home", before, after }],
      stitch: false,
      seed: "deterministic-seed",
      forceNoNative: true,
    });

    assert.equal(res.stitched, false);
    assert.deepEqual(
      fs.readdirSync(evidenceDir).sort(),
      ["variant-a-01-home.png", "variant-b-01-home.png"]
    );
    const unmask = JSON.parse(fs.readFileSync(unmaskOut, "utf8"));
    assert.ok(["before", "after"].includes(unmask.variantA));
    assert.notEqual(unmask.variantA, unmask.variantB);

    const expectedA = unmask.variantA === "before" ? before : after;
    assert.deepEqual(
      fs.readFileSync(path.join(evidenceDir, "variant-a-01-home.png")),
      fs.readFileSync(expectedA)
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("composePanels degrades cleanly to fallback copy + board-index.md when no native tools exist", () => {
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
        { label: "1. Empty", path: p1 },
        { label: "2. Open Select", path: p2 },
      ],
      cols: 2,
      outPath,
      fallbackDir,
      title: "Create Flow",
      forceNoNative: true,
    });

    assert.equal(res.backend, "fallback-copy");
    assert.equal(res.files.length, 2);
    const index = fs.readFileSync(res.index, "utf8");
    assert.match(index, /Create Flow/);
    assert.match(index, /1\. Empty/);
    assert.match(index, /2\. Open Select/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("CLI ref-vs-ui and strip work end-to-end (with native tools when installed)", () => {
  const tmp = makeTmpDir();
  try {
    const refImg = path.join(tmp, "ref.png");
    const uiImg = path.join(tmp, "ui.png");
    fs.writeFileSync(refImg, TINY_PNG);
    fs.writeFileSync(uiImg, TINY_PNG);

    const out = path.join(tmp, "compare.png");
    const fallback = path.join(tmp, "compare-fallback");
    const res = spawnSync(
      process.execPath,
      [
        SCRIPT,
        "ref-vs-ui",
        "--title",
        "Craft Ceiling",
        "--ref",
        `Linear=${refImg}`,
        "--ui",
        `Ours=${uiImg}`,
        "--out",
        out,
        "--fallback-dir",
        fallback,
      ],
      { encoding: "utf8" }
    );

    assert.equal(res.status, 0, res.stderr);
    const payload = JSON.parse(res.stdout);
    const backends = probeBackends();
    if (backends.magick || backends.ffmpeg) {
      assert.ok(fs.existsSync(out));
      assert.equal(payload.out, out);
    } else {
      assert.equal(payload.backend, "fallback-copy");
      assert.ok(fs.existsSync(payload.index));
    }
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

    fs.writeFileSync(missingConfig, "# Eyeballing Config\nmode: native-subagent\n", "utf8");
    const envPresent = probeEnvironment({ forceNone: true, configPath: missingConfig });
    assert.equal(envPresent.config.exists, true);
    assert.ok(envMissing.missingOptional.every((m) => m.install.windows));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("splitPairSpec handles POSIX, pipe-delimited, and Windows drive-letter paths", () => {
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
});
