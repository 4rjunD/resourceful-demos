'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { PersonaData } from '../../../data/schemas/persona.schema';
import { ChatMessage, RizzChatRequest, RizzChatResponse } from '../../../lib/persona-system/types';
import Business from '../../../components/sections/Business';
import Family from '../../../components/sections/Family';
import Fitness from '../../../components/sections/Fitness';
import Travel from '../../../components/sections/Travel';
import Network from '../../../components/sections/Network';
import Vision from '../../../components/sections/Vision';
import CoPilot from '../../../components/sections/CoPilot';


type ActiveSection = 'overview' | 'business' | 'family' | 'fitness' | 'travel' | 'network' | 'copilot';

export default function PersonaDemoPage() {
  const params = useParams();
  const personaId = params.personaId as string;

  const [persona, setPersona] = useState<PersonaData | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [isLoadingPersona, setIsLoadingPersona] = useState(true);
  const [activeSection, setActiveSection] = useState<ActiveSection>('overview');

  // Strategy session context
  const [rizzContext, setRizzContext] = useState('');
  const [sharedKnowledge, setSharedKnowledge] = useState('');
  const [personaKnowledge, setPersonaKnowledge] = useState('');

  useEffect(() => {
    const loadPersonaData = async () => {
      try {
        console.log('Loading persona:', personaId);

        // Load persona data
        const response = await fetch(`/api/personas/${personaId}`);
        console.log('API response status:', response.status);

        if (response.ok) {
          const personaData: PersonaData = await response.json();
          console.log('Persona data loaded:', personaData);
          setPersona(personaData);

          // Load Rizz context
          const rizzResponse = await fetch(`/api/rizz-contexts/${personaId}`);
          if (rizzResponse.ok) {
            const rizzData = await rizzResponse.text();
            setRizzContext(rizzData);
          }

          // Load knowledge bases
          const [sharedResponse, personaKnowledgeResponse] = await Promise.all([
            fetch('/api/knowledge/shared'),
            fetch(`/api/knowledge/persona/${personaId}`)
          ]);

          if (sharedResponse.ok) {
            const sharedData = await sharedResponse.json();
            setSharedKnowledge(sharedData.knowledge || '');
          }

          if (personaKnowledgeResponse.ok) {
            const personaData = await personaKnowledgeResponse.json();
            setPersonaKnowledge(personaData.knowledge || '');
          }

          // Initialize with Rizz welcome message
          const welcomeMessage: ChatMessage = {
            id: 'welcome',
            role: 'assistant',
            content: `Hi ${personaData.name}! I'm your AI coordinator. I can help you with:
→ Coordinating your week (family, business, fitness)
→ Business strategy and networking
→ Finding partnerships and opportunities
→ Managing your schedule efficiently

What would you like help with today?`,
            timestamp: new Date()
          };
          setMessages([welcomeMessage]);
        } else {
          const errorText = await response.text();
          console.error('Failed to load persona:', response.status, errorText);
          setPersona(null);
        }
      } catch (error) {
        console.error('Error loading persona:', error);
        setPersona(null);
      } finally {
        setIsLoadingPersona(false);
      }
    };

    loadPersonaData();
  }, [personaId]);

  const sendMessage = async () => {
    if (!inputMessage.trim() || !persona) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: inputMessage,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputMessage('');
    setIsLoading(true);

    try {
      // Load knowledge bases dynamically via API
      const [sharedResponse, personaResponse] = await Promise.all([
        fetch('/api/knowledge/shared'),
        fetch(`/api/knowledge/persona/${personaId}`)
      ]);

      const sharedKnowledge = sharedResponse.ok ? (await sharedResponse.json()).knowledge : '';
      const personaKnowledge = personaResponse.ok ? (await personaResponse.json()).knowledge : '';

      const requestBody = {
        message: inputMessage,
        userId: persona.id,
        conversationId: conversationId || undefined,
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

RESPONSE STYLE: 2-4 sentences MAX, conversational like texting, end with question.`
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

      const assistantMessage: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: rizzResponse.response,
        timestamp: new Date()
      };

      setMessages(prev => [...prev, assistantMessage]);
      setConversationId(rizzResponse.conversationId);
    } catch (error) {
      console.error('Failed to send message:', error);
      const errorMessage: ChatMessage = {
        id: `error-${Date.now()}`,
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please make sure the Resourceful Cockpit is running on port 3000.',
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const exportConversation = () => {
    if (!persona || messages.length <= 1) return;

    const conversationData = {
      persona: {
        name: persona.name,
        role: persona.profile.occupation,
        business: persona.business,
        location: persona.profile.location
      },
      conversation: messages.map(msg => ({
        role: msg.role,
        content: msg.content,
        timestamp: msg.timestamp.toISOString()
      })),
      exportedAt: new Date().toISOString(),
      conversationId: conversationId
    };

    const dataStr = JSON.stringify(conversationData, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);

    const exportFileDefaultName = `${persona.name.toLowerCase()}-conversation-${new Date().toISOString().split('T')[0]}.json`;

    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
  };

  if (isLoadingPersona) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading persona...</p>
        </div>
      </div>
    );
  }

  if (!persona) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">Persona Not Found</h1>
          <p className="text-gray-600">The persona "{personaId}" could not be loaded.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* Header */}
      <div className="bg-white shadow-sm border-b border-blue-200">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center">
                <span className="text-white font-semibold text-lg">{persona.name.charAt(0)}</span>
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">{persona.name}</h1>
                <p className="text-sm text-gray-600">{persona.profile.occupation} • {persona.profile.location}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm font-medium text-gray-900">{persona.business.name}</p>
              <p className="text-xs text-blue-600 font-medium">{persona.business.stage}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Layout - Conditional based on active section */}
      <div className="max-w-7xl mx-auto px-6 py-6">
        {activeSection === 'copilot' ? (
          /* SPECIAL CASE: Co-Pilot gets different layout (NO Rizz on right!) */
          <div className="flex h-[calc(100vh-140px)]">
            {/* Sidebar - 15% */}
            <div className="w-[15%] bg-white rounded-lg shadow-sm p-4">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Persona Cockpit</h2>
              <nav className="space-y-2">
                {[
                  { id: 'overview', label: 'Overview', icon: '📊' },
                  { id: 'business', label: 'Business', icon: '💼' },
                  { id: 'family', label: 'Family', icon: '🏠' },
                  { id: 'fitness', label: 'Fitness', icon: '🏃‍♀️' },
                  { id: 'travel', label: 'Travel', icon: '✈️' },
                  { id: 'network', label: 'Network', icon: '🤝' },
                  { id: 'copilot', label: 'Co-Pilot', icon: '🤖', featured: true }
                ].map((section) => (
                  <button
                    key={section.id}
                    onClick={() => setActiveSection(section.id as ActiveSection)}
                    className={`w-full flex items-center space-x-3 px-3 py-2 rounded-md text-left transition-all ${
                      activeSection === section.id
                        ? section.featured
                          ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-lg font-bold'
                          : 'bg-blue-100 text-blue-700 border border-blue-200'
                        : section.featured
                          ? 'text-gray-700 hover:bg-gradient-to-r hover:from-purple-600/20 hover:to-pink-600/20 border-2 border-purple-500/30 font-medium'
                          : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span>{section.icon}</span>
                    <span className="font-medium">{section.label}</span>
                    {section.featured && activeSection !== section.id && (
                      <span className="ml-2 text-purple-400">⭐</span>
                    )}
                  </button>
                ))}
              </nav>
            </div>

            {/* Co-Pilot Component - 85% (FULL WIDTH, NO RIZZ PANEL!) */}
            <div className="w-[85%]">
              <CoPilot
                persona={persona}
                rizzContext={rizzContext}
                sharedKnowledge={sharedKnowledge}
                personaKnowledge={personaKnowledge}
              />
            </div>
          </div>
        ) : (
          /* STANDARD LAYOUT: For all other sections (WITH Rizz on right) */
          <div className="grid grid-cols-12 gap-6 h-[calc(100vh-140px)]">
            {/* Sidebar Navigation - 15% width */}
            <div className="col-span-2">
              <div className="bg-white rounded-lg shadow-sm p-4 h-full">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Persona Cockpit</h2>
                <nav className="space-y-2">
                  {[
                    { id: 'overview', label: 'Overview', icon: '📊' },
                    { id: 'business', label: 'Business', icon: '💼' },
                    { id: 'family', label: 'Family', icon: '🏠' },
                    { id: 'fitness', label: 'Fitness', icon: '🏃‍♀️' },
                    { id: 'travel', label: 'Travel', icon: '✈️' },
                    { id: 'network', label: 'Network', icon: '🤝' },
                    { id: 'copilot', label: 'Co-Pilot', icon: '🤖', featured: true }
                  ].map((section) => (
                    <button
                      key={section.id}
                      onClick={() => setActiveSection(section.id as ActiveSection)}
                      className={`w-full flex items-center space-x-3 px-3 py-2 rounded-md text-left transition-all ${
                        activeSection === section.id
                          ? section.featured
                            ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-lg font-bold'
                            : 'bg-blue-100 text-blue-700 border border-blue-200'
                          : section.featured
                            ? 'text-gray-700 hover:bg-gradient-to-r hover:from-purple-600/20 hover:to-pink-600/20 border-2 border-purple-500/30 font-medium'
                            : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <span>{section.icon}</span>
                      <span className="font-medium">{section.label}</span>
                      {section.featured && activeSection !== section.id && (
                        <span className="ml-2 text-purple-400">⭐</span>
                      )}
                    </button>
                  ))}
                </nav>
              </div>
            </div>

            {/* Main Content Area - 55% width */}
            <div className="col-span-7 overflow-y-auto">
              {activeSection === 'overview' && (
                <div className="space-y-8">
                  {/* Hero Area with Gradient */}
                  <div className="bg-gradient-to-r from-blue-500 via-purple-600 to-blue-700 rounded-2xl p-8 text-white shadow-xl">
                    <div className="flex items-center justify-between">
                      <div>
                        <h1 className="text-3xl font-bold mb-2">Good morning, {persona.name}! 🌟</h1>
                        <p className="text-blue-100 text-lg">Here's your coordinated day</p>
                      </div>
                      <div className="flex space-x-6">
                        <div className="bg-white/20 backdrop-blur-sm rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold">📅 {persona.thisWeek.length}</div>
                          <div className="text-sm text-blue-100">events this week</div>
                        </div>
                        <div className="bg-white/20 backdrop-blur-sm rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold">✅ {persona.thisWeek.filter(e => e.completed).length}</div>
                          <div className="text-sm text-blue-100">completed</div>
                        </div>
                        <div className="bg-white/20 backdrop-blur-sm rounded-xl p-4 text-center">
                          <div className="text-2xl font-bold">⚡ {persona.urgentItems.length}</div>
                          <div className="text-sm text-blue-100">urgent items</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* This Week Section */}
                  <div className="bg-white rounded-xl shadow-lg p-6">
                    <h2 className="text-2xl font-bold text-gray-900 mb-6">This Week</h2>
                    <div className="space-y-6">
                      {/* Group events by day */}
                      {Object.entries(
                        persona.thisWeek.reduce((acc, event) => {
                          if (!acc[event.day]) acc[event.day] = [];
                          acc[event.day].push(event);
                          return acc;
                        }, {} as Record<string, typeof persona.thisWeek>)
                      ).map(([day, events]) => (
                        <div key={day} className={`border-l-4 pl-6 ${
                          day.toLowerCase().includes('monday') ? 'border-blue-500' :
                          day.toLowerCase().includes('tuesday') ? 'border-green-500' :
                          day.toLowerCase().includes('wednesday') ? 'border-purple-500' :
                          day.toLowerCase().includes('thursday') ? 'border-orange-500' :
                          day.toLowerCase().includes('friday') ? 'border-pink-500' :
                          day.toLowerCase().includes('saturday') || day.toLowerCase().includes('sunday') ? 'border-indigo-500' :
                          'border-gray-500'
                        }`}>
                          <h3 className="text-lg font-semibold text-gray-900 mb-4">{day}</h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {events.map((event, i) => (
                              <div
                                key={i}
                                className={`rounded-xl p-4 border hover:shadow-md transition-shadow ${
                                  event.urgent ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'
                                }`}
                              >
                                <div className="flex items-center space-x-3 mb-2">
                                  <span className="text-2xl">
                                    {event.category === 'business' ? '💼' :
                                     event.category === 'family' ? '👨‍👩‍👧' :
                                     event.category === 'fitness' ? '🏃‍♀️' :
                                     event.category === 'social' ? '🎉' : '📅'}
                                  </span>
                                  <span className={`font-semibold ${
                                    event.urgent ? 'text-red-900' : 'text-gray-900'
                                  }`}>
                                    {event.time}
                                  </span>
                                </div>
                                <h4 className="font-medium text-gray-900 mb-1">{event.title}</h4>
                                {event.urgent && (
                                  <span className="inline-block mt-2 px-2 py-1 text-xs bg-red-100 text-red-800 rounded-full">
                                    URGENT
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Colorful Attention Cards */}
                  <div className="bg-white rounded-xl shadow-lg p-6">
                    <h2 className="text-2xl font-bold text-gray-900 mb-6">Needs Your Attention</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {persona.urgentItems.map((item, i) => {
                        // Determine color based on priority
                        const colorClass =
                          item.priority === 'high' ? 'from-orange-400 to-red-500' :
                          item.priority === 'medium' ? 'from-blue-500 to-purple-600' :
                          'from-green-500 to-teal-600';

                        // Icon based on category
                        const icon =
                          item.category === 'business' ? '💼' :
                          item.category === 'family' ? '👨‍👩‍👧' :
                          item.category === 'travel' ? '✈️' :
                          item.category === 'fitness' ? '🏃' : '📋';

                        return (
                          <div key={i} className={`bg-gradient-to-br ${colorClass} rounded-xl p-6 text-white shadow-lg hover:shadow-xl transition-shadow`}>
                            <div className="flex items-center space-x-4 mb-4">
                              <span className="text-3xl">{icon}</span>
                              <div>
                                <h3 className="text-xl font-bold">{item.title}</h3>
                                <p className="text-white/80">⏰ Deadline: {item.deadline}</p>
                              </div>
                            </div>
                            {item.description && (
                              <p className="text-white/90 mb-4">{item.description}</p>
                            )}
                            <div className="flex space-x-3">
                              <button className="bg-white/20 backdrop-blur-sm hover:bg-white/30 px-4 py-2 rounded-lg text-sm font-medium transition-colors">
                                Take Action
                              </button>
                              <button className="bg-white text-gray-800 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">
                                Chat with Rizz
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Rizz Smart Suggestions */}
                  {persona.rizzSuggestions && persona.rizzSuggestions.length > 0 && (
                    <div className="bg-white rounded-xl shadow-lg p-6">
                      <div className="flex items-center space-x-3 mb-6">
                        <div className="w-10 h-10 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                          <span className="text-white font-bold">🤖</span>
                        </div>
                        <h2 className="text-2xl font-bold text-gray-900">Rizz's Smart Suggestions</h2>
                      </div>

                      <div className="space-y-4">
                        {persona.rizzSuggestions.map((suggestion, i) => {
                          const bgColor =
                            suggestion.type === 'opportunity' ? 'from-blue-50 to-purple-50 border-blue-200' :
                            suggestion.type === 'coordination' ? 'from-green-50 to-emerald-50 border-green-200' :
                            suggestion.type === 'urgent' ? 'from-orange-50 to-red-50 border-orange-200' :
                            'from-yellow-50 to-amber-50 border-yellow-200';

                          const buttonColor =
                            suggestion.type === 'opportunity' ? 'bg-blue-600 hover:bg-blue-700' :
                            suggestion.type === 'coordination' ? 'bg-green-600 hover:bg-green-700' :
                            suggestion.type === 'urgent' ? 'bg-orange-600 hover:bg-orange-700' :
                            'bg-yellow-600 hover:bg-yellow-700';

                          return (
                            <div key={i} className={`bg-gradient-to-r ${bgColor} rounded-xl p-6 border hover:shadow-md transition-shadow`}>
                              <div className="flex items-start space-x-4">
                                <span className="text-2xl">{suggestion.icon || '💡'}</span>
                                <div className="flex-1">
                                  <p className="text-gray-900 font-medium mb-3">"{suggestion.message}"</p>
                                  <button className={`${buttonColor} text-white px-4 py-2 rounded-lg font-medium transition-colors`}>
                                    {suggestion.actionLabel || 'See Details'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Large Feature Action Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-gradient-to-br from-blue-600 to-blue-800 rounded-2xl p-8 text-white shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-105 cursor-pointer">
                      <div className="text-center">
                        <div className="text-6xl mb-4">💼</div>
                        <h3 className="text-2xl font-bold mb-2">Business</h3>
                        <p className="text-blue-100 mb-6">Strategy</p>
                        <button className="bg-white text-blue-600 px-6 py-3 rounded-xl font-semibold hover:bg-blue-50 transition-colors">
                          Review →
                        </button>
                      </div>
                    </div>

                    <div className="bg-gradient-to-br from-green-600 to-green-800 rounded-2xl p-8 text-white shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-105 cursor-pointer">
                      <div className="text-center">
                        <div className="text-6xl mb-4">👨‍👩‍👧‍👦</div>
                        <h3 className="text-2xl font-bold mb-2">Family</h3>
                        <p className="text-green-100 mb-6">This Week</p>
                        <button className="bg-white text-green-600 px-6 py-3 rounded-xl font-semibold hover:bg-green-50 transition-colors">
                          Coordinate →
                        </button>
                      </div>
                    </div>

                    <div className="bg-gradient-to-br from-purple-600 to-purple-800 rounded-2xl p-8 text-white shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-105 cursor-pointer">
                      <div className="text-center">
                        <div className="text-6xl mb-4">✈️</div>
                        <h3 className="text-2xl font-bold mb-2">Marbella</h3>
                        <p className="text-purple-100 mb-6">Planning</p>
                        <button className="bg-white text-purple-600 px-6 py-3 rounded-xl font-semibold hover:bg-purple-50 transition-colors">
                          Finalize →
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeSection === 'business' && <Business persona={persona} />}

              {activeSection === 'family' && <Family persona={persona} />}

              {activeSection === 'fitness' && <Fitness persona={persona} />}

              {activeSection === 'travel' && <Travel persona={persona} />}

              {activeSection === 'network' && <Network persona={persona} />}
            </div>

            {/* Rizz Chat Panel - 30% width */}
            <div className="col-span-3">
              <div className="bg-white rounded-lg shadow-sm h-full flex flex-col">
                {/* Header */}
                <div className="p-4 border-b border-gray-200">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                      <span className="text-white font-bold text-sm">R</span>
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">Chat with Rizz</h3>
                      <div className="flex items-center space-x-1">
                        <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                        <span className="text-sm text-gray-600">Online</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Messages Area */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {messages.map((message) => (
                    <div
                      key={message.id}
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
                            {message.role === 'user' ? 'A' : 'R'}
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
                          {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  ))}
                  {isLoading && (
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
                      value={inputMessage}
                      onChange={(e) => setInputMessage(e.target.value)}
                      onKeyPress={handleKeyPress}
                      placeholder="Ask Rizz anything..."
                      className="flex-1 px-4 py-3 border border-gray-300 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                      disabled={isLoading}
                    />
                    <button
                      onClick={sendMessage}
                      disabled={isLoading || !inputMessage.trim()}
                      className="px-6 py-3 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-full hover:from-blue-700 hover:to-blue-800 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-all duration-200 transform hover:scale-105"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
