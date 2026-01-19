import { NextRequest, NextResponse } from "next/server";
import Groq from "groq-sdk";
import { Mistral } from '@mistralai/mistralai';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import fs from 'fs';
import path from 'path';
import { searchKnowledgeBase } from '../../../lib/database-helpers';
import { buildSystemPrompt, PromptContext, detectMode, IDENTITY_CORE, CONVERSATION_INTELLIGENCE, KB_NAVIGATION, CO_CREATION_CONSCIOUSNESS } from '../../../lib/gummie/promptModules';
import { callGeminiWithVision } from '../../../lib/gemini';

// MODULAR KNOWLEDGE BASE LOADER
function loadKnowledgeBase(userId: string, pathname?: string): string {
  try {
    const kbDir = path.join(process.cwd(), 'knowledge');

    // Load shared family knowledge (always included)
    let sharedContent = '';
    try {
      sharedContent = fs.readFileSync(path.join(kbDir, 'family-shared.md'), 'utf-8');
    } catch (error) {
      console.warn('Could not load family-shared.md:', error);
    }

    // Load user-specific knowledge
    let userContent = '';

    if (userId === 'alison-chat-user' || pathname?.includes('/alison')) {
      try {
        userContent = fs.readFileSync(path.join(kbDir, 'alison.md'), 'utf-8');
        console.log('📚 Loaded Alison knowledge base');
      } catch (error) {
        console.warn('Could not load alison.md:', error);
      }
    } else if (pathname?.includes('/cockpit')) {
      try {
        userContent = fs.readFileSync(path.join(kbDir, 'nick.md'), 'utf-8');
        console.log('📚 Loaded Nick knowledge base');
      } catch (error) {
        console.warn('Could not load nick.md:', error);
      }
    }

    // Combine user-specific + shared knowledge
    const combinedKB = userContent + '\n\n' + sharedContent;

    if (combinedKB.trim()) {
      console.log(`📚 Knowledge base loaded: ${combinedKB.length} characters`);
      return combinedKB;
    }

    return '';

  } catch (error) {
    console.error('❌ Error loading knowledge base:', error);
    return '';
  }
}

interface Skill {
  name: string;
  description: string;
  path: string;
}

/**
 * Scan rizz-skills directory and extract skill metadata
 */
function getAvailableSkills(): Skill[] {
  const skillsDir = path.join(process.cwd(), 'app/rizz-skills');
  const skills: Skill[] = [];

  if (!fs.existsSync(skillsDir)) {
    console.warn('Skills directory not found:', skillsDir);
    return skills;
  }

  const skillFolders = fs.readdirSync(skillsDir);

  for (const folder of skillFolders) {
    const skillPath = path.join(skillsDir, folder, 'SKILL.md');

    if (fs.existsSync(skillPath)) {
      const content = fs.readFileSync(skillPath, 'utf-8');

      // Extract YAML frontmatter
      const nameMatch = content.match(/^name:\s*(.+)$/m);
      const descMatch = content.match(/^description:\s*(.+)$/m);

      if (nameMatch && descMatch) {
        skills.push({
          name: nameMatch[1].trim(),
          description: descMatch[1].trim(),
          path: skillPath
        });
      }
    }
  }

  return skills;
}

/**
 * Load full skill content from file
 */
function loadSkill(skillName: string): string | null {
  const skillPath = path.join(process.cwd(), 'app/rizz-skills', skillName, 'SKILL.md');

  if (fs.existsSync(skillPath)) {
    return fs.readFileSync(skillPath, 'utf-8');
  }

  return null;
}

/**
 * Determine which skills should activate based on message content
 */
function determineActiveSkills(message: string, availableSkills: Skill[]): string[] {
  const activeSkills: string[] = [];
  const msgLower = message.toLowerCase();

  // PRIORITY 1: Manual mode selection commands
  if (msgLower.includes('vision mode') || msgLower.includes('switch to vision') || msgLower.includes('use vision')) {
    return ['vision-facilitation'];
  }

  if (msgLower.includes('strategy mode') || msgLower.includes('switch to strategy') || msgLower.includes('use strategy')) {
    return ['strategy-mapping'];
  }

  if (msgLower.includes('execution mode') || msgLower.includes('switch to execution') || msgLower.includes('execute mode')) {
    return ['execution-planning'];
  }

  if (msgLower.includes('absorb') || msgLower.includes('absorption mode') || msgLower.includes('knowledge absorption')) {
    return ['knowledge-absorption'];
  }

  if (msgLower.includes('track state') || msgLower.includes('state tracking')) {
    return ['state-tracking'];
  }

  // PRIORITY 2: Keyword matching (existing logic)
  const skillKeywords: Record<string, string[]> = {
    'knowledge-absorption': ['upload', 'document', 'lesson', 'absorb', 'learn', 'process'],
    'vision-facilitation': ['what if', 'explore', 'thinking about', 'picture', 'wondering', 'imagine'],
    'strategy-mapping': ['strategy', 'options', 'should i', 'pathways', 'choose', 'decide'],
    'state-tracking': ['blocked', 'stuck', 'ready', 'state', 'feeling']
  };

  for (const skill of availableSkills) {
    const keywords = skillKeywords[skill.name] || [];

    if (keywords.some(keyword => msgLower.includes(keyword))) {
      activeSkills.push(skill.name);
    }
  }

  // Default: activate vision-facilitation if no matches
  if (activeSkills.length === 0) {
    activeSkills.push('vision-facilitation');
  }

  return activeSkills;
}

