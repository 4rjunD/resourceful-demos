import { PersonaData } from '../../data/schemas/persona.schema';

export default function Fitness({ persona }: { persona: PersonaData }) {
  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold mb-4">Fitness</h1>

      {/* Activities */}
      <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
        <h2 className="text-xl font-bold mb-4">Your Activities</h2>
        <div className="flex flex-wrap gap-3">
          {persona.fitness.activities.map((activity, i) => (
            <span key={i} className="px-4 py-2 bg-green-100 text-green-800 rounded-full font-medium">
              {activity}
            </span>
          ))}
        </div>
      </div>

      {/* Goals */}
      {persona.fitness.goals && (
        <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
          <h2 className="text-xl font-bold mb-4">Goals</h2>
          <ul className="space-y-2">
            {persona.fitness.goals.map((goal, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="text-xl">🎯</span>
                {goal}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* This Week */}
      {persona.fitness.thisWeek && (
        <div className="bg-white rounded-xl shadow-lg p-6">
          <h2 className="text-xl font-bold mb-4">This Week's Workouts</h2>
          {persona.fitness.thisWeek.map((workout, i) => (
            <div key={i} className={`p-4 rounded mb-3 ${
              workout.completed ? 'bg-green-50' : 'bg-blue-50'
            }`}>
              <div className="font-bold">{workout.day}: {workout.activity}</div>
              {workout.buddy && <div className="text-sm text-gray-600">With: {workout.buddy}</div>}
              {workout.completed && <span className="text-green-600">✅ Completed</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
