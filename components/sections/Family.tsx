import { PersonaData } from '../../data/schemas/persona.schema';

export default function Family({ persona }: { persona: PersonaData }) {
  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold mb-6">Family</h1>

      {/* Enhanced Family Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        {persona.family.members.map((member, i) => {
          // Determine relationship styling
          const relationColors = {
            'Partner': 'bg-gradient-to-r from-pink-500 to-rose-500',
            'Son': 'bg-gradient-to-r from-blue-500 to-indigo-500',
            'Parents': 'bg-gradient-to-r from-purple-500 to-violet-500',
            'Brother': 'bg-gradient-to-r from-green-500 to-emerald-500'
          };

          const relationBg = relationColors[member.relation as keyof typeof relationColors] || 'bg-gradient-to-r from-gray-500 to-slate-500';

          return (
            <div
              key={i}
              className="bg-white rounded-xl shadow-lg p-6 hover:shadow-xl transition-all duration-300 transform hover:scale-105 border border-gray-100"
            >
              <div className="flex items-center gap-4 mb-6">
                <div className={`w-16 h-16 ${relationBg} rounded-full flex items-center justify-center text-white text-2xl font-bold shadow-lg`}>
                  {member.name.charAt(0)}
                </div>
                <div className="flex-1">
                  <h3 className="text-xl font-bold text-gray-900 mb-1">{member.name}</h3>
                  <span className={`inline-block px-3 py-1 text-xs font-semibold text-white rounded-full ${relationBg.replace('from-', 'bg-').split(' ')[0]}`}>
                    {member.relation}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                {member.age && (
                  <div className="flex items-center gap-2 text-sm text-gray-700">
                    <span className="text-blue-500">🎂</span>
                    <span className="font-medium">Age {member.age}</span>
                  </div>
                )}
                {member.location && (
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <span className="text-green-500">📍</span>
                    <span>{member.location}</span>
                  </div>
                )}
                {member.note && (
                  <div className="flex items-start gap-2 text-sm text-gray-600 mt-4 p-3 bg-gray-50 rounded-lg">
                    <span className="text-purple-500 mt-0.5">💡</span>
                    <span className="italic">{member.note}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* This Week */}
      {persona.family.thisWeek && persona.family.thisWeek.length > 0 && (
        <div className="bg-white rounded-xl shadow-lg p-6 mt-6">
          <h2 className="text-xl font-bold mb-4">This Week</h2>
          <ul className="space-y-2">
            {persona.family.thisWeek.map((item, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="w-2 h-2 bg-blue-500 rounded-full" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
