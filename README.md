# bst skills

Portable engineering skills for AI coding agents, following the [Agent Skills](https://agentskills.io) standard and grounded in progressive disclosure and mechanical anti-rot checks.

## Install

### Universal (Claude Code, Codex, Cursor, Antigravity, OpenCode, and 70+ agents)

Install individual skills or the full set via [skills.sh](https://skills.sh) (invoked unprefixed as `/anticorrosion`, `/blueprint`, `/diagnose`, `/eyeballing`, `/handoff`, or `$<name>` in Codex):

```bash
npx skills add iambtshft/skills
# Or pin a specific release tag:
npx skills add iambtshft/skills@v0.2.0
```

### Native plugins (invoked as `/bst:<skill>` in Claude Code and Antigravity)

- **Antigravity:** `agy plugin install https://github.com/iambtshft/skills`
- **Claude Code:**
  ```text
  /plugin marketplace add iambtshft/skills
  /plugin install bst@iambtshft-skills
  ```
- **Cursor:** `npx skills add iambtshft/skills -a cursor` (or load via `.cursor-plugin/plugin.json`).

## Skills

| Skill | Purpose |
| :--- | :--- |
| [anticorrosion](skills/anticorrosion/SKILL.md) | Parallel 3-agent structural cleanup pass on recent changes (`--audit` for report-only). |
| [blueprint](skills/blueprint/SKILL.md) | Pre-build workbench: brainstorm, frontier grill (+ optional cross-provider external review), throwaway spikes/evals, logic/UI playgrounds, and thin ADRs with verifiable PR slices. |
| [diagnose](skills/diagnose/SKILL.md) | Evidence-first debugging for hard bugs and perf regressions: live skew check, tight red feedback loop, delta-minimization, falsifiable hypotheses, bug-class sweep, and real-seam fix. |
| [eyeballing](skills/eyeballing/SKILL.md) | Context-calibrated 8-category UI review (self, cold single-pass, blind A/B hill-climb, or rework) with designer review boards. |
| [handoff](skills/handoff/SKILL.md) | Neutral, evidence-first handoff note (<= 300 words) for bootstrapping the next fresh session. |

## Layout

```text
.
|-- AGENTS.md                       # Short repo-maintenance instructions (CI budget-capped)
|-- CLAUDE.md                       # `@AGENTS.md` single-source bridge
|-- plugin.json                     # Antigravity plugin manifest (`bst`)
|-- .claude-plugin/                 # Claude Code plugin + marketplace manifests (`bst`)
|-- .cursor-plugin/                 # Cursor plugin manifest (`bst`)
|-- skills/                         # Canonical Agent Skills (`skills/<name>/SKILL.md`)
|-- scripts/
|   |-- validate.py                 # Zero-dep CI validator + Codex openai.yaml generator
|   `-- test_validate.py            # Validator unit tests
|-- tests/                          # Skill script unit tests (kept outside skills/ installs)
`-- .github/workflows/ci.yml        # Runs validator and tests on Ubuntu, macOS, and Windows
```

## Authoring Standard

1. **Prose is last resort.** Escalate recurring issues up: architecture -> types -> lint/CI check -> behavioral test -> prose. Delete prose once a check enforces it.
2. **Progressive disclosure.** Target skill sizes:
   - Principle / behavioral shift: ~10-25 lines (< 1.5 KB)
   - Focused protocol: ~1-3 KB
   - Full workflow with guardrails, skip conditions, and reply contract: ~3-7 KB
   - Offload bulk rubrics/guides to `references/` and deterministic tooling to `scripts/`.
3. **Gate explicit skills cleanly.** Add `disable-model-invocation: true` to `SKILL.md` frontmatter for explicit workflows, then run `python3 scripts/validate.py --sync-codex` so Codex receives the matching `agents/openai.yaml` policy.

### Minimal `SKILL.md` shape

```markdown
---
name: example-skill
description: Explicit invocation only. One-sentence statement of what this does and when to trigger it.
disable-model-invocation: true
---

# Example Skill

State the goal, hard guardrails, skip conditions, and required proof.

## Output

Name the exact evidence or format to return.
```

## Validation

```bash
python3 scripts/validate.py                            # Check manifests, frontmatter, links, budgets, ASCII, Codex policy
python3 scripts/validate.py --sync-codex               # Generate/prune skills/*/agents/openai.yaml
python3 -m unittest discover -s scripts -p 'test_*.py' # Validator unit tests
node --test tests/**/*.test.mjs                        # Skill script unit tests
```