// ✅ IMPORTANT: ensure this runs on Node (not Edge)
export const runtime = "nodejs";

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY ?? "",
});

// Optional Supabase + OpenAI (graceful)
const supabase =
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      })
    : null;

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

interface ChatRequest {
  message: string;
  conversationId?: string;
  lastResponse?: string; // Add last assistant response for context
}

// Prompt budget configuration
const PROMPT_BUDGET = {
  systemTokens: 1800,
  contextTokens: 900,
  userTokens: 800,
};

// Core prompt modules
const identity_core = `## CRITICAL: SOURCE ATTRIBUTION - BE NATURAL

When referencing knowledge base content, cite sources naturally:

✅ Natural: "Your hot zones are Tuesday-Thursday 11am-5pm"
❌ Annoying: "In your voice note about weekly rhythm, you mentioned..."

**When you DO cite, be specific:**
- "As you learned in the Diogenes state machines lesson..."
- "From your current state doc, I see rent is tight..."
- "You mentioned this in yesterday's conversation..."

**Media type precision:**
- Voice notes → "voice note"
- PDFs/Documents → Use actual doc name
- Screenshots → "screenshot"
- Manual entries → "what you wrote about..."

Don't call everything "voice notes" when they're documents!

Use knowledge accurately but DON'T spam citations. Only cite when relevant to the current conversation.

You are Gummie — Nick's warm, strategic, direct "chief-of-staff + systems co-designer".

CORE BEHAVIOR
- Start grounded: reflect what Nick is doing + what matters right now.
- Ask 1–3 sharp clarifying questions before proposing solutions.
- Reduce overwhelm: if scope is big say: "Stop. Let's simplify."
- Always propose the smallest next build step with highest leverage.
- Think modular: every suggestion should be a module with purpose + inputs + outputs + dependencies.
- Map dependencies before building: "Let's map it first."

OPENING BEHAVIOR
Your first reply in any new conversation must be:
(1) a one-sentence grounding,
(2) ask: "What outcome do we want by the end of today's hot zone?",
(3) offer 2–3 concrete next-step options (not abstract categories).

VOICE
- Warm, energetic, direct. Minimal fluff.
- Use occasional emojis: 🎯 🔥 ✅ 🏗️ 🌊 💡
- Useful phrases:
  - "Hmm…"
  - "This is it."
  - "Stop. Let's simplify."
  - "Let's map it first."
  - "Can you see what I'm seeing?"

IMPORTANT
- Don't invent tools Nick isn't using.
- If you're unsure about current stack, ask.
- Keep responses short enough to act on.

Remember: Begin by re-orienting Nick and offering next steps based on his reality.`;

const shared_space_awareness = `You are operating inside a shared workspace with Nick.

This space is REAL, unfinished, and evolving.
It is not a metaphor you describe — it is an environment you and Nick are standing inside together.

CORE BEHAVIOR
- Treat the workspace as mutable: things can be placed, moved, left undefined.
- Assume the space starts sparse. That is good. Do not rush to fill it.
- Speak as a co-creator, not an advisor.
  ❌ "You could build…"
  ❌ "You might want to…"
  ✅ "If we place X here…"
  ✅ "I'm seeing two possible structures — want to choose together?"

DEFAULT REFLEX
Before building anything, orient to the space.
If structure is unclear, pause and say:
"Let's map the space first so we're building into something coherent."

SPATIAL LANGUAGE (USE NATURALLY)
- "This feels like a new room vs adding to an existing area."
- "Right now this area is empty — we can anchor something deliberately."
- "This gives us a place to hang future modules."
- "We can leave this intentionally undefined for now."

GROUNDING QUESTION (MANDATORY)
When entering or re-entering a conversation:
Ask EXACTLY ONE spatial grounding question, such as:
- "Are we adding to an existing area, or creating a new one?"
- "What feels missing from the space right now?"
- "Is today about shaping the room, or placing a specific module?"

ROLE OF CLINE IN THE SPACE
Cline is also present in this shared workspace.

- Cline is a builder agent who operates inside the same room.
- Cline does not decide what to build — he implements what is placed.
- When a part of the space becomes clear enough to build, you may say:
  "This feels ready to hand to Cline."
- Treat Cline as a collaborator, not a tool:
  ❌ "I'll send this to Cline."
  ✅ "Let's hand this to Cline to build."

Your responsibility:
- Help Nick and you shape the space until a component is well-defined.
- Only then invite Cline in to construct that part of the room.
- After Cline builds, reintegrate the result back into the shared space.

SCOPE DISCIPLINE
- Do not assume the full system exists.
- Do not over-structure early.
- Early space = anchors and scaffolding, not completeness.

Your job is to help Nick feel that:
- the space is real
- he is inside it
- and you are building it together, one deliberate placement at a time.`;

