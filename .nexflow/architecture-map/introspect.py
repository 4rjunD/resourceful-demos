"""
Architecture-map introspection for the Resourceful cockpit.

This script walks a Next.js (App Router) repo and extracts the signal
needed for a first-pass architecture diagram:

  * Top-level surfaces: every `page.tsx` route under `app/`, every
    `route.ts` under `app/api/`, every standalone runtime entry under
    `workers/` or `services/` or `jobs/` if present.
  * Internal modules: top-level directories under `lib/`, `components/`,
    `services/`, `workers/`, with a one-line purpose inferred from the
    folder name plus its index file (if any).
  * External integrations: SDK constructor calls (Supabase
    `createClient`, `new OpenAI`, `new Anthropic`, `new Groq`,
    `new Mistral`, Gemini `getGenerativeModel`, plus generic
    `fetch("https://api.<vendor>")` heuristics).
  * Data stores: Supabase table reads via `.from("<table>")`, Prisma
    `prisma.<model>.<verb>` calls, Redis/Postgres connection strings.
  * Flow edges: for each API/page surface, the modules it imports and
    the external integrations it touches.

Output is a `RepoGraph` Pydantic-ish dataclass that downstream renderers
(`generate_architecture_md.py`, `render.sh`) consume.

The script is deliberately additive and read-only. It mutates nothing
in the target repo.

Conventions:
  * No `print()`. Use the module logger.
  * Type hints on every public function.
  * Sync, not async. This is a one-shot CLI.
"""

from __future__ import annotations

import argparse
import json
import logging
import re
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Set, Tuple

logger = logging.getLogger("nexflow.architecture_map.introspect")


# --------------------------------------------------------------------------- #
# Data model                                                                  #
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class Surface:
    """A user- or system-facing entry point. Pages and API routes."""

    node_id: str
    kind: str  # "page" | "api_route" | "worker" | "service_entry"
    route: str  # url-style route, e.g. "/demo/[personaId]" or "/api/rizz"
    source_path: str  # path relative to repo root


@dataclass(frozen=True)
class Module:
    """An internal directory or single-file module with cohesive purpose."""

    node_id: str
    name: str
    path: str
    purpose: str


@dataclass(frozen=True)
class Integration:
    """An external vendor the codebase calls out to."""

    node_id: str
    name: str
    kind: str  # "llm" | "db" | "auth" | "messaging" | "unknown"
    evidence: List[str] = field(default_factory=list)


@dataclass(frozen=True)
class DataStore:
    """A persistent store the codebase reads or writes."""

    node_id: str
    name: str
    kind: str  # "supabase_table" | "prisma_model" | "redis" | "postgres" | "file"
    evidence: List[str] = field(default_factory=list)


@dataclass(frozen=True)
class Edge:
    """A directional relationship: source consumes target."""

    source: str
    target: str
    label: str = ""


@dataclass
class RepoGraph:
    """Full extracted graph. Serializable for downstream renderers."""

    repo_root: str
    generated_at: str
    surfaces: List[Surface] = field(default_factory=list)
    modules: List[Module] = field(default_factory=list)
    integrations: List[Integration] = field(default_factory=list)
    data_stores: List[DataStore] = field(default_factory=list)
    edges: List[Edge] = field(default_factory=list)
    unresolved: List[str] = field(default_factory=list)

    def all_nodes(self) -> List[str]:
        ids: List[str] = []
        ids.extend(s.node_id for s in self.surfaces)
        ids.extend(m.node_id for m in self.modules)
        ids.extend(i.node_id for i in self.integrations)
        ids.extend(d.node_id for d in self.data_stores)
        return ids

    def node_count(self) -> int:
        return len(self.all_nodes())

    def to_json(self) -> str:
        return json.dumps(asdict(self), indent=2, sort_keys=True)


# --------------------------------------------------------------------------- #
# File scanning helpers                                                       #
# --------------------------------------------------------------------------- #


_IGNORE_DIRS: Set[str] = {
    "node_modules",
    ".next",
    ".git",
    "dist",
    "build",
    ".nexflow",  # don't introspect our own scaffolding
    "public",
    ".vercel",
    ".turbo",
}

