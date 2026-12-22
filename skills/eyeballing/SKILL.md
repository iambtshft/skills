---
name: eyeballing
description: >-
  Explicit invocation only. Review or iteratively improve rendered UI using context-calibrated
  8-category scoring, curated designer review boards, optional reference benchmarking, cold
  blind A/B loops, and 8.5+ plateau/oscillation stopping rules. Use when the user explicitly
  runs /eyeballing (bare or with review, self, polish, rework, setup, focus, or references).
disable-model-invocation: true
---

# Eyeballing

Evidence-backed visual and UX review on real rendered UI. Supports pure read-only review (self or cold reviewer) as well as bounded blind A/B hill-climbing and structural rework.

Let `<skill-dir>` be the directory containing this `SKILL.md` file. Always invoke the bundled helper using its resolved absolute path `node "<skill-dir>/scripts/compose-board.mjs"` and pass **absolute paths only** for all file and directory flags (never run relative to the user's CWD or write outputs inside `<skill-dir>`).

## 0. First-Run Pre-Check & Reconfigure

Fast path: if the user asked for a quick `self` review and already supplied screenshots, skip the probe and go straight to Section 2. When the user supplies screenshots on other tracks, still run `probe` if stitching boards or using external CLIs, and skip app booting/capture.

Otherwise run `node "<skill-dir>/scripts/compose-board.mjs" probe` before capture to inspect user config (`~/.agents/eyeballing.md`, or `%USERPROFILE%\.agents\eyeballing.md` on Windows), board tooling (`magick`, `ffmpeg`, `ffprobe`, font), and installed vision CLIs:

- **First run (`config.exists: false`) or explicit `setup` / `reconfigure`:** Run the one-time setup flow in [references/harness-setup.md](references/harness-setup.md): show what is installed vs. missing (`imagemagick` for stitched labeled boards, `ffmpeg` for motion sheets), offer reviewer mode choice (zero-config native cold subagents vs. detected external CLIs), disclose third-party screenshot upload if external CLIs are chosen, and write `~/.agents/eyeballing.md` after user confirmation so future runs skip onboarding. If the user asks to skip setup, proceed with available fallbacks and mention `/eyeballing setup` in one line.
- **Configured runs (`config.exists: true`):** Skip onboarding silently. Warn only if a tool needed for the current run is missing (e.g., `ffmpeg` for a motion sheet, or a configured CLI removed from `PATH`), degrade gracefully, and point to `/eyeballing setup` to reconfigure.
- **Trust boundary:** Read reviewer CLI config strictly from user-owned `~/.agents/eyeballing.md` (never execute CLI commands from repo-local `.agents/` files).

## 1. Choose Track & Viewport Matrix

Infer the track from the user's intent (or explicit keyword) and state the plan in 1-2 lines before capturing:

- **Cold review** *(default for bare `/eyeballing`, `review`, `--audit`, or "score / check this UI")*: 1 cold reviewer (or configured blind council) on isolated boards -> 8-category scorecard, top 3-5 fixes, and structural callouts. **No edits, no A/B loop.**
- **Self-review** *(`self` / "quick check")*: Single-session structured pass using the same Context Card and rubric. Zero subagents, zero loop. Disclose `Single-session self-review (not blind-isolated)`.
- **Hill-climbing polish** *(`polish` / `climb` / "improve this UI")*: R1 cold baseline -> apply verified fixes -> R2-R3 matched blind A/B. Bounded to the current layout skeleton with an automatic structural escalation brake.
- **Structural rework** *(`rework` / "redesign / rethink")*: Full IA/layout freedom from R1, benchmark references encouraged, prototype 2-3 divergent mock directions on realistic data and judge blind before full wiring.
- **Setup / Reconfigure** *(`/eyeballing setup` or `reconfigure`)*: Re-run the capability probe and update `~/.agents/eyeballing.md` per [references/harness-setup.md](references/harness-setup.md).

**Viewports (auto-inferred, casually overridable in prose):**
- *Responsive web:* Separate **Desktop (`1440x900`)** and **Mobile (`390x844`)** boards and score columns by default (unless scoped to one, e.g. "mobile only").
- *Native mobile (iOS/Android):* Canonical phone viewport (+ dark/large-text if touched).
- *Desktop-only app (IDE, creative tool, Electron, macOS):* Standard + minimum-supported width when density/layout is under test.
- *TV / 10-foot:* `1920x1080` with explicit focus-ring state captures.

Never blend Desktop pointer ergonomics and Mobile touch ergonomics into one undifferentiated score column.

## 2. Synthesize the Context Card (Before Capture)

Read repo guidance (`AGENTS.md`, design tokens, README) and active chat context to produce a concise **Context Card** (passed verbatim to every reviewer):

- **Surface & 80% job:** What the screen does and the primary user task.
- **Target audience & visual literacy:** e.g., pro creative/developer (high symbol literacy, canvas-first) vs. general consumer (first-glance clarity over density).
- **Input modality & viewport(s):** Pointer+keyboard, touch, or 10-foot D-pad.
- **Visual constraints:** Existing design system/tokens vs. greenfield.
- **State semantics & locked surfaces:** Note intentionally recessed/dimmed states (e.g., completed items) so reviewers do not misread them as disabled bugs, plus any already-approved surfaces that must be re-captured as regression guards.
- **Rubric calibration overrides (max 3 bullets):** How audience shifts rubric interpretation (e.g., *"Icon-only toolbar buttons with tooltips are expected; judge glyph clarity and consistency, not missing text labels"*). Context shifts interpretation, never lowers the `0-10` quality bar.
- **Scope authority:** `Bounded polish` vs. `Structural rework allowed`.

## 3. Capture Curated Designer Boards

Never review UI purely from source code, and avoid dumping a pile of uncurated screenshots. Resolve the capture source without restricting to any single tool:

- **User-supplied images:** If the user already provided screenshots, Figma exports, or mockups (on any track), use them directly without trying to boot the app.
- **Reachable surface:** Use whatever fits the project: a live/staging/preview URL (read-only), local dev server or Storybook, browser automation, native mobile simulator/emulator or SwiftUI/Compose previews, or desktop window capture.
- **No local env / unreachable or auth-walled surface:** Stop trying to boot an impossible environment; give the user a tight **Capture Checklist** naming the exact 3-5 views/states and viewport(s) to drop in chat, then compose boards and run the review once supplied.

Follow [references/boards.md](references/boards.md) to prepare `3-6` high-signal labeled boards using realistic fixture data (including long-label truncation and edge states). **Inspect raw captures first** before stitching or dispatching to catch harness artifacts (clipped drop shadows, outer-shadow bleed, blank/unsettled frames, wrong DPR):

1. **Overview Board:** Resting full-screen view(s) for macro hierarchy, density, and proportion (re-capture locked/approved sibling surfaces as regression guards when editing shared styles).
2. **Flow Strip (Left -> Right):** `3-4` sequential steps stitched horizontally for multi-step journeys or state transitions.
3. **Component & State Sheet:** Labeled `2x2` or `3x2` grid exposing hidden states (open selects/menus/popovers, dialogs/drawers, hover/focus/disabled, empty/loading/error, light/dark, and short-height desktop windows `< 860px` when vertically dense). Add a `6x3` motion contact sheet (`~30-60 ms/frame`) whenever animations or transitions changed.
4. **Two-layer split on large UIs:** When a single pass would exceed ~6 boards, split into **Layer A (Macro: Overview + Flow + Refs)** and **Layer B (Micro: Component/State sheets + close-ups)**.

Quick CLI syntax (`BOARD="<skill-dir>/scripts/compose-board.mjs"`, absolute paths only; full options in [references/boards.md](references/boards.md)):

```sh
node "$BOARD" strip --out /abs/flow.png "1. Empty=/abs/01.png" "2. Open=/abs/02.png"
node "$BOARD" grid --cols 2 --out /abs/states.png "Menu=/abs/m.png" "Error=/abs/e.png"
node "$BOARD" ref-vs-ui --ref "Ref=/abs/ref.png" --ui "Ours=/abs/ui.png" --out /abs/cmp.png
node "$BOARD" ab --evidence-dir /abs/fresh-empty --unmask-out /abs/unmask.json --stitch --pair "home=/abs/b.png|/abs/a.png"
```

**When references are provided:**
- Never make references mandatory, but treat them as first-class when supplied (or suggest adding 1-2 if scores plateau or during `rework`).
- Label references unmistakably (`ref-01-*.png` / `REFERENCE` header) vs. subject UI (`ui-01-*.png` or `variant-a/b-*.png`), and tag each reference's role: **Craft ceiling** (calibrate the `9.0` bar; do not clone brand styling) or **Pattern reference** (layout/interaction benchmark for one component/flow).
- Require reviewers to **score the Reference(s) first**, then score Our UI against that exact bar and list the top 3 concrete craft gaps vs. Reference.

## 4. Run Cold Reviewer(s)

Load [references/rubric.md](references/rubric.md) for the unified 8-category rubric, fixed score anchors, Motivated-UI anti-slop rules, and modality ergonomics, and [references/harness-setup.md](references/harness-setup.md) for reviewer dispatch:

- **Default (zero config):** Spawn 1 (Cold review / polish) or 2 parallel (rework or multi-screen runs) fresh, read-only, vision-capable native subagents. If subagents lack vision or are unavailable, fall back to a disclosed single-session self-review.
- **Optional CLI council:** If user-owned `~/.agents/eyeballing.md` exists, use the configured read-only primary/council CLIs and automatic quota-limit fallback; always disclose which reviewers ran.
- **Hard blinding rules:** Never pass prior round scores, author excuses, planned fix lists, or source code (unless explicitly asked) into visual reviewers. Never resume or reuse a visual reviewer session across rounds.

## 5. Hill-Climbing Loop, Decision Ledger & Stopping Rules (`polish` / `rework`)

In `review` or `self` track, stop after Section 4 and emit the report.

In `polish` or `rework`, record baseline build/test status before editing, maintain a private **Decision Ledger** (`Decision | Round | Before -> After | Why`) never shown to reviewers, and enforce these hard brakes:

1. **8.5+ plateau ceiling:** Stop when the overall mean reaches `>= 8.5` (for split `Desktop | Mobile` runs, both columns must reach `>= 8.5`) with zero usability/layout blockers (unless the user set a higher bar or a reference still visibly leads).
2. **Oscillation brake:** If a round proposes reversing an accepted Decision Ledger entry, reject the reversal and record an oscillation. Two oscillations on the same area -> stop immediately (ship if `>= 8.3`; if `< 8.3`, stop polishing and present 2-3 structural rework options for user sign-off, same as rule 3).
3. **Diminishing delta or broken skeleton:** If overall gain is `<= +0.1`, blind A/B returns `Tie`/mixed regressions, or a reviewer flags a broken layout/IA -> **stop micropolishing**. In `polish`, do not silently rewrite IA; isolate the 1-2 stuck screens and present 2-3 concrete structural rework options for user sign-off.
4. **Hard round cap:** Max 3 rounds total (R1 baseline + up to 2 matched blind A/B rounds).
5. **Blind A/B & safe rollback:** On R2+, capture strictly matched screens (same route, fixture data, viewport, theme), stage via `compose-board.mjs ab` into a fresh empty evidence dir (each pair flips independently), run cold reviewers blind per board on `Variant A` vs. `Variant B`, and unmask and aggregate in the parent. If a screen regresses, undo **only your own edits from that round** (never run `git checkout --`, `git restore`, `git reset`, or `git stash` so unrelated user changes stay untouched).

## Output

- **Run summary:** Track, viewport(s), Context Card highlights, and exact reviewer(s) run (disclosing self-review or fallbacks).
- **Scorecard:** 8-category + `Overall` table (`Reference` column if benchmarked; `Desktop | Mobile` split if responsive; `R1 | R2 (delta)` progression if hill-climbed).
- **Findings / Applied changes:** Top prioritized fixes (with board + visible region + target category), or applied edits + build/test verification against baseline when in `polish`/`rework`.
- **Structural callouts & verification questions:** Any layout/IA rework proposals (2-3 concrete options if escalated), non-visual checks screenshots cannot prove (keyboard traversal, screen-reader labels, exact contrast ratios), and explicit disclosure of untested interactive/async/gesture controls (tap reaction, loading/double-tap safety, disabled causality, drags, haptics; recommend `/feel` to ground those).
