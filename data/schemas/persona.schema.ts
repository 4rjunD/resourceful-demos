export interface PersonaData {
  id: string;
  name: string;
  profile: {
    age: number;
    location: string;
    occupation: string;
    bio: string;
  };
  rizzPersonality: {
    tone: 'casual' | 'professional-friendly' | 'professional-warm' | 'formal';
    formality: 'low' | 'medium' | 'high';
    energyLevel: 'calm' | 'moderate' | 'high';
    specialties: string[];
  };
  priorities: string[];
  thisWeek: WeekEvent[];
  urgentItems: UrgentItem[];
  rizzSuggestions?: RizzSuggestion[];
  business: BusinessData;
  family: FamilyData;
  fitness: FitnessData;
  travel: TravelData;
  network: NetworkData;
  vision: VisionData;
}

export interface WeekEvent {
  day: string;
  time: string;
  title: string;
  category: 'business' | 'family' | 'fitness' | 'social' | 'personal';
  urgent?: boolean;
  completed?: boolean;
}

export interface UrgentItem {
  title: string;
  deadline: string;
  priority: 'low' | 'medium' | 'high';
  category: string;
  description?: string;
}

export interface BusinessData {
  name: string;
  stage: string;
  revenue: string;
  pipeline: string;
  target: string;
  description: string;
  goals: string[];
  projects: Project[];
  referralOpportunities?: ReferralOpportunity[];
}

export interface Project {
  name: string;
  progress: number;
  status: string;
  earnings?: string;
}

export interface ReferralOpportunity {
  title: string;
  potential: string;
  status: string;
  deadline?: string;
}

export interface FamilyData {
  members: FamilyMember[];
  thisWeek: string[];
  coordination?: string[];
}

export interface FamilyMember {
  name: string;
  relation: string;
  age?: number;
  occupation?: string;
  school?: string;
  location?: string;
  note?: string;
}

export interface FitnessData {
  activities: string[];
  goals: string[];
  thisWeek: Workout[];
}

export interface Workout {
  day: string;
  activity: string;
  completed?: boolean;
  buddy?: string;
}

export interface TravelData {
  upcoming?: Trip[];
  events?: Event[];
}

export interface Trip {
  name?: string;
  destination: string;
  purpose: string;
  dates: string;
  status: string;
  families?: string;
  budget?: string;
  flights?: string;
  urgent?: boolean;
}

export interface Event {
  title: string;
  dates: string;
  attendees?: string;
  coordination?: string;
}

export interface NetworkData {
  matches: NetworkMatch[];
  opportunities: WorkOpportunity[];
}

export interface NetworkMatch {
  name: string;
  matchScore: number;
  reason: string;
  category: string;
  context?: string;
}

export interface WorkOpportunity {
  title: string;
  reward: string;
  timeCommitment: string;
  deadline: string;
}

export interface RizzSuggestion {
  type: 'opportunity' | 'coordination' | 'urgent' | 'insight';
  icon?: string;
  message: string;
  actionLabel?: string;
  actionLink?: string;
}

export interface VisionData {
  statement: string;
  integration: string;
}
