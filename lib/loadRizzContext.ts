import fs from 'fs/promises';
import path from 'path';

export async function loadRizzContext(personaId: string): Promise<string> {
  const filePath = path.join(process.cwd(), 'data', 'rizz-contexts', `${personaId}-context.md`);

  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch (error) {
    // Fallback to generic context if persona-specific doesn't exist
    return `You are speaking to a user of Resourceful OS. Be helpful and professional.`;
  }
}
