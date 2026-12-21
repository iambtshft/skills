# Multi-Harness Reviewer Dispatch & Onboarding

`/eyeballing` works out of the box with zero configuration and optionally scales to multi-model external CLI councils when the user wants cross-family scoring.

## 1. Execution Tiers & Graceful Fallback

Resolve the reviewer backend in this order, never crashing when optional tools are absent:

1. **Tier 2 — User-configured external CLI council (`~/.agents/eyeballing.md`, `%USERPROFILE%\.agents\eyeballing.md` on Windows, or `.agents/eyeballing.md`):**
   - Active only when the config file exists and its declared CLI(s) are available on `PATH`.
   - Always invoke reviewers cold (no `--resume` / `--keep-session`), read-only, with working directory set to the isolated evidence directory so source code and prior rounds cannot leak.
   - **Quota / rate-limit fallback:** If the configured primary model fails due to quota or rate limit, immediately run the configured `fallback` (prefer 2 parallel diverse reviewers over silently downgrading to a single weaker model), aggregate their scores (`Category | Model A | Model B | Mean | Spread`), cold-triage disagreements against the pixels, and disclose the fallback in the report header.
2. **Tier 1 — Native cold subagent(s) (zero-config default):**
   - Spawn 1 (Cold review / Standard polish) or 2 parallel (Heavy / Rework) fresh read-only vision-capable subagents via the active harness:
     - **Claude Code:** `Agent` (`subagent_type: "general-purpose"`, read-only brief)
     - **Antigravity:** `invoke_subagent` (`TypeName: "research"`)
     - **Cursor:** `Task` (`readonly: true`)
     - **Codex:** `spawn_agent`
     - **OpenCode:** `task` (`subagent_type: "general"`)
   - Pass ONLY the Context Card, rubric prompt from [rubric.md](rubric.md), and paths inside the isolated evidence directory.
3. **Tier 0 — Single-session self-review fallback:**
   - Used when the user requests `self`, or when the harness has no vision-capable subagent tool.
   - Follow the exact same Context Card, boards, and 8-category rubric, and label the output header: `Single-session self-review (not blind-isolated)`.

## 2. First-Run Pre-Check & Reconfigure (`/eyeballing setup`)

Triggered automatically on the first run when `~/.agents/eyeballing.md` does not exist yet (unless the caller asked for an immediate `self` check or to skip setup), or explicitly via `/eyeballing setup` / `/eyeballing reconfigure`.

1. **Run the single pre-check command (read-only):**
   ```sh
   node scripts/compose-board.mjs probe
   ```
   This reports:
   - `board`: `magick`, `ffmpeg`, `ffprobe`, and resolved system `font`.
   - `clis`: which external vision CLIs exist on `PATH` (`claude`, `codex`, `agy`, `gemini`). Also check whether the user already uses a local consult wrapper if mentioned.
   - `config`: whether `~/.agents/eyeballing.md` exists.
   - `missingOptional`: missing optional deps (`imagemagick`, `ffmpeg`) with exact impact and OS install commands.
2. **Present findings and ask once (never install packages silently):**
   - **Board dependencies:** If `imagemagick` or `ffmpeg` is missing, summarize the exact impact (`imagemagick` enables stitched labeled boards; `ffmpeg` enables `6x3` motion sheets) and ask whether to install them (giving the OS-appropriate command: `brew install imagemagick ffmpeg` on macOS, `sudo apt install imagemagick ffmpeg` on Linux, or `winget install ImageMagick.ImageMagick Gyan.FFmpeg` on Windows) or proceed with individual-panel fallback (`fallback-copy`).
   - **Reviewer backend:** Recommend **Tier 1 (native cold subagents)** if no external CLIs are installed or the user prefers zero extra setup; if external vision CLIs are installed, offer a clean primary + quota-limit fallback council (or native subagents).
   - **Default preferences:** Confirm default `target_score` (default `8.5`) and default viewport preference (`auto` recommended).
3. **Write `~/.agents/eyeballing.md` after confirmation** (so future runs skip this setup flow automatically):

```markdown
# Eyeballing Reviewer Config

mode: native-subagent          # native-subagent | external-cli
primary: native-subagent       # or: <cli + model/effort or wrapper command>
fallback: self-review          # or: <parallel secondary CLI(s) | native-subagent>
council: none                  # optional 2-model parallel panel for rework/heavy runs
board_mode: auto               # auto (magick -> ffmpeg -> fallback-copy) | individual-only
target_score: 8.5
viewports: auto                # auto | desktop | mobile
```

4. **Verify and continue:** Never print secrets or tokens. If this pre-check was triggered by a real `/eyeballing` task (not standalone `/eyeballing setup`), immediately proceed into Phase 1 with the saved settings. If a configured binary later disappears from `PATH`, degrade gracefully to Tier 1 native subagents or `fallback-copy` with a one-line notice pointing to `/eyeballing setup`.
