import { PersonaData } from '../../data/schemas/persona.schema';

export default function Travel({ persona }: { persona: PersonaData }) {
  console.log('Travel component rendering for:', persona.name);
  console.log('Travel data:', persona.travel);

  if (!persona.travel || (!persona.travel.upcoming?.length && !persona.travel.events?.length)) {
    return (
      <div className="p-8">
        <h1 className="text-4xl font-bold mb-4">Travel & Events</h1>
        <div className="bg-white rounded-xl shadow-lg p-8 text-center">
          <span className="text-6xl mb-4 block">✈️</span>
          <p className="text-gray-600">No upcoming travel or events</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold mb-4">Travel & Events</h1>

      {/* DEBUG */}
      <div className="bg-yellow-100 p-4 rounded mb-6 border-2 border-yellow-500">
        <div className="font-bold">DEBUG INFO:</div>
        <div>Persona Name: {persona.name}</div>
        <div>Upcoming Trips: {persona.travel.upcoming?.length || 0}</div>
        <div>Events: {persona.travel.events?.length || 0}</div>
      </div>

      {persona.travel.upcoming && persona.travel.upcoming.length > 0 && (
        <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
          <h2 className="text-xl font-bold mb-4">Upcoming Trips</h2>
          {persona.travel.upcoming.map((trip, i) => (
            <div key={i} className="p-4 bg-blue-50 rounded mb-3">
              <h3 className="font-bold">✈️ {trip.destination}</h3>
              <div className="text-sm text-gray-600">{trip.purpose}</div>
              <div className="text-sm text-gray-700">📅 {trip.dates}</div>
              <span className="text-xs bg-blue-200 px-2 py-1 rounded">{trip.status}</span>
            </div>
          ))}
        </div>
      )}

      {persona.travel.events && persona.travel.events.length > 0 && (
        <div className="bg-white rounded-xl shadow-lg p-6">
          <h2 className="text-xl font-bold mb-4">Events</h2>
          {persona.travel.events.map((event, i) => (
            <div key={i} className="p-4 bg-purple-50 rounded mb-3">
              <h3 className="font-bold">🎉 {event.title}</h3>
              <div className="text-sm text-gray-600">📅 {event.dates}</div>
              {event.attendees && <div className="text-sm text-gray-700">👥 {event.attendees}</div>}
              {event.coordination && <div className="text-sm text-blue-600 mt-2">{event.coordination}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
