import { promises as fs } from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { Persona } from '../../../../lib/persona-system/types';

const PERSONAS_DIR = path.join(process.cwd(), 'data', 'personas');

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ personaId: string }> }
) {
  try {
    const { personaId } = await params;
    console.log('PERSONAS_DIR:', PERSONAS_DIR);
    console.log('personaId:', personaId);
    console.log('process.cwd():', process.cwd());

    const filePath = path.join(PERSONAS_DIR, `${personaId}.json`);
    console.log('filePath:', filePath);

    const fileContent = await fs.readFile(filePath, 'utf-8');
    const persona: Persona = JSON.parse(fileContent);
    return NextResponse.json(persona);
  } catch (error) {
    console.error(`Failed to load persona ${(await params).personaId}:`, error);
    console.error('Error details:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: 'Persona not found', details: errorMessage },
      { status: 404 }
    );
  }
}
