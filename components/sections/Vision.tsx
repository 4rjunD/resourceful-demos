import { PersonaData } from '../../data/schemas/persona.schema';

export default function Vision({ persona }: { persona: PersonaData }) {
  console.log('Vision component rendering for:', persona.name);
  console.log('Vision:', persona.vision);

  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold mb-4">Vision & Strategy</h1>

      {/* DEBUG */}
      <div className="bg-yellow-100 p-4 rounded mb-6 border-2 border-yellow-500">
        <div className="font-bold">DEBUG INFO:</div>
        <div>Persona Name: {persona.name}</div>
      </div>

      <div className="bg-gradient-to-br from-purple-500 to-pink-500 rounded-xl p-8 text-white mb-6">
        <h2 className="text-2xl font-bold mb-4">Your Vision</h2>
        <p className="text-lg">{persona.vision.statement}</p>
      </div>

      <div className="bg-white rounded-xl shadow-lg p-6">
        <h2 className="text-xl font-bold mb-4">Integration with Resourceful</h2>
        <p className="text-gray-700">{persona.vision.integration}</p>
      </div>
    </div>
  );
}