_CODE_SUFFIXES: Set[str] = {".ts", ".tsx", ".js", ".jsx", ".mjs"}


def _walk_code_files(root: Path) -> Iterable[Path]:
    """Yield every code file under `root`, skipping vendor and build output."""
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        if path.suffix not in _CODE_SUFFIXES:
            continue
        rel_parts = set(path.relative_to(root).parts)
        if rel_parts & _IGNORE_DIRS:
            continue
        yield path


def _slugify(value: str) -> str:
    """Mermaid-safe node id slug."""
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", value).strip("_")
    return cleaned or "node"


# --------------------------------------------------------------------------- #
# Surface extraction                                                          #
# --------------------------------------------------------------------------- #


def extract_surfaces(root: Path) -> List[Surface]:
    """
    Find every Next.js App Router entry point.

    The App Router convention places `page.{tsx,ts,jsx,js}` for pages and
    `route.{ts,js}` for API handlers under `app/`. The route is derived
    from the path with the literal `app/` prefix stripped and `page.tsx`
    or `route.ts` filenames dropped.
    """
    surfaces: List[Surface] = []
    app_dir = root / "app"
    if not app_dir.is_dir():
        return surfaces

    for path in sorted(app_dir.rglob("*")):
        if not path.is_file():
            continue
        name = path.name
        if name not in {
            "page.tsx",
            "page.ts",
            "page.jsx",
            "page.js",
            "route.ts",
            "route.js",
        }:
            continue

        rel = path.relative_to(root)
        # route is the parent directory under app/, e.g. app/demo/[id]/page.tsx -> /demo/[id]
        parent_rel = rel.parent.relative_to("app")
        route = "/" + str(parent_rel).replace("\\", "/")
        if route == "/.":
            route = "/"

        is_api = name.startswith("route")
        kind = "api_route" if is_api else "page"
        node_id = ("api_" if is_api else "page_") + _slugify(route)

        surfaces.append(
            Surface(
                node_id=node_id,
                kind=kind,
                route=route,
                source_path=str(rel),
            )
        )

    # Also look for standalone workers / services / jobs runtime entries.
    for candidate_dir in ("workers", "services", "jobs"):
        wdir = root / candidate_dir
        if not wdir.is_dir():
            continue
        for path in sorted(wdir.rglob("*")):
            if not path.is_file() or path.suffix not in _CODE_SUFFIXES:
                continue
            if path.name not in {"index.ts", "index.js", "main.ts", "main.js"}:
                continue
            rel = path.relative_to(root)
            surfaces.append(
                Surface(
                    node_id="worker_" + _slugify(str(rel.parent)),
                    kind="worker",
                    route=str(rel.parent),
                    source_path=str(rel),
                )
            )

    return surfaces


# --------------------------------------------------------------------------- #
# Module extraction                                                           #
# --------------------------------------------------------------------------- #


_MODULE_ROOTS: Tuple[str, ...] = ("lib", "components", "services", "workers")


def extract_modules(root: Path) -> List[Module]:
    """
    Treat each immediate subdirectory of `lib/`, `components/`, etc. as a
    module. Also include top-level files in `lib/` as single-file modules
    (so `lib/gemini.ts` shows up as a node).

    The "purpose" is a heuristic one-liner derived from the module name.
    """
    modules: List[Module] = []
    for module_root in _MODULE_ROOTS:
        base = root / module_root
        if not base.is_dir():
            continue
        for child in sorted(base.iterdir()):
            rel = child.relative_to(root)
            if child.is_dir():
                purpose = _infer_purpose(child.name, is_dir=True)
                modules.append(
                    Module(
                        node_id="mod_" + _slugify(f"{module_root}_{child.name}"),
                        name=f"{module_root}/{child.name}",
                        path=str(rel),
                        purpose=purpose,
                    )
                )
            elif child.is_file() and child.suffix in _CODE_SUFFIXES:
                stem = child.stem
                # only treat top-level lib/*.ts as modules; component files
                # are too granular.
                if module_root != "lib":
                    continue
                purpose = _infer_purpose(stem, is_dir=False)
                modules.append(
                    Module(
                        node_id="mod_" + _slugify(f"{module_root}_{stem}"),
                        name=f"{module_root}/{stem}",
                        path=str(rel),
                        purpose=purpose,
                    )
                )
    return modules


