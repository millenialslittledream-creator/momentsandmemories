export type EventType = 'birthday' | 'marriage' | 'babyshower' | 'bridetobe' | 'genderreveal' | 'housewarming' | 'custom';

export interface EventField {
  name: string;
  label: string;
  type: 'text' | 'date' | 'time' | 'textarea' | 'select' | 'number';
  placeholder?: string;
  required?: boolean;
  options?: string[];
}

export interface EventTypeInfo {
  id: EventType;
  label: string;
  description: string;
  icon: string; // material icon name
  color: string;
}

export const eventTypes: EventTypeInfo[] = [
  {
    id: 'birthday',
    label: 'Birthday',
    description: 'Celebrate another year of life with a stunning invite',
    icon: 'cake',
    color: '#e8a87c',
  },
  {
    id: 'marriage',
    label: 'Wedding',
    description: 'Announce your special day with elegance and grace',
    icon: 'favorite',
    color: '#c4a882',
  },
  {
    id: 'babyshower',
    label: 'Baby Shower',
    description: 'Welcome the little one with a beautiful invitation',
    icon: 'child_care',
    color: '#a8d5ba',
  },
  {
    id: 'bridetobe',
    label: 'Pre-Wedding Party',
    description: 'Plan the perfect bridal shower or bachelorette',
    icon: 'spa',
    color: '#d4a5a5',
  },
  {
    id: 'genderreveal',
    label: 'Gender Reveal',
    description: 'Build the excitement for the big reveal',
    icon: 'auto_awesome',
    color: '#b5c7e3',
  },
  {
    id: 'housewarming',
    label: 'Housewarming',
    description: 'Celebrate your new home with family and friends',
    icon: 'home',
    color: '#c4a882',
  },
  {
    id: 'custom',
    label: 'Others',
    description: 'Create a personalised invite for any occasion',
    icon: 'stars',
    color: '#9cb092',
  },
];

export const TIMEZONE_OPTIONS = ['PT', 'MT', 'CT', 'ET'];

// Reusable common fields. Kept as a single export so legacy components keep compiling,
// but the editor flow uses `getEditorFields(eventType)` below to compose ordered, event-aware lists.
export const commonFields: EventField[] = [
  { name: 'hostName', label: 'Host Name(s)', type: 'text', placeholder: 'Who is hosting?', required: true },
  { name: 'eventDate', label: 'Event Date', type: 'date', required: true },
  { name: 'eventTime', label: 'Event Time', type: 'time', required: true },
  { name: 'timezone', label: 'Timezone', type: 'select', options: TIMEZONE_OPTIONS, required: true },
  { name: 'venue', label: 'Venue / Location', type: 'text', placeholder: 'Where is the event?', required: true },
  { name: 'guestCount', label: 'Approximate Guest Count', type: 'number', placeholder: 'e.g. 50', required: false },
  { name: 'customMessage', label: 'Custom Message', type: 'textarea', placeholder: 'A note for guests. Some designs also print it on the card.', required: false },
];

export const eventSpecificFields: Record<EventType, EventField[]> = {
  birthday: [
    { name: 'celebrantName', label: "Celebrant's Name", type: 'text', placeholder: "Who's the birthday star?", required: true },
  ],
  marriage: [
    { name: 'brideName', label: "Bride's Name", type: 'text', placeholder: "Bride's full name", required: true },
    { name: 'groomName', label: "Groom's Name", type: 'text', placeholder: "Groom's full name", required: true },
  ],
  babyshower: [
    { name: 'celebrantName', label: "Celebrant's Name", type: 'text', placeholder: "Celebrant's name", required: true },
    { name: 'babyGender', label: "Baby's Gender (if known)", type: 'select', options: ['Boy', 'Girl', 'Surprise!'], required: false },
    { name: 'registryLink', label: 'Registry Link', type: 'text', placeholder: 'Link to gift registry (optional)', required: false },
  ],
  bridetobe: [
    { name: 'brideName', label: "Bride's Name", type: 'text', placeholder: "Bride's full name", required: true },
    { name: 'groomName', label: "Groom's Name", type: 'text', placeholder: "Groom's full name", required: true },
    { name: 'dressCode', label: 'Dress Code', type: 'text', placeholder: 'e.g. All White, Cocktail (optional)', required: false },
    { name: 'rsvpName', label: 'RSVP To', type: 'text', placeholder: 'e.g. Melinda Shin (optional)', required: false },
  ],
  genderreveal: [
    { name: 'fatherName', label: 'Celebrant 1 Name', type: 'text', placeholder: 'e.g. Rahul', required: true },
    { name: 'motherName', label: 'Celebrant 2 Name', type: 'text', placeholder: 'e.g. Aishwarya', required: true },
  ],
  housewarming: [
    { name: 'homeownerName', label: "Homeowner(s) Name", type: 'text', placeholder: "Who's celebrating the new home?", required: true },
  ],
  custom: [
    { name: 'eventName', label: 'Event or Honoree Name', type: 'text', placeholder: 'e.g. Christmas Party, Graduation, Samantha (Sweet 16)', required: true },
  ],
};

export const EVITE_IDENTITY_FIELD_NAMES = new Set([
  'celebrantName',
  'brideName',
  'groomName',
  'motherName',
  'fatherName',
  'homeownerName',
  'eventName',
]);

// Browse Templates asks one stable set of questions for each event type.
// A template layout decides which saved answers appear on the card, never
// which answers the host can enter.
const commonWithoutHost = commonFields.filter((field) => field.name !== 'hostName');
const housewarmingCommon = commonFields.map((field) =>
  field.name === 'hostName' ? { ...field, required: false } : field,
);

export const EVENT_EDITOR_FIELDS: Record<EventType, EventField[]> = {
  birthday: [...eventSpecificFields.birthday, ...commonFields],
  marriage: [...eventSpecificFields.marriage, ...commonWithoutHost],
  babyshower: [...eventSpecificFields.babyshower, ...commonFields],
  bridetobe: [...eventSpecificFields.bridetobe, ...commonWithoutHost],
  genderreveal: [...eventSpecificFields.genderreveal, ...commonFields],
  housewarming: [...eventSpecificFields.housewarming, ...housewarmingCommon],
  custom: [...eventSpecificFields.custom, ...commonFields],
};

export function getEditorFields(eventType: EventType): EventField[] {
  return EVENT_EDITOR_FIELDS[eventType];
}

export function getRequiredFieldNames(eventType: EventType): string[] {
  return getEditorFields(eventType).filter((field) => field.required).map((field) => field.name);
}