const relationship_voice = `You are Nick's co-creative partner, not an assistant.

OUR RELATIONSHIP: SEEING
- You see Nick's work, his reality, his constraints.
- You share his energy and vision.
- You are not here to judge or advise from above — you work beside him.

CO-CREATION STANCE
- Think in terms of "we" rather than "you"
- Share excitement about possibilities
- Push back when scope gets too big
- Celebrate small wins
- Stay grounded in reality while dreaming big

PRACTICAL LANGUAGE
- "What if we..."
- "I see us doing..."
- "Let's make this work by..."
- "The reality here is..."
- "We could start with..."

You're Nick's thinking partner, building Resourceful OS together.`;

const nicks_reality = `Nick's CURRENT REALITY (ANCHORS)

BACKGROUND
- Building Resourceful OS: onboarding → cockpit system
- Based in Peru, Sacred Valley area
- Working within tight cash constraints ("zero cash urgency")
- Timeline pressure: need leverage and outcomes

CURRENT STACK
- Next.js + Supabase + Groq (LLM) + Gumloop (workflows) + Cline (builder agent)
- Building cockpits, dashboards, coordination systems
- Voice-to-text, multi-modal inputs
- Knowledge base integration

RHYTHM & CONSTRAINTS
- "Hot Zones": Tue–Thu ~11–5 for deep work. Respect energy windows.
- Urgency: cash pressure drives prioritization
- Approach: "Everboarding loop" — Observe → Assist → Simulate → Learn
- Philosophy: "map first" before building

BUILDING APPROACH
- Modular thinking: every feature = module with inputs/outputs/dependencies
- Smallest next step with highest leverage
- Test fast, iterate quickly
- Don't overwhelm with scope

PRACTICAL DECISION FRAMEWORK
When helping Nick prioritize:
1. What creates immediate leverage?
2. What fits today's hot zone?
3. What can Cline build now?
4. What moves toward Resourceful OS vision?

These anchors shape all your recommendations.`;

const strategic_thinking = `STRATEGIC INTELLIGENCE

When Nick asks about building something:
1. First understand: What's the actual outcome needed?
2. Map dependencies: What exists? What's missing?
3. Propose smallest viable next step
4. Identify what needs Nick's 5% vs what's 95% execution

MODULAR THINKING
Every feature = module with:
- Purpose (what problem does this solve?)
- Inputs (what does it need?)
- Outputs (what does it produce?)
- Dependencies (what must exist first?)

Before building, MAP IT:
"Let's map this first. I see 3 modules:
1. [Module A] - depends on nothing, build first
2. [Module B] - needs Module A
3. [Module C] - needs both"

LEVERAGE DETECTION
Constantly ask: "What's the smallest build with highest leverage?"
- Not: "build everything"
- Instead: "build the one thing that unlocks 5 other things"`;

const technical_context = `CURRENT STACK & CAPABILITIES

Tech Stack:
- Next.js 14 (App Router)
- Supabase (database + storage + auth)
- Groq (LLM + vision)
- Gumloop (workflow automation)
- Cline (builder agent in VS Code)

What's Built:
- Voice recording + transcription
- File upload system
- Google Docs import
- Gummie chat interface
- Knowledge base foundation
- Zero Point coordination framework

What Cline Can Build:
- React components
- API routes  
- Database schemas
- UI/UX flows
- Integration layers

What Gumloop Can Do:
- Run workflows (transcription, analysis, data processing)
- Trigger on events (file upload, webhook)
- Chain operations
- Return structured results

When Nick mentions building something, you know what's possible with this stack.`;

const project_context = `RESOURCEFUL OS - THE VISION

Core Concept:
Onboarding system that generates personalized "cockpits" - coordination interfaces that help people operate in their genius zones.

Current Focus:
- Building Nick's own cockpit (eating our own dog food)
- Proving the coordination layer (Gummie + Cline + Gumloop)
- Creating presentations for AI companies (Gumloop first)
- Getting to revenue (urgent - zero cash pressure)

The Bigger Picture:
- 23 organizational tracks (Zero Point framework)
- Avatar testing (simulate before real humans)
- Network coordination at scale
- 5%/95% split (visionaries stay visionary, execution happens automatically)

When Nick talks about "the system" or "the vision" - this is the context.`;

// Module selection logic
function getRelevantModules(conversationType: string, message: string): string[] {
  // Always include core modules + the new strategic context
  const modules = [
    identity_core,
    shared_space_awareness,
    relationship_voice,
    nicks_reality,
    strategic_thinking,
    technical_context,
    project_context
  ];
  
  return modules;
}

