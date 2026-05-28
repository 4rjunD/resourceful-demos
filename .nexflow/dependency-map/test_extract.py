"""
Tests for the dependency-map extractor.

Run:
    python -m pytest .nexflow/dependency-map/

Strategy:
  * Build small in-memory fixture repos in tmp_path with known dependencies
    and known env-var usage.
  * Run the extractor against the fixture.
  * Assert on the resulting INTEGRATIONS.json payload and the rendered
    markdown.
  * Validate the JSON shape against an explicit schema check.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import pytest

THIS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(THIS_DIR))

import extract  # noqa: E402


# -----------------------------------------------------------------------------
# Fixture helpers
# -----------------------------------------------------------------------------


def _write(path: Path, content: str) -> Path:
    """Write content to path, creating parents as needed."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    return path


def _service(payload: Dict[str, Any], name: str) -> Dict[str, Any]:
    """Look up one service in the rendered JSON payload."""
    for svc in payload["services"]:
        if svc["name"] == name:
            return svc
    raise AssertionError(f"service {name!r} not in payload")


def _run(tmp_path: Path) -> Dict[str, Any]:
    """Run the extractor against tmp_path and return the JSON payload."""
    out_dir = tmp_path / ".nexflow" / "dependency-map" / "output"
    md_path = tmp_path / "INTEGRATIONS.md"
    return extract.run(tmp_path, out_dir, md_path)


# -----------------------------------------------------------------------------
# Manifest parsing tests
# -----------------------------------------------------------------------------


def test_parses_package_json(tmp_path: Path) -> None:
    _write(
        tmp_path / "package.json",
        json.dumps(
            {
                "name": "demo",
                "dependencies": {"openai": "^4.0.0", "@supabase/supabase-js": "^2.0.0"},
                "devDependencies": {"typescript": "^5"},
            }
        ),
    )
    deps = extract.collect_dependencies(tmp_path)
    names = {d.name: d for d in deps}
    assert "openai" in names
    assert names["openai"].version == "^4.0.0"
    assert "@supabase/supabase-js" in names
    assert names["typescript"].dev is True


def test_parses_requirements_txt(tmp_path: Path) -> None:
    _write(
        tmp_path / "requirements.txt",
        "anthropic==0.71.0\n# comment\nopenai>=1.0\nstripe[webhook]~=8.0\n-e .\n",
    )
    deps = extract.collect_dependencies(tmp_path)
    versions = {d.name: d.version for d in deps}
    assert versions["anthropic"] == "==0.71.0"
    assert versions["openai"] == ">=1.0"
    assert versions["stripe"] == "~=8.0"


def test_parses_pyproject_toml(tmp_path: Path) -> None:
    _write(
        tmp_path / "pyproject.toml",
        """
[project]
name = "demo"
dependencies = [
  "anthropic>=0.40",
  "supabase>=2.0",
  "boto3",
]
""".strip(),
    )
    deps = extract.collect_dependencies(tmp_path)
    names = {d.name for d in deps}
    assert {"anthropic", "supabase", "boto3"} <= names


def test_parses_cargo_toml(tmp_path: Path) -> None:
    _write(
        tmp_path / "Cargo.toml",
        """
[package]
name = "demo"

[dependencies]
tokio = "1.0"
reqwest = { version = "0.11", features = ["json"] }
""".strip(),
    )
    deps = extract.collect_dependencies(tmp_path)
    names = {d.name: d.version for d in deps}
    assert names.get("tokio") == "1.0"
    assert names.get("reqwest") == "0.11"


def test_parses_go_mod(tmp_path: Path) -> None:
    _write(
        tmp_path / "go.mod",
        """
module example.com/demo

go 1.21

require (
    github.com/aws/aws-sdk-go v1.45.0
    github.com/stripe/stripe-go/v76 v76.0.0
    golang.org/x/sys v0.1.0 // indirect
)
""".strip(),
    )
    deps = extract.collect_dependencies(tmp_path)
    names = {d.name for d in deps}
    assert "github.com/aws/aws-sdk-go" in names
    assert "github.com/stripe/stripe-go/v76" in names
    # indirect deps are skipped
    assert "golang.org/x/sys" not in names


