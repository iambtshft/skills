# Repo Agent Instructions

Portable skills (`skills/<name>/SKILL.md`) for AI coding agents (`bst` plugin bundle).

## Commands

- Validate manifests, frontmatter, links, budgets, ASCII-only, and Codex policy: `python3 scripts/validate.py`
- Sync Codex `agents/openai.yaml` files for `disable-model-invocation: true` skills: `python3 scripts/validate.py --sync-codex`
- Bump version across all 4 manifests for a release: `python3 scripts/validate.py --set-version X.Y.Z`
- Run validator tests: `python3 -m unittest discover -s scripts -p 'test_*.py'`
- Run skill script tests: `node --test tests/**/*.test.mjs`

## Non-Negotiables

- **Escalation ladder:** Fix recurring problems in architecture -> types -> lint/CI check -> behavioral test -> prose last. Never keep prose beside a check that enforces the same rule.
- **Anti-rot bar:** Every line in `AGENTS.md` (or optional `rules/`) must change a real decision the model would otherwise get wrong often or at high cost. If not, delete it.
- **Progressive disclosure:** Keep `SKILL.md` focused on guardrails, skip conditions, verification bar, and output contract. Move bulk examples into `references/` and deterministic work into `scripts/`.
- **No templates in `skills/`:** Every `skills/<name>/SKILL.md` is live and discoverable by `npx skills` and plugins. Never place root `SKILL.md` or placeholder skills under `skills/`.
- **Single source of truth:** Never hand-duplicate skills across harnesses. If optional `rules/AGENTS.md` is added later, keep it plain markdown with no YAML frontmatter (required by Antigravity plugins).
- **Manifest sync:** Keep `name` (`bst`) and `version` identical across `plugin.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, and `.cursor-plugin/plugin.json`.
- **Gate:** Run `python3 scripts/validate.py` and both test suites before committing. Never raise size budgets to bypass a bloat failure; prune or split into on-demand skills instead.
