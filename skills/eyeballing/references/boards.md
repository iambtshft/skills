# Designer Review Boards & Capture Guide

Present screenshots the way a senior designer runs a design critique: **3-6 curated, labeled boards** that expose hierarchy, flow, and interactive states without flooding the reviewer's vision window.

## 1. Capture Hygiene

- **Realistic data + edge stress:** Use fixture/mock data with real-length names, multi-line strings, numbers, and timestamps (never `"Test 1"` or `Lorem ipsum`). Never capture live credentials or mutate production state.
- **Deterministic frames:** Lock viewport dimensions, scale factor (DPR), theme, and wait for fonts, images, and transitions to settle before grabbing resting shots.
- **Raw-capture sanity check:** Inspect raw PNGs before stitching or sending to reviewers to catch capture-harness artifacts (clipped drop shadows, outer-shadow bleed, unsettled fonts/layout, or wrong DPR).
- **Matched A/B pairs & locked-surface guards:** Between Round `N-1` and Round `N`, capture identical routes, fixture data, viewports, scale factor, and theme. Re-capture any already-approved sibling surface touched by shared tokens/styles so edits on Surface A never silently regress Surface B.
- **Fresh isolated evidence folder:** Allocate a private temporary directory outside the reviewed workspace (`mktemp -d "${TMPDIR:-/tmp}/eyeballing.XXXXXX"` on macOS/Linux, or a fresh subfolder under `%TEMP%` on Windows) so raw captures and unmask JSONs never sit in predictable shared paths or inside the repo. Create a fresh empty evidence subfolder per round and pass only that folder to reviewers.

## 2. The Four Core Boards

| Board | Purpose | Composition |
| :--- | :--- | :--- |
| **1. Overview** | Macro hierarchy, proportion, density, balance, palette | Full resting screen(s) at target viewport(s). |
| **2. Flow Strip** | Journey continuity, layout shift, wayfinding | `3-4` sequential steps stitched **left to right** with headers (e.g., `1. Empty -> 2. Open Select -> 3. Filled -> 4. Error`). |
| **3. Component & State Sheet** | Hidden interactive and edge states | Labeled `2x2` or `3x2` grid: open selects/dropdowns/popovers, dialogs/drawers, hover/focus/disabled states, long-string truncation, empty/loading/error, light/dark. |
| **4. Motion Contact Sheet** *(when animated)* | Mid-transition bugs invisible in resting shots | `6x3` frame grid (`~30-60 ms/frame`) catching mid-transition overlap, post-tap control drift under finger/cursor, backdrop flashes, and abrupt scale/opacity pops. |

## 3. Layering Large & Responsive UIs

- **Large multi-screen apps (`> 6` boards total):** Split into two focused reviewer passes instead of one overcrowded prompt:
  - **Layer A (Macro):** Overview screens + Flow Strip (+ Reference boards) -> Hierarchy, Spacing & density, Color & contrast, Consistency, Usability/IA.
  - **Layer B (Micro):** Component & State sheets + close-up control crops -> Typography, Iconography, Clarity, interactive state polish.
- **Responsive web (Desktop + Mobile):** Keep Desktop (`1440x900`) and Mobile (`390x844`) on **separate boards** and score them in **separate columns** (`Desktop | Mobile`). Never average away mobile touch/overflow defects inside a desktop score.

## 4. Using `compose-board.mjs`

Resolve `<skill-dir>` to the absolute directory containing `eyeballing/SKILL.md` and pass **absolute paths only** for every input and output flag (never run from inside `<skill-dir>` and never write outputs inside `<skill-dir>` or the user's repo). Zero npm dependencies, Node `>= 20`.

- Uses ImageMagick (`magick` + verified system font) for labeled stitched boards (`strip`, `grid`, `ref-vs-ui`, `ab --stitch`).
- `ref-vs-ui` and `ab --stitch` never emit unlabeled stitched images: if `magick` or a font is unavailable, they fall back automatically to labeled individual files (`fallback-copy` / separate `variant-a-*` and `variant-b-*`).
- Refuses to overwrite existing files unless `--force` is passed, rejects input==output collisions, rejects non-raster files (checks PNG/JPEG/WebP/GIF magic bytes), and rejects `--unmask-out` inside `--evidence-dir` or non-empty `--evidence-dir`.

```sh
BOARD="<skill-dir>/scripts/compose-board.mjs"

# Check installed image backends, vision CLIs, and user config
node "$BOARD" probe

# Horizontal left-to-right Flow Strip
node "$BOARD" strip \
  --title "Create Flow (Desktop 1440x900)" \
  --out /tmp/eb/r1-evidence/ui-02-flow.png \
  --fallback-dir /tmp/eb/r1-evidence/flow-panels \
  "1. Empty=/tmp/eb/raw/01-empty.png" \
  "2. Open Select=/tmp/eb/raw/02-select.png" \
  "3. Populated=/tmp/eb/raw/03-filled.png" \
  "4. Validation Error=/tmp/eb/raw/04-error.png"

# Component & Interactive State Sheet (2x2 or 3x2 grid)
node "$BOARD" grid \
  --cols 2 --title "Interactive States" \
  --out /tmp/eb/r1-evidence/ui-03-states.png \
  --fallback-dir /tmp/eb/r1-evidence/state-panels \
  "Open Menu=/tmp/eb/raw/menu.png" \
  "Confirm Dialog=/tmp/eb/raw/dialog.png" \
  "Long Truncation=/tmp/eb/raw/overflow.png" \
  "Error Banner=/tmp/eb/raw/error.png"

# Reference vs. Subject board (distinct REFERENCE vs. SUBJECT UI headers)
node "$BOARD" ref-vs-ui \
  --title "Craft Ceiling Benchmark" \
  --ref "Linear Inspector=/tmp/eb/refs/linear.png" \
  --ui "Our Inspector=/tmp/eb/raw/inspector.png" \
  --out /tmp/eb/r1-evidence/ref-compare-01.png \
  --fallback-dir /tmp/eb/r1-evidence/ref-compare

# Shuffled Blind A/B staging (per-pair coin flip; fresh empty evidence dir; unmask JSON strictly outside)
node "$BOARD" ab \
  --evidence-dir /tmp/eb/r2-ab-evidence \
  --unmask-out /tmp/eb/r2-private-unmask.json \
  --stitch \
  --pair "home=/tmp/eb/raw-r1/home.png|/tmp/eb/raw-r2/home.png" \
  --pair "states=/tmp/eb/raw-r1/states.png|/tmp/eb/raw-r2/states.png"

# Motion 6x3 contact sheet from a recorded clip
node "$BOARD" motion \
  --in /tmp/eb/raw/drawer-open.mp4 \
  --out /tmp/eb/r1-evidence/ui-04-motion.png \
  --cols 6 --rows 3 --start 0 --duration 0.6 \
  --title "Drawer Open Transition (0.0s-0.6s)"
```