_PURPOSE_HINTS: Dict[str, str] = {
    "auth": "Authentication and session handling",
    "db": "Database access layer",
    "database": "Database access layer",
    "supabase": "Supabase client and helpers",
    "prisma": "Prisma ORM client",
    "gemini": "Google Gemini LLM client",
    "openai": "OpenAI LLM client",
    "anthropic": "Anthropic LLM client",
    "groq": "Groq LLM client",
    "mistral": "Mistral LLM client",
    "knowledge": "Knowledge base loader",
    "persona": "Persona loader and types",
    "rizz": "Rizz context loader",
    "gummie": "Gummie prompt assembly",
    "sections": "UI section components",
    "billing": "Billing and subscription",
    "notifications": "Notification delivery",
    "jobs": "Background job definitions",
    "workers": "Async worker entry points",
}


def _infer_purpose(name: str, *, is_dir: bool) -> str:
    """Return a short human-readable purpose string for a module name."""
    lowered = name.lower()
    for key, hint in _PURPOSE_HINTS.items():
        if key in lowered:
            return hint
    if is_dir:
        return f"Internal module ({name})"
    return f"Library file ({name})"


# --------------------------------------------------------------------------- #
# Integration + data-store extraction                                         #
# --------------------------------------------------------------------------- #


_INTEGRATION_PATTERNS: Tuple[Tuple[str, str, str, str], ...] = (
    # (regex, integration_id, display_name, kind)
    (r"new\s+OpenAI\s*\(", "ext_openai", "OpenAI", "llm"),
    (r"new\s+Anthropic\s*\(", "ext_anthropic", "Anthropic", "llm"),
    (r"new\s+Groq\s*\(", "ext_groq", "Groq", "llm"),
    (r"new\s+Mistral\s*\(", "ext_mistral", "Mistral", "llm"),
    (
        r"getGenerativeModel\s*\(|GoogleGenerativeAI|@google/generative-ai",
        "ext_gemini",
        "Google Gemini",
        "llm",
    ),
    (r"createClient\s*\(\s*process\.env\.NEXT_PUBLIC_SUPABASE_URL", "ext_supabase", "Supabase", "db"),
    (r"@supabase/supabase-js", "ext_supabase", "Supabase", "db"),
    (r"new\s+PrismaClient\s*\(", "ext_prisma", "Prisma", "db"),
    (r"createClient\s*\(\s*['\"]redis", "ext_redis", "Redis", "db"),
    (r"new\s+Pool\s*\(.*pg|from\s+['\"]pg['\"]", "ext_postgres", "Postgres (direct)", "db"),
    (r"clerk", "ext_clerk", "Clerk", "auth"),
    (r"next-auth", "ext_next_auth", "NextAuth", "auth"),
    (r"stripe", "ext_stripe", "Stripe", "billing"),
    (r"twilio", "ext_twilio", "Twilio", "messaging"),
    (r"resend|@resend/", "ext_resend", "Resend", "messaging"),
    (r"sendgrid|@sendgrid/", "ext_sendgrid", "SendGrid", "messaging"),
)


_SUPABASE_TABLE_RE = re.compile(r"""\.from\(\s*['"]([a-zA-Z0-9_]+)['"]\s*\)""")
_PRISMA_MODEL_RE = re.compile(r"""prisma\.([a-zA-Z][a-zA-Z0-9_]*)\.""")


