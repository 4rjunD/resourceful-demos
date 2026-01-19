'use client';

import { createContext, useContext, useState, ReactNode } from 'react';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

interface ConversationState {
  [personaId: string]: Message[];
}

interface ConversationContextType {
  conversations: ConversationState;
  addMessage: (personaId: string, role: 'user' | 'assistant', content: string) => void;
  clearConversation: (personaId: string) => void;
}

const ConversationContext = createContext<ConversationContextType | undefined>(undefined);

export function ConversationProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<ConversationState>({});

  const addMessage = (personaId: string, role: 'user' | 'assistant', content: string) => {
    setConversations(prev => ({
      ...prev,
      [personaId]: [
        ...(prev[personaId] || []),
        { role, content, timestamp: Date.now() }
      ]
    }));
  };

  const clearConversation = (personaId: string) => {
    setConversations(prev => {
      const newState = { ...prev };
      delete newState[personaId];
      return newState;
    });
  };

  return (
    <ConversationContext.Provider value={{ conversations, addMessage, clearConversation }}>
      {children}
    </ConversationContext.Provider>
  );
}

export function useConversation(personaId: string) {
  const context = useContext(ConversationContext);
  if (!context) {
    throw new Error('useConversation must be used within ConversationProvider');
  }

  return {
    messages: context.conversations[personaId] || [],
    addMessage: (role: 'user' | 'assistant', content: string) =>
      context.addMessage(personaId, role, content),
    clearConversation: () => context.clearConversation(personaId)
  };
}
