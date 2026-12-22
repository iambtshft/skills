# Throwaway Spikes & Interactive Playgrounds

Both tracks invert normal production discipline: **speed and truth over polish.** You own the decision or empirical verdict, never shippable production code.

---

## Part A: Empirical Spike, Eval & Benchmark (`--spike`)

Use to answer "will this actually work?", "how does the real SDK/OS/API behave?", or "which model/approach/config wins on real data?"

**Skip** when reading docs or source settles the question, or when the choice is purely user preference.

### Five Non-Negotiable Guardrails

1. **Predeclare the decision bar before coding:**
   Write down the exact question, the competing options/arms, and the action each outcome triggers before running anything:
   - `if <metric/behavior meets X> -> <action A>`
   - `if <metric/behavior fails X> -> <action B>`
   Freeze this bar before running so results cannot move the goalposts.
2. **Never mock the constraint under test:**
   Exercise the real SDK, OS control, runtime, persistence layer, model, or realistic input shape that carries the risk. Mocking the boundary under investigation invalidates the verdict.
3. **Strict scratch & non-prod isolation:**
   Put throwaway code in an OS temp directory (`$TMPDIR` / `/tmp` on macOS/Linux, `%TEMP%` on Windows) or an untracked scratch directory (`.tmp/blueprint-spike-<slug>/`). Do not edit production source, migrations, or lockfiles unless explicitly approved. Use disposable local databases and non-production/sandbox endpoints; snapshot and restore any mutable local state touched (never trigger irreversible external side effects).
4. **Measurement validity (for A/B comparisons, evals, and benchmarks):**
   - **Matched arms & tuned configs:** Use identical inputs, cohorts, versions, and production-like flags on every side (do not compare a tuned arm against an untuned debug default).
   - **Baseline & repeatability:** Measure the baseline first. For latency/perf, run interleaved (`A, B, A, B...`, `>= 5` runs per side) and report `median` + `range` + limiter. For evals/models, run across a representative cohort (`N`) with edge cases and report pass counts + failure examples.
   - **Verify work ran & count errors:** Confirm the timed/evaluated work actually executed (watch for lazy promises, caches, no-ops, or fast rejections) and report error rates alongside scores.
   - **Host & arithmetic sanity:** Note busy-host noise and reject results that exceed physical limits or fall within run-to-run variance.
5. **Hard budget + honest exit:**
   State a concrete time, sample, or paid-API spend cap upfront (never run significant paid API spend without user confirmation). `INCONCLUSIVE` is a valid verdict. Stop as soon as the decision bar is settled or the budget expires; never drift into optimization or production implementation.

### Spike Output Contract

- **Question & decision bar:** Predeclared question and `if -> action` rules.
- **Surface & repro:** Exact environment, real surface exercised, and single command to re-run (secrets `<REDACTED>`).
- **Observations:** Measured table (`median`/`range` or per-cohort counts, error counts, edge-case behavior).
- **Verdict:** `VALIDATED`, `REJECTED`, `PARTIAL`, or `INCONCLUSIVE` + concrete implication for the architecture.
- **Scratch path:** Exact location, explicitly marked throwaway.

---

## Part B: Interactive Logic & UI Playgrounds (`--playground`)

Use when a design looks fine on paper but must be *felt* interactively before committing: state machines, business rules, workflow ergonomics, or divergent UI layouts.

Pick the branch that matches the question (do not mix them):

### Branch 1: Logic / State-Model Playground

Use for state transitions, permissions, reducers, pricing/scheduling rules, or tricky data models.

1. **State the question visibly:** Put a 1-2 sentence explanation of the question at the top of the demo.
2. **Isolate a pure liftable core:** Put the state machine, reducer, or rule functions in one pure block/module with **zero DOM or I/O coupling**. The shell is throwaway; the validated core can later inform real production code.
3. **Zero-friction single artifact:**
   - Default: one self-contained HTML/CSS/JS file in an OS temp/scratch dir (no bundler, no framework, no server; opens via double-click).
   - Headless/CLI-only repo: one zero-dep runnable script in a scratch dir.
4. **Surface state in domain language:**
   - Label buttons and fields in user/domain words, not internal variable names.
   - Render the full relevant state panel cleanly after every action, highlighting what just changed.
   - Include **free-play buttons** (every legal/illegal action clickable in any order) PLUS **2-4 guided walkthrough scenarios** (happy path, awkward edge case, blocked/illegal transition) that reset to a clean initial state.
5. **Skip polish:** In-memory state only, no tests, no speculative generalization.

### Branch 2: UI Structural Variants Playground

Use for layout hierarchy, navigation shape, density, or primary interaction flow.

1. **Generate 2-3 structurally distinct variants:** Each variant must change layout, information hierarchy, or primary affordance (never 3 color/card-grid wallpaper tweaks). Cap at 3 (max 5).
2. **Prefer in-context host rendering safely isolated from your main working tree** with realistic data (including long-label truncation and empty/error edge cases) so variants butt up against real app chrome and density without risking stray commits:
   - **Web / native apps (in-context):** Create a disposable git worktree or throwaway branch (never leave prototype code dirty in the primary working tree unless the user explicitly asks to preview in-place). Mount variants behind a dev-only switcher (`?variant=A|B|C` + floating high-contrast prev/next bar with keyboard arrows ignored inside text inputs on web, strictly gated off in production builds; or `#if DEBUG` / preview harness on native SwiftUI, Compose, Electron, or macOS), keeping existing data loading intact.
   - **Greenfield / no host page:** Build a single self-contained scratch HTML file in an OS temp/scratch directory with the same switcher bar.
3. **Pair with `/eyeballing`:** After rendering, optionally run `/eyeballing` to judge the variants blind before picking a winner (or combining elements such as "header from A + sidebar from B").
4. **Cleanup discipline:** Treat every variant and switcher as throwaway. Remove **all** prototype code (the switcher plumbing and every variant, including the winner) or delete the disposable playground worktree before real implementation begins; carry forward only the validated layout decision and notes (undo only your own edits if previewed in-place; never run `git checkout --`, `git restore`, `git reset`, or `git stash`).

### Playground Output Contract

- **Question & branch:** Logic vs. UI and what decision it settles.
- **How to run:** Exact file path (double-click / `open` / `start`) or local dev URL + variant keys.
- **Variants / scenarios included:** Concise labeled list and what awkward edge cases to poke at.
- **Decision & cleanup:** Captured choice once reviewed + confirmation that throwaway code stays out of production.