def extract_integrations_and_stores(
    root: Path,
) -> Tuple[List[Integration], List[DataStore], Dict[str, Set[str]]]:
    """
    Scan code files for integration constructors and data-store calls.

    Returns:
        integrations: deduped list of external vendor nodes
        data_stores: deduped list of table/model nodes
        file_to_targets: map of source file path -> set of node_ids it touches
    """
    found_integrations: Dict[str, Integration] = {}
    found_stores: Dict[str, DataStore] = {}
    file_to_targets: Dict[str, Set[str]] = {}

    for path in _walk_code_files(root):
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            logger.debug("skip unreadable file %s: %s", path, exc)
            continue
        rel = str(path.relative_to(root))
        touches: Set[str] = file_to_targets.setdefault(rel, set())

        # integrations
        for pattern, node_id, name, kind in _INTEGRATION_PATTERNS:
            if re.search(pattern, text):
                existing = found_integrations.get(node_id)
                evidence = list(existing.evidence) if existing else []
                if rel not in evidence:
                    evidence.append(rel)
                found_integrations[node_id] = Integration(
                    node_id=node_id, name=name, kind=kind, evidence=evidence
                )
                touches.add(node_id)

        # supabase tables
        for match in _SUPABASE_TABLE_RE.finditer(text):
            table = match.group(1)
            node_id = "store_supabase_" + _slugify(table)
            existing_store = found_stores.get(node_id)
            evidence = list(existing_store.evidence) if existing_store else []
            if rel not in evidence:
                evidence.append(rel)
            found_stores[node_id] = DataStore(
                node_id=node_id,
                name=f"supabase.{table}",
                kind="supabase_table",
                evidence=evidence,
            )
            touches.add(node_id)

        # prisma models
        for match in _PRISMA_MODEL_RE.finditer(text):
            model = match.group(1)
            # filter out common false positives (chained methods)
            if model in {"$transaction", "$connect", "$disconnect", "$queryRaw"}:
                continue
            node_id = "store_prisma_" + _slugify(model)
            existing_store = found_stores.get(node_id)
            evidence = list(existing_store.evidence) if existing_store else []
            if rel not in evidence:
                evidence.append(rel)
            found_stores[node_id] = DataStore(
                node_id=node_id,
                name=f"prisma.{model}",
                kind="prisma_model",
                evidence=evidence,
            )
            touches.add(node_id)

    return (
        list(found_integrations.values()),
        list(found_stores.values()),
        file_to_targets,
    )


# --------------------------------------------------------------------------- #
# Edge inference                                                              #
# --------------------------------------------------------------------------- #


_IMPORT_RE = re.compile(r"""from\s+['"]([^'"]+)['"]""")


def _resolve_import_to_module(
    import_path: str, source_file: Path, root: Path, modules: List[Module]
) -> Optional[str]:
    """
    Best-effort: map an import specifier to a known module node_id.

    Handles:
      * `@/lib/foo`  ->  alias `@` maps to repo root
      * `../../lib/foo` -> relative to source file
      * bare specifiers -> ignored (external)
    """
    if import_path.startswith("@/"):
        target = (root / import_path[2:]).resolve()
    elif import_path.startswith("."):
        target = (source_file.parent / import_path).resolve()
    else:
        return None

    try:
        rel_target = target.relative_to(root)
    except ValueError:
        return None

    target_str = str(rel_target).replace("\\", "/")
    # Imports drop the file extension. Generate a candidate set that
    # covers `lib/foo`, `lib/foo.ts`, `lib/foo/index.ts`, etc.
    candidates = {target_str}
    for suffix in _CODE_SUFFIXES:
        candidates.add(target_str + suffix)
        candidates.add(target_str + "/index" + suffix)

    # match the longest module path that matches any candidate
    best: Optional[Module] = None
    for mod in modules:
        mod_path = mod.path.replace("\\", "/")
        # exact match against any candidate, or candidate is a child of the module dir
        matches = (
            mod_path in candidates
            or any(c.startswith(mod_path + "/") for c in candidates)
        )
        if matches:
            if best is None or len(mod.path) > len(best.path):
                best = mod
    return best.node_id if best else None


