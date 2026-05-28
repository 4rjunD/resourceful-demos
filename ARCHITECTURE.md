# Resourceful cockpit: platform architecture map

**STATE: DRAFT.** Generated from repo introspection on 2026-05-28. This is the
starting point for the Architecture Map deliverable (Foundation Agreement
Phase 1, Deliverable #2). Nick reviews this in session 1 and marks each
node as `built`, `MVP`, or `vision`.

## Diagram

```mermaid
graph LR
  subgraph SURFACES[Surfaces]
    api_api_knowledge_persona_personaId["/api/knowledge/persona/[personaId]\n(api_route)"]
    api_api_knowledge_shared["/api/knowledge/shared\n(api_route)"]
    api_api_personas_personaId["/api/personas/[personaId]\n(api_route)"]
    api_api_rizz["/api/rizz\n(api_route)"]
    page_demo_personaId["/demo/[personaId]\n(page)"]
    page_demo["/demo\n(page)"]
    page_node["/\n(page)"]
  end
  subgraph MODULES[Internal modules]
    mod_lib_ConversationContext["lib/ConversationContext\nLibrary file (ConversationContext)"]
    mod_lib_database_helpers["lib/database-helpers\nDatabase access layer"]
    mod_lib_gemini["lib/gemini\nGoogle Gemini LLM client"]
    mod_lib_gummie["lib/gummie\nGummie prompt assembly"]
    mod_lib_loadKnowledge["lib/loadKnowledge\nKnowledge base loader"]
    mod_lib_loadPersona["lib/loadPersona\nPersona loader and types"]
    mod_lib_loadRizzContext["lib/loadRizzContext\nRizz context loader"]
    mod_lib_persona_system["lib/persona-system\nPersona loader and types"]
    mod_components_sections["components/sections\nUI section components"]
  end
  subgraph INTEGRATIONS[External integrations]
    ext_openai(["OpenAI\n(llm)"])
    ext_anthropic(["Anthropic\n(llm)"])
    ext_groq(["Groq\n(llm)"])
    ext_mistral(["Mistral\n(llm)"])
    ext_supabase(["Supabase\n(db)"])
  end
  subgraph STORES[Data stores]
    store_supabase_documents[("supabase.documents\n(supabase_table)")]
    store_supabase_rizz_conversations[("supabase.rizz_conversations\n(supabase_table)")]
  end
  api_api_personas_personaId -->|imports| mod_lib_persona_system
  api_api_rizz -->|calls| ext_anthropic
  api_api_rizz -->|calls| ext_groq
  api_api_rizz -->|calls| ext_mistral
  api_api_rizz -->|calls| ext_openai
  api_api_rizz -->|calls| ext_supabase
  api_api_rizz -->|imports| mod_lib_database_helpers
  api_api_rizz -->|imports| mod_lib_gemini
  api_api_rizz -->|imports| mod_lib_gummie
  api_api_rizz -->|writes| store_supabase_documents
  api_api_rizz -->|writes| store_supabase_rizz_conversations
  page_demo_personaId -->|imports| mod_components_sections
  page_demo_personaId -->|imports| mod_lib_ConversationContext

  style api_api_knowledge_persona_personaId fill:#ede7f6,stroke:#5e35b1,color:#311b92
  style api_api_knowledge_shared fill:#ede7f6,stroke:#5e35b1,color:#311b92
  style api_api_personas_personaId fill:#ede7f6,stroke:#5e35b1,color:#311b92
  style api_api_rizz fill:#ede7f6,stroke:#5e35b1,color:#311b92
  style page_demo_personaId fill:#e3f2fd,stroke:#1976d2,color:#0d47a1
  style page_demo fill:#e3f2fd,stroke:#1976d2,color:#0d47a1
  style page_node fill:#e3f2fd,stroke:#1976d2,color:#0d47a1
  style mod_lib_ConversationContext fill:#f1f8e9,stroke:#558b2f,color:#33691e
  style mod_lib_database_helpers fill:#f1f8e9,stroke:#558b2f,color:#33691e
  style mod_lib_gemini fill:#f1f8e9,stroke:#558b2f,color:#33691e
  style mod_lib_gummie fill:#f1f8e9,stroke:#558b2f,color:#33691e
  style mod_lib_loadKnowledge fill:#f1f8e9,stroke:#558b2f,color:#33691e
  style mod_lib_loadPersona fill:#f1f8e9,stroke:#558b2f,color:#33691e
  style mod_lib_loadRizzContext fill:#f1f8e9,stroke:#558b2f,color:#33691e
  style mod_lib_persona_system fill:#f1f8e9,stroke:#558b2f,color:#33691e
  style mod_components_sections fill:#f1f8e9,stroke:#558b2f,color:#33691e
  style ext_openai fill:#fce4ec,stroke:#c2185b,color:#880e4f
  style ext_anthropic fill:#fce4ec,stroke:#c2185b,color:#880e4f
  style ext_groq fill:#fce4ec,stroke:#c2185b,color:#880e4f
  style ext_mistral fill:#fce4ec,stroke:#c2185b,color:#880e4f
  style ext_supabase fill:#e0f7fa,stroke:#00838f,color:#006064
  style store_supabase_documents fill:#fffde7,stroke:#fbc02d,color:#f57f17
  style store_supabase_rizz_conversations fill:#fffde7,stroke:#fbc02d,color:#f57f17
```

## Legend

**Surfaces**
- `/api/knowledge/persona/[personaId]` (api_route) at `app/api/knowledge/persona/[personaId]/route.ts`
- `/api/knowledge/shared` (api_route) at `app/api/knowledge/shared/route.ts`
- `/api/personas/[personaId]` (api_route) at `app/api/personas/[personaId]/route.ts`
- `/api/rizz` (api_route) at `app/api/rizz/route.ts`
- `/demo/[personaId]` (page) at `app/demo/[personaId]/page.tsx`
- `/demo` (page) at `app/demo/page.tsx`
- `/` (page) at `app/page.tsx`

**Internal modules**
- `lib/ConversationContext`: Library file (ConversationContext)
- `lib/database-helpers`: Database access layer
- `lib/gemini`: Google Gemini LLM client
- `lib/gummie`: Gummie prompt assembly
- `lib/loadKnowledge`: Knowledge base loader
- `lib/loadPersona`: Persona loader and types
- `lib/loadRizzContext`: Rizz context loader
- `lib/persona-system`: Persona loader and types
- `components/sections`: UI section components

**External integrations**
- `OpenAI` (llm); evidence in `app/api/rizz/route.ts`
- `Anthropic` (llm); evidence in `app/api/rizz/route.ts`
- `Groq` (llm); evidence in `app/api/rizz/route.ts`
- `Mistral` (llm); evidence in `app/api/rizz/route.ts`
- `Supabase` (db); evidence in `app/api/rizz/route.ts`

**Data stores**
- `supabase.documents` (supabase_table); referenced in `app/api/rizz/route.ts`
- `supabase.rizz_conversations` (supabase_table); referenced in `app/api/rizz/route.ts`

## What we couldn't infer from the repo

The script flagged the following items as ambiguous. Each one is an
explicit question for session 1:

- Module `lib/ConversationContext` could not be classified beyond its name. Confirm what it does and whether it is built, MVP, or vision.
- Integration `OpenAI` appears in only one file (`app/api/rizz/route.ts`). Confirm whether it is production wired or stub code.
- Integration `Anthropic` appears in only one file (`app/api/rizz/route.ts`). Confirm whether it is production wired or stub code.
- Integration `Groq` appears in only one file (`app/api/rizz/route.ts`). Confirm whether it is production wired or stub code.
- Integration `Mistral` appears in only one file (`app/api/rizz/route.ts`). Confirm whether it is production wired or stub code.
- Integration `Supabase` appears in only one file (`app/api/rizz/route.ts`). Confirm whether it is production wired or stub code.
- Surface `/api/knowledge/persona/[personaId]` (app/api/knowledge/persona/[personaId]/route.ts) has no detected outbound calls. Confirm if it is a static page, a stub, or whether the script missed a dynamic import.
- Surface `/api/knowledge/shared` (app/api/knowledge/shared/route.ts) has no detected outbound calls. Confirm if it is a static page, a stub, or whether the script missed a dynamic import.
- Surface `/demo` (app/demo/page.tsx) has no detected outbound calls. Confirm if it is a static page, a stub, or whether the script missed a dynamic import.
- Surface `/` (app/page.tsx) has no detected outbound calls. Confirm if it is a static page, a stub, or whether the script missed a dynamic import.
- No worker or job runtime entry was detected. Confirm whether async processing happens in this repo or in a separate service.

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