def test_parses_gemfile(tmp_path: Path) -> None:
    _write(
        tmp_path / "Gemfile",
        """
source "https://rubygems.org"
gem "rails", "~> 7.0"
gem "stripe"
""".strip(),
    )
    deps = extract.collect_dependencies(tmp_path)
    names = {d.name: d.version for d in deps}
    assert names["rails"] == "~> 7.0"
    assert names["stripe"] == "*"


def test_parses_composer_json(tmp_path: Path) -> None:
    _write(
        tmp_path / "composer.json",
        json.dumps(
            {
                "require": {"php": "^8.1", "twilio/sdk": "^7.0"},
                "require-dev": {"phpunit/phpunit": "^10"},
            }
        ),
    )
    deps = extract.collect_dependencies(tmp_path)
    names = {d.name for d in deps}
    assert "twilio/sdk" in names
    assert "phpunit/phpunit" in names
    assert "php" not in names


# -----------------------------------------------------------------------------
# Env-var scanning tests
# -----------------------------------------------------------------------------


def test_scans_node_env_vars(tmp_path: Path) -> None:
    _write(
        tmp_path / "src" / "api.ts",
        'const key = process.env.OPENAI_API_KEY;\nconst u = process.env["SUPABASE_URL"];\n',
    )
    hits = extract.scan_env_vars(tmp_path)
    assert "OPENAI_API_KEY" in hits
    assert "SUPABASE_URL" in hits
    assert hits["OPENAI_API_KEY"][0].file.endswith("api.ts")


def test_scans_python_env_vars(tmp_path: Path) -> None:
    _write(
        tmp_path / "src" / "app.py",
        'import os\nx = os.environ.get("STRIPE_SECRET_KEY")\ny = os.environ["RESEND_API_KEY"]\nz = os.getenv("SENTRY_DSN")\n',
    )
    hits = extract.scan_env_vars(tmp_path)
    assert {"STRIPE_SECRET_KEY", "RESEND_API_KEY", "SENTRY_DSN"} <= set(hits)


def test_scans_vite_env_vars(tmp_path: Path) -> None:
    _write(
        tmp_path / "src" / "app.tsx",
        "const url = import.meta.env.VITE_SUPABASE_URL;\n",
    )
    hits = extract.scan_env_vars(tmp_path)
    assert "VITE_SUPABASE_URL" in hits


def test_skip_dirs_are_ignored(tmp_path: Path) -> None:
    # Manifest inside node_modules should not be picked up.
    _write(
        tmp_path / "node_modules" / "foo" / "package.json",
        json.dumps({"dependencies": {"poisoned": "1.0.0"}}),
    )
    _write(
        tmp_path / "package.json",
        json.dumps({"dependencies": {"clean": "1.0.0"}}),
    )
    deps = extract.collect_dependencies(tmp_path)
    names = {d.name for d in deps}
    assert "clean" in names
    assert "poisoned" not in names


# -----------------------------------------------------------------------------
# Service-matching tests
# -----------------------------------------------------------------------------


def test_matches_supabase_via_dependency(tmp_path: Path) -> None:
    _write(
        tmp_path / "package.json",
        json.dumps({"dependencies": {"@supabase/supabase-js": "^2.90.1"}}),
    )
    payload = _run(tmp_path)
    svc = _service(payload, "Supabase")
    assert svc["category"] == "data"
    assert svc["risk_tier"] == "data-handling"
    assert any("@supabase/supabase-js" in d for d in svc["matched_dependencies"])


def test_matches_via_env_var_only(tmp_path: Path) -> None:
    # No dep manifest, only an env-var reference. Should still match Sentry.
    _write(
        tmp_path / "src" / "init.ts",
        "const dsn = process.env.SENTRY_DSN;\n",
    )
    payload = _run(tmp_path)
    svc = _service(payload, "Sentry")
    assert "SENTRY_DSN" in svc["env_vars_consumed"]


