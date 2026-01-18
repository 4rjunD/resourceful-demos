import { PersonaData } from '../../data/schemas/persona.schema';

export default function Business({ persona }: { persona: PersonaData }) {
  console.log('Business component rendering for:', persona.name);
  console.log('Business data:', persona.business);

  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold mb-4">Business</h1>



      {/* Actual content */}
      <div className="bg-white rounded-xl shadow-lg p-6">
        <h2 className="text-2xl font-bold mb-4">{persona.business.name}</h2>
        <p className="text-gray-600 mb-6">{persona.business.description}</p>

        <div className="grid grid-cols-3 gap-4">
          <div className="bg-blue-50 p-4 rounded">
            <div className="text-sm text-gray-600">Revenue</div>
            <div className="text-2xl font-bold text-blue-600">{persona.business.revenue}</div>
          </div>
          <div className="bg-green-50 p-4 rounded">
            <div className="text-sm text-gray-600">Pipeline</div>
            <div className="text-2xl font-bold text-green-600">{persona.business.pipeline}</div>
          </div>
          <div className="bg-purple-50 p-4 rounded">
            <div className="text-sm text-gray-600">Target</div>
            <div className="text-2xl font-bold text-purple-600">{persona.business.target}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