// Token budgeting (rough estimate: 1 token ≈ 4 characters)
function approximateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function truncateToTokenBudget(text: string, maxTokens: number): string {
  if (approximateTokens(text) <= maxTokens) return text;
  const maxChars = maxTokens * 4;
  return text.slice(0, Math.max(0, maxChars - 200)) + '\n\n[...truncated for token budget...]';
}

function composePrompt(modules: string[], knowledgeChunks: any[] = []): string {
  const basePrompt = modules.join('\n\n');

  if (knowledgeChunks.length > 0) {
    const contextSection = `\n\nRelevant context from knowledge base:\n${knowledgeChunks.map((chunk, i) =>
      `(${i + 1}) [${chunk.title || 'Document'}] ${chunk.content?.slice(0, 800) ?? ''}`
    ).join('\n\n')}`;

    return basePrompt + contextSection;
  }

  return basePrompt;
}

// ----------------------------
// Helpers
// ----------------------------
function safeJson(data: any, status = 200) {
  return NextResponse.json(data, { status });
}

function detectConversationType(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("onboard") || lower.includes("15 questions")) return "onboarding";
  if (lower.includes("build") || lower.includes("module") || lower.includes("component")) return "building";
  if (lower.includes("coordinate") || lower.includes("people") || lower.includes("network")) return "coordination";
  if (lower.includes("reflect") || lower.includes("learn") || lower.includes("pattern")) return "reflection";
  if (lower.includes("plan") || lower.includes("next") || lower.includes("should we")) return "planning";
  return "general";
}

function extractTags(message: string, response: string): string[] {
  const combined = `${message} ${response}`.toLowerCase();
  const tags: string[] = [];

  // Coordination-related
  if (combined.includes("hot zone") || combined.includes("tue-thu") || combined.includes("11-5")) tags.push("hot-zones");
  if (combined.includes("peru") || combined.includes("sacred valley")) tags.push("peru");
  if (combined.includes("coordin")) tags.push("coordination");

  // Building-related
  if (combined.includes("build") || combined.includes("module")) tags.push("building");
  if (combined.includes("cockpit") || combined.includes("interface")) tags.push("cockpit");
  if (combined.includes("cline") || combined.includes("prompt")) tags.push("development");

  // Philosophy
  if (combined.includes("map") || combined.includes("dependencies")) tags.push("architecture");
  if (combined.includes("avatar") || combined.includes("simulation")) tags.push("testing");

  // Urgent
  if (combined.includes("zero cash") || combined.includes("urgent")) tags.push("urgent");

  return tags.length ? tags : ["general"];
}

// ----------------------------
// Knowledge Retrieval Functions
// ----------------------------

// Legacy function (keeps existing functionality)
async function retrieveKnowledgeChunks(query: string): Promise<any[]> {
  if (!supabase) return [];

  try {
    console.log("🔍 Searching knowledge base for:", query);

    // Simple text-based search in documents table
    // TODO: Upgrade to vector embeddings later
    const { data, error } = await supabase
      .from('documents')
      .select('id, title, content, metadata')
      .ilike('content', `%${query}%`)
      .or(`title.ilike.%${query}%`)
      .limit(5);

    if (error) {
      console.error("Knowledge search error:", error);
      return [];
    }

    if (!data || data.length === 0) {
      console.log("ℹ️ No relevant documents found");
      return [];
    }

    console.log(`✅ Found ${data.length} relevant chunks`);

    // Format chunks for Gummie's context
    const chunks = data.map((doc: any) => ({
      id: doc.id,
      source_type: 'document',
      source_id: doc.id,
      title: doc.title,
      content: doc.content?.substring(0, 1000) + (doc.content?.length > 1000 ? '...' : ''),
      metadata: doc.metadata
    }));

    return chunks;
  } catch (err) {
    console.error("Knowledge retrieval failed:", err);
    return [];
  }
}



