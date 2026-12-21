from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path

import validate


def _write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def _seed_valid_repo(root: Path) -> None:
    (root / "AGENTS.md").write_text("# Agents\n\nShort instructions.\n", encoding="utf-8")
    (root / "CLAUDE.md").write_text("@AGENTS.md\n", encoding="utf-8")
    (root / "README.md").write_text("# Skills\n", encoding="utf-8")
    (root / "skills").mkdir()

    _write_json(root / "plugin.json", {"name": "bst", "version": "0.1.0", "description": "test"})
    _write_json(
        root / ".claude-plugin" / "plugin.json",
        {"name": "bst", "version": "0.1.0", "description": "test"},
    )
    _write_json(
        root / ".claude-plugin" / "marketplace.json",
        {
            "name": "test-mkt",
            "metadata": {"version": "0.1.0"},
            "plugins": [{"name": "bst", "version": "0.1.0", "source": "./"}],
        },
    )
    _write_json(
        root / ".cursor-plugin" / "plugin.json",
        {"name": "bst", "version": "0.1.0", "skills": "./skills/"},
    )


class ValidateTests(unittest.TestCase):
    def test_empty_valid_repo_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            errors, _ = validate.validate_repo(root)
            self.assertEqual(errors, [])

    def test_rejects_root_skill_md(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            (root / "SKILL.md").write_text("---\nname: x\ndescription: y\n---\n", encoding="utf-8")
            errors, _ = validate.validate_repo(root)
            self.assertTrue(any("short-circuits" in e for e in errors))

    def test_rejects_oversized_agents_md(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            (root / "AGENTS.md").write_text("line\n" * (validate.MAX_AGENTS_LINES + 1), encoding="utf-8")
            errors, _ = validate.validate_repo(root)
            self.assertTrue(any("AGENTS.md exceeds line budget" in e for e in errors))

    def test_rejects_claude_md_drift(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            (root / "CLAUDE.md").write_text("# Duplicate rules\n", encoding="utf-8")
            errors, _ = validate.validate_repo(root)
            self.assertTrue(any("@AGENTS.md" in e for e in errors))

    def test_rejects_unknown_antigravity_plugin_key_and_version_mismatch(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            _write_json(
                root / "plugin.json",
                {"name": "bst", "version": "0.2.0", "description": "test", "keywords": ["bad"]},
            )
            errors, _ = validate.validate_repo(root)
            self.assertTrue(any("unknown top-level keys" in e for e in errors))
            self.assertTrue(any("version" in e and "does not match" in e for e in errors))
            self.assertTrue(any("metadata.version" in e for e in errors))

    def test_rejects_frontmatter_in_rules_agents_md_and_over_budget_rules(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            (root / "rules").mkdir()
            (root / "rules" / "AGENTS.md").write_text(
                "---\ntrigger: always_on\n---\n" + ("rule\n" * validate.MAX_RULES_LINES),
                encoding="utf-8",
            )
            errors, _ = validate.validate_repo(root)
            self.assertTrue(any("must not have YAML frontmatter" in e for e in errors))
            self.assertTrue(any("rules/ exceeds line budget" in e for e in errors))

    def test_validates_skill_frontmatter_links_and_codex_sync(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            skill_dir = root / "skills" / "demo-skill"
            (skill_dir / "references").mkdir(parents=True)
            (skill_dir / "references" / "guide.md").write_text("# Guide\n", encoding="utf-8")
            (skill_dir / "SKILL.md").write_text(
                "---\n"
                "name: demo-skill\n"
                "description: >-\n"
                "  Multiline description that triggers on demo.\n"
                "disable-model-invocation: true\n"
                "---\n\n"
                "See [guide](references/guide.md) and `[ignored](missing.md)`.\n\n"
                "```markdown\n[ignored-fence](also-missing.md)\n```\n",
                encoding="utf-8",
            )

            errors, _ = validate.validate_repo(root, sync_codex=False)
            self.assertEqual(len(errors), 1)
            self.assertIn("missing Codex policy", errors[0])

            errors, notes = validate.validate_repo(root, sync_codex=True)
            self.assertEqual(errors, [])
            self.assertEqual(notes, ["created skills/demo-skill/agents/openai.yaml"])

            errors, _ = validate.validate_repo(root, sync_codex=False)
            self.assertEqual(errors, [])

            (skill_dir / "SKILL.md").write_text(
                "---\nname: demo-skill\ndescription: Auto-triggered now.\n---\n",
                encoding="utf-8",
            )
            errors, _ = validate.validate_repo(root, sync_codex=False)
            self.assertTrue(any("stale generated Codex policy" in e for e in errors))

            errors, notes = validate.validate_repo(root, sync_codex=True)
            self.assertEqual(errors, [])
            self.assertEqual(notes, ["removed skills/demo-skill/agents/openai.yaml"])
            self.assertFalse((skill_dir / "agents").exists())

    def test_detects_broken_link_skill_escape_commented_codex_and_name_mismatch(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            skill_dir = root / "skills" / "folder-name"
            (skill_dir / "agents").mkdir(parents=True)
            (skill_dir / "agents" / "openai.yaml").write_text(
                "policy:\n  # allow_implicit_invocation: false\n",
                encoding="utf-8",
            )
            (skill_dir / "SKILL.md").write_text(
                "---\nname: other-name\ndescription: Broken skill.\ndisable-model-invocation: true\n---\n"
                "See [missing](references/nope.md) and [escape](../../README.md).\n",
                encoding="utf-8",
            )
            errors, _ = validate.validate_repo(root)
            self.assertTrue(any("does not match folder" in e for e in errors))
            self.assertTrue(any("broken relative link" in e for e in errors))
            self.assertTrue(any("escapes skill directory" in e for e in errors))
            self.assertTrue(any("missing active 'policy: allow_implicit_invocation: false'" in e for e in errors))

    def test_rejects_symlinked_agents_dir_before_mutating(self) -> None:
        with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory() as outside:
            root = Path(tmp)
            _seed_valid_repo(root)
            skill_dir = root / "skills" / "demo-skill"
            skill_dir.mkdir()
            (skill_dir / "SKILL.md").write_text(
                "---\nname: demo-skill\ndescription: Demo.\ndisable-model-invocation: true\n---\n",
                encoding="utf-8",
            )
            try:
                os.symlink(outside, skill_dir / "agents")
            except OSError:
                self.skipTest("symlinks unavailable in this environment")
            errors, notes = validate.validate_repo(root, sync_codex=True)
            self.assertTrue(any("symlinked agents/" in e for e in errors))
            self.assertEqual(notes, [])
            self.assertFalse((Path(outside) / "openai.yaml").exists())

    def test_rejects_non_ascii_characters(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            (root / "README.md").write_text("Range: 1\u20132 \u2014 bad\n", encoding="utf-8")
            errors, _ = validate.validate_repo(root)
            self.assertTrue(any("U+2013" in e and "README.md:1:" in e for e in errors))
            self.assertTrue(any("U+2014" in e and "README.md:1:" in e for e in errors))

    def test_set_manifest_version_updates_all_manifests_in_lockstep(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _seed_valid_repo(root)
            notes = validate.set_manifest_version(root, "0.2.0")
            self.assertEqual(len(notes), 4)
            errors, _ = validate.validate_repo(root)
            self.assertEqual(errors, [])
            mkt = json.loads((root / ".claude-plugin" / "marketplace.json").read_text(encoding="utf-8"))
            self.assertEqual(mkt["metadata"]["version"], "0.2.0")
            self.assertEqual(mkt["plugins"][0]["version"], "0.2.0")
            with self.assertRaises(ValueError):
                validate.set_manifest_version(root, "v0.2.0")


if __name__ == "__main__":
    unittest.main()
