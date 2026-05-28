"""
Dependency and integration map extractor.

Walks a repository. Collects direct dependencies from common package
manifests. Collects distinct env-var references in source code. Matches
the union against a catalogue of known third-party services.

Output:
  * INTEGRATIONS.json at .nexflow/dependency-map/output/INTEGRATIONS.json
  * INTEGRATIONS.md at the repo root

Run:
    python .nexflow/dependency-map/extract.py
    python .nexflow/dependency-map/extract.py --root /path/to/repo
    python .nexflow/dependency-map/extract.py --output /tmp/out

Author: NexFlow fleet (Foundation Agreement Phase 1, Deliverable #5)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

# Source-code extensions we scan for env-var references.
SOURCE_EXTENSIONS: Tuple[str, ...] = (
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".py",
    ".rb",
    ".go",
    ".rs",
    ".php",
    ".java",
    ".kt",
    ".sh",
)

# Directories to skip when walking the tree.
SKIP_DIRS: Tuple[str, ...] = (
    ".git",
    "node_modules",
    ".next",
    ".nuxt",
    "dist",
    "build",
    "out",
    ".turbo",
    ".cache",
    "venv",
    ".venv",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    "coverage",
    ".vercel",
    "target",
    ".gradle",
    "vendor",
    # The extractor itself lives under .nexflow/ and its fixtures contain
    # service-shaped strings. Skip the whole tree so we never self-match.
    ".nexflow",
)

# Regex patterns to extract env-var names from source code.
ENV_PATTERNS: Tuple[re.Pattern[str], ...] = (
    re.compile(r"process\.env\.([A-Z_][A-Z0-9_]*)"),
    re.compile(r"process\.env\[\s*['\"]([A-Z_][A-Z0-9_]*)['\"]\s*\]"),
    re.compile(r"import\.meta\.env\.(VITE_[A-Z0-9_]+)"),
    re.compile(r"os\.environ\.get\(\s*['\"]([A-Z_][A-Z0-9_]*)['\"]"),
    re.compile(r"os\.environ\[\s*['\"]([A-Z_][A-Z0-9_]*)['\"]\s*\]"),
    re.compile(r"os\.getenv\(\s*['\"]([A-Z_][A-Z0-9_]*)['\"]"),
    re.compile(r"ENV\[\s*['\"]([A-Z_][A-Z0-9_]*)['\"]\s*\]"),  # Ruby
    re.compile(r"os\.Getenv\(\s*['\"]([A-Z_][A-Z0-9_]*)['\"]"),  # Go
    re.compile(r"std::env::var\(\s*['\"]([A-Z_][A-Z0-9_]*)['\"]"),  # Rust
)


# -----------------------------------------------------------------------------
# Service catalogue
# -----------------------------------------------------------------------------
#
# Each entry maps a service to:
#   * category: auth | comms | data | ai | infra | observability | analytics | search | crm | meeting | project
#   * env_prefixes: substrings (case-insensitive) we look for in env-var names
#   * deps: substrings we look for in dependency names
#   * how_invoked: sdk | rest | webhook | cli (best-effort default)
#   * risk_tier: "data-handling" if the service touches client PII or business
#       data; "cosmetic" if its absence would only affect UI / DX / observability
#   * description: one-line plain-language summary for the rendered doc
#
# Heuristics intentionally use substring rather than exact match so we catch
# scoped npm packages (e.g. @supabase/supabase-js) and Python extras
# (e.g. anthropic[bedrock]).

SERVICE_CATALOGUE: List[Dict[str, Any]] = [
    {
        "name": "Supabase",
        "category": "data",
        "env_prefixes": ["SUPABASE_", "NEXT_PUBLIC_SUPABASE_", "VITE_SUPABASE_"],
        "deps": ["@supabase/", "supabase-py", "supabase"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": (
            "Postgres-backed platform that bundles database, authentication, "
            "storage, and realtime channels. Used as the primary data store "
            "and identity provider."
        ),
    },
    {
        "name": "Stripe",
        "category": "infra",
        "env_prefixes": ["STRIPE_", "NEXT_PUBLIC_STRIPE_"],
        "deps": ["stripe"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Payment processing and subscription billing.",
    },
    {
        "name": "Twilio",
        "category": "comms",
        "env_prefixes": ["TWILIO_"],
        "deps": ["twilio"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "SMS, voice, WhatsApp, and email messaging APIs.",
    },
    {
        "name": "SendGrid",
        "category": "comms",
        "env_prefixes": ["SENDGRID_"],
        "deps": ["@sendgrid/", "sendgrid"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Transactional and marketing email delivery.",
    },
    {
        "name": "Resend",
        "category": "comms",
        "env_prefixes": ["RESEND_"],
        "deps": ["resend"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Transactional email API with React-based templates.",
    },
    {
        "name": "Postmark",
        "category": "comms",
        "env_prefixes": ["POSTMARK_"],
        "deps": ["postmark"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Transactional email with high deliverability focus.",
    },
    {
        "name": "Mailgun",
        "category": "comms",
        "env_prefixes": ["MAILGUN_"],
        "deps": ["mailgun"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Email delivery and validation.",
    },
    {
        "name": "OpenAI",
        "category": "ai",
        "env_prefixes": ["OPENAI_"],
        "deps": ["openai"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": (
            "GPT model inference covering chat completions, embeddings, "
            "structured extraction, and image generation."
        ),
    },
    {
        "name": "Anthropic",
        "category": "ai",
        "env_prefixes": ["ANTHROPIC_"],
        "deps": ["@anthropic-ai/", "anthropic"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Claude model inference for chat and reasoning.",
    },
    {
        "name": "Groq",
        "category": "ai",
        "env_prefixes": ["GROQ_"],
        "deps": ["groq-sdk", "groq"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Low-latency open-model inference (Llama, Mixtral).",
    },
    {
        "name": "Mistral",
        "category": "ai",
        "env_prefixes": ["MISTRAL_"],
        "deps": ["@mistralai/", "mistralai"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Mistral and Mixtral model inference.",
    },
    {
        "name": "Google Gemini",
        "category": "ai",
        "env_prefixes": ["GEMINI_", "GOOGLE_GEMINI_", "GOOGLE_GENAI_"],
        "deps": ["@google/generative-ai", "google-generativeai"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Google Gemini model inference.",
    },
    {
        "name": "Google Cloud",
        "category": "infra",
        "env_prefixes": ["GOOGLE_CLOUD_", "GCP_", "GOOGLE_APPLICATION_"],
        "deps": ["@google-cloud/", "google-cloud-"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Google Cloud Platform compute, storage, or AI APIs.",
    },
    {
        "name": "AWS",
        "category": "infra",
        "env_prefixes": ["AWS_"],
        "deps": ["@aws-sdk/", "boto3", "aws-sdk"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": (
            "Amazon Web Services. Compute, storage, queues, and managed APIs."
        ),
    },
    {
        "name": "Cloudflare",
        "category": "infra",
        "env_prefixes": ["CLOUDFLARE_", "CF_"],
        "deps": ["cloudflare", "@cloudflare/"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "CDN, edge compute, DNS, and bot mitigation.",
    },
    {
        "name": "Vercel",
        "category": "infra",
        "env_prefixes": ["VERCEL_"],
        "deps": ["@vercel/", "vercel"],
        "how_invoked": "sdk",
        "risk_tier": "cosmetic",
        "description": "Hosting platform for Next.js apps. Build and edge runtime.",
    },
    {
        "name": "Render",
        "category": "infra",
        "env_prefixes": ["RENDER_"],
        "deps": [],
        "how_invoked": "rest",
        "risk_tier": "cosmetic",
        "description": "Managed cloud host for background jobs and web services.",
    },
    {
        "name": "Sentry",
        "category": "observability",
        "env_prefixes": ["SENTRY_", "NEXT_PUBLIC_SENTRY_"],
        "deps": ["@sentry/", "sentry-sdk"],
        "how_invoked": "sdk",
        "risk_tier": "cosmetic",
        "description": "Error and performance monitoring.",
    },
    {
        "name": "Datadog",
        "category": "observability",
        "env_prefixes": ["DATADOG_", "DD_"],
        "deps": ["dd-trace", "datadog"],
        "how_invoked": "sdk",
        "risk_tier": "cosmetic",
        "description": "Metrics, logs, traces, and synthetic monitoring.",
    },
    {
        "name": "PostHog",
        "category": "analytics",
        "env_prefixes": ["POSTHOG_", "NEXT_PUBLIC_POSTHOG_"],
        "deps": ["posthog-js", "posthog-node", "posthog"],
        "how_invoked": "sdk",
        "risk_tier": "cosmetic",
        "description": "Product analytics and session replay.",
    },
    {
        "name": "Mixpanel",
        "category": "analytics",
        "env_prefixes": ["MIXPANEL_", "NEXT_PUBLIC_MIXPANEL_"],
        "deps": ["mixpanel", "mixpanel-browser"],
        "how_invoked": "sdk",
        "risk_tier": "cosmetic",
        "description": "Event-based product analytics.",
    },
    {
        "name": "Segment",
        "category": "analytics",
        "env_prefixes": ["SEGMENT_", "NEXT_PUBLIC_SEGMENT_"],
        "deps": ["@segment/", "analytics-node"],
        "how_invoked": "sdk",
        "risk_tier": "cosmetic",
        "description": "Customer-data routing across analytics destinations.",
    },
    {
        "name": "Algolia",
        "category": "search",
        "env_prefixes": ["ALGOLIA_", "NEXT_PUBLIC_ALGOLIA_"],
        "deps": ["algoliasearch", "@algolia/"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Hosted full-text search.",
    },
    {
        "name": "Pinecone",
        "category": "search",
        "env_prefixes": ["PINECONE_"],
        "deps": ["@pinecone-database/", "pinecone-client"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Hosted vector database for semantic search and RAG.",
    },
    {
        "name": "Weaviate",
        "category": "search",
        "env_prefixes": ["WEAVIATE_"],
        "deps": ["weaviate-client", "weaviate-ts-client"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Open-source vector database for semantic search.",
    },
    {
        "name": "Daily.co",
        "category": "meeting",
        "env_prefixes": ["DAILY_"],
        "deps": ["@daily-co/", "daily-js"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Embeddable video calling.",
    },
    {
        "name": "LiveKit",
        "category": "meeting",
        "env_prefixes": ["LIVEKIT_"],
        "deps": ["livekit-client", "livekit-server-sdk"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Open-source realtime audio and video infrastructure.",
    },
    {
        "name": "Auth0",
        "category": "auth",
        "env_prefixes": ["AUTH0_"],
        "deps": ["@auth0/", "auth0"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Hosted authentication and identity.",
    },
    {
        "name": "Clerk",
        "category": "auth",
        "env_prefixes": ["CLERK_", "NEXT_PUBLIC_CLERK_"],
        "deps": ["@clerk/"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Drop-in user management for React and Next.js.",
    },
    {
        "name": "NextAuth",
        "category": "auth",
        "env_prefixes": ["NEXTAUTH_"],
        "deps": ["next-auth", "@auth/"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Authentication library for Next.js with OAuth providers.",
    },
    {
        "name": "Linear",
        "category": "project",
        "env_prefixes": ["LINEAR_"],
        "deps": ["@linear/sdk"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Issue tracking and project management API.",
    },
    {
        "name": "Notion",
        "category": "project",
        "env_prefixes": ["NOTION_"],
        "deps": ["@notionhq/", "notion-client"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Notion workspace API for pages and databases.",
    },
    {
        "name": "Slack",
        "category": "comms",
        "env_prefixes": ["SLACK_"],
        "deps": ["@slack/", "slack-sdk"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Slack messaging, bots, slash commands, and workflows.",
    },
    {
        "name": "GitHub OAuth",
        "category": "auth",
        "env_prefixes": ["GITHUB_CLIENT_", "GH_CLIENT_"],
        "deps": ["@octokit/", "octokit"],
        "how_invoked": "rest",
        "risk_tier": "data-handling",
        "description": "GitHub OAuth and REST API access.",
    },
    {
        "name": "HubSpot",
        "category": "crm",
        "env_prefixes": ["HUBSPOT_"],
        "deps": ["@hubspot/"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": (
            "CRM, marketing, sales, and customer-service automation."
        ),
    },
    {
        "name": "Apollo",
        "category": "crm",
        "env_prefixes": ["APOLLO_"],
        "deps": ["apollo-io"],
        "how_invoked": "rest",
        "risk_tier": "data-handling",
        "description": "Sales engagement and prospecting data.",
    },
    {
        "name": "Snowflake",
        "category": "data",
        "env_prefixes": ["SNOWFLAKE_"],
        "deps": ["snowflake-sdk", "snowflake-connector-python"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Cloud data warehouse.",
    },
    {
        "name": "BigQuery",
        "category": "data",
        "env_prefixes": ["BIGQUERY_", "BQ_"],
        "deps": ["@google-cloud/bigquery", "google-cloud-bigquery"],
        "how_invoked": "sdk",
        "risk_tier": "data-handling",
        "description": "Google Cloud serverless data warehouse.",
    },
]


# -----------------------------------------------------------------------------
# Internal data types
# -----------------------------------------------------------------------------


@dataclass
class CodeSite:
    """A single source-code reference (top three are kept per service)."""

    file: str
    line: int
    snippet: str

    def to_dict(self) -> Dict[str, Any]:
        return {"file": self.file, "line": self.line, "snippet": self.snippet}


@dataclass
class Dependency:
    """A single direct dependency parsed from a manifest."""

    name: str
    version: str
    manifest: str
    dev: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "version": self.version,
            "manifest": self.manifest,
            "dev": self.dev,
        }


@dataclass
class ServiceMatch:
    """A matched third-party service with provenance."""

    name: str
    category: str
    how_invoked: str
    risk_tier: str
    description: str
    env_vars_consumed: List[str] = field(default_factory=list)
    code_sites: List[CodeSite] = field(default_factory=list)
    matched_dependencies: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "category": self.category,
            "how_invoked": self.how_invoked,
            "risk_tier": self.risk_tier,
            "description": self.description,
            "env_vars_consumed": sorted(self.env_vars_consumed),
            "matched_dependencies": sorted(self.matched_dependencies),
            "code_sites": [s.to_dict() for s in self.code_sites[:3]],
        }


# -----------------------------------------------------------------------------
# File walking
# -----------------------------------------------------------------------------


def iter_files(root: Path) -> Iterable[Path]:
    """Yield every file under root, skipping SKIP_DIRS."""
    skip = set(SKIP_DIRS)
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        # Skip anything whose parents include a skip dir.
        if any(part in skip for part in path.relative_to(root).parts):
            continue
        yield path


# -----------------------------------------------------------------------------
# Manifest parsers
# -----------------------------------------------------------------------------


def parse_package_json(path: Path) -> List[Dependency]:
    """Parse npm/pnpm/yarn package.json. Only direct deps and devDeps."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []
    out: List[Dependency] = []
    for field_name, dev in (("dependencies", False), ("devDependencies", True)):
        block = data.get(field_name) or {}
        if not isinstance(block, dict):
            continue
        for name, version in block.items():
            if not isinstance(version, str):
                continue
            out.append(
                Dependency(
                    name=str(name),
                    version=version,
                    manifest=str(path),
                    dev=dev,
                )
            )
    return out


