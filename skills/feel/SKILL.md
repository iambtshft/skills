---
name: feel
description: >-
  Explicit invocation only. Grounded interaction, feedback, and tactile-feel audit for live UIs:
  control-to-feedback matrix, <100ms click/tap reaction, throttled loading and double-tap guards,
  disabled-state causality, appearing/disappearing transitions, drags/gestures, platform haptics,
  and unexpected user stops. Use when the user explicitly runs /feel (optional --fix or --code-only).
disable-model-invocation: true
---

# Feel

Evidence-first interaction and feedback review for how an interface *reacts*, complementing `/eyeballing` (which evaluates how pixels *look*). Grounds every finding in live stress probes, handler/state code (`file:line`), or an explicit real-device hand-check list.

Accepts optional arguments:
- `/feel <screen | flow | paths>` *(default)*: **read-only audit** (Control-to-Feedback Matrix, live stress probes, prioritized defects, and Human-Hand Checklist; edits nothing).
- `/feel --fix <screen | flow | paths>`: run the full audit first, apply minimal targeted fixes to confirmed blockers, and re-run failing probes to prove they pass.
- `/feel --code-only <paths>`: code-grounded handler and state-machine audit without booting or driving the runtime.

## Precedence, Skip Brakes & Safety

Enforce in strict precedence order:
1. **Conflicting flags & read-only precedence:** Reject mutually exclusive `--fix --code-only` and ask the user to choose one. Bare `/feel` and `--code-only` are strictly read-only and never modify tracked files. If `--fix` is requested when no live runtime is reachable, downgrade to report-only instead of shipping unverified edits.
2. **Skip when out of scope:** Skip for static/non-interactive pages, pure visual/layout polish (recommend `/eyeballing`), or backend/data defects with a clear crash or wrong calculation (recommend `/diagnose`).
3. **Downstream isolation before mutating probes:** Never probe against production. Even on local or staging UIs with synthetic data, verify that downstream backends (email, payments, webhooks, persistent databases) are disposable or intercepted/mocked before running mutating stress probes (double-submit, error injection, delete/reset). If isolation is uncertain, skip mutating probes and flag the gap. Redact secrets as `<REDACTED>`.

## Phase 1: Modality Profile & Control Inventory

1. **Infer platform & modality first** from repo manifests, frameworks, and chat context (`iOS`, `Android`, `Desktop Web`, `Mobile Web`, `macOS/Electron`, `TV / 10-foot`). Never apply mobile haptic rules to desktop web or desktop hover rules to touch-only mobile.
2. **Map every interactive control** on the target screen or flow by reading view + handler code (`file:line`) and, when reachable, inspecting the live DOM or accessibility/UI tree: buttons, async CTAs, toggles, inputs/forms, disabled controls, conditional appearing/disappearing elements, popovers/sheets/modals, and continuous gestures (drag, scrub, long-press, force-push, swipe).

## Phase 2: Code-Grounded Feedback Audit

Load [references/checks-and-probes.md](references/checks-and-probes.md) for platform thresholds, haptic APIs, and probe recipes. Audit every control in the inventory against 6 concrete failure classes (citing exact `file:line`):

1. **Instant acknowledgement (`<100ms`):** Immediate pressed/active visual response on pointer/touch down, plus a non-flashing pending state (`>150-300ms` delay threshold) for async work. Zero silent dead taps.
2. **In-flight safety, double-action & error recovery:** Rapid double-tap/double-submit is locked or deduplicated; spinners/progress states always terminate on error, timeout, or cancel; mid-flight Back/Escape/dismiss never corrupts state or silently wipes user input.
3. **Disabled causality & transition continuity:** Primary controls are never disabled without a visible reason or prerequisite cue; appearing, disappearing, or resizing elements maintain visual continuity instead of teleporting or shifting siblings under the pointer/finger (`<= 1px` unintended shift tolerance).
4. **Continuous gestures (drag, scrub, long-press, force-push, swipe):** Clear pickup/threshold cue, live drop-target/snap/detent preview while moving, clean cancel/out-of-bounds rollback, usable hit-slop, and zero fights with parent scroll or OS edge-back gestures.
5. **Platform tactile & input ergonomics (strictly modality-gated):**
   - *iOS / Android:* Semantic haptic hooks wired at real moments (selection tick on steppers/detents, light/medium impact on drag pickup/snap/drop, notification feedback on success/error/destructive confirm) without noisy scroll/keystroke spam.
   - *Desktop pointer & keyboard:* Distinct hover/active/focus-visible states (no hover wiggle), Escape closes overlays and restores focus to the trigger, zero hover-only traps hiding critical controls.
   - *TV / 10-foot:* Predictable D-pad focus graph, clear focus-change feedback, clean Back handling.
