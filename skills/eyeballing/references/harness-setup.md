# Multi-Harness Reviewer Dispatch & Onboarding

`/eyeballing` works out of the box with zero configuration and optionally scales to multi-model external CLI councils when the user wants cross-family scoring.

## 1. Execution Tiers & Security Boundary

Resolve the reviewer backend in this order, never crashing when optional tools are absent:

1. **Tier 2: User-owned external CLI config (`~/.agents/eyeballing.md`, or `%USERPROFILE%\.agents\eyeballing.md` on Windows):**
   - **Strict trust boundary:** Load external CLI commands **only** from the user's home config file. Never read or execute reviewer commands from a cloned repository's `.agents/` directory.
   - Always invoke external reviewers **cold** (no `--resume` / `--keep-session`), **strictly read-only**, and scoped to the isolated evidence directory.
   - **Banned flags:** Never pass `--dangerously-skip-permissions`, `--yolo`, `--no-sandbox`, or write/shell-enabling flags to reviewer CLIs.
   - **Standard read-only CLI patterns** (always launch with CWD set to `<evidence-dir>` so repo `CLAUDE.md`, hooks, and source files stay isolated; verify exact flags via `<cli> --help` if a version changed):
     - **Claude Code:** `(cd "<evidence-dir>" && claude -p --tools Read --no-session-persistence --permission-mode plan)` (prompt on stdin referencing image filenames in `<evidence-dir>`)
     - **Codex CLI:** `codex exec -s read-only --ephemeral --skip-git-repo-check -i "<evidence-dir>/ui-01.png" -C "<evidence-dir>"` (prompt on stdin)
     - **Gemini / Antigravity / custom wrapper:** Run with CWD set to `<evidence-dir>` in read-only / sandbox mode, with zero session persistence.
   - **Quota / rate-limit fallback:** If the configured primary model fails due to quota or rate limit, run the configured `fallback` (prefer 2 parallel diverse reviewers over silently downgrading to a single weaker model), aggregate scores (`Category | Model A | Model B | Mean | Spread`), cold-triage disagreements against pixels, and disclose the fallback in the report header.
2. **Tier 1: Native cold subagent(s) (zero-config default):**
   - Spawn 1 (Cold review / polish) or 2 parallel (rework or multi-screen runs) fresh read-only vision-capable subagents via the active harness:
     - **Claude Code:** `Agent` (`subagent_type: "general-purpose"`, read-only brief)
     - **Antigravity:** `invoke_subagent` (`TypeName: "research"`)
     - **Cursor:** `Task` (`readonly: true`)
     - **Codex:** `spawn_agent`
     - **OpenCode:** `task` (`subagent_type: "general"`)
   - Pass ONLY the Context Card, rubric prompt from [rubric.md](rubric.md), and absolute image paths inside the isolated evidence directory.
3. **Tier 0: Single-session self-review fallback:**
   - Used when the user requests `self`, or when the harness has no vision-capable subagent tool.
   - Follow the exact same Context Card, boards, and 8-category rubric, and label the output header: `Single-session self-review (not blind-isolated)`.

## 2. First-Run Pre-Check & Reconfigure (`/eyeballing setup`)

Triggered automatically on the first run when `~/.agents/eyeballing.md` does not exist yet (unless the caller asked for a quick `self` check with supplied screenshots, or asked to skip setup), or explicitly via `/eyeballing setup` / `/eyeballing reconfigure`.

1. **Run the single pre-check command (read-only):**
   ```sh
   node "<skill-dir>/scripts/compose-board.mjs" probe
   ```
   This reports:
   - `board`: `magick`, `ffmpeg`, `ffprobe`, and resolved system `font`.
   - `clis`: which external vision CLIs exist on `PATH` (`claude`, `codex`, `agy`, `gemini`).
   - `config`: whether user-owned `~/.agents/eyeballing.md` exists.
   - `missingOptional`: missing optional deps (`imagemagick`, `ffmpeg`) with exact impact and OS install commands.
2. **Present findings and ask once (never install packages silently):**
   - **Board dependencies:** If `imagemagick` (or a system font) or `ffmpeg` is missing, explain the impact (`imagemagick` + font enables stitched labeled boards; `ffmpeg` enables `6x3` motion sheets) and ask whether to install them (`brew install imagemagick ffmpeg` on macOS, `sudo apt install imagemagick fonts-dejavu-core ffmpeg` on Linux, `winget install ImageMagick.ImageMagick Gyan.FFmpeg` on Windows) or proceed with labeled individual-file fallback (`fallback-copy`).
   - **Reviewer backend & privacy notice:** Recommend **Tier 1 (native cold subagents)** if no external CLIs are installed or the user wants zero extra setup. If external CLIs are installed, explicitly note that external CLI reviewers send captured UI screenshots to those third-party AI vendors, then ask which primary + fallback backend to save.
   - **Default preferences:** Confirm default `target_score` (`8.5`) and default viewport preference (`auto`).
3. **Write `~/.agents/eyeballing.md` after confirmation** (if the harness sandbox blocks writes to `$HOME`, tell the user the exact path and snippet to save manually):

```markdown
# Eyeballing Reviewer Config

mode: native-subagent          # native-subagent | external-cli
primary: native-subagent       # or: claude | codex | <read-only command>
fallback: self-review          # or: <parallel secondary CLI(s) | native-subagent>
council: none                  # optional 2-model parallel panel for rework/heavy runs
board_mode: auto               # auto (magick+font -> fallback-copy) | individual-only
target_score: 8.5
viewports: auto                # auto | desktop | mobile
```

4. **Verify and continue:** Never print secrets or tokens. If triggered by a real `/eyeballing` task (not standalone `/eyeballing setup`), immediately proceed into Section 1 with the saved settings. If a configured binary later disappears from `PATH`, degrade gracefully to Tier 1 native subagents or `fallback-copy` with a one-line notice pointing to `/eyeballing setup`.