def test_code_sites_capped_at_three(tmp_path: Path) -> None:
    # Five references should produce exactly three code_sites for the service.
    contents = "\n".join(f"const x{i} = process.env.OPENAI_API_KEY;" for i in range(5))
    _write(tmp_path / "src" / "many.ts", contents)
    _write(
        tmp_path / "package.json",
        json.dumps({"dependencies": {"openai": "^6.0.0"}}),
    )
    payload = _run(tmp_path)
    svc = _service(payload, "OpenAI")
    assert len(svc["code_sites"]) <= 3
    assert svc["env_vars_consumed"] == ["OPENAI_API_KEY"]


def test_multiple_services_detected(tmp_path: Path) -> None:
    _write(
        tmp_path / "package.json",
        json.dumps(
            {
                "dependencies": {
                    "@supabase/supabase-js": "^2.0.0",
                    "openai": "^6.0.0",
                    "stripe": "^14.0.0",
                    "@sentry/nextjs": "^7.0.0",
                }
            }
        ),
    )
    _write(
        tmp_path / "src" / "app.ts",
        (
            "const k = process.env.OPENAI_API_KEY;\n"
            "const s = process.env.STRIPE_SECRET_KEY;\n"
            "const t = process.env.TWILIO_AUTH_TOKEN;\n"
        ),
    )
    payload = _run(tmp_path)
    names = {s["name"] for s in payload["services"]}
    assert {"Supabase", "OpenAI", "Stripe", "Sentry", "Twilio"} <= names


# -----------------------------------------------------------------------------
# Schema validation
# -----------------------------------------------------------------------------


REQUIRED_PAYLOAD_KEYS = {
    "schema_version",
    "repo",
    "generator",
    "deliverable",
    "summary",
    "services",
    "dependencies",
    "env_vars",
}
REQUIRED_SERVICE_KEYS = {
    "name",
    "category",
    "how_invoked",
    "risk_tier",
    "description",
    "env_vars_consumed",
    "matched_dependencies",
    "code_sites",
}
REQUIRED_DEP_KEYS = {"name", "version", "manifest", "dev"}
ALLOWED_RISK_TIERS = {"data-handling", "cosmetic"}
ALLOWED_HOW_INVOKED = {"sdk", "rest", "webhook", "cli"}
ALLOWED_CATEGORIES = {
    "auth",
    "comms",
    "data",
    "ai",
    "infra",
    "observability",
    "analytics",
    "search",
    "crm",
    "meeting",
    "project",
}


def _validate_schema(payload: Dict[str, Any]) -> List[str]:
    """Return a list of schema violations. Empty list means valid."""
    errors: List[str] = []
    missing = REQUIRED_PAYLOAD_KEYS - set(payload)
    if missing:
        errors.append(f"missing top-level keys: {sorted(missing)}")

    summary = payload.get("summary", {})
    for key in ("services", "dependencies", "env_vars"):
        if not isinstance(summary.get(key), int):
            errors.append(f"summary.{key} must be int")

    for svc in payload.get("services", []):
        svc_missing = REQUIRED_SERVICE_KEYS - set(svc)
        if svc_missing:
            errors.append(f"service {svc.get('name', '?')} missing {sorted(svc_missing)}")
        if svc.get("risk_tier") not in ALLOWED_RISK_TIERS:
            errors.append(f"service {svc.get('name')} bad risk_tier {svc.get('risk_tier')}")
        if svc.get("how_invoked") not in ALLOWED_HOW_INVOKED:
            errors.append(f"service {svc.get('name')} bad how_invoked {svc.get('how_invoked')}")
        if svc.get("category") not in ALLOWED_CATEGORIES:
            errors.append(f"service {svc.get('name')} bad category {svc.get('category')}")
        if not isinstance(svc.get("env_vars_consumed"), list):
            errors.append(f"service {svc.get('name')} env_vars_consumed must be list")
        if not isinstance(svc.get("code_sites"), list):
            errors.append(f"service {svc.get('name')} code_sites must be list")
        if len(svc.get("code_sites", [])) > 3:
            errors.append(f"service {svc.get('name')} has more than 3 code_sites")

    for dep in payload.get("dependencies", []):
        dep_missing = REQUIRED_DEP_KEYS - set(dep)
        if dep_missing:
            errors.append(f"dependency {dep.get('name', '?')} missing {sorted(dep_missing)}")
    return errors


