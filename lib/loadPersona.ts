import fs from 'fs/promises';
import path from 'path';
import { PersonaData } from '../data/schemas/persona.schema';

export async function loadPersona(personaId: string): Promise<PersonaData> {
  const filePath = path.join(process.cwd(), 'data', 'personas', `${personaId}.json`);

  try {
    const fileContent = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(fileContent) as PersonaData;
  } catch (error) {
    throw new Error(`Persona "${personaId}" not found`);
  }
}

export async function listPersonas(): Promise<string[]> {
  const dirPath = path.join(process.cwd(), 'data', 'personas');
  const files = await fs.readdir(dirPath);
  return files
    .filter(file => file.endsWith('.json'))
    .map(file => file.replace('.json', ''));
}
