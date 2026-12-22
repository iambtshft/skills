---
name: anticorrosion
description: >-
  Explicit invocation only. Run a parallel 3-agent anti-corrosion and structural cleanup pass
  on recent changes, then directly apply behavior-preserving simplifications and verify checks
  stay green. Use when the user explicitly runs /anticorrosion (with optional focus, git range,
  paths, or --audit).
disable-model-invocation: true
---

# Anticorrosion

Post-implementation structural cleanup pass (`Build -> Tests pass -> /anticorrosion [focus] -> Verify -> Commit`). Audits recent changes through 3 focused lenses and directly applies simplifications that delete complexity rather than rearranging it.

Accepts optional arguments:
- `/anticorrosion`: review uncommitted changes (or branch diff / last commit if working tree is clean)
- `/anticorrosion focus on <area>`: bias all lenses toward a specific concern
- `/anticorrosion <base..HEAD | paths>`: target an explicit git range, merged-PR/milestone arc, or file set
- `/anticorrosion --audit`: report prioritized findings and concrete remedies without editing files or running formatters

## Phase 1: Scope, Baseline & Context

1. **Detect scope & enforce scope brake:**
   - Inside Git: inspect `git status --short`, `git diff HEAD` (unstaged + staged), and untracked files (`git ls-files --others --exclude-standard`). If clean and no range was given, diff against base (`git diff <merge-base>...HEAD`, falling back to `git diff HEAD~1..HEAD`). For multi-PR or milestone-arc requests, diff the full requested `<base-ref>..HEAD` range rather than only the last commit. Outside Git: inspect the files modified in the current task.
   - Note changed files, diff stat, and any touched file exceeding a repo size cap or 1,000 lines. If the request spans a whole-repo architectural reset rather than a bounded diff/milestone arc, switch to `--audit` and propose phased PRs instead of editing in place.
2. **Load project standards:** Read repo `AGENTS.md` / `CLAUDE.md` (if present) and dependency manifests (`package.json`, `go.mod`, `Package.swift`, `pyproject.toml`, `Cargo.toml`, `build.gradle*`) so every lens knows repo conventions, runtime versions, and already-installed libraries.
3. **Record baseline checks (editing runs only):** Unless `--audit` was requested, note which fast lint/typecheck/unit gates already pass or fail before editing so regressions introduced by cleanup are distinguishable from pre-existing failures.

## Phase 2: Three-Agent Parallel Audit

Spawn **3 read-only subagents in parallel** (one per lens, no nested subagents). Pass each agent the exact scope (changed files + diff), relevant project rules, dependency inventory, and any user focus area. Instruct each to read surrounding context for changed files, return only high-conviction findings (`path:line`, concrete problem, simpler replacement), and skip cosmetic nits.

On tiny diffs (`<= 2` files and `< 80` changed lines) or in harnesses without subagents, run all 3 lenses directly in one pass.

### 1. Structural Simplifier
- **Model & flow reframing:** State models, tagged unions, tables/registries, or ownership shifts that delete whole branches, modes, flags, or wrapper layers.
- **Parallel hierarchies & drift:** New paths bolted beside existing ones instead of unifying, feature checks leaking into shared modules, logic placed in the wrong layer or package.
- **Over-engineering, shallow modules & speculative seams:** Apply the deletion test: if deleting a wrapper or module makes complexity vanish rather than scatter across callers, delete it. Flag single-adapter interfaces or ports with no real test or platform boundary ("one adapter is a hypothetical seam"), speculative factories/generics, thin pass-through wrappers, indirection hiding simple data, unrequested backwards-compatibility shims, dual-version parsers, or fallback branches.
- **Spaghetti accretion & bloat:** Ad-hoc conditionals bolted into busy flows, scattered booleans/nullable modes, unnecessary nesting, or files pushed past repo size limits or 1,000 lines when a clean split exists.