def test_json_schema_is_valid_on_empty_repo(tmp_path: Path) -> None:
    payload = _run(tmp_path)
    errors = _validate_schema(payload)
    assert errors == [], errors
    assert payload["summary"]["services"] == 0


def test_json_schema_is_valid_on_populated_repo(tmp_path: Path) -> None:
    _write(
        tmp_path / "package.json",
        json.dumps(
            {
                "dependencies": {
                    "@supabase/supabase-js": "^2.0.0",
                    "openai": "^6.0.0",
                }
            }
        ),
    )
    _write(
        tmp_path / "src" / "app.ts",
        "const k = process.env.OPENAI_API_KEY;\n",
    )
    payload = _run(tmp_path)
    errors = _validate_schema(payload)
    assert errors == [], errors


def test_markdown_renders_sections(tmp_path: Path) -> None:
    _write(
        tmp_path / "package.json",
        json.dumps({"dependencies": {"stripe": "^14.0.0"}}),
    )
    _run(tmp_path)
    md = (tmp_path / "INTEGRATIONS.md").read_text(encoding="utf-8")
    assert "# Integration map for" in md
    assert "## Infrastructure and hosting" in md
    assert "Stripe" in md
    assert "Foundation Agreement Phase 1" in md


def test_markdown_no_voice_violations(tmp_path: Path) -> None:
    # Run against a populated fixture and verify the rendered prose stays
    # within the NexFlow voice guide. Auto-fail patterns: em dashes and
    # the "Not X, but Y" rhetorical pattern.
    _write(
        tmp_path / "package.json",
        json.dumps(
            {
                "dependencies": {
                    "@supabase/supabase-js": "^2.0.0",
                    "openai": "^6.0.0",
                    "stripe": "^14.0.0",
                }
            }
        ),
    )
    _run(tmp_path)
    md = (tmp_path / "INTEGRATIONS.md").read_text(encoding="utf-8")
    assert "—" not in md, "em dash detected in rendered markdown"
    lowered = md.lower()
    assert "not consulting, but" not in lowered
    assert "not saas, but" not in lowered


def test_output_files_written(tmp_path: Path) -> None:
    _write(tmp_path / "package.json", json.dumps({"dependencies": {"openai": "^6.0.0"}}))
    payload = _run(tmp_path)
    assert (tmp_path / "INTEGRATIONS.md").exists()
    json_path = tmp_path / ".nexflow" / "dependency-map" / "output" / "INTEGRATIONS.json"
    assert json_path.exists()
    on_disk = json.loads(json_path.read_text(encoding="utf-8"))
    assert on_disk["summary"]["services"] == payload["summary"]["services"]


def test_dependency_dev_flag(tmp_path: Path) -> None:
    _write(
        tmp_path / "package.json",
        json.dumps(
            {
                "dependencies": {"openai": "^6.0.0"},
                "devDependencies": {"typescript": "^5"},
            }
        ),
    )
    payload = _run(tmp_path)
    deps = {d["name"]: d for d in payload["dependencies"]}
    assert deps["openai"]["dev"] is False
    assert deps["typescript"]["dev"] is True


def test_cli_entry_point(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    _write(
        tmp_path / "package.json",
        json.dumps({"dependencies": {"@anthropic-ai/sdk": "^0.71.2"}}),
    )
    out_dir = tmp_path / "out"
    rc = extract.main(
        [
            "--root",
            str(tmp_path),
            "--output",
            str(out_dir),
            "--markdown",
            str(tmp_path / "INTEGRATIONS.md"),
        ]
    )
    assert rc == 0
    captured = capsys.readouterr()
    assert "wrote" in captured.out
    assert (out_dir / "INTEGRATIONS.json").exists()


def test_dependency_categories_grouped(tmp_path: Path) -> None:
    # Two AI services and one data service should produce ordered output.
    _write(
        tmp_path / "package.json",
        json.dumps(
            {
                "dependencies": {
                    "@anthropic-ai/sdk": "^0.71.0",
                    "openai": "^6.0.0",
                    "@supabase/supabase-js": "^2.0.0",
                }
            }
        ),
    )
    payload = _run(tmp_path)
    # Services list is sorted by (category, name).
    categories = [s["category"] for s in payload["services"]]
    assert categories == sorted(categories)
