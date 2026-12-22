# Adversarial External Grilling & Reviewer Setup

Cross-provider adversarial review catches anchoring and blind spots that a single model misses when grilling its own draft. `/blueprint` works out of the box with zero setup (Tier 1 native cold subagent) and scales cleanly to external reasoning CLIs (Tier 2).

## 1. Execution Tiers & Security Boundary

Resolve the reviewer backend in this order, never crashing when optional tools are absent:

1. **Tier 2: User-owned external CLI (`~/.agents/blueprint.md`, or `%USERPROFILE%\.agents\blueprint.md` on Windows):**
   - **Strict trust boundary:** Load external CLI commands **strictly** from the user's home config file. Never read or execute reviewer commands from a cloned repository's `.agents/` directory.
   - **Intentionally separate from `~/.agents/eyeballing.md`:** Architecture grilling wants code/reasoning models (e.g., Codex, Gemini, Claude reasoning), not vision-tuned UI configs. Never silently reuse `eyeballing.md`.
   - **Cold, read-only, isolated evidence directory:** Stage ONLY the redacted `brief.md` and allowlisted, redacted source excerpts (preserving original `path:line` headers so findings map back to source) inside a fresh OS temp `<review-dir>` outside the repo, and delete `<review-dir>` after reading the reply. Always invoke external CLIs cold (zero session persistence / no `--resume`), strictly read-only, and with CWD set to `<review-dir>` so external tools cannot silently load untrusted repo instructions/hooks or read `.env` and unrelated sensitive files. (Only pass `<repo-root>` if the user explicitly opted into full-repo external reads in `~/.agents/blueprint.md`.)
   - **Banned flags:** Never pass `--dangerously-skip-permissions`, `--yolo`, `--no-sandbox`, or write/shell-enabling flags to external reviewer CLIs.
   - **Standard read-only CLI patterns** (verify exact flags with `<cli> --help` if a version changed; always launch with CWD set to isolated `<review-dir>`):
     - **Codex CLI:** `codex exec -s read-only --ephemeral --skip-git-repo-check -C "<review-dir>"` (brief on stdin)
     - **Claude Code:** `(cd "<review-dir>" && claude -p --tools Read --no-session-persistence --permission-mode plan)` (brief on stdin)
     - **Gemini / Antigravity / custom wrapper:** Non-interactive read-only sandbox mode with CWD set to `<review-dir>` and zero session persistence (e.g., `<wrapper> --cwd "<review-dir>" --prompt-file "<review-dir>/brief.md"`).
   - **Optional 2-model council:** If `council` is configured in `~/.agents/blueprint.md`, run 2 diverse cross-family CLIs blindly in parallel on the exact same brief and synthesize agreements vs. preserved disagreements.
   - **Graceful degradation:** If the primary CLI fails (missing binary, auth, quota, timeout), try configured `fallback`; otherwise degrade to Tier 1 native cold subagent and disclose the fallback in the output header.
2. **Tier 1: Fresh read-only native subagent (zero-config default):**
   - Spawn 1 fresh read-only subagent via the active harness (`Agent` in Claude Code, `invoke_subagent` `research` in Antigravity, `Task` `readonly: true` in Cursor, `spawn_agent` in Codex, `task` in OpenCode).
   - Pass ONLY the cold adversarial brief below (never parent chat history, author preferences, or cheerleading).
3. **Tier 0: Disclosed self-red-team fallback:**
   - Used only when the harness has no subagent tool. Run an explicit inversion pass (steelman the "don't build / simpler boring path" case and attack every assumption) and label the output header: `Single-session self-red-team (no external or cold reviewer)`.

## 2. Cold Adversarial Brief & Parent Cold-Triage

**Strip all persuasion from the brief.** Include only:
1. **Goal & hard constraints:** Problem being solved, platform/perf limits, explicit backcompat posture.
2. **Primary evidence:** Exact `file:line` pointers, relevant interfaces/schemas, and any settled spike/playground verdicts.
3. **Draft options or ADR + PR slices:** Presented neutrally without flagging a favorite.
4. **Adversarial review prompt (soft cap <= 400 words):**
   - Name the #1 hidden assumption, edge case, concurrency/security hazard, or operational failure mode that will break this design.
   - Propose a simpler or more boring alternative if one exists (installed stdlib/packages, fewer seams, deleting scope).
   - Separate open questions into **empirical unknowns** (must spike/measure) vs. **product/owner decisions** (must ask user).
   - Audit seams (flag single-adapter speculative ports), backwards-compatibility boundaries, rollback safety, and whether every PR slice can land green independently.

**Mandatory parent cold-triage:**
- External reviewers frequently overstate edge-case severity or recommend over-engineered guards.
- Verify every cited objection directly against actual `file:line` code before acting.
- Absorb confirmed structural flaws directly into the draft, discard false positives and bloat silently, and surface only genuine unresolved tradeoffs or product calls to the user.

## 3. Configure External Grilling (`/blueprint --setup`)

Normal `/blueprint` runs never block on setup (Tier 1 works out of the box). Run this flow when the user explicitly invokes `/blueprint --setup` or `/blueprint reconfigure`:

1. **Probe installed CLIs and existing config (read-only):**
   - macOS / Linux: check `command -v codex claude gemini agy` and `[ -f "$HOME/.agents/blueprint.md" ]`.
   - Windows (PowerShell): check `foreach ($c in 'codex','claude','gemini','agy') { Get-Command $c -CommandType Application,ExternalScript -ErrorAction SilentlyContinue }` and `Test-Path "$env:USERPROFILE\.agents\blueprint.md"`.
2. **Present findings and ask once (never install packages silently):**
   - List detected CLIs vs. zero-config native cold subagents.
   - **Privacy notice:** Explicitly disclose that external CLI reviewers send the redacted design brief and allowlisted code excerpts staged in `<review-dir>` to third-party AI vendors.
   - Explain that `~/.agents/blueprint.md` is intentionally separate from `~/.agents/eyeballing.md` so non-UI architecture grilling uses reasoning/code models rather than UI-vision configs.
   - Ask which `primary`, `fallback`, and optional `council` (2 cross-family models for high-stakes ADRs) to save.
3. **Write `~/.agents/blueprint.md` after confirmation** (if the harness sandbox blocks writes to `$HOME`, print the exact path and snippet for the user to save manually):

```markdown
# Blueprint External Grill Config

mode: native-subagent          # native-subagent | external-cli
primary: native-subagent       # or: codex | claude | gemini | <read-only command>
fallback: native-subagent      # fallback when primary is unavailable or rate-limited
council: none                  # optional 2-model parallel panel for high-stakes ADRs
```

4. **Verify and stop:** Never print secrets or tokens. Confirm the saved path and settings.
