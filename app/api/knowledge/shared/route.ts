import { promises as fs } from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';

const KNOWLEDGE_DIR = path.join(process.cwd(), 'data', 'knowledge');

export async function GET() {
  try {
    const filePath = path.join(KNOWLEDGE_DIR, 'shared', 'resourceful-core.md');
    const knowledge = await fs.readFile(filePath, 'utf-8');
    return NextResponse.json({ knowledge });
  } catch (error) {
    console.error('Failed to load shared knowledge:', error);
    return NextResponse.json(
      { error: 'Shared knowledge not found' },
      { status: 404 }
    );
  }
}
