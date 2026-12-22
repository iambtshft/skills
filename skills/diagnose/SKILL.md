---
name: diagnose
description: >-
  Explicit invocation only. Systematic evidence-first diagnosis and minimal root-cause fix for
  hard bugs and performance regressions: live skew check, tight red feedback loop,
  delta-minimization, falsifiable hypotheses, bug-class sweep, and real-seam regression test.
  Use when the user explicitly runs /diagnose (optional --read-only or perf focus).
disable-model-invocation: true
---

# Diagnose

Evidence-first debugging loop for stubborn bugs, flakes, and performance regressions. Every shipped line must trace to observed runtime evidence; speculative "might help" patches do not ship.

Accepts optional arguments:
- `/diagnose <symptom | issue>`: reproduce, isolate root cause, sweep bug class, and apply minimal verified fix
- `/diagnose --read-only <symptom | issue>`: stop after proving root cause and bug-class audit without editing production files

## Scope Brakes & Secret Hygiene

Enforce these rules in strict precedence order:
1. **`--read-only` overrides all write/fix instructions globally:** Never modify tracked production files (even for obvious defects). Stop after proving root cause and running a read-only bug-class audit; post-fix green verification does not apply.
2. **Multi-bug brake (before any shortcut):** If the user pastes 3+ unrelated defects at once, do NOT spend an hour deep-debugging item 1 while ignoring the rest. Run Phase 0 skew checks, list every item with a stable ID (`D1..DN`), and ask which single defect to diagnose first (or stay `--read-only`).
3. **Obvious-defect shortcut:** For 1-2 defects where a compiler error, stack trace, or clear typo already pinpoints the exact cause, skip the multi-phase loop (report the cited root cause directly if `--read-only`; otherwise fix and verify).
4. **Redact secrets:** Replace tokens, passwords, keys, auth headers, and PII with `<REDACTED>` in every printed command, log excerpt, and captured artifact. Keep credentials in env vars.

## Phase 0: Verify Live State & Skew First

Before blaming source code, verify that the failing surface matches what you think is running:
- Active git branch/commit/dirty diff and recent commits (`git log -n 10 --oneline`)
- Build/bundle freshness, running process/container/port, env/config flags, and DB/schema migration state

Environment or build skew wastes hours when debugged statically in source. Confirm or rule it out first.

## Phase 1: Build & Tighten a Red-Capable Feedback Loop (Hard Gate)

**No theorizing from code before a red-capable command exists.** Spend disproportionate effort building the fastest command that drives the real failing code path and asserts the **exact user symptom** (pick the lightest tier that reproduces it):

1. Failing unit, integration, or e2e test at the real call seam
2. HTTP or CLI script (`curl`, CLI run on fixture input)
3. Headless browser / simulator / UI driver asserting DOM, console, network, or visible state
4. Isolated replay of a captured trace, request payload, or event log
5. Minimal throwaway harness in an OS temp/scratch directory (never committed)
6. Property/fuzz loop (for intermittent wrong outputs) or stress loop (for flakes: raise repro rate to >= 30-50% via loops, concurrency, or pinned timing/seeds)
7. Differential loop (good vs. bad commit/config) or `git bisect run` (always run inside a disposable git worktree, and clean up the worktree on exit or interruption)
8. Guided human-in-the-loop (HITL) shell checklist as last resort when only a human can trigger it

**Tighten the loop:** Shrink runtime to seconds, pin seeds/time/filesystem, and assert the specific broken symptom (not merely "exited non-zero").

**Performance branch:** Establish a repeatable timing or profile harness instead of a pass/fail assertion. Measure >= 5 baseline runs (report `median` and `range`), count errors, and verify the timed work actually executed.

**Gate:** Run the loop once and show the redacted red output. If you genuinely cannot reproduce, STOP, list what you tried, and ask for environment access, a redacted capture (logs/HAR/trace), or permission for temporary instrumentation.

## Phase 2: Reproduce & Delta-Minimise

Once red, shrink the failing scenario to the smallest case that still fails. Cut inputs, callers, config flags, data rows, and steps **one at a time**, re-running after each cut until **every remaining element is load-bearing** (removing any single piece turns it green). For non-deterministic flakes, confirm each cut across repeated matched trials rather than a single green run. Keep the original un-minimised Phase 1 loop for final verification.

## Phase 3: Rank 3-5 Falsifiable Hypotheses

Avoid anchoring on the first plausible guess. List **3-5 ranked hypotheses**, each with an explicit falsifiable prediction:

> `If <cause X>, then <probe or change Y> will produce <observable result Z>.`

Discard any hypothesis that cannot state a testable prediction. When working interactively, show the ranked list briefly before probing (domain context often eliminates top guesses immediately); proceed directly if unattended.

## Phase 4: Targeted Probe & Mechanism Proof

Test **one hypothesis/variable at a time**:
- Prefer a debugger, REPL, or profiler (`cpuprofile`, `py-spy`, query plan, flamegraph for perf) over shotgun logging.
- When adding temporary logs, tag every line with a unique run prefix (e.g. `[DEBUG-a4f2]`) so cleanup is one guaranteed grep.
- When evidence refutes a hypothesis, revert what it motivated immediately. Undo only your own edits; never run `git checkout --`, `git restore`, `git reset`, or `git stash`.
- If `--read-only`, run the Bug-Class Sweep below without editing code, remove any temporary probes, and stop with the cited diagnosis.

## Phase 5: Bug-Class Sweep, Real-Seam Fix & Cleanup

1. **Sweep the bug class before patching:** Check sibling callers, parallel code paths, Dev-vs-Prod config splits, and empty/initial/genesis-state edges to determine whether this is an isolated defect or a shared bug class. Fix verified sibling instances in the same root-cause patch; list risky broader refactors as follow-up.
2. **Write a regression test at a real seam first:** Turn the minimised repro into a failing test *before* fixing, **only** if a seam exists that exercises the real failure chain. Never write a shallow or tautological test or drifted mock for false confidence; if no real seam exists, record the missing seam as an architectural finding.
3. **Apply the minimal evidence-backed fix:** Ship only the smallest change proven by Phase 4 (no speculative belt-and-suspenders guards). Watch the regression test go green, then re-run the **original un-minimised Phase 1 loop**. For perf regressions, run interleaved A/B (`>= 5` runs per side) and report `median` + `range` + limiter.
4. **Mandatory cleanup checklist:**
   - [ ] Original un-minimised Phase 1 loop passes (or perf improvement reproduces)
   - [ ] Regression test passes (or missing seam explicitly documented)
   - [ ] Zero `[DEBUG-...]` tags remain (grep verified) and throwaway scratch scripts removed
   - [ ] Winning hypothesis stated plainly for the commit or PR description

## Output

- **Diagnosis:** Proven root cause (`file:line`), winning hypothesis, and live-skew checks performed.
- **Repro & verification:** Redacted red -> green command outputs (minimised + original) and regression test / seam status (for `--read-only`: redacted red repro + proving probe output; no post-fix green rerun required).
- **Fix & bug-class audit:** Minimal diff summary (or read-only fix recommendation), sibling/edge cases checked, and cleanup checklist status (for `--read-only`: confirm all temporary probes/worktrees removed).