def parse_requirements_txt(path: Path) -> List[Dependency]:
    """Parse a pip requirements.txt. Strips comments and editable installs."""
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return []
    out: List[Dependency] = []
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#") or line.startswith("-"):
            continue
        # Strip inline comments.
        line = line.split("#", 1)[0].strip()
        if not line:
            continue
        # Split on first version specifier.
        m = re.match(r"([A-Za-z0-9_.\-\[\]]+)\s*([<>=!~].*)?$", line)
        if not m:
            continue
        name, version = m.group(1), (m.group(2) or "").strip()
        # Strip extras: foo[bar] -> foo
        bare_name = re.sub(r"\[.*\]$", "", name)
        out.append(
            Dependency(
                name=bare_name,
                version=version or "*",
                manifest=str(path),
                dev="dev" in path.name,
            )
        )
    return out


def parse_pyproject_toml(path: Path) -> List[Dependency]:
    """Parse a pyproject.toml. Pulls [project.dependencies] and poetry/uv blocks."""
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return []
    out: List[Dependency] = []
    # Project PEP 621.
    project_deps = _extract_toml_list_block(text, r"\[project\][^\[]*?dependencies\s*=\s*\[")
    for dep in project_deps:
        parsed = _split_pep508(dep)
        if parsed:
            name, version = parsed
            out.append(Dependency(name=name, version=version, manifest=str(path), dev=False))
    # Poetry dependencies.
    poetry = re.findall(
        r"\[tool\.poetry\.dependencies\]([^\[]*)", text, flags=re.DOTALL
    )
    for block in poetry:
        for m in re.finditer(r'^\s*([A-Za-z0-9_.\-]+)\s*=\s*"([^"]+)"', block, flags=re.MULTILINE):
            name, version = m.group(1), m.group(2)
            if name.lower() == "python":
                continue
            out.append(Dependency(name=name, version=version, manifest=str(path), dev=False))
    return out