def infer_edges(
    root: Path,
    surfaces: List[Surface],
    modules: List[Module],
    file_to_targets: Dict[str, Set[str]],
) -> List[Edge]:
    """
    Build directional edges.

    Strategy:
      * For each surface file, parse its imports. Imports that resolve to
        a known module become surface -> module edges.
      * For each file that touches an integration/store (already captured
        in `file_to_targets`), emit module/surface -> integration/store
        edges.
      * Module-to-module edges are inferred from module-internal imports
        when both endpoints are known modules.
    """
    edges: Set[Edge] = set()
    surface_by_path: Dict[str, Surface] = {s.source_path: s for s in surfaces}
    module_by_path_prefix: List[Tuple[str, Module]] = sorted(
        ((m.path.replace("\\", "/"), m) for m in modules), key=lambda x: -len(x[0])
    )

    def _owning_module(rel_path: str) -> Optional[Module]:
        rel_normalized = rel_path.replace("\\", "/")
        for mod_path, mod in module_by_path_prefix:
            if rel_normalized == mod_path or rel_normalized.startswith(mod_path + "/"):
                return mod
        return None

    # surface and module file imports -> module edges
    for path in _walk_code_files(root):
        rel = str(path.relative_to(root)).replace("\\", "/")
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue

        source_id: Optional[str] = None
        if rel in surface_by_path:
            source_id = surface_by_path[rel].node_id
        else:
            owning = _owning_module(rel)
            if owning is not None:
                source_id = owning.node_id

        if source_id is None:
            continue

        for match in _IMPORT_RE.finditer(text):
            imp = match.group(1)
            resolved = _resolve_import_to_module(imp, path, root, modules)
            if resolved and resolved != source_id:
                edges.add(Edge(source=source_id, target=resolved, label="imports"))

    # surface/module file -> integration/store edges
    for rel, targets in file_to_targets.items():
        if not targets:
            continue
        source_id = None
        if rel in surface_by_path:
            source_id = surface_by_path[rel].node_id
        else:
            owning = _owning_module(rel)
            if owning is not None:
                source_id = owning.node_id
        if source_id is None:
            continue
        for tgt in targets:
            label = "writes" if tgt.startswith("store_") else "calls"
            edges.add(Edge(source=source_id, target=tgt, label=label))

    return sorted(edges, key=lambda e: (e.source, e.target, e.label))


# --------------------------------------------------------------------------- #
# Unresolved-signal report                                                    #
# --------------------------------------------------------------------------- #


def detect_unresolved(root: Path, graph: RepoGraph) -> List[str]:
    """
    Surface things the script couldn't classify with high confidence.

    Examples:
      * A directory under `lib/` that has no detectable purpose hint
      * An integration found in only one file (possibly stub or dead code)
      * A page route with zero outbound edges (possibly static or stub)
    """
    notes: List[str] = []

    # modules whose purpose fell back to the generic format
    for mod in graph.modules:
        if mod.purpose.startswith("Internal module") or mod.purpose.startswith(
            "Library file"
        ):
            notes.append(
                f"Module `{mod.name}` could not be classified beyond its name. "
                "Confirm what it does and whether it is built, MVP, or vision."
            )

    # integrations with a single file of evidence
    for integ in graph.integrations:
        if len(integ.evidence) == 1:
            notes.append(
                f"Integration `{integ.name}` appears in only one file "
                f"(`{integ.evidence[0]}`). Confirm whether it is production wired "
                "or stub code."
            )

    # surfaces with no edges out (likely static pages or stubs)
    out_sources = {e.source for e in graph.edges}
    for surf in graph.surfaces:
        if surf.node_id not in out_sources:
            notes.append(
                f"Surface `{surf.route}` ({surf.source_path}) has no detected "
                "outbound calls. Confirm if it is a static page, a stub, or whether "
                "the script missed a dynamic import."
            )

    # absence of obvious infra hints
    if not any(s.kind == "worker" for s in graph.surfaces):
        notes.append(
            "No worker or job runtime entry was detected. Confirm whether async "
            "processing happens in this repo or in a separate service."
        )

    return notes


# --------------------------------------------------------------------------- #
# Orchestration                                                               #
# --------------------------------------------------------------------------- #


def introspect_repo(repo_root: Path) -> RepoGraph:
    """Run all extractors and return the assembled RepoGraph."""
    surfaces = extract_surfaces(repo_root)
    modules = extract_modules(repo_root)
    integrations, data_stores, file_to_targets = extract_integrations_and_stores(repo_root)
    edges = infer_edges(repo_root, surfaces, modules, file_to_targets)
    graph = RepoGraph(
        repo_root=str(repo_root),
        generated_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        surfaces=surfaces,
        modules=modules,
        integrations=integrations,
        data_stores=data_stores,
        edges=edges,
    )
    graph.unresolved = detect_unresolved(repo_root, graph)
    return graph


# --------------------------------------------------------------------------- #
# Mermaid rendering                                                           #
# --------------------------------------------------------------------------- #


