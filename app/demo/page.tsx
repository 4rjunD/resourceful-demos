'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

interface Persona {
  id: string;
  name: string;
  role: string;
  business: {
    name: string;
    stage: string;
  };
}

export default function DemoIndexPage() {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchPersonas = async () => {
      try {
        // For now, we'll hardcode Alison, but this could be expanded to list all personas
        const alison: Persona = {
          id: 'alison',
          name: 'Alison Skidmore',
          role: 'Business Owner & Mother',
          business: {
            name: 'Strategic Adjustment Systems',
            stage: 'Pre-revenue'
          }
        };
        setPersonas([alison]);
      } catch (error) {
        console.error('Error fetching personas:', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchPersonas();
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading personas...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* Header */}
      <div className="bg-white shadow-sm border-b border-blue-200">
        <div className="max-w-7xl mx-auto px-6 py-6">
          <div className="text-center">
            <h1 className="text-4xl font-bold text-gray-900 mb-2">Resourceful Demos</h1>
            <p className="text-xl text-gray-600">Personalized AI Coordination Experiences</p>
            <p className="text-sm text-gray-500 mt-2">See how Resourceful OS coordinates different people's lives</p>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {personas.map((persona) => (
            <div key={persona.id} className="bg-white rounded-lg shadow-lg hover:shadow-xl transition-shadow duration-300 overflow-hidden">
              {/* Persona Card Header */}
              <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 text-white">
                <div className="flex items-center space-x-4">
                  <div className="w-16 h-16 bg-white bg-opacity-20 rounded-full flex items-center justify-center">
                    <span className="text-2xl font-bold text-white">{persona.name.charAt(0)}</span>
                  </div>
                  <div>
                    <h3 className="text-xl font-bold">{persona.name}</h3>
                    <p className="text-blue-100">{persona.role}</p>
                  </div>
                </div>
              </div>

              {/* Persona Card Body */}
              <div className="p-6">
                <div className="mb-4">
                  <h4 className="text-sm font-medium text-gray-500 uppercase tracking-wide">Business</h4>
                  <p className="text-lg font-semibold text-gray-900">{persona.business.name}</p>
                  <p className="text-sm text-gray-600">{persona.business.stage}</p>
                </div>

                <div className="mb-6">
                  <h4 className="text-sm font-medium text-gray-500 uppercase tracking-wide mb-2">Experience Includes</h4>
                  <div className="flex flex-wrap gap-2">
                    <span className="px-3 py-1 bg-blue-100 text-blue-800 text-xs rounded-full">AI Coordination</span>
                    <span className="px-3 py-1 bg-green-100 text-green-800 text-xs rounded-full">Business Strategy</span>
                    <span className="px-3 py-1 bg-purple-100 text-purple-800 text-xs rounded-full">Family Coordination</span>
                    <span className="px-3 py-1 bg-orange-100 text-orange-800 text-xs rounded-full">Efficiency Focus</span>
                  </div>
                </div>

                <Link
                  href={`/demo/${persona.id}`}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 px-4 rounded-md transition-colors duration-200 flex items-center justify-center space-x-2"
                >
                  <span>Explore {persona.name}'s World</span>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </Link>
              </div>
            </div>
          ))}
        </div>

        {/* Coming Soon Section */}
        <div className="mt-16 text-center">
          <div className="bg-white rounded-lg shadow-sm p-8 max-w-2xl mx-auto">
            <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">More Personas Coming Soon</h3>
            <p className="text-gray-600">We're building personalized demos for different types of people and businesses. Stay tuned for more experiences!</p>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-16 text-center text-gray-500">
          <p className="text-sm">
            Powered by Resourceful OS • Built with Next.js & TypeScript
          </p>
        </div>
      </div>
    </div>
  );
}
