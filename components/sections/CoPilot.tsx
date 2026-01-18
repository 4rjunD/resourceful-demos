// components/sections/CoPilot.tsx

'use client';

import { useState, useRef, useEffect } from 'react';
import { PersonaData } from '../../data/schemas/persona.schema';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export default function CoPilot({
  persona,
  rizzContext,
  sharedKnowledge,
  personaKnowledge
}: {
  persona: PersonaData;
  rizzContext: string;
  sharedKnowledge?: string;
  personaKnowledge?: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<string>('strategy');
  const [focus, setFocus] = useState<string>('business');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initialize with welcome message
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([{
        role: 'assistant',
        content: `Hey ${persona.name}! Welcome to Co-Pilot mode. I've got full context on your week, priorities, and opportunities. What should we tackle together?`,
        timestamp: new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit'
        })
      }]);
    }
  }, [persona.name, messages.length]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async () => {
    if (!input.trim()) return;

    const userMessage: Message = {
      role: 'user',
      content: input,
      timestamp: new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit'
      })
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const response = await fetch('/api/rizz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: `${persona.id}-copilot-user`,
          message: input,
          context: {
            personaName: persona.name,
            personaId: persona.id,
            personaData: persona,
            rizzContext: rizzContext,
            sharedKnowledge: sharedKnowledge || '',
            personaKnowledge: personaKnowledge || '',
            conversationHistory: messages,
            mode: mode,
            focus: focus,
            sessionType: 'copilot'
          }
        })
      });

      const data = await response.json();

      const rizzMessage: Message = {
        role: 'assistant',
        content: data.response || data.message,
        timestamp: new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit'
        })
      };

      setMessages(prev => [...prev, rizzMessage]);
    } catch (error) {
      console.error('Co-Pilot chat error:', error);
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: 'Sorry, I had trouble with that. Can you try again?',
        timestamp: new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit'
        })
      }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Main Chat Area - 70% (MORE SPACE!) */}
      <div className="w-[70%] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-purple-600 to-pink-600 px-8 py-5 text-white">
          <div className="flex items-center gap-3 mb-2">
            <span className="text-3xl">🤖</span>
            <h1 className="text-2xl font-bold">Co-Pilot Mode</h1>
            <span className="ml-auto text-xs bg-white/20 px-3 py-1 rounded-full">
              PREMIUM FEATURE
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
                    {msg.role === 'user' ? persona.name : 'Rizz'}
                  </div>
                  <div className="leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </div>
                  <div className="text-xs opacity-60 mt-2">
                    {msg.timestamp}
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
              placeholder={`Work with Rizz on ${persona.name}'s coordination...`}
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

      {/* Simplified Settings Sidebar - 30% (LIGHTER!) */}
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
                  onClick={() => setMode(modeOption.value)}
                  className={`w-full text-left p-4 rounded-lg border-2 transition-all ${
                    mode === modeOption.value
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

          {/* Quick Stats (Simplified) */}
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
                `${m.role === 'user' ? persona.name : 'Rizz'} (${m.timestamp}):\n${m.content}\n`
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
