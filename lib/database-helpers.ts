// Mock database helpers for demo
export async function searchKnowledgeBase(query: string, userId?: string): Promise<string> {
  // Mock knowledge base search for demo
  return `
Paul Lake is a 47-year-old plasterer, project manager, and network connector based in Morzine, French Alps.
He has 25 years of experience in the local area and knows everyone in the property and services network.
His priorities include monetizing his extensive network connections, coordinating family time, and organizing adventures.
  `;
}
