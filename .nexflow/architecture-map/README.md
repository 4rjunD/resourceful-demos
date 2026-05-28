# .nexflow/architecture-map

This directory holds the scaffolding for the **Visual Platform Architecture
Map** deliverable defined in the Resourceful Foundation Agreement (Phase 1,
Deliverable #2).

## What is in this directory

| File | Purpose |
|------|---------|
| `introspect.py` | Read-only walker that scans this repo and extracts surfaces, modules, integrations, data stores, and the flow between them. Emits `ARCHITECTURE.md` at the repo root plus a machine-readable `graph.json` here. |
| `test_introspect.py` | Pytest suite. 22+ tests, including Mermaid syntax validation against synthetic fixtures. |
| `render.sh` | Bash wrapper around `@mermaid-js/mermaid-cli`. Extracts the Mermaid block from `ARCHITECTURE.md` and renders `diagram.svg` and `diagram.pdf` (vector PDF is the deliverable channel). |
| `diagram.svg`, `diagram.pdf` | Vector exports of the current draft. Regenerate by running `render.sh`. |
| `graph.json` | Raw extracted graph. Useful for future tooling. |

## What this draft is and is not

This is a **first-pass draft generated from repo introspection.** It is the
starting point for the deliverable, not the deliverable itself.

The Foundation Agreement specifies that the final Architecture Map comes out
of Deliverable #1 (collaborative working sessions with Nick). The final map
distinguishes nodes by status: `built`, `MVP`, or `vision`. Repo
introspection alone cannot make that distinction. A page that exists in the
repo may be production-shipped, a half-finished MVP, or stub code for a
vision that nothing else points at yet.

## How Nick refines this in session 1

1. We open the diagram in `ARCHITECTURE.md` side by side.
2. For every node we ask: built, MVP, or vision?
3. We tag corrections directly in the markdown: a built node gets a green
   border, MVP yellow, vision dashed gray.
4. We add nodes the script missed (anything not yet in code, anything in a
   sibling repo).
5. We remove or merge nodes that are double-counted.
6. After session 1, the marked-up diagram becomes the final vector PDF
   plus the hosted page that the contract specifies.

## Re-running the introspection

The script is read-only and reproducible.

```bash
# Dry run; prints counts only.
python3 .nexflow/architecture-map/introspect.py

# Write ARCHITECTURE.md and graph.json.
python3 .nexflow/architecture-map/introspect.py --write

# Regenerate the SVG + PDF vector exports.
./.nexflow/architecture-map/render.sh
```

## Running the tests

```bash
python3 -m pytest .nexflow/architecture-map/test_introspect.py -v
```

The tests use synthetic Next.js fixtures in `tmp_path`. They do not touch
the real repo and do not require any external service.

## Why this lives under `.nexflow/`

The `.nexflow/` prefix marks NexFlow-generated scaffolding so it is easy to
spot and easy to remove if the engagement ever ends. Nothing under this
directory imports from or is imported by application code.