def _extract_toml_list_block(text: str, opener_pattern: str) -> List[str]:
    """Find an array literal in TOML matching the opener pattern."""
    m = re.search(opener_pattern, text, flags=re.DOTALL)
    if not m:
        return []
    start = m.end()
    end = text.find("]", start)
    if end == -1:
        return []
    body = text[start:end]
    items: List[str] = []
    for raw in re.findall(r'"([^"]+)"', body):
        items.append(raw)
    return items


def _split_pep508(spec: str) -> Optional[Tuple[str, str]]:
    """Split a PEP-508 dep string into (name, version)."""
    m = re.match(r"([A-Za-z0-9_.\-\[\]]+)\s*([<>=!~].*)?", spec.strip())
    if not m:
        return None
    name = re.sub(r"\[.*\]$", "", m.group(1))
    version = (m.group(2) or "*").strip()
    return name, version


def parse_cargo_toml(path: Path) -> List[Dependency]:
    """Parse a Cargo.toml [dependencies] table."""
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return []
    out: List[Dependency] = []
    for header in ("[dependencies]", "[dev-dependencies]"):
        idx = text.find(header)
        if idx == -1:
            continue
        block_end = text.find("\n[", idx + len(header))
        block = text[idx + len(header) : block_end if block_end != -1 else len(text)]
        for m in re.finditer(
            r'^\s*([A-Za-z0-9_\-]+)\s*=\s*("(?P<v1>[^"]+)"|\{[^}]*?version\s*=\s*"(?P<v2>[^"]+)")',
            block,
            flags=re.MULTILINE,
        ):
            name = m.group(1)
            version = m.group("v1") or m.group("v2") or "*"
            out.append(
                Dependency(
                    name=name,
                    version=version,
                    manifest=str(path),
                    dev=("dev" in header),
                )
            )
    return out


