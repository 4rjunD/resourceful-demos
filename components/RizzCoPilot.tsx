'use client';

import { useState, useEffect, useRef } from 'react';
import { PersonaData } from '../data/schemas/persona.schema';
import { RizzChatResponse } from '../lib/persona-system/types';
import { useConversation } from '../lib/ConversationContext';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

interface RizzCoPilotProps {
  persona: PersonaData;
  rizzContext: string;
  sharedKnowledge?: string;
  personaKnowledge?: string;
  mode: 'sidebar' | 'main';
}

export default function RizzCoPilot({
  persona,
  rizzContext,
  sharedKnowledge = '',
  personaKnowledge = '',
  mode
}: RizzCoPilotProps) {
  // Use shared conversation hook - SAME INSTANCE across both modes
  const { messages, addMessage, clearConversation } = useConversation(persona.id);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copilotMode, setCopilotMode] = useState<string>('strategy');
  const [focus, setFocus] = useState<string>('business');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initialize with persona-specific welcome message if empty (only once across all instances)
  useEffect(() => {
    if (messages.length === 0) {
      const welcomeMessage = persona.id === 'paul'
        ? `Hi Paul, welcome to your prototype life, business, and family management platform. It's created to give you a grounded first draft vision of how things could work.

I'm looking to understand how this could serve your needs best, and how we can bring your Morzine network on board to get things working properly and to monetise your network.`
        : `Hi Alison, welcome to your Resourceful OS cockpit. This is your complete coordination platform with all the tools you need to manage your life and business.

You can explore the 8 main sections: Overview, Business, Family, Fitness, Travel, Network, Strategy, and Help Wanted. Everything is working perfectly - let's coordinate your world together.`;

      addMessage('assistant', welcomeMessage);
    }
  }, [messages.length, addMessage, persona.id]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async () => {
    if (!input.trim()) return;

    const userContent = input;
    setInput('');
    setLoading(true);

    // Add user message
    addMessage('user', userContent);

    try {
      const requestBody = {
        message: userContent,
        userId: `${persona.id}-rizz-copilot-user`,
        context: {
          personaId: persona.id,
          personaName: persona.name,
          personaData: persona,
          sharedKnowledge,
          personaKnowledge,
          rizzContext: `YOU ARE SPEAKING TO: ${persona.name} (ID: ${persona.id})
NEVER call them by any other name. Use "${persona.name}" or "you" ONLY.
Their life: ${JSON.stringify(persona.profile)}
Their priorities: ${JSON.stringify(persona.priorities)}
Their personality: ${JSON.stringify(persona.rizzPersonality)}

RESPONSE STYLE: 2-4 sentences MAX, conversational like texting, end with question.`,
          conversationHistory: messages,
          mode: mode === 'main' ? copilotMode : 'chat',
          focus: mode === 'main' ? focus : undefined
        }
      };

      const response = await fetch('/api/rizz', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const rizzResponse: RizzChatResponse = await response.json();

      // Add assistant message
      addMessage('assistant', rizzResponse.response);
    } catch (error) {
      console.error('Failed to send message:', error);
      addMessage('assistant', 'Sorry, I had trouble processing that. Can you try again?');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  if (mode === 'sidebar') {
    // Compact sidebar version
    return (
      <div className="bg-white rounded-lg shadow-sm h-full flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                <span className="text-white font-bold text-sm">R</span>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Rizz Co-Pilot</h3>
                <div className="flex items-center space-x-1">
                  <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                  <span className="text-sm text-gray-600">Online</span>
                </div>
              </div>
            </div>
            {/* Clear button */}
            <button
              onClick={clearConversation}
              className="text-xs text-gray-500 hover:text-red-600"
              title="Clear conversation"
            >
              🗑️ Clear
            </button>
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((message, index) => (
            <div
              key={index}
              className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-md px-4 py-3 rounded-2xl ${
                  message.role === 'user'
                    ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-br-md'
                    : 'bg-gray-100 text-gray-900 rounded-bl-md'
                }`}
              >
                <div className="flex items-center space-x-2 mb-1">
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                    message.role === 'user'
                      ? 'bg-blue-800 text-white'
                      : 'bg-gradient-to-r from-blue-500 to-purple-600 text-white'
                  }`}>
                    {message.role === 'user' ? persona.name.charAt(0).toUpperCase() : 'R'}
                  </div>
                  <span className={`text-xs font-medium ${
                    message.role === 'user' ? 'text-blue-100' : 'text-gray-600'
                  }`}>
                    {message.role === 'user' ? persona.name : 'Rizz'}
                  </span>
                </div>
                <p className={`text-sm leading-relaxed ${
                  message.role === 'user' ? 'text-white' : 'text-gray-900'
                }`}>
                  {message.content}
                </p>
                <p className={`text-xs mt-2 ${
                  message.role === 'user' ? 'text-blue-200' : 'text-gray-500'
                }`}>
                  {new Date(message.timestamp).toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </p>
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-gray-100 px-4 py-3 rounded-2xl rounded-bl-md max-w-md">
                <div className="flex items-center space-x-2 mb-1">
                  <div className="w-6 h-6 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full flex items-center justify-center text-xs font-bold text-white">
                    R
                  </div>
                  <span className="text-xs font-medium text-gray-600">Rizz</span>
                </div>
                <div className="flex items-center space-x-2">
                  <div className="animate-pulse flex space-x-1">
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                  </div>
                  <span className="text-sm text-gray-600">Rizz is thinking...</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Input Area */}
        <div className="border-t border-gray-200 p-4 bg-gray-50">
          <div className="flex space-x-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Ask Rizz Co-Pilot..."
              className="flex-1 px-4 py-3 border border-gray-300 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
              disabled={loading}
            />
            <button
              onClick={sendMessage}
              disabled={loading || !input.trim()}
              className="px-6 py-3 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-full hover:from-blue-700 hover:to-blue-800 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-all duration-200 transform hover:scale-105"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Main area version (full CoPilot interface)
  return (
    <div className="flex h-screen bg-gray-50">
      {/* Main Chat Area - 70% */}
      <div className="w-[70%] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-purple-600 to-pink-600 px-8 py-5 text-white">
          <div className="flex items-center gap-3 mb-2">
            <span className="text-3xl">🤖</span>
            <h1 className="text-2xl font-bold">Rizz Co-Pilot</h1>
            <span className="ml-auto text-xs bg-white/20 px-3 py-1 rounded-full">
              UNIFIED AI COORDINATOR
            </span>
          </div>
          <p className="text-sm opacity-90">
            Work together with Resourceful OS to coordinate your life. Discuss business strategy,
            family logistics, network opportunities - I've got full context on {persona.name}'s world.
          </p>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div className={`flex gap-3 max-w-[80%] ${
                msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
              }`}>
                {/* Avatar */}
                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white font-bold flex-shrink-0 ${
                  msg.role === 'user'
                    ? 'bg-blue-600'
                    : 'bg-gradient-to-br from-purple-500 to-pink-500'
                }`}>
                  {msg.role === 'user' ? persona.name.charAt(0) : '🤖'}
                </div>

                {/* Message Bubble */}
                <div className={`rounded-2xl px-5 py-4 ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white rounded-tr-none'
                    : 'bg-white border border-gray-200 text-gray-900 rounded-tl-none shadow-sm'
                }`}>
                  <div className="text-sm font-medium mb-1 opacity-70">
                    {msg.role === 'user' ? persona.name : 'Rizz Co-Pilot'}
                  </div>
                  <div className="leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </div>
                  <div className="text-xs opacity-60 mt-2">
                    {new Date(msg.timestamp).toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </div>
                </div>
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="flex gap-3 max-w-[80%]">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold">
                  🤖
                </div>
                <div className="bg-white border border-gray-200 rounded-2xl rounded-tl-none px-5 py-4 shadow-sm">
                  <div className="flex gap-2">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="bg-white border-t px-8 py-6">
          <div className="flex gap-3">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={`Work with Rizz Co-Pilot on ${persona.name}'s coordination...`}
              disabled={loading}
              rows={3}
              className="flex-1 px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
            />
            <button
              onClick={sendMessage}
              disabled={loading || !input.trim()}
              className="px-8 py-3 bg-gradient-to-r from-purple-600 to-pink-600 text-white rounded-xl hover:from-purple-700 hover:to-pink-700 disabled:opacity-50 disabled:cursor-not-allowed font-medium transition-all shadow-lg"
            >
              Send
            </button>
          </div>
          <div className="text-xs text-gray-500 mt-2">
            Press Enter to send, Shift+Enter for new line
          </div>
        </div>
      </div>

      {/* Settings Sidebar - 30% */}
      <div className="w-[30%] bg-white border-l flex flex-col">
        {/* Header */}
        <div className="px-6 py-5 border-b">
          <h2 className="text-lg font-bold text-gray-900">Co-Pilot Settings</h2>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
          {/* Mode Selection */}
          <div>
            <h3 className="text-sm font-bold text-gray-700 mb-4 flex items-center gap-2">
              <span>🎯</span> Mode
            </h3>
            <div className="space-y-2">
              {[
                { value: 'vision', label: 'Vision', desc: 'Big picture thinking' },
                { value: 'strategy', label: 'Strategy', desc: 'Planning & coordination' },
                { value: 'execution', label: 'Execution', desc: 'Get things done' }
              ].map(modeOption => (
                <button
                  key={modeOption.value}
                  onClick={() => setCopilotMode(modeOption.value)}
                  className={`w-full text-left p-4 rounded-lg border-2 transition-all ${
                    copilotMode === modeOption.value
                      ? 'border-purple-500 bg-purple-50'
                      : 'border-gray-200 bg-white hover:border-purple-300'
                  }`}
                >
                  <div className="font-semibold text-sm">{modeOption.label}</div>
                  <div className="text-xs text-gray-600 mt-1">{modeOption.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Focus Selection */}
          <div>
            <h3 className="text-sm font-bold text-gray-700 mb-4 flex items-center gap-2">
              <span>📍</span> Focus
            </h3>
            <div className="space-y-2">
              {[
                { value: 'family', label: 'Family', icon: '👨‍👩‍👧' },
                { value: 'business', label: 'Business', icon: '💼' },
                { value: 'social', label: 'Social', icon: '🎉' }
              ].map(focusOption => (
                <button
                  key={focusOption.value}
                  onClick={() => setFocus(focusOption.value)}
                  className={`w-full text-left p-4 rounded-lg border-2 transition-all ${
                    focus === focusOption.value
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 bg-white hover:border-blue-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{focusOption.icon}</span>
                    <span className="font-semibold text-sm">{focusOption.label}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Quick Stats */}
          <div>
            <h3 className="text-sm font-bold text-gray-700 mb-4 flex items-center gap-2">
              <span>📊</span> Quick Stats
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-blue-50 rounded-lg text-center">
                <div className="text-2xl font-bold text-blue-600">{persona.thisWeek.length}</div>
                <div className="text-xs text-gray-600">This Week</div>
              </div>
              <div className="p-3 bg-red-50 rounded-lg text-center">
                <div className="text-2xl font-bold text-red-600">{persona.urgentItems.length}</div>
                <div className="text-xs text-gray-600">Urgent</div>
              </div>
            </div>
          </div>

          {/* Export */}
          <button
            className="w-full px-4 py-3 text-sm font-medium bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
            onClick={() => {
              const chatText = messages.map(m =>
                `${m.role === 'user' ? persona.name : 'Rizz Co-Pilot'} (${new Date(m.timestamp).toLocaleString()}):\n${m.content}\n`
              ).join('\n');
              navigator.clipboard.writeText(chatText);
              alert('Chat copied to clipboard!');
            }}
          >
            💾 Export Chat
          </button>
        </div>
      </div>
    </div>
  );
}
