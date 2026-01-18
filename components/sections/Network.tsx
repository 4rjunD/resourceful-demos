import { PersonaData } from '../../data/schemas/persona.schema';

export default function Network({ persona }: { persona: PersonaData }) {
  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold mb-4">Network</h1>

      {/* Top Matches */}
      <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
        <h2 className="text-xl font-bold mb-4">Top Matches</h2>
        {persona.network.matches.map((match, i) => (
          <div key={i} className="p-4 bg-blue-50 rounded mb-3">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold text-lg">{match.name}</h3>
                <div className="text-sm text-gray-600">{match.reason}</div>
                {match.context && <div className="text-sm text-gray-700 mt-1">{match.context}</div>}
              </div>
              <div className="text-2xl font-bold text-blue-600">{match.matchScore}%</div>
            </div>
          </div>
        ))}
      </div>

      {/* Opportunities */}
      <div className="bg-white rounded-xl shadow-lg p-6">
        <h2 className="text-xl font-bold mb-4">Opportunities</h2>
        {persona.network.opportunities.map((opp, i) => (
          <div key={i} className="p-4 bg-green-50 rounded mb-3">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-bold">{opp.title}</h3>
                <div className="text-sm text-gray-600">⏱️ {opp.timeCommitment}</div>
                {opp.deadline && <div className="text-sm text-red-600">⏰ {opp.deadline}</div>}
              </div>
              <div className="text-xl font-bold text-green-600">{opp.reward}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
