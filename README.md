# skills

Portable engineering skills and minimal always-on guardrails for AI coding agents, following the [Agent Skills](https://agentskills.io) standard and grounded in progressive disclosure and mechanical anti-rot checks.

## Install

### Universal (Claude Code, Codex, Cursor, Antigravity, OpenCode, and 70+ agents)

Install individual skills or the full set via [skills.sh](https://skills.sh):

```bash
npx skills add iambtshft/skills
```

### Native plugins (skills + `rules/AGENTS.md`)

- **Antigravity:** `agy plugin install https://github.com/iambtshft/skills`
- **Claude Code:**
  ```text
  /plugin marketplace add iambtshft/skills
  /plugin install skills@iambtshft-skills
  ```
- **Cursor:** Add this repo as a Cursor plugin via `.cursor-plugin/plugin.json`.

> `npx skills` distributes `skills/` only. Always-on rules in `rules/AGENTS.md` are bundled by Antigravity and Cursor plugins, or can be referenced directly from a project's `AGENTS.md` / `CLAUDE.md`.

## Skills

| Skill | Purpose |
| :--- | :--- |
| [anticorrosion](skills/anticorrosion/SKILL.md) | Parallel 3-agent structural cleanup pass on recent changes (`--audit` for report-only). |
| [handoff](skills/handoff/SKILL.md) | Neutral, evidence-first handoff note (<= 300 words) for bootstrapping the next fresh session. |
| [eyeballing](skills/eyeballing/SKILL.md) | Context-calibrated 8-category UI review (self, cold single-pass, blind A/B hill-climb, or rework) with designer review boards. |

## Layout

```text
.
├── AGENTS.md                       # Short repo-maintenance instructions (CI budget-capped)
├── CLAUDE.md                       # `@AGENTS.md` single-source bridge
├── plugin.json                     # Antigravity plugin manifest
├── .claude-plugin/                 # Claude Code plugin + marketplace manifests
├── .cursor-plugin/                 # Cursor plugin manifest
├── rules/                          # Budget-capped universal invariants (`rules/AGENTS.md`)
├── skills/                         # Canonical Agent Skills (`skills/<name>/SKILL.md`)
├── scripts/
│   ├── validate.py                 # Zero-dep CI validator + Codex openai.yaml generator
│   └── test_validate.py            # Validator unit tests
└── .github/workflows/ci.yml        # Runs validator and tests on push/PR
```

## Authoring Standard

1. **Prose is last resort.** Escalate recurring issues up: architecture -> types -> lint/CI check -> behavioral test -> prose. Delete prose once a check enforces it.
2. **Keep always-on rules tiny.** `rules/AGENTS.md` holds only cross-cutting invariants that apply to almost every turn, with no YAML frontmatter. Domain workflows and engineering principles belong in `skills/`.
3. **Target skill sizes:**
   - Principle / behavioral shift: ~10–25 lines (< 1.5 KB)
   - Focused protocol: ~1–3 KB
   - Full workflow with guardrails, skip conditions, and reply contract: ~3–7 KB
   - Offload examples/rubrics to `references/` and deterministic tooling to `scripts/`.
4. **Gate explicit skills cleanly.** Add `disable-model-invocation: true` to `SKILL.md` frontmatter for heavy or opinionated workflows, then run `python3 scripts/validate.py --sync-codex` so Codex receives the matching `agents/openai.yaml` policy.

### Minimal `SKILL.md` shape

```markdown
---
name: example-skill
description: One-sentence statement of what this does and when to trigger it.
disable-model-invocation: true
---

# Example Skill

State the goal, hard guardrails, skip conditions, and required proof.

## Output

Name the exact evidence or format to return.
```

## Validation

```bash
python3 scripts/validate.py                # Check manifests, frontmatter, links, budgets, Codex policy
python3 scripts/validate.py --sync-codex   # Generate/prune skills/*/agents/openai.yaml
python3 -m unittest discover -s scripts -p 'test_*.py'
```
