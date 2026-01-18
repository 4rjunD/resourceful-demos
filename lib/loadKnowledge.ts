import fs from 'fs/promises';
import path from 'path';

export async function loadSharedKnowledge(): Promise<string> {
  const filePath = path.join(
    process.cwd(),
    'data',
    'knowledge',
    'shared',
    'resourceful-core.md'
  );
  return await fs.readFile(filePath, 'utf-8');
}

export async function loadPersonaKnowledge(personaId: string): Promise<string> {
  const filePath = path.join(
    process.cwd(),
    'data',
    'knowledge',
    'personas',
    `${personaId}-knowledge.md`
  );

  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch (error) {
    // Fallback if no persona-specific knowledge exists
    console.warn(`No knowledge file found for persona ${personaId}, using empty knowledge`);
    return '';
  }
}