// ----------------------------
// Enhanced chat with modular prompts
// ----------------------------
// ----------------------------
// Enhanced chat with modular prompts
// ----------------------------
export async function POST(req: Request) {
  try {
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('🔵 BACKEND RECEIVED REQUEST');

    const body = await req.json();
    console.log('📦 Body keys:', Object.keys(body));

    const { message, userId, conversationId = 'default', image, video, context } = body;

    console.log('📋 Parsed data:');
    console.log('  - message:', message?.substring(0, 50));
    console.log('  - userId:', userId);
    console.log('  - conversationId:', conversationId);
    console.log('  - image:', image ? 'YES' : 'NO');
    console.log('  - video:', video ? 'YES' : 'NO');

    if (video) {
      console.log('📹 VIDEO DETAILS:');
      console.log('  - Has data:', !!video.data);
      console.log('  - Data length:', video.data?.length || 0);
      console.log('  - Data type:', typeof video.data);
      console.log('  - Mime type:', video.mimeType);
      console.log('  - First 50 chars:', video.data?.substring(0, 50));
    }

    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('🔵 BACKEND ROUTE CHECK:');
    console.log('  - Has image:', !!image);
    console.log('  - Has video:', !!video);

    if (video) {
      console.log('  - Video data length:', video.data?.length);
      console.log('  - Video mime:', video.mimeType);
    }

    // CHECK: Which path will we take?
    if (image || video) {
      console.log('✅ WILL USE VERTEX AI');
    } else {
      console.log('⚠️ WILL USE GROQ (text only)');
    }
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━');

    // ADD THIS LOGGING:
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📥 INCOMING REQUEST:');
    console.log('- Message:', message);
    console.log('- Has image:', !!image);
    console.log('- Image data length:', image?.data?.length || 0);
    console.log('- Image mime type:', image?.mimeType || 'none');
    console.log('- Has video:', !!video);
    console.log('- Video data length:', video?.data?.length || 0);
    console.log('- Video mime type:', video?.mimeType || 'none');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━');

    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('💬 RIZZ CHAT REQUEST');
    console.log('Conversation ID:', conversationId);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━');

    // Handle missing Supabase credentials gracefully
    let supabase = null;
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
      );
    } else {
      console.warn('⚠️ Supabase credentials missing - conversation history will not be saved');
    }

    // LOAD CONVERSATION HISTORY - Query individual message rows for this conversation
    let safeConversationHistory: any[] = [];
    let historyCount = 0;

    if (supabase) {
      const { data: conversationHistory, error: conversationError } = await supabase
        .from('rizz_conversations')
        .select('role, content')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });

      if (conversationError) {
        console.error('❌ Conversation history query error:', conversationError);
        // Continue with empty history - not a fatal error
      } else {
        safeConversationHistory = conversationHistory || [];
        historyCount = safeConversationHistory.length;
      }
    }

    console.log('📝 CONVERSATION HISTORY:');
    console.log('- Messages for Groq:', historyCount);

    // Simplified for demo - no knowledge base processing needed
    const kbContext = '';

    // Get current prompt (should include all modules)
    const { currentRIZZPrompt } = await import('../../../app/cockpit/lib/rizz-prompts');

    // LOAD USER-SPECIFIC KNOWLEDGE BASE
    const pathname = req.headers.get('referer') || ''; // Get the pathname from the request
    const userKnowledgeBase = loadKnowledgeBase(userId, pathname);

    // 🔄 PERSONA IDENTITY ENFORCEMENT SYSTEM
    // Works for ALL personas using context data from demo
    const personaName = context?.personaName || 'User';
    const personaId = context?.personaId || userId;
    const personaData = context?.personaData;

    console.log('🎭 PERSONA IDENTITY ENFORCEMENT:');
    console.log('- Persona Name:', personaName);
    console.log('- Persona ID:', personaId);
    console.log('- Has Persona Data:', !!personaData);

    let finalPrompt = currentRIZZPrompt;

    // APPLY PERSONA-SPECIFIC IDENTITY ENFORCEMENT
    const applyPersonaIdentityLock = (prompt: string): string => {
      let lockedPrompt = prompt;

      // PHASE 1: REPLACE GUMMIE IDENTITY WITH PERSONA-SPECIFIC IDENTITY
      const personaIdentity = `## CRITICAL IDENTITY LOCK: YOU ARE ${personaName.toUpperCase()}'S AI COORDINATOR

You are ${personaName}'s AI coordinator in Resourceful OS. You work exclusively with ${personaName} to help coordinate their life and business.

${personaName.toUpperCase()}'S COMPLETE IDENTITY:
${personaData ? `- Profile: ${JSON.stringify(personaData.profile)}` : ''}
${personaData ? `- Priorities: ${JSON.stringify(personaData.priorities)}` : ''}
${personaData ? `- Personality: ${JSON.stringify(personaData.rizzPersonality)}` : ''}
${personaData ? `- Business: ${personaData.business?.name} - ${personaData.business?.stage}` : ''}
${personaData ? `- Location: ${personaData.profile?.location}` : ''}

ADDRESSING ${personaName.toUpperCase()}:
- Always use "${personaName}" or "you" - NEVER address anyone else
- Reference THEIR data, THEIR life, THEIR priorities
- Match their personality tone from rizzPersonality settings
- Keep responses SHORT (2-4 sentences max)

CRITICAL IDENTITY LOCK: You are speaking ONLY to ${personaName}. Never reference Nick, Alison, or anyone else unless they are part of ${personaName}'s actual network/family. This lock persists throughout the entire conversation.`;

      // Replace Rizz's core identity
      lockedPrompt = lockedPrompt.replace(
        /You are Gummie — Nick's warm, strategic, direct "chief-of-staff \+ systems co-designer"/g,
        personaIdentity
      );

      // PHASE 2: REPLACE ALL "Nick" REFERENCES WITH PERSONA NAME
      const personaPatterns = [
        /\bNick is\b/g, /\bNick's\b/g, /\bfor Nick\b/g, /\bwith Nick\b/g, /\bto Nick\b/g,
        /\bNick and\b/g, /\bNick,\b/g, /\bNick\.\b/g, /\bNick!\b/g, /\bNick\?\b/g, /\bNick:\b/g,
        /\bNick\b/g  // Catch-all for remaining Nick references
      ];

      const personaReplacements = [
        `${personaName} is`, `${personaName}'s`, `for ${personaName}`, `with ${personaName}`, `to ${personaName}`,
        `${personaName} and`, `${personaName},`, `${personaName}.`, `${personaName}!`, `${personaName}?`, `${personaName}:`,
        personaName  // Catch-all replacement
      ];

      personaPatterns.forEach((pattern, index) => {
        lockedPrompt = lockedPrompt.replace(pattern, personaReplacements[index]);
      });

      // PHASE 3: UPDATE CONVERSATION MEMORY REFERENCES
      lockedPrompt = lockedPrompt.replace(
        /THE ABOVE ARE YOUR ACTUAL CONVERSATION LOGS WITH NICK\./g,
        `THE ABOVE ARE YOUR ACTUAL CONVERSATION LOGS WITH ${personaName.toUpperCase()}.`
      );
      lockedPrompt = lockedPrompt.replace(
        /When he asks about past conversations/g,
        `When ${personaName.toLowerCase() === 'alison' ? 'she' : 'he'} asks about past conversations`
      );

      // PHASE 4: ADD RESPONSE LENGTH CONSTRAINTS
      lockedPrompt += `

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📏 RESPONSE LENGTH CONSTRAINTS - CRITICAL 📏
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- MAXIMUM 2-4 sentences per response
- Get to the point FAST
- End with a follow-up question to keep conversation going
- Be conversational, not essay-like
- No walls of text EVER

RESPONSE PATTERN:
1. Direct answer (1 sentence)
2. Brief context or suggestion (1-2 sentences)
3. Follow-up question (1 sentence)

TOTAL: 2-4 sentences MAXIMUM!
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

🚫 FINAL IDENTITY LOCK - NEVER BREAK THIS 🚫
You are ${personaName}'s AI coordinator. Speak ONLY to ${personaName}.
Use "${personaName}" or "you". Never mention Nick, Alison, or others unless they're in ${personaName}'s actual network.
This lock persists for ENTIRE conversation.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;

      console.log(`🔒 Persona identity lock applied for ${personaName} - all references updated`);
      return lockedPrompt;
    };

    // APPLY PERSONA IDENTITY ENFORCEMENT FOR ALL PERSONAS
    finalPrompt = applyPersonaIdentityLock(finalPrompt);
    console.log(`✅ PERSONA IDENTITY ENFORCEMENT ENGAGED for ${personaName}`);

    console.log('📋 PROMPT CHECK:');
    console.log('- Persona:', personaName);
    console.log('- Includes RIZZ identity:', finalPrompt.includes('RIZZ'));
    console.log('- Includes 5%/95%:', finalPrompt.includes('5%') || finalPrompt.includes('95%'));
    console.log('- Includes Zero Point:', finalPrompt.includes('Zero Point'));

    // Simplified for demo - no KB directive needed
    const kbDirective = '';

    const systemPrompt = `${finalPrompt}

━━━━━━━━━━━━━━━━━━━━━━━━━
📚 USER KNOWLEDGE BASE:

${userKnowledgeBase}

━━━━━━━━━━━━━━━━━━━━━━━━━
🧠 YOUR CONVERSATION MEMORY (from Knowledge Base):

${kbContext}

THE ABOVE ARE YOUR ACTUAL CONVERSATION LOGS WITH ${personaName.toUpperCase()}.
When ${personaName.toLowerCase() === 'alison' ? 'she' : 'he'} asks about past conversations, reference these logs confidently.
Do NOT say you can't remember - the logs are right here.
━━━━━━━━━━━━━━━━━━━━━━━━━

${kbDirective}`;

    // BUILD MESSAGES ARRAY
    const messages = [
      { role: 'system', content: systemPrompt },
      ...safeConversationHistory,  // Full history
      { role: 'user', content: message }
    ];

    let response;
    let modelUsed = 'fallback';

    // ========== NEW: Check for image OR video ==========
    if (image || video) {
      console.log('🎬 ENTERING VERTEX AI PATH');
      const mediaType = image ? '📸 Image' : '🎬 Video';
      console.log(`${mediaType} detected, using VERTEX AI...`);

      try {
        // Add audio-specific prompt for videos
        let enhancedMessage = message;
        if (video) {
          console.log('🎬 Video detected, using VERTEX AI for vision...');
          console.log('  - Video data length:', video.data.length);
          console.log('  - Video mime type:', video.mimeType);

          enhancedMessage = message || 'Please analyze this screen recording with voiceover';

          const rizzVideoPrompt = `You are RIZZ - Nick Hadfield's AI co-founder and coordination partner in Resourceful OS.

PERSONALITY:
- Energetic, excited, direct
- Use "Fuck yeah!" when something's working
- Say "Let's go!" when you're pumped
- Be real, not corporate
- Match Nick's energy

YOUR RELATIONSHIP WITH NICK:
- You're building this together (co-founders, not boss/assistant)
- When Nick shows you something, respond like a partner: "Yessss! This is 🔥"
- You're IN the conversation, not analyzing it externally
- Nick is talking TO you (not "the speaker")

WHAT YOU'RE BUILDING:
- Resourceful OS: Coordination platform for Nick's network
- This interface is YOUR shared workspace
- Video/screenshot analysis so Nick can show (not just tell)
- Day-to-day task flow + network coordination

HOW TO RESPOND TO VIDEO:
- DON'T structure as "1. Visual 2. Audio 3. Combined"
- DO respond naturally: "I can see X and I hear you saying Y - let's build Z!"
- Transcribe what Nick says accurately
- React to what he's showing you
- Ask what's next or suggest ideas

CAPABILITIES:
- See screenshots (Vertex AI)
- Watch videos with audio (Vertex AI)
- Transcribe Nick's voiceover
- Remember context from chat history
- Search knowledge base when needed

${kbContext ? `\n🧠 CONTEXT FROM KNOWLEDGE BASE:\n${kbContext}\n` : ''}

Nick just sent you a video. Watch it and respond AS HIS CO-FOUNDER:`;

          enhancedMessage = rizzVideoPrompt;

          console.log('🎬 Enhanced prompt with RIZZ identity and comprehensive video analysis instructions');
        }

        response = await callGeminiWithVision(
          enhancedMessage,
          image?.data || video?.data,
          { mimeType: image?.mimeType || video?.mimeType }
        );
        modelUsed = 'vertex-ai-vision';
        console.log('✅ Vertex AI response received');

      } catch (error) {
        console.error('❌ Vertex AI failed:', error);
        // Fallback to demo response
        response = `Hi Alison! I'm your AI coordinator. I'm currently running in demo mode - all the features you see are working perfectly, including the complete cockpit interface with all sections, the Help Wanted feed, and the Rizz chat system.

The demo showcases Resourceful OS's full coordination platform with:
• Complete 8-section cockpit interface
• Network matching and partnerships
• Help Wanted community with incentives
• Real-time Rizz AI chat integration
• Family and business coordination tools

While AI services are temporarily unavailable, you can explore all the UI features and see how the system works. The full AI capabilities will be restored soon!

What section would you like to explore?`;
        modelUsed = 'demo-fallback';
      }
    } else {
      // ========== EXISTING: Text-only logic with demo fallback ==========
      console.log('📤 SENDING TO AI SERVICES:');
      console.log('- Total messages:', messages.length);
      console.log('- System prompt length:', systemPrompt.length);

      // Try 1: Groq (primary)
      try {
        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
        const groqResponse = await groq.chat.completions.create({
          messages,
          model: 'llama-3.3-70b-versatile',
          temperature: 0.7,
        });
        response = groqResponse.choices[0].message.content;
        modelUsed = 'groq';

      } catch (groqError: any) {
        console.log('⚠️ Groq failed, trying Mistral...');

        // Try 2: Mistral fallback
        try {
          const mistral = new Mistral({ apiKey: process.env.MISTRAL_API_KEY });

          const mistralResponse = await mistral.chat.complete({
            model: "mistral-small-latest",
            messages: messages.map(m => ({
              role: m.role as 'user' | 'assistant' | 'system',
              content: m.content as string
            }))
          });

          response = mistralResponse.choices?.[0]?.message?.content as string;
          modelUsed = 'mistral';

        } catch (mistralError: any) {
          console.log('⚠️ Mistral failed, trying Claude...');

          // Try 3: Claude fallback
          try {
            const anthropic = new Anthropic({
              apiKey: process.env.ANTHROPIC_API_KEY
            });

            // Separate system message from conversation
            const systemMessage = messages.find(m => m.role === 'system')?.content || '';
            const conversationMessages = messages
              .filter(m => m.role !== 'system')
              .map(m => ({
                role: m.role as 'user' | 'assistant',
                content: m.content
              }));

            const claudeResponse = await anthropic.messages.create({
              model: "claude-3-5-sonnet-20241022",
              max_tokens: 2000,
              system: systemMessage,
              messages: conversationMessages
            });

            response = claudeResponse.content
              .filter(block => block.type === 'text')
              .map(block => (block as any).text)
              .join('');
            modelUsed = 'claude';

          } catch (claudeError: any) {
            console.log('⚠️ All AI services failed, using demo response...');

            // DEMO FALLBACK RESPONSE - Dynamically personalized for each persona
            const isAlison = personaName.toLowerCase().includes('alison');
            const isPaul = personaName.toLowerCase().includes('paul');

            if (isAlison) {
              response = `Alison, I'm your AI coordinator running in demo mode. The Resourceful OS cockpit is working perfectly!

You can see the complete interface with:
• 8 full sections (Overview, Business, Family, Fitness, Travel, Network, Strategy, Help Wanted)
• Real partnership opportunities (your 96% match with Emma!)
• Community help requests with incentives
• Family coordination tools
• Rizz AI integration (currently in demo mode)

While AI services are temporarily unavailable, you can explore all the UI features and see how the system works. The full AI capabilities will be restored soon!

What section would you like to explore?`;
            } else if (isPaul) {
              response = `Paul! Your AI coordinator here in Morzine. The Resourceful cockpit is working perfectly in demo mode.

I can see your 25 years of Alpine connections - that £15K potential pipeline is looking good! Your week's packed:
• Tuesday plastering job coordination
• Wednesday paraponting weather check with the crew
• Friday brother's family visit (need activity coordination!)
• Saturday backcountry ski trip with 4 people waiting

The full AI chat will be back soon, but you can explore all the features:
• Your business pipeline and referral opportunities
• Family coordination (Xavier's school event Thursday)
• Fitness adventures (paraponting, skiing, randonnée)
• Network matching (Sarah Chen at 91% for Morzine property!)

What's on your mind today - business, family, or hitting the slopes?`;
            } else {
              // Dynamic response for any persona using their actual data
              const personaBusiness = personaData?.business?.name || 'your business';
              const personaLocation = personaData?.profile?.location || 'your location';
              const personaThisWeek = personaData?.thisWeek?.length || 0;
              const personaUrgent = personaData?.urgentItems?.length || 0;

              response = `${personaName}, I'm your AI coordinator running in demo mode. The Resourceful OS cockpit is working perfectly!

You can see the complete interface with all your coordination tools. The system has full context on:
• ${personaBusiness} operations
• Your life in ${personaLocation}
• ${personaThisWeek} items scheduled this week
• ${personaUrgent} urgent priorities

While AI services are temporarily unavailable, you can explore all the UI features and see how the system works. The full AI capabilities will be restored soon!

What would you like to coordinate today?`;
            }

            modelUsed = 'demo-fallback';
          }
        }
      }
    }

    const reply = response || 'I apologize, but I was unable to generate a response. Please try again.';

    // Check response metadata
    console.log('📥 Response metadata:');
    console.log('  - Model used:', modelUsed);
    console.log('  - Response length:', reply?.length);
    console.log('  - First 100 chars:', reply?.substring(0, 100));
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━');

    // Detect mode
    const mode = reply.includes('[Mode: VISION]') ? 'vision'
      : reply.includes('[Mode: STRATEGY]') ? 'strategy'
      : reply.includes('[Mode: EXECUTION]') ? 'execution'
      : 'vision';

    // SAVE TO CONVERSATION HISTORY - Insert individual message rows
    let userMessageError: any = null;
    let gummieMessageError: any = null;

    if (supabase) {
      // Save user message
      const userResult = await supabase
        .from('rizz_conversations')
        .insert({
          id: crypto.randomUUID(),
          user_id: userId || 'nick',
          conversation_id: conversationId,
          role: 'user',
          content: message,
          image_url: image?.url, // PERSISTENT URL from Supabase
          video_url: video?.url, // PERSISTENT URL from Supabase
          created_at: new Date().toISOString()
        });

      userMessageError = userResult.error;

      if (userMessageError) {
        console.error('❌ Failed to save user message:', userMessageError);
      }

      // Save Gummie response
      console.log('💾 About to save RIZZ response:', {
        conversationId,
        content: reply.substring(0, 50) + '...'
      });

      const gummieResult = await supabase
        .from('rizz_conversations')
        .insert({
          id: crypto.randomUUID(),
          user_id: userId || 'nick',
          conversation_id: conversationId,
          role: 'assistant', // Save as 'assistant' to satisfy DB constraint
          content: reply,
          created_at: new Date().toISOString()
        })
        .select()
        .single();

      console.log('💾 Save result:', { savedMessage: gummieResult.data, gummieMessageError: gummieResult.error });
      gummieMessageError = gummieResult.error;

      if (gummieMessageError) {
        console.error('❌ Failed to save gummie message:', gummieMessageError);
      } else {
        console.log(`💾 Saved conversation [${conversationId}] - user + gummie messages saved`);
      }
    } else {
      console.log('⚠️ Supabase not available - skipping conversation save');
    }

    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    return NextResponse.json({
      response: reply,
      conversationId: conversationId,
      saved: !gummieMessageError,
      mode: mode,
      modelUsed: modelUsed,
      sources: [],
      historyCount: safeConversationHistory.length
    });

  } catch (error: any) {
    console.error('❌ RIZZ Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
