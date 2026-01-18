export interface Persona {
  id: string;
  userId: string;
  name: string;
  age: number;
  location: string;
  role: string;
  business: {
    name: string;
    type: string;
    stage: string;
  };
  family: {
    partner: {
      name: string;
      relationship: string;
      business: string;
    };
    children: Array<{
      name: string;
      age: number;
    }>;
  };
  rizzTone: string;
  rizzFocus: string[];
}

export interface RizzChatRequest {
  userId: string;
  message: string;
  context: {
    user: string;
    persona?: Persona;
  };
  conversationId?: string;
  activeSkills?: string[];
}

export interface RizzChatResponse {
  response: string;
  conversationId: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}