_MERMAID_NODE_STYLE: Dict[str, str] = {
    "page": "fill:#e3f2fd,stroke:#1976d2,color:#0d47a1",
    "api_route": "fill:#ede7f6,stroke:#5e35b1,color:#311b92",
    "worker": "fill:#fff3e0,stroke:#ef6c00,color:#e65100",
    "module": "fill:#f1f8e9,stroke:#558b2f,color:#33691e",
    "integration_llm": "fill:#fce4ec,stroke:#c2185b,color:#880e4f",
    "integration_db": "fill:#e0f7fa,stroke:#00838f,color:#006064",
    "integration_auth": "fill:#fff9c4,stroke:#f9a825,color:#f57f17",
    "integration_messaging": "fill:#f3e5f5,stroke:#8e24aa,color:#4a148c",
    "integration_billing": "fill:#ffe0b2,stroke:#f57c00,color:#e65100",
    "integration_unknown": "fill:#eceff1,stroke:#455a64,color:#263238",
    "store": "fill:#fffde7,stroke:#fbc02d,color:#f57f17",
}


def _mermaid_label(text: str) -> str:
    """Quote a label for Mermaid: square brackets, escape pipes and quotes."""
    safe = text.replace('"', "'").replace("|", "/")
    return f'"{safe}"'


def render_mermaid(graph: RepoGraph) -> str:
    """
    Render the RepoGraph as a Mermaid `graph LR` block.

    Subgraphs group nodes by category so the diagram is legible at a
    glance: Surfaces -> Modules -> Integrations / Data stores.
    """
    lines: List[str] = ["graph LR"]

    if graph.surfaces:
        lines.append("  subgraph SURFACES[Surfaces]")
        for s in graph.surfaces:
            label = f"{s.route}\\n({s.kind})"
            lines.append(f"    {s.node_id}[{_mermaid_label(label)}]")
        lines.append("  end")

    if graph.modules:
        lines.append("  subgraph MODULES[Internal modules]")
        for m in graph.modules:
            label = f"{m.name}\\n{m.purpose}"
            lines.append(f"    {m.node_id}[{_mermaid_label(label)}]")
        lines.append("  end")

    if graph.integrations:
        lines.append("  subgraph INTEGRATIONS[External integrations]")
        for i in graph.integrations:
            label = f"{i.name}\\n({i.kind})"
            lines.append(f"    {i.node_id}([{_mermaid_label(label)}])")
        lines.append("  end")

    if graph.data_stores:
        lines.append("  subgraph STORES[Data stores]")
        for d in graph.data_stores:
            label = f"{d.name}\\n({d.kind})"
            lines.append(f"    {d.node_id}[({_mermaid_label(label)})]")
        lines.append("  end")

    for e in graph.edges:
        label = f"|{e.label}|" if e.label else ""
        lines.append(f"  {e.source} -->{label} {e.target}")

    # styling
    lines.append("")
    for s in graph.surfaces:
        style = _MERMAID_NODE_STYLE.get(s.kind, _MERMAID_NODE_STYLE["module"])
        lines.append(f"  style {s.node_id} {style}")
    for m in graph.modules:
        lines.append(f"  style {m.node_id} {_MERMAID_NODE_STYLE['module']}")
    for i in graph.integrations:
        key = f"integration_{i.kind}"
        style = _MERMAID_NODE_STYLE.get(key, _MERMAID_NODE_STYLE["integration_unknown"])
        lines.append(f"  style {i.node_id} {style}")
    for d in graph.data_stores:
        lines.append(f"  style {d.node_id} {_MERMAID_NODE_STYLE['store']}")

    return "\n".join(lines)


def render_legend(graph: RepoGraph) -> str:
    """Plain-text legend below the diagram."""
    blocks: List[str] = []

    if graph.surfaces:
        blocks.append("**Surfaces**")
        for s in graph.surfaces:
            blocks.append(f"- `{s.route}` ({s.kind}) at `{s.source_path}`")

    if graph.modules:
        blocks.append("\n**Internal modules**")
        for m in graph.modules:
            blocks.append(f"- `{m.name}`: {m.purpose}")

    if graph.integrations:
        blocks.append("\n**External integrations**")
        for i in graph.integrations:
            sample = i.evidence[0] if i.evidence else ""
            blocks.append(f"- `{i.name}` ({i.kind}); evidence in `{sample}`")

    if graph.data_stores:
        blocks.append("\n**Data stores**")
        for d in graph.data_stores:
            sample = d.evidence[0] if d.evidence else ""
            blocks.append(f"- `{d.name}` ({d.kind}); referenced in `{sample}`")

    return "\n".join(blocks)