def parse_go_mod(path: Path) -> List[Dependency]:
    """Parse a go.mod file's require directives."""
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return []
    out: List[Dependency] = []
    # Inline requires.
    for m in re.finditer(
        r"^\s*require\s+([^\s]+)\s+([^\s]+)\s*(//\s*indirect)?",
        text,
        flags=re.MULTILINE,
    ):
        indirect = bool(m.group(3))
        if indirect:
            continue
        out.append(
            Dependency(name=m.group(1), version=m.group(2), manifest=str(path), dev=False)
        )
    # Block requires.
    block_match = re.search(r"require\s*\(\s*(.*?)\s*\)", text, flags=re.DOTALL)
    if block_match:
        block = block_match.group(1)
        for line in block.splitlines():
            line = line.strip()
            if not line or "// indirect" in line:
                continue
            parts = line.split()
            if len(parts) >= 2:
                out.append(
                    Dependency(
                        name=parts[0], version=parts[1], manifest=str(path), dev=False
                    )
                )
    return out


def parse_gemfile(path: Path) -> List[Dependency]:
    """Parse a Ruby Gemfile's gem declarations."""
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return []
    out: List[Dependency] = []
    for m in re.finditer(
        r'^\s*gem\s+[\'"]([^\'"]+)[\'"](?:\s*,\s*[\'"]([^\'"]+)[\'"])?',
        text,
        flags=re.MULTILINE,
    ):
        name = m.group(1)
        version = m.group(2) or "*"
        out.append(Dependency(name=name, version=version, manifest=str(path), dev=False))
    return out


