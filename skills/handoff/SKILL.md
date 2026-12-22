---
name: handoff
description: >-
  Explicit invocation only. Write a neutral, evidence-first handoff note (hard cap 300 words)
  to bootstrap the next fresh session with live git state, user-locked constraints, verified
  vs. unverified gaps, and the exact resume point without outgoing-agent bias. Use when the
  user explicitly runs /handoff (optionally with --out <path> or focus text).
disable-model-invocation: true
---

# Handoff

Transfer **evidence and intent, not your verdict**, so a fresh session can take over from ground truth without inheriting sunk-cost bias.

Accepts optional arguments:
- `/handoff`: emit one copy-pasteable handoff note in chat
- `/handoff --out <path>`: write only the handoff note to a new file at `<path>` and confirm the path (refuse to overwrite an existing file without explicit user confirmation)
- `/handoff <focus>`: emphasize a specific milestone, review thread, or next target within the same word cap (positional text is always `<focus>`, never a write target)

## Phase 1: Reconcile Against Ground Truth (Read-Only)

Never edit code, stage, stash, commit, or "quickly fix" anything during `/handoff`. Only write a file when the caller explicitly passes `--out <path>`, and never overwrite an existing file without explicit confirmation.

Before writing the note, inspect current workspace state:
1. Inside Git: check `git status --short --branch` and `git diff --cached --stat`. When `HEAD` exists (not an unborn branch), also inspect `git log -n 5 --oneline` and `git diff --stat HEAD`. Separate session work from pre-existing unrelated dirty files, flag any half-finished edit or broken intermediate state, and note primary-checkout lag if working in a sibling worktree.
2. Locate durable artifacts on disk (plan files, PR URLs, specs, review notes) so the handoff points to paths instead of repeating their contents.
3. If the thread was compacted or earlier turns are missing, recover intent from visible user messages and durable files; mark missing context explicitly instead of reconstructing it from guesswork.

## Phase 2: Anti-Bias & Safety Rules

Apply every rule below while drafting:
- **Observable facts, never verdicts:** Describe what changed on disk and what remains. Ban self-grading words ("done", "clean", "solid", "fixed", "production-ready").
- **No authority laundering:** Separate explicit user decisions, corrections, and non-goals from agent choices, plans, or proposals. User silence is never approval.
- **No verification laundering:** Pair every check with the exact command or workflow, observed result, and scope. Flag results that ran before later edits as stale, and name realistic or end-to-end paths still unverified.
- **Keep inconvenient evidence:** Include open review findings, failing checks, regressions, and contradictions even when they undermine your implementation.
- **Consequential dead ends only:** Record a failed attempt only if it prevents repeated wasted work. State what was tried and observed; never declare an approach impossible.
- **Problem before prescription:** Name the next unresolved outcome and how to verify it before suggesting a tactic. Label any suggested implementation path as provisional unless the user mandated it.
- **No secrets:** Never include API keys, tokens, credentials, private URLs with auth params, or sensitive env values in the note or command snippets; redact them first.

## Output Contract

- **Length:** Target **150-250 words**, hard cap **300 words**. Count words before emitting and cut repetition first.
- **Pointers over dumps:** Reference plan paths, commits, and `path:line` anchors; never paste diffs, code blocks, or plan summaries already on disk.
- **Format:** When `--out` is omitted, wrap the entire handoff note in a single outer ` ```markdown ` fence with no surrounding chatter so the user can copy it in one click. When `--out <path>` is passed, write raw Markdown to the file (no outer fence). Omit empty sections.

```markdown
## Goal & constraints
- Original end goal and acceptance criteria (keep visible even mid-milestone).
- Explicit user decisions, corrections, and non-goals.

## Current state
- Branch, short HEAD, relevant commits, dirty/untracked paths (note unrelated pre-existing changes and primary-checkout lag if in a worktree).
- Plan/PR path and milestone progress; observable changes vs. incomplete or mid-edit state.

## Evidence & gaps
- Verified: `<command/workflow>` -> observed result (note scope; mark if pre-edit/stale).
- Unverified: missing checks, failing runs, open review findings, untested real workflows.

## Working assumptions
- Agent choices not explicitly approved, open hypotheses, and consequential dead ends (tried -> observed).

## Next
- First file/symbol or command to inspect.
- Next unresolved outcome, verification bar, and any provisional suggestion (clearly labeled).
```
