export interface Topic { id: string; title: string; detail: string; tables: string[] }
export const GROUPS: { title: string; topics: Topic[] }[] = [
  { title: 'What to say', topics: [
    { id: 'phrases', title: 'Phrases', detail: 'What each one means, when to use it, and the usual mistake', tables: [] },
    { id: 'letters-and-numbers', title: 'Letters and numbers', detail: 'Phonetic alphabet, digits, altitudes, headings, times', tables: ['phonetic-alphabet', 'digits', 'number-formats'] },
    { id: 'ctaf', title: 'Non-towered airport calls', detail: 'Who to address, where to call, what to include', tables: ['ctaf-calls'] },
    { id: 'craft', title: 'Copying a clearance', detail: 'CRAFT, item by item', tables: ['craft'] },
    { id: 'reports', title: 'IFR reports', detail: 'Position report format and the reports you make without being asked', tables: ['position-report', 'ifr-reports', 'ifr-reports-nonradar'] },
    { id: 'pirep', title: 'Pilot weather reports', detail: 'The order the items go in', tables: ['pirep'] },
  ] },
  { title: 'When something is wrong', topics: [
    { id: 'emergency', title: 'Mayday and Pan-Pan', detail: 'What to say, in order', tables: ['emergency-call'] },
    { id: 'lost-comm', title: 'Lost communications', detail: 'What to do first, then route and altitude under IFR', tables: ['lost-comm-steps', 'lost-comm-route', 'lost-comm-altitude'] },
    { id: 'light-gun', title: 'Light gun signals', detail: 'On the ground and in the air', tables: ['light-gun'] },
    { id: 'squawk', title: 'Transponder codes', detail: '1200, 7500, 7600, 7700 and the rest', tables: ['transponder-codes'] },
  ] },
  { title: 'Rules at a glance', topics: [
    { id: 'airspace', title: 'Airspace', detail: 'What you need before you enter, and the words that count', tables: ['airspace-requirements', 'airspace-entry-words'] },
    { id: 'runways', title: 'Runways and wake turbulence', detail: 'Crossings, line up and wait, spacing', tables: ['runway-rules', 'wake-categories'] },
    { id: 'numbers', title: 'Frequencies and speed limits', detail: '121.5, 122.2 and other fixed ones', tables: ['frequencies', 'speed-limits'] },
  ] },
  { title: 'Where it all comes from', topics: [
    { id: 'sources', title: 'Sources', detail: 'FAA manuals, orders and regulations, linked to the exact page', tables: [] },
  ] },
]
export const TOPICS = GROUPS.flatMap((g) => g.topics)
