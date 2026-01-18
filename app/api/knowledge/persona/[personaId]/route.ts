import { promises as fs } from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';

const KNOWLEDGE_DIR = path.join(process.cwd(), 'data', 'knowledge');

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ personaId: string }> }
) {
  const { personaId } = await params;
  try {
    const filePath = path.join(KNOWLEDGE_DIR, 'personas', `${personaId}-knowledge.md`);
    const knowledge = await fs.readFile(filePath, 'utf-8');
    return NextResponse.json({ knowledge });
  } catch (error) {
    console.error(`Failed to load knowledge for persona ${personaId}:`, error);
    return NextResponse.json(
      { error: 'Persona knowledge not found' },
      { status: 404 }
    );
  }
}