6. **Unexpected user stops:** Empty, offline, permission-denied, timeout, and validation states explain what happened and offer a clear recovery action; inline validation waits for blur or submit instead of screaming red on the first keystroke.

## Phase 3: Live Stress Probes & Filmstrips (Skip When `--code-only`)

Skip when `--code-only` is set or no local/staging runtime is reachable (disclose `Code-only audit (live runtime not exercised)` and provide a concise Live Test Checklist).

Never stop at a single fast happy-path click. Stress the real surface using the recipes in [references/checks-and-probes.md](references/checks-and-probes.md):
- **Throttled async probe:** Inject `~1.5-2s` artificial latency via test/browser route interception or mock fixtures (never mutating production code) to expose missing pending states, layout jumps, and double-click races.
- **Double-action, error & cancel probe:** Only against confirmed isolated/mocked endpoints, fire rapid double-clicks/taps while the first response is held in flight, inject a failure response, and trigger Escape/Back/dismiss mid-flight.
- **Bounding-box stability check:** Measure control and sibling position deltas across `idle -> hover/press -> pending -> settled`.
- **Gesture lifecycle probe:** Exercise `Start -> Threshold/Pickup -> Mid-Move/Snap -> Valid Drop` and `Invalid/Cancelled Drop`.
- **Interaction Filmstrip / contact sheet:** Capture labeled frames (`Idle -> Press -> Pending -> Settled/Error`) or a `6x3` transition strip (`~30-60ms/frame`) in an allocated OS temp dir when animations, appearing/disappearing elements, or drags are tested; remove temporary scratch scripts, captures, and recordings when finished unless the user explicitly asks to retain them.

## Phase 4: Evidence Tagging & Optional `--fix`

Tag every finding and matrix cell honestly; never claim a simulator or code read verified physical feel:
- **`[Live-Observed]`:** Directly observed in the running app, DOM/UI-tree delta, or captured filmstrip. **Timing bar:** Claiming `<100ms` visible feedback requires measured input-to-visible-response timing (citing method and sampling resolution, e.g., high-FPS video/contact-sheet timestamp or input-to-paint timing); handler reads, DOM-only mutations, or untimed screenshots must report timing as `Unmeasured`.
- **`[Code-Verified]`:** Confirmed in handler/state code (`file:line`), runtime not observed (always used for simulator-unverifiable native haptics).
- **`[Human-Hand]`:** Subjective or physical hardware feel requiring a human on real hardware (Taptic Engine weight, spring curve tension, thumb drag ergonomics, force-touch feel).

**If `--fix` was requested (and a live runtime was verified in Phase 3):** Record baseline lint/typecheck/test results first, apply minimal targeted fixes for confirmed blockers only, and re-run both the previously failing live probes and baseline tests. If a fix causes a regression, undo only your own edits (never run `git checkout --`, `git restore`, `git reset`, or `git stash`).

## Output

- **Header:** Target screen/flow, inferred platform/modality, mode (`read-only` / `--fix` / `--code-only`), and probes run vs. skipped.
- **Control-to-Feedback Matrix:** `Control | Trigger | <100ms Feedback | In-Flight & Double-Tap | Disabled/Error Causality | Gesture/Haptic | Evidence`
- **Prioritized Findings (Blockers -> Polish):** Failure class, evidence tag + `file:line` or probe proof, user-stop impact, and concrete fix (or applied diff + re-probe verification when `--fix`).
- **Human-Hand Checklist (max 5 items):** Concrete real-device checks automation cannot judge (e.g., Taptic crispness on snap, drag thumb comfort, animation feel).