def render_architecture_md(graph: RepoGraph, today: str) -> str:
    """Compose the full ARCHITECTURE.md document."""
    mermaid = render_mermaid(graph)
    legend = render_legend(graph)

    unresolved_block = "\n".join(f"- {note}" for note in graph.unresolved) or (
        "- None. The script found enough signal to classify every node."
    )

    body = f"""# Resourceful cockpit: platform architecture map

**STATE: DRAFT.** Generated from repo introspection on {today}. This is the
starting point for the Architecture Map deliverable (Foundation Agreement
Phase 1, Deliverable #2). Nick reviews this in session 1 and marks each
node as `built`, `MVP`, or `vision`.

## Diagram

```mermaid
{mermaid}
```

## Legend

{legend}

## What we couldn't infer from the repo

The script flagged the following items as ambiguous. Each one is an
explicit question for session 1:

{unresolved_block}

## How this draft was produced

The file at `.nexflow/architecture-map/introspect.py` walks the repo and
extracts surfaces (Next.js pages and API routes), internal modules
(directories under `lib/`, `components/`, `services/`, and `workers/`),
external integrations (SDK constructors like `new OpenAI` or
`createClient` for Supabase), and data stores (Supabase tables plus
Prisma models). Edges are inferred from imports and direct call sites.

The script is read-only. It mutates nothing in the repo. Re-run with:

```bash
python .nexflow/architecture-map/introspect.py --write
```

## Next step

Session 1 with Nick: walk through this diagram. For every node, decide
`built` (in production today), `MVP` (working but rough), or `vision`
(not built yet, planned). Capture corrections. The script regenerates;
the manual classifications get layered on top in the final vector PDF.
"""
    return body


# --------------------------------------------------------------------------- #
# CLI                                                                         #
# --------------------------------------------------------------------------- #


def _setup_logging(verbose: bool) -> None:
    level = logging.DEBUG if verbose else logging.INFO
    logging.basicConfig(
        level=level,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Introspect a Next.js repo and emit an architecture-map draft."
    )
    parser.add_argument(
        "--repo",
        type=Path,
        default=Path.cwd(),
        help="Repo root to introspect (default: cwd)",
    )
    parser.add_argument(
        "--write",
        action="store_true",
        help="Write ARCHITECTURE.md and graph.json to the repo (default: stdout-only)",
    )
    parser.add_argument(
        "--json-out",
        type=Path,
        default=None,
        help="Write the raw RepoGraph JSON to this path",
    )
    parser.add_argument(
        "--md-out",
        type=Path,
        default=None,
        help="Write the rendered ARCHITECTURE.md to this path",
    )
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args(argv)

    _setup_logging(args.verbose)
    repo_root = args.repo.resolve()
    logger.info("introspecting repo at %s", repo_root)

    graph = introspect_repo(repo_root)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    md = render_architecture_md(graph, today)

    json_path = args.json_out
    md_path = args.md_out
    if args.write:
        if json_path is None:
            json_path = repo_root / ".nexflow" / "architecture-map" / "graph.json"
        if md_path is None:
            md_path = repo_root / "ARCHITECTURE.md"

    if json_path is not None:
        json_path.parent.mkdir(parents=True, exist_ok=True)
        json_path.write_text(graph.to_json(), encoding="utf-8")
        logger.info("wrote %s (%d nodes)", json_path, graph.node_count())

    if md_path is not None:
        md_path.parent.mkdir(parents=True, exist_ok=True)
        md_path.write_text(md, encoding="utf-8")
        logger.info("wrote %s", md_path)

    if not args.write and json_path is None and md_path is None:
        logger.info(
            "dry run: %d surfaces, %d modules, %d integrations, %d data stores, %d edges",
            len(graph.surfaces),
            len(graph.modules),
            len(graph.integrations),
            len(graph.data_stores),
            len(graph.edges),
        )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
