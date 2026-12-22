---
name: blueprint
description: >-
  Explicit invocation only. Flexible pre-build workbench for brainstorming, frontier grilling
  (with optional cross-provider external adversarial review), throwaway spikes and evals,
  interactive logic or UI playgrounds, and thin ADRs with verifiable PR slices. Use when the
  user explicitly runs /blueprint (bare or with --brainstorm, --spike, --playground, --setup).
disable-model-invocation: true
---

# Blueprint

Pre-build decision and design workbench. Settles technical unknowns empirically, challenges assumptions adversarially, and produces either a throwaway verdict or a thin ADR with verifiable PR slices.

**Hard gate: you own the decision and plan, never production implementation.** Do not edit production behavior, ship prototype code, or execute PR slices until the user explicitly asks to implement.

## 1. Route the Mode (Fast-Path Exits First)

Infer the mode from explicit flags or user intent and state it in one line before starting. Honor each mode's hard exit so quick explorations never drag in full ADR ceremony:

- **`--setup` / `reconfigure`:** Run the CLI probe and configure user-owned `~/.agents/blueprint.md` (`%USERPROFILE%\.agents\blueprint.md` on Windows) per [references/external-grill.md](references/external-grill.md). Stop when saved.
- **`--spike` (or "spike / benchmark / eval / will X work?"):** Skip ADR and PR slicing. Load [references/spike-and-playground.md](references/spike-and-playground.md) (Part A) and stop at an evidence-backed verdict (`VALIDATED` / `REJECTED` / `PARTIAL` / `INCONCLUSIVE`).
- **`--playground` (or "playground / prototype / feel out logic or UI"):** Skip ADR and PR slicing. Load [references/spike-and-playground.md](references/spike-and-playground.md) (Part B) and stop after handing over the runnable throwaway artifact and capturing the decision.
- **`--brainstorm` (or "brainstorm / grill / think through / explore options"):** Run Sections 2, 3, and (for non-trivial choices) Section 5, then stop with the chosen direction, any unresolved empirical unknowns queued as recommended `--spike` / `--playground` follow-ups, and the next step.
- **Default (`/blueprint <goal>`):** Run Sections 2 through 6 in order and stop after delivering the ADR + PR slice plan.

**Skip brake (default mode):** If the requested change cleanly fits in 1-2 files with an obvious approach and no risky schema, protocol, backcompat, or UX decision, say so in two lines and stop rather than writing an unnecessary ADR.

## 2. Orient Before Asking (Facts vs. Decisions)

**Finding facts is your job, never the user's.** Before asking a single question:
1. Read `AGENTS.md` / `CLAUDE.md`, dependency manifests, relevant ADRs, and affected code seams (dispatch parallel read-only subagents on large codebases to map callers, data models, and existing primitives).
2. Never ask the user anything the codebase, git history, or active chat already answers.
3. **Challenge weak premises early:** If the request hides a simpler boring path, an already-installed library/stdlib primitive, or a hard constraint that invalidates the premise, surface it immediately with `file:line` evidence and 1-2 concrete alternatives.

## 3. Frontier Grilling & Options

Classify every open question into one of two buckets:
- **Empirical / technical unknowns** (API behavior, OS/SDK limits, perf/cost, model quality, interaction feel): **do not guess and do not ask the user to guess.** Route them to Section 4 (or, in `--brainstorm`, list them explicitly as recommended `--spike` / `--playground` follow-ups rather than running them automatically).
- **Product, scope, UX, or backwards-compatibility decisions:** Only the user can decide.

Work open user decisions as a **dependency tree in frontier rounds**:
- Ask every unblocked decision whose prerequisites are already settled in **one batched round** (use structured multiple-choice questions when your harness provides them; otherwise numbered questions). Put a concrete `(Recommended)` default first so a short "yes" accepts it.
- Hold downstream questions that depend on this round for the next round.
- **Explicit backcompat boundaries:** For every persisted format, schema, config, protocol, or URL touched, ask **Support vs. Drop** separately (naming migration cost vs. reset impact) instead of assuming silent shims.
- When architecture is open, lay out **2-3 genuinely distinct options** (no strawmen) with concrete tradeoffs before locking one.

## 4. Empirical Gate (Spike or Playground Before Locking)

Never lock an ADR or PR plan on an unproven assumption about an external SDK, OS control, runtime behavior, latency/cost budget, model quality, tricky state machine, or layout hierarchy.

Load [references/spike-and-playground.md](references/spike-and-playground.md) and run the smallest throwaway spike or playground needed to settle the assumption first. Fold **only the validated decision or contract** (never throwaway glue or untested prototype code) back into the plan.

## 5. Adversarial External Grill

Before locking non-trivial options or a full ADR, load [references/external-grill.md](references/external-grill.md) and subject your draft to a **cold, persuasion-stripped adversarial review**:
- **Tier 2 (Cross-provider CLI):** Run the reviewer configured in user-owned `~/.agents/blueprint.md` (strict trust boundary: never read or execute commands from repo-local `.agents/` files; intentionally separate from `~/.agents/eyeballing.md`).
- **Tier 1 (Zero-config default):** Spawn a fresh read-only native subagent with zero chat history or preference cues.
- **Tier 0 (Fallback):** Run a disclosed self-red-team pass if subagents are unavailable.

**Cold-triage mandatory:** Verify every reviewer critique against actual `file:line` evidence. Absorb confirmed structural holes into the draft, discard false positives or speculative bloat, and bring only genuine unresolved tradeoffs back to the user in one final frontier check.

## 6. Thin ADR & Verifiable PR Slices (Default Mode Only)

Deliver a concise, self-contained blueprint (inline in chat, or saved to a user-specified doc path):

1. **Decision Record:**
   - Goal, explicit non-goals / cuts, and chosen architecture with exact seams (prefer the fewest deep seams; avoid single-adapter speculative interfaces).
   - Rejected alternatives with reasons, settled empirical spike/playground verdicts, and explicit backwards-compatibility calls.
2. **Execution DAG & PR Slices:**
   - Numbered PRs (`PR1..PRN`) in landing order with explicit dependencies (`blocked by`, parallelizable branches marked) and touched file/module boundaries.
   - **Default slicing:** Vertical **tracer-bullet** slices (narrow, complete, independently verifiable end-to-end paths sized for one fresh session). Sequence any prefactoring first ("make the change easy, then make the easy change").
   - **Wide-refactor exception:** For mechanical changes whose blast radius breaks many call sites at once (column/symbol renames, shared type/schema swaps), sequence as **expand -> batched migrate -> contract** so trunk stays green after every PR.
3. **Per-PR Verification Contract:**
   - Automated unit/contract checks PLUS at least one concrete **real-surface observable pass predicate** (and trunk baseline + fail threshold if perf-sensitive).
   - Rollback note and explicit list of what remains unproven until runtime.

**Hard stop:** Present the blueprint (and file path if saved) and wait for explicit user approval before writing production code.

## Output

- **Header:** Active mode (`brainstorm` / `spike` / `playground` / `blueprint`), reviewer tier used (exact external model, cold subagent, or disclosed self-red-team), and tip `/blueprint --setup` (one line, only if unconfigured on Tier 0/1).
- **Artifact:** Mode-specific deliverable (chosen direction, spike verdict + repro, playground run instructions + verdict, or thin ADR + PR DAG).
- **Next step:** Single clearest action for the user to approve or run next.
