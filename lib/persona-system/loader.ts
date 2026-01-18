import { promises as fs } from 'fs';
import path from 'path';
import { Persona } from './types';

const PERSONAS_DIR = path.join(process.cwd(), 'data', 'personas');

export async function loadPersona(personaId: string): Promise<Persona | null> {
  try {
    const filePath = path.join(PERSONAS_DIR, `${personaId}.json`);
    const fileContent = await fs.readFile(filePath, 'utf-8');
    const persona: Persona = JSON.parse(fileContent);
    return persona;
  } catch (error) {
    console.error(`Failed to load persona ${personaId}:`, error);
    return null;
  }
}

export async function getAllPersonaIds(): Promise<string[]> {
  try {
    const files = await fs.readdir(PERSONAS_DIR);
    return files
      .filter(file => file.endsWith('.json'))
      .map(file => file.replace('.json', ''));
  } catch (error) {
    console.error('Failed to get persona IDs:', error);
    return [];
  }
}
