// Mock Gemini integration for demo
export async function callGeminiWithVision(
  prompt: string,
  imageData?: string,
  context?: any
): Promise<string> {
  // Mock Gemini response for demo
  return `
Mate, that property in Morzine looks perfect! Sarah Chen would love this place.
Based on what I know about the local market, this could be worth £500-1,000 in referral fees.

Weather looks good for Wednesday too - perfect for organizing that paraponting group flight!
  `;
}
