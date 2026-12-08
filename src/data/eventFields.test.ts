import { describe, expect, it } from 'vitest';
import { eviteTemplates } from './eviteTemplates';
import { eventTypes, getEditorFields, type EventType } from './eventFields';

const expectedNames: Record<EventType, string[]> = {
  birthday: ['celebrantName', 'hostName', 'eventDate', 'eventTime', 'timezone', 'venue', 'guestCount', 'customMessage'],
  marriage: ['brideName', 'groomName', 'eventDate', 'eventTime', 'timezone', 'venue', 'guestCount', 'customMessage'],
  babyshower: ['celebrantName', 'babyGender', 'registryLink', 'hostName', 'eventDate', 'eventTime', 'timezone', 'venue', 'guestCount', 'customMessage'],
  bridetobe: ['brideName', 'groomName', 'dressCode', 'rsvpName', 'eventDate', 'eventTime', 'timezone', 'venue', 'guestCount', 'customMessage'],
  genderreveal: ['fatherName', 'motherName', 'hostName', 'eventDate', 'eventTime', 'timezone', 'venue', 'guestCount', 'customMessage'],
  housewarming: ['homeownerName', 'hostName', 'eventDate', 'eventTime', 'timezone', 'venue', 'guestCount', 'customMessage'],
  custom: ['eventName', 'hostName', 'eventDate', 'eventTime', 'timezone', 'venue', 'guestCount', 'customMessage'],
};

describe('Browse Templates event questions', () => {
  it.each(eventTypes.map(({ id }) => id))('collects the same complete %s fields for every design', (eventType) => {
    const templates = eviteTemplates.filter((template) => template.eventType === eventType);
    expect(templates.length).toBeGreaterThan(0);

    const fields = getEditorFields(eventType);
    const names = fields.map((field) => field.name);
    expect(names).toEqual(expectedNames[eventType]);
    expect(new Set(names).size).toBe(names.length);

    for (const template of templates) {
      const printedKeys = template.layout?.fields.flatMap((field) => field.formKey ? [field.formKey] : []) ?? [];
      expect(
        printedKeys.filter((key) => !names.includes(key)),
        `${template.id} prints an answer the ${eventType} form does not collect`,
      ).toEqual([]);
    }
  });

  it('keeps the required identity, date, time, timezone, and venue for each event', () => {
    for (const eventType of eventTypes.map(({ id }) => id)) {
      const fields = getEditorFields(eventType);
      const required = new Set(fields.filter((field) => field.required).map((field) => field.name));
      const identity = eventType === 'birthday' || eventType === 'babyshower' ? ['celebrantName']
        : eventType === 'marriage' || eventType === 'bridetobe' ? ['brideName', 'groomName']
        : eventType === 'genderreveal' ? ['fatherName', 'motherName']
        : eventType === 'housewarming' ? ['homeownerName'] : ['eventName'];
      for (const name of [...identity, 'eventDate', 'eventTime', 'timezone', 'venue']) {
        expect(required.has(name), `${eventType} requires ${name}`).toBe(true);
      }
    }
  });
});