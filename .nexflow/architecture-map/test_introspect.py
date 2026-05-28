"""
Tests for `introspect.py`.

We build small synthetic repo fixtures in tmp_path and assert that the
extractor identifies the expected nodes and edges. Each fixture is
narrow on purpose: one concern per test.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import pytest

# Make `introspect` importable when tests are run from the repo root.
_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

import introspect  # noqa: E402


# --------------------------------------------------------------------------- #
# Fixture builders                                                            #
# --------------------------------------------------------------------------- #


def _write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


@pytest.fixture
def empty_repo(tmp_path: Path) -> Path:
    (tmp_path / "package.json").write_text("{}", encoding="utf-8")
    return tmp_path


@pytest.fixture
def small_nextjs_repo(tmp_path: Path) -> Path:
    """A minimal Next.js App Router repo with a page, an API route, and a lib module."""
    _write(tmp_path / "package.json", "{}")
    _write(tmp_path / "app/page.tsx", "export default function Page(){return null}")
    _write(
        tmp_path / "app/api/hello/route.ts",
        """
        import { createClient } from "@supabase/supabase-js";
        const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, "k");
        export async function GET() {
          const { data } = await supabase.from("users").select("*");
          return Response.json(data);
        }
        """.strip(),
    )
    _write(tmp_path / "lib/auth/index.ts", "export const x = 1;")
    return tmp_path


@pytest.fixture
def rich_repo(tmp_path: Path) -> Path:
    """A repo that exercises multiple integrations, stores, and module imports."""
    _write(tmp_path / "package.json", "{}")
    _write(tmp_path / "app/page.tsx", "export default function Home(){return null}")
    _write(
        tmp_path / "app/demo/[id]/page.tsx",
        """
        import { loadPersona } from "@/lib/loadPersona";
        export default async function Demo(){ await loadPersona("x"); return null; }
        """.strip(),
    )
    _write(
        tmp_path / "app/api/chat/route.ts",
        """
        import OpenAI from "openai";
        import Anthropic from "@anthropic-ai/sdk";
        import { createClient } from "@supabase/supabase-js";
        const o = new OpenAI({ apiKey: "x" });
        const a = new Anthropic({ apiKey: "x" });
        const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, "k");
        export async function POST(){
          await s.from("messages").insert({});
          await s.from("users").select("*");
          return Response.json({});
        }
        """.strip(),
    )
    _write(tmp_path / "lib/loadPersona.ts", "export async function loadPersona(id:string){return id}")
    _write(tmp_path / "lib/gemini.ts", "import { GoogleGenerativeAI } from '@google/generative-ai';")
    _write(tmp_path / "lib/auth/session.ts", "export const session = {};")
    _write(tmp_path / "components/Widget.tsx", "export const W = () => null;")
    return tmp_path


# --------------------------------------------------------------------------- #
# Tests                                                                       #
# --------------------------------------------------------------------------- #


def test_empty_repo_produces_empty_graph(empty_repo: Path) -> None:
    graph = introspect.introspect_repo(empty_repo)
    assert graph.surfaces == []
    assert graph.modules == []
    assert graph.integrations == []
    assert graph.data_stores == []
    assert graph.edges == []
    # the unresolved block can still flag the absence of workers
    assert any("worker" in note.lower() for note in graph.unresolved)


def test_page_surface_extracted(small_nextjs_repo: Path) -> None:
    graph = introspect.introspect_repo(small_nextjs_repo)
    routes = {s.route for s in graph.surfaces}
    assert "/" in routes


def test_api_route_extracted(small_nextjs_repo: Path) -> None:
    graph = introspect.introspect_repo(small_nextjs_repo)
    api_routes = {s.route for s in graph.surfaces if s.kind == "api_route"}
    assert "/api/hello" in api_routes


def test_supabase_integration_detected(small_nextjs_repo: Path) -> None:
    graph = introspect.introspect_repo(small_nextjs_repo)
    names = {i.name for i in graph.integrations}
    assert "Supabase" in names


def test_supabase_table_store_extracted(small_nextjs_repo: Path) -> None:
    graph = introspect.introspect_repo(small_nextjs_repo)
    store_names = {d.name for d in graph.data_stores}
    assert "supabase.users" in store_names


def test_module_purpose_inferred(small_nextjs_repo: Path) -> None:
    graph = introspect.introspect_repo(small_nextjs_repo)
    auth_modules = [m for m in graph.modules if m.name == "lib/auth"]
    assert len(auth_modules) == 1
    assert "auth" in auth_modules[0].purpose.lower()


def test_dynamic_route_extracted(rich_repo: Path) -> None:
    graph = introspect.introspect_repo(rich_repo)
    routes = {s.route for s in graph.surfaces}
    assert "/demo/[id]" in routes


def test_multiple_integrations(rich_repo: Path) -> None:
    graph = introspect.introspect_repo(rich_repo)
    names = {i.name for i in graph.integrations}
    assert "OpenAI" in names
    assert "Anthropic" in names
    assert "Supabase" in names
    assert "Google Gemini" in names


def test_multiple_supabase_tables(rich_repo: Path) -> None:
    graph = introspect.introspect_repo(rich_repo)
    store_names = {d.name for d in graph.data_stores}
    assert "supabase.users" in store_names
    assert "supabase.messages" in store_names


def test_surface_to_integration_edge(rich_repo: Path) -> None:
    graph = introspect.introspect_repo(rich_repo)
    api_chat = next(s for s in graph.surfaces if s.route == "/api/chat")
    targets = {e.target for e in graph.edges if e.source == api_chat.node_id}
    # Surface calls the integration directly in this fixture (no module hop)
    assert "ext_openai" in targets
    assert "ext_anthropic" in targets


def test_surface_to_module_edge_via_import(rich_repo: Path) -> None:
    graph = introspect.introspect_repo(rich_repo)
    demo_page = next(s for s in graph.surfaces if s.route == "/demo/[id]")
    targets = {e.target for e in graph.edges if e.source == demo_page.node_id}
    # `@/lib/loadPersona` should resolve to the lib/loadPersona module node
    assert any(t.startswith("mod_lib_loadPersona") for t in targets)


def test_edges_have_labels(rich_repo: Path) -> None:
    graph = introspect.introspect_repo(rich_repo)
    labels = {e.label for e in graph.edges}
    assert "calls" in labels
    assert "writes" in labels


def test_unresolved_flags_single_evidence_integration(rich_repo: Path) -> None:
    graph = introspect.introspect_repo(rich_repo)
    # Anthropic + OpenAI each appear in exactly one file in this fixture
    flagged = " ".join(graph.unresolved)
    assert "Anthropic" in flagged or "OpenAI" in flagged


def test_mermaid_syntax_is_valid(rich_repo: Path) -> None:
    """
    Validate the rendered Mermaid block is syntactically plausible.

    We don't run Mermaid's parser here (no JS runtime); we check:
      * first non-empty line is `graph LR` (or `graph TB` etc.)
      * every node_id used in an edge is declared
      * every subgraph block is balanced
    """
    graph = introspect.introspect_repo(rich_repo)
    mermaid = introspect.render_mermaid(graph)
    lines = [line.strip() for line in mermaid.splitlines() if line.strip()]
    assert lines[0].startswith("graph ")

    subgraph_open = sum(1 for line in lines if line.startswith("subgraph"))
    subgraph_close = sum(1 for line in lines if line == "end")
    assert subgraph_open == subgraph_close

    declared_ids = set(introspect.introspect_repo(rich_repo).all_nodes())
    edge_re = re.compile(r"^(\w+)\s*-->")
    for line in lines:
        m = edge_re.match(line)
        if not m:
            continue
        source = m.group(1)
        assert source in declared_ids, f"undeclared source {source}"


def test_node_count_nonzero(rich_repo: Path) -> None:
    graph = introspect.introspect_repo(rich_repo)
    assert graph.node_count() >= 8


def test_json_roundtrip(rich_repo: Path) -> None:
    import json

    graph = introspect.introspect_repo(rich_repo)
    payload = json.loads(graph.to_json())
    assert payload["repo_root"] == str(rich_repo)
    assert isinstance(payload["surfaces"], list)
    assert isinstance(payload["edges"], list)


def test_main_dry_run_does_not_write(rich_repo: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    rc = introspect.main(["--repo", str(rich_repo)])
    assert rc == 0
    assert not (rich_repo / "ARCHITECTURE.md").exists()


def test_main_write_emits_files(rich_repo: Path) -> None:
    rc = introspect.main(["--repo", str(rich_repo), "--write"])
    assert rc == 0
    arch = rich_repo / "ARCHITECTURE.md"
    graph_json = rich_repo / ".nexflow" / "architecture-map" / "graph.json"
    assert arch.exists()
    assert graph_json.exists()
    text = arch.read_text(encoding="utf-8")
    assert "STATE: DRAFT" in text
    assert "```mermaid" in text


def test_ignore_dirs_are_skipped(tmp_path: Path) -> None:
    """node_modules/ contents must not pollute the surface or module set."""
    _write(tmp_path / "package.json", "{}")
    _write(tmp_path / "app/page.tsx", "export default function P(){}")
    _write(tmp_path / "node_modules/foo/app/page.tsx", "export default function P(){}")
    _write(tmp_path / "node_modules/foo/lib/auth/index.ts", "export const x=1")
    graph = introspect.introspect_repo(tmp_path)
    # only one page surface, from the real app/
    assert len(graph.surfaces) == 1
    assert graph.surfaces[0].source_path == "app/page.tsx"
    # no modules from node_modules
    assert all("node_modules" not in m.path for m in graph.modules)


def test_slugify_handles_special_chars() -> None:
    assert introspect._slugify("/demo/[personaId]") == "demo_personaId"
    assert introspect._slugify("/") == "node"
    assert introspect._slugify("api/foo-bar") == "api_foo_bar"


def test_purpose_falls_back_to_generic() -> None:
    purpose = introspect._infer_purpose("unfamiliar", is_dir=True)
    assert "Internal module" in purpose


def test_mermaid_label_escapes_quotes_and_pipes() -> None:
    label = introspect._mermaid_label('hello "world" | pipe')
    assert '"' in label[:1] and '"' in label[-1:]
    # internal double-quotes get downgraded to single quotes
    assert '""' not in label[1:-1]
    # pipes get replaced with slashes to avoid clashing with Mermaid edge syntax
    assert "|" not in label