### 2. Reuse, Buy-Before-Build & Contracts
- **Canonical helper duplication:** Copy-pasted blocks, near-duplicate helpers where a shared utility already exists, repeated conditionals signaling a missing helper or model.
- **Framework & stdlib under-utilization:** Hand-rolled auth/validation middleware, retry/cron loops, HTML rendering, caching, HTTP plumbing, or crypto/encoding where an *already-installed* framework or stdlib primitive covers it.
- **Hand-rolled commodity infra (NIH):** Custom auth/crypto/SigV4/OAuth/JWT, binary/archive parsers, media pipelines, or custom AST/regex architecture checks without a documented hard constraint. Name the audited package or tool and estimated LOC deleted; defer net-new dependency swaps instead of editing lockfiles silently.
- **Leaky contracts & loose types:** Unnecessary optionality, `any`/`unknown`, unsafe casts, stringly-typed values, loose ad-hoc objects, or silent fallbacks hiding broken invariants.
- **Test integrity (touched tests):** Flag tautological assertions (expected values computed by the same logic under test) and mock drift (mocks inventing behavior unsupported by real types, recorded payloads, or contracts). Replace with concrete known-good assertions or escalate under **Deferred**; never drop coverage.
- **Dead code, noisy comments & stale prose:** Unused private symbols, parameters, or unreachable branches (never delete exported public APIs, interface-required parameters, or framework/reflection hooks without proving zero external callers). Within **touched hunks only**, strip comments that narrate *what* code does, numbered step comments, section dividers, workaround excuses, and ticket/PR/ADR citations (keep license/linter directives, public API docstrings, external quirks, and non-obvious invariants). Strip AI-slop filler in touched docs. Trust code and tests over stale prose.

### 3. Efficiency & Flow Auditor
- **UI / main-thread blocking I/O:** Synchronous DB, Keychain, disk, or heavy decode work running on the main/UI thread (`@MainActor` / browser main thread) that causes visible transition hitches.
- **Serialized independent I/O:** Async, file, or network operations chained sequentially when parallel execution is both faster and simpler. Move concurrency changes to **Deferred** unless ordering, error semantics, and rate limits are provably unaffected.
- **Non-atomic state updates:** Multi-step partial mutations leaving awkward intermediate state where an atomic update is cleaner.
- **Concrete waste (no gold-plating):** Redundant allocations or recomputations, N+1 query/file/network loops, unbatched I/O, or unnecessary UI re-renders. Reject micro-optimizations that hurt readability without measured gain.

## Phase 3: Gate, Apply & Verify

1. **Verify claims directly:** Deduplicate findings and inspect each cited `path:line` directly in the parent session (do not spawn a second wave of verifier or fixer agents). Drop false positives and stylistic taste silently; do not argue about skipped items.
2. **Enforce the Real-Value Gate:** Apply a change only when all four hold:
   - **Deletes complexity:** Fewer concepts, branches, flags, wrappers, or duplicated paths, not code shuffling.
   - **Behavior-preserving:** Observable behavior and public contracts stay intact. Never silently alter behavior or change persisted/wire backwards compatibility; escalate those under **Deferred**.
   - **Canonical and boring:** Direct code in the right layer; no speculative abstractions or silent lockfile changes.
   - **Verifiable:** Bounded so existing tests and checks prove safety.
3. **Apply safely in scope:** If `--audit` was requested, edit nothing and skip formatters and executable build/test commands (stay strictly read-only). In repos with zero automated tests, keep automatic edits strictly mechanical/low-risk or switch to `--audit`. Otherwise edit only changed files (and directly coupled callers/helpers), preserving unrelated uncommitted or staged work. Never run `git checkout --`, `git restore`, `git reset`, or `git stash`; if a simplification causes a regression, undo only your own edit.
4. **Verify against baseline (editing runs only):** Re-run the repo's fast lint, typecheck, and unit tests. Fix or undo any *new* regression introduced by cleanup (never weaken or edit tests just to make a broken simplification pass); report pre-existing baseline failures separately.

## Output

- **Applied:** Concise grouped bullets (`path:line`, smell/drift removed, simpler structure replacing it). If `--audit`, list prioritized findings instead.
- **Verification:** Exact commands run and pass/fail status against baseline (note any slow suite not run).
- **Deferred (optional, max 3):** High-conviction structural refactors, backwards-compatibility decisions, or net-new package replacements (candidate + estimated LOC deleted) needing user approval; present concise decision choices when asking for sign-off.
