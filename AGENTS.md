# Repo Agent Instructions

Portable skills (`skills/<name>/SKILL.md`) and minimal always-on rules (`rules/AGENTS.md`) for AI coding agents.

## Commands

- Validate structure, links, budgets, and Codex policy: `python3 scripts/validate.py`
- Sync Codex `agents/openai.yaml` files for `disable-model-invocation: true` skills: `python3 scripts/validate.py --sync-codex`
- Run validator tests: `python3 -m unittest discover -s scripts -p 'test_*.py'`

## Non-Negotiables

- **Escalation ladder:** Fix recurring problems in architecture -> types -> lint/CI check -> behavioral test -> prose last. Never keep prose beside a check that enforces the same rule.
- **Anti-rot bar:** Every line in `AGENTS.md` or `rules/` must change a real decision the model would otherwise get wrong often or at high cost. If not, delete it.
- **Progressive disclosure:** Keep `SKILL.md` focused on guardrails, skip conditions, verification bar, and output contract. Move bulk examples into `references/` and deterministic work into `scripts/`.
- **No templates in `skills/`:** Every `skills/<name>/SKILL.md` is live and discoverable by `npx skills` and plugins. Never place root `SKILL.md` or placeholder skills under `skills/`.
- **Single source of truth:** Never hand-duplicate skills or rules across harnesses. `rules/AGENTS.md` must stay plain markdown with no YAML frontmatter (required by Antigravity plugins).
- **Manifest sync:** Keep `name` and `version` identical across `plugin.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, and `.cursor-plugin/plugin.json`.
- **Gate:** Run `python3 scripts/validate.py` before committing. Never raise size budgets to bypass a bloat failure; prune or split into on-demand skills instead.