def parse_composer_json(path: Path) -> List[Dependency]:
    """Parse a PHP composer.json."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []
    out: List[Dependency] = []
    for field_name, dev in (("require", False), ("require-dev", True)):
        block = data.get(field_name) or {}
        if not isinstance(block, dict):
            continue
        for name, version in block.items():
            if name == "php" or not isinstance(version, str):
                continue
            out.append(
                Dependency(name=str(name), version=version, manifest=str(path), dev=dev)
            )
    return out


MANIFEST_PARSERS: Tuple[Tuple[str, Any], ...] = (
    ("package.json", parse_package_json),
    ("requirements.txt", parse_requirements_txt),
    ("pyproject.toml", parse_pyproject_toml),
    ("Cargo.toml", parse_cargo_toml),
    ("go.mod", parse_go_mod),
    ("Gemfile", parse_gemfile),
    ("composer.json", parse_composer_json),
)


def collect_dependencies(root: Path) -> List[Dependency]:
    """Walk root, parse every recognised manifest, return all dependencies."""
    out: List[Dependency] = []
    for path in iter_files(root):
        name = path.name
        for marker, parser in MANIFEST_PARSERS:
            if marker == "requirements.txt":
                # Catch requirements.txt, requirements-dev.txt, requirements-test.txt.
                if name.startswith("requirements") and name.endswith(".txt"):
                    out.extend(parser(path))
                    break
            elif name == marker:
                out.extend(parser(path))
                break
    return out


# -----------------------------------------------------------------------------
# Env-var scanning
# -----------------------------------------------------------------------------


def scan_env_vars(root: Path) -> Dict[str, List[CodeSite]]:
    """Scan source files for env-var references. Returns var -> [CodeSite]."""
    hits: Dict[str, List[CodeSite]] = {}
    for path in iter_files(root):
        if path.suffix not in SOURCE_EXTENSIONS:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        rel = str(path.relative_to(root))
        for line_no, line in enumerate(text.splitlines(), start=1):
            for pattern in ENV_PATTERNS:
                for m in pattern.finditer(line):
                    var = m.group(1)
                    hits.setdefault(var, []).append(
                        CodeSite(file=rel, line=line_no, snippet=line.strip()[:160])
                    )
    return hits


# -----------------------------------------------------------------------------
# Service matching
# -----------------------------------------------------------------------------


def match_services(
    deps: List[Dependency],
    env_hits: Dict[str, List[CodeSite]],
) -> List[ServiceMatch]:
    """Match dependencies and env-vars against the service catalogue."""
    matches: List[ServiceMatch] = []
    for entry in SERVICE_CATALOGUE:
        matched_deps: List[str] = []
        env_vars: Set[str] = set()
        code_sites: List[CodeSite] = []

        # Match dependencies (substring, case-insensitive).
        dep_needles = [n.lower() for n in entry["deps"]]
        for dep in deps:
            dep_lower = dep.name.lower()
            for needle in dep_needles:
                if needle and needle in dep_lower:
                    matched_deps.append(f"{dep.name}@{dep.version}")
                    break

        # Match env-vars (prefix match, case-sensitive on uppercase names).
        for var, sites in env_hits.items():
            for prefix in entry["env_prefixes"]:
                if var.startswith(prefix):
                    env_vars.add(var)
                    code_sites.extend(sites)
                    break

        if not matched_deps and not env_vars:
            continue

        # Keep deterministic ordering: by file then line.
        code_sites.sort(key=lambda s: (s.file, s.line))

        matches.append(
            ServiceMatch(
                name=entry["name"],
                category=entry["category"],
                how_invoked=entry["how_invoked"],
                risk_tier=entry["risk_tier"],
                description=entry["description"],
                env_vars_consumed=sorted(env_vars),
                code_sites=code_sites[:3],
                matched_dependencies=sorted(set(matched_deps)),
            )
        )

    matches.sort(key=lambda m: (m.category, m.name))
    return matches


# -----------------------------------------------------------------------------
# Rendering
# -----------------------------------------------------------------------------


CATEGORY_LABELS: Dict[str, str] = {
    "auth": "Authentication",
    "comms": "Communications",
    "data": "Data stores",
    "ai": "AI models",
    "infra": "Infrastructure and hosting",
    "observability": "Observability",
    "analytics": "Analytics",
    "search": "Search and vector stores",
    "crm": "CRM and sales",
    "meeting": "Realtime and video",
    "project": "Project tracking",
}


def _downtime_note(service: ServiceMatch) -> str:
    """One-line plain-language statement of failure mode."""
    if service.risk_tier == "data-handling":
        if service.category == "auth":
            return (
                "If this is unavailable, members cannot sign in or create "
                "accounts. The product is offline for new sessions."
            )
        if service.category == "data":
            return (
                "If this is unavailable, reads and writes against the "
                "primary store fail. Most user flows stop working."
            )
        if service.category == "ai":
            return (
                "If this is unavailable, generation and reasoning requests "
                "fail. Fallback to a secondary model if one is configured."
            )
        if service.category == "comms":
            return (
                "If this is unavailable, outbound messages queue or drop. "
                "Users do not receive notifications."
            )
        if service.category == "meeting":
            return (
                "If this is unavailable, live sessions cannot start. "
                "Recordings and replays remain accessible."
            )
        return (
            "If this is unavailable, the dependent feature stops working. "
            "Most other flows continue."
        )
    return (
        "If this is unavailable, the product continues to function. "
        "Telemetry, monitoring, or auxiliary features degrade."
    )


def render_markdown(
    matches: List[ServiceMatch],
    deps: List[Dependency],
    env_hits: Dict[str, List[CodeSite]],
    repo_name: str,
) -> str:
    """Render the human-readable INTEGRATIONS.md."""
    lines: List[str] = []
    lines.append(f"# Integration map for {repo_name}")
    lines.append("")
    lines.append(
        "This file catalogues every third-party service the application "
        "connects to. It is generated by `.nexflow/dependency-map/extract.py` "
        "and refreshed weekly by the `dependency-map` GitHub Actions workflow."
    )
    lines.append("")
    lines.append(f"Services identified: **{len(matches)}**")
    lines.append(f"Direct dependencies parsed: **{len(deps)}**")
    lines.append(f"Distinct environment variables in source: **{len(env_hits)}**")
    lines.append("")
    lines.append("Generated by NexFlow Foundation Agreement Phase 1, Deliverable #5.")
    lines.append("")

    # Group services by category.
    by_category: Dict[str, List[ServiceMatch]] = {}
    for m in matches:
        by_category.setdefault(m.category, []).append(m)

    lines.append("## Summary by category")
    lines.append("")
    if by_category:
        for cat in sorted(by_category):
            label = CATEGORY_LABELS.get(cat, cat.title())
            names = ", ".join(s.name for s in sorted(by_category[cat], key=lambda x: x.name))
            lines.append(f"- **{label}**: {names}")
    else:
        lines.append("No services matched the catalogue.")
    lines.append("")

    # Per-category sections.
    for cat in sorted(by_category):
        label = CATEGORY_LABELS.get(cat, cat.title())
        lines.append(f"## {label}")
        lines.append("")
        for svc in sorted(by_category[cat], key=lambda x: x.name):
            lines.append(f"### {svc.name}")
            lines.append("")
            lines.append(f"**What it is.** {svc.description}")
            lines.append("")
            lines.append(f"**How we call it.** {svc.how_invoked.upper()}.")
            risk_text = (
                "Handles user or business data."
                if svc.risk_tier == "data-handling"
                else "Cosmetic or operational."
            )
            lines.append(f"**Risk tier.** {svc.risk_tier} ({risk_text})")
            lines.append("")
            if svc.env_vars_consumed:
                lines.append("**Environment variables.**")
                lines.append("")
                for var in svc.env_vars_consumed:
                    lines.append(f"- `{var}`")
                lines.append("")
            if svc.matched_dependencies:
                lines.append("**Matched packages.**")
                lines.append("")
                for dep in svc.matched_dependencies:
                    lines.append(f"- `{dep}`")
                lines.append("")
            if svc.code_sites:
                lines.append("**Where in the code.**")
                lines.append("")
                for site in svc.code_sites:
                    lines.append(f"- `{site.file}:{site.line}`")
                lines.append("")
            lines.append(f"**Failure mode.** {_downtime_note(svc)}")
            lines.append("")

    # Unmatched env vars appendix.
    matched_vars = {v for m in matches for v in m.env_vars_consumed}
    unmatched = sorted(set(env_hits) - matched_vars)
    if unmatched:
        lines.append("## Unmatched environment variables")
        lines.append("")
        lines.append(
            "These variables appear in source but did not match a known service "
            "in the catalogue. Some are internal config, some are gaps to triage."
        )
        lines.append("")
        for var in unmatched:
            lines.append(f"- `{var}`")
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def render_json(
    matches: List[ServiceMatch],
    deps: List[Dependency],
    env_hits: Dict[str, List[CodeSite]],
    repo_name: str,
) -> Dict[str, Any]:
    """Render the machine-readable INTEGRATIONS.json payload."""
    return {
        "schema_version": "1.0",
        "repo": repo_name,
        "generator": "nexflow/dependency-map",
        "deliverable": "Foundation Agreement Phase 1 Deliverable #5",
        "summary": {
            "services": len(matches),
            "dependencies": len(deps),
            "env_vars": len(env_hits),
        },
        "services": [m.to_dict() for m in matches],
        "dependencies": [d.to_dict() for d in deps],
        "env_vars": sorted(env_hits.keys()),
    }


# -----------------------------------------------------------------------------
# Entry point
# -----------------------------------------------------------------------------


def run(root: Path, output_dir: Path, write_markdown_to: Optional[Path]) -> Dict[str, Any]:
    """Run extraction. Returns the JSON payload."""
    deps = collect_dependencies(root)
    env_hits = scan_env_vars(root)
    matches = match_services(deps, env_hits)
    repo_name = root.name
    payload = render_json(matches, deps, env_hits, repo_name)
    markdown = render_markdown(matches, deps, env_hits, repo_name)

    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "INTEGRATIONS.json").write_text(
        json.dumps(payload, indent=2) + "\n", encoding="utf-8"
    )
    if write_markdown_to is not None:
        write_markdown_to.write_text(markdown, encoding="utf-8")
    return payload


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Extract dependency and integration map for a repository."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=Path(__file__).resolve().parents[2],
        help="Repository root to scan. Defaults to the repo containing this script.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help=(
            "Directory for INTEGRATIONS.json. Defaults to "
            ".nexflow/dependency-map/output/ inside --root."
        ),
    )
    parser.add_argument(
        "--markdown",
        type=Path,
        default=None,
        help="Path for INTEGRATIONS.md. Defaults to <root>/INTEGRATIONS.md.",
    )
    parser.add_argument(
        "--no-markdown",
        action="store_true",
        help="Skip writing the markdown file.",
    )
    args = parser.parse_args(argv)

    root = args.root.resolve()
    output_dir = (
        args.output.resolve()
        if args.output is not None
        else root / ".nexflow" / "dependency-map" / "output"
    )
    md_path: Optional[Path]
    if args.no_markdown:
        md_path = None
    else:
        md_path = args.markdown.resolve() if args.markdown else (root / "INTEGRATIONS.md")

    payload = run(root, output_dir, md_path)
    sys.stdout.write(
        "wrote {svc} services, {dep} deps, {env} env-vars\n".format(
            svc=payload["summary"]["services"],
            dep=payload["summary"]["dependencies"],
            env=payload["summary"]["env_vars"],
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
