/** Word tables shared by the speaker and the listener. No logic here. */

export const PHONETIC: Record<string, string> = {
  A: 'alpha', B: 'bravo', C: 'charlie', D: 'delta', E: 'echo', F: 'foxtrot', G: 'golf', H: 'hotel', I: 'india',
  J: 'juliet', K: 'kilo', L: 'lima', M: 'mike', N: 'november', O: 'oscar', P: 'papa', Q: 'quebec', R: 'romeo',
  S: 'sierra', T: 'tango', U: 'uniform', V: 'victor', W: 'whiskey', X: 'x-ray', Y: 'yankee', Z: 'zulu',
}

/** Heard word -> letter, including common recogniser spellings. */
export const LETTER_WORDS: Record<string, string> = {
  alpha: 'A', alfa: 'A', bravo: 'B', charlie: 'C', charley: 'C', charly: 'C', delta: 'D', echo: 'E', eko: 'E',
  foxtrot: 'F', golf: 'G', gulf: 'G', hotel: 'H', india: 'I', juliet: 'J', juliett: 'J', juliette: 'J', kilo: 'K',
  lima: 'L', leema: 'L', mike: 'M', november: 'N', oscar: 'O', papa: 'P', poppa: 'P', pappa: 'P', quebec: 'Q',
  kebec: 'Q', romeo: 'R', sierra: 'S', tango: 'T', uniform: 'U', victor: 'V', viktor: 'V', whiskey: 'W',
  whisky: 'W', xray: 'X', yankee: 'Y', yankees: 'Y', zulu: 'Z', zulus: 'Z',
}

export const DIGIT_NAMES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'niner']
export const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
export const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

/** Words that are always a digit on the radio. */
export const DIGIT_WORDS: Record<string, string> = {
  zero: '0', zeros: '0', one: '1', won: '1', two: '2', three: '3', tree: '3', four: '4', fower: '4', five: '5', fife: '5',
  six: '6', sicks: '6', seven: '7', eight: '8', ate: '8', ait: '8', nine: '9', niner: '9', niners: '9', nina: '9',
}
/** Words that are a digit only when the numbers round them say so. */
export const MAYBE_DIGIT: Record<string, string> = { to: '2', too: '2', for: '4', oh: '0', o: '0', free: '3', liner: '9', minor: '9' }

/** Makes and models said digit by digit (registrations). */
export const GA_TYPES = [
  'Skyhawk', 'Cessna', 'Skylane', 'Skywagon', 'Stationair', 'Centurion', 'Cardinal', 'Caravan', 'Citation', 'Conquest',
  'Piper', 'Cherokee', 'Warrior', 'Archer', 'Arrow', 'Dakota', 'Saratoga', 'Lance', 'Seneca', 'Seminole', 'Navajo', 'Cub',
  'Super Cub', 'Malibu', 'Meridian', 'Cheyenne', 'Aztec', 'Comanche', 'Tomahawk', 'Pilot', 'Cirrus', 'Diamond', 'Twin Star', 'Katana',
  'Bonanza', 'Baron', 'King Air', 'Beechcraft', 'Beechjet', 'Musketeer', 'Duchess', 'Debonair', 'Mooney', 'Grumman', 'Tiger', 'Cheetah',
  'Gulfstream', 'Learjet', 'Lear', 'Falcon', 'Challenger', 'Global', 'Phenom', 'Hawker', 'Pilatus', 'Kodiak', 'Husky',
  'Citabria', 'Decathlon', 'Champ', 'Luscombe', 'Stearman', 'Robinson', 'Helicopter', 'Glider', 'Experimental', 'November', 'Vans', 'RV',
  'Bell', 'Eclipse', 'Epic', 'Westwind', 'Commander', 'Twin Cessna', 'Twin Commander', 'TBM', 'Tecnam', 'Extra', 'Pitts', 'Maule', 'Ercoupe', 'Swift', 'Balloon', 'Seaplane',
  'HondaJet', 'Honda Jet', 'Premier', 'Embraer', 'Schweizer', 'Astar', 'Eurocopter', 'JetRanger', 'Skycatcher', 'Apache', 'Matrix', 'Mirage', 'Duke', 'Sundowner', 'Sierra',
]
/** Services also said digit by digit. */
export const DIGIT_SERVICES = [
  'Medevac', 'Lifeguard', 'Army', 'Navy', 'Marine', 'Air Force', 'Coast Guard', 'Guard', 'Flight Check', 'Copter', 'CAP', 'CAP Flight',
  'Rescue', 'Fire', 'Police', 'Tanker', 'Lead', 'Drone', 'Reach', 'Angel Flight', 'Compassion', 'Air Evac', 'Life Flight',
]
export const AIRLINES = [
  'Delta', 'American', 'United', 'Southwest', 'JetBlue', 'Citrus', 'Brickyard', 'Alaska', 'Spirit Wings', 'Frontier', 'Frontier Flight', 'Skywest', 'Envoy',
  'Endeavor', 'Piedmont', 'Jetstream', 'Blue Streak', 'Bluestreak', 'FedEx', 'UPS', 'Giant', 'Hawaiian', 'Allegiant', 'Sun Country', 'Speedbird', 'Virgin',
  'Lufthansa', 'Shamrock', 'Air Canada', 'Jazz', 'Cactus', 'Republic', 'Mesa', 'Air Shuttle', 'Waterski', 'Cair', 'Airfrans', 'Air France', 'KLM', 'Iberia', 'Emirates',
  'Springbok', 'Qantas', 'Execjet', 'Breeze', 'Moxy', 'Avelo', 'Horizon', 'GoJet', 'Lindbergh', 'Commutair', 'Trans States', 'Cape Air', 'Kap', 'Silver Wings', 'Atlas',
  'World Express', 'Polar', 'Kalitta', 'Connie', 'Swiss', 'Scandinavian', 'Icelandair', 'Iceair', 'Flexjet', 'Options', 'Rocket', 'Westjet', 'Porter',
]

/** Which make covers which model, so "Cessna 738VT" is fine for a Skyhawk. */
export const MAKE_OF: Record<string, string> = {
  skyhawk: 'cessna', skylane: 'cessna', centurion: 'cessna', cardinal: 'cessna', stationair: 'cessna', caravan: 'cessna', citation: 'cessna',
  cherokee: 'piper', warrior: 'piper', archer: 'piper', arrow: 'piper', dakota: 'piper', saratoga: 'piper', seneca: 'piper', seminole: 'piper',
  navajo: 'piper', cub: 'piper', malibu: 'piper', meridian: 'piper', pilot: 'piper',
  bonanza: 'beechcraft', baron: 'beechcraft', duchess: 'beechcraft',
}

/** Whole-string repairs for what recognisers do to radio English. Applied to lower-case text, in order. */
export const REPAIRS: [RegExp, string][] = [
  [/\bo['’ ]?\s?clock\b/g, 'oclock'],
  [/\bx[- ]ray\b|\bex ray\b/g, 'xray'],
  [/\bp a(?= (?:\d|two|twenty|three|thirty|four|forty))/g, 'pa'],
  [/\bfox trot\b/g, 'foxtrot'],
  [/\brun ways?\b|\brunaway\b|\brunways\b|\bronway\b|\brunaways\b/g, 'runway'],
  [/\b(?:whole|old|hole|hold|holds|told) (?:short|shorts|shore|sure|shirt|shot)\b|\bholdshort\b/g, 'hold short'],
  [/\b(?:holding|folding|olding) (?:short|shorts|shore|sure|shirt|shot)\b/g, 'holding short'],
  [/(\d|\b(?:one|two|three|tree|four|five|fife|six|seven|eight|nine|niner)) (?:write|wright|rite)\b/g, '$1 right'],
  [/\bline ?up (?:and|in|n|an) (?:wait|weight|way|waits)\b|\blined up and wait\b/g, 'line up and wait'],
  [/\blineup\b/g, 'line up'],
  [/\btake ?offs?\b|\btake-off\b/g, 'takeoff'],
  [/\b(?:clear|cleared|clearer|clears) (?:to|too|the|two|2) (?:land|lend|lands)\b/g, 'cleared to land'],
  [/\bclear(?= (?:to|for|4|four|the|i ?l ?s|ils|rnav|visual|direct|touch|takeoff|land|as filed|into|through|approach)\b)/g, 'cleared'],
  [/\bfor the auction\b/g, 'for the option'],
  [/\btouch(?:ing)? ?(?:and|in|n|an|&) ?(?:go|goes|gos)\b/g, 'touch and go'],
  [/\bmay day\b|\bmade a\b(?= mayday| made a)|\bmaydays\b|\bmayday's\b/g, 'mayday'],
  [/\bpan[- ]?pan\b|\bpam pam\b/g, 'pan pan'],
  [/\bsqu(?:ak|ad|at|aw|awks|awked|ock|ack|a?wk|awking|aking|atting|alk)\b|\bsqwa?u?k\b|\bskwa(?:w)?k\b|\bscwawk\b/g, 'squawk'],
  [/\bc(?:es|ess|ez)n(?:a|er|ah|as|a's)\b|\bs(?:es|ess)na\b/g, 'cessna'],
  [/\bsky (?:hawk|hock|hawks|hog|hot|hook)\b|\bskyhawks?\b|\bskyhock\b/g, 'skyhawk'],
  [/\bmed ?i?e? ?vac\b/g, 'medevac'],
  [/\b(?:clime|climbed|climbs|climate|clim)(?= (?:and |to )?maintain)/g, 'climb'],
  [/\b(?:clime|clim|climbs)\b/g, 'climb'],
  [/\b(?:descent|dissent|decent|descends|descended|the send|dissend|decend|desend)(?= (?:and |to )?(?:maintain|\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|flight))/g, 'descend'],
  [/\b(?:decending|desending|dissenting)\b/g, 'descending'],
  [/\b(?:maintained|maintains|maintenance|main tain|main 10|mantain|maintian)\b/g, 'maintain'],
  [/\b(?:all timer|all time eater|ultimeter|altometer|alt?imiter|altimeters|altimeter is)\b/g, 'altimeter'],
  [/\b(?:heating|headed(?= \d{3}\b)|headings|hedding)\b/g, 'heading'],
  [/\b(?:down wind|downwin|down win|downwards)\b/g, 'downwind'],
  [/\bcross wind\b/g, 'crosswind'], [/\bup wind\b/g, 'upwind'],
  [/\binsight\b/g, 'in sight'],
  [/\b(?:affirm|a firm|affirmed)\b/g, 'affirmative'],
  [/\b(?:will ?co|willko|wilko)\b/g, 'wilco'],
  [/\bi ?dent(?:ing)?\b|\beye dent\b/g, 'ident'],
  [/\btaxi+(?:ng|es)?\b|\btaxying\b|\btaxing\b|\btexi\b/g, 'taxi'],
  [/\bi l s\b|\bi ls\b|\bils\b|\bi\.l\.s\b/g, 'ils'], [/\bv ?f ?r\b/g, 'vfr'], [/\bi ?f ?r\b/g, 'ifr'], [/\bd m e\b/g, 'dme'],
  [/\br[- ]?nav\b|\barnav\b|\bour nav\b|\bare nav\b|\barea nav\b/g, 'rnav'], [/\bv o r\b/g, 'vor'], [/\bg p s\b/g, 'gps'], [/\bf b o\b/g, 'fbo'],
  [/\blocalis(e|er)\b/g, 'localiz$1'], [/\bcentre\b/g, 'center'], [/(?<!\d )\bft\b(?= [a-z])/g, 'fort'], [/\bst\b(?=\.? [a-z])/g, 'saint'],
  [/\bmock\b(?= (?:point|\.|\d|decimal))/g, 'mach'],
  [/\bfl ?(?=\d{2,3}\b)/g, 'flight level '], [/\bflight levels\b|\bflight-level\b/g, 'flight level'],
  [/\b(?:nautical|statute) miles?\b|\bnm\b/g, 'miles'], [/\bkts?\b/g, 'knots'],
  [/\b(?:souls |people |persons |passengers )?on ?board\b/g, 'souls'], [/\bsoles\b/g, 'souls'],
  [/\bnot able(?: to)?\b/g, 'unable'],
  [/\b(?:cannot|can['’]?t|can not|won['’]?t|don['’]?t|do not|didn['’]?t|will not|isn['’]?t|haven['’]?t|have not)\b/g, 'not'],
  [/(?<!type )\b(?:4|four) (?=(?:departure|takeoff|landing|the|touch|a|vectors|taxi|clearance|pushback|full|traffic|immediate|visual|ils|rnav|option)\b)/g, 'for '],
]

export const FILLERS = new Set(['um', 'uh', 'er', 'erm', 'ah', 'umm', 'uhh', 'hmm', 'mm', 'uhm', 'eh'])

export const UNITS: Record<string, string> = {
  mile: 'mile', miles: 'mile', dme: 'dme', soul: 'souls', souls: 'souls', people: 'souls', persons: 'souls', pob: 'souls', aboard: 'souls',
  hour: 'hour', hours: 'hour', hrs: 'hour', minute: 'minute', minutes: 'minute', min: 'minute', mins: 'minute', second: 'second', seconds: 'second',
  oclock: 'oclock', knots: 'knots', knot: 'knots', degrees: 'degree', degree: 'degree', feet: 'feet', foot: 'feet',
  gallons: 'gallon', gallon: 'gallon', pounds: 'pound', pound: 'pound', percent: 'percent', radial: 'radial', thousand: 'thousand', aircraft: 'aircraft', passengers: 'passenger',
}

/** Real words a recogniser would output on purpose. Fuzzy matching never bends one of these into another. */
export const KNOWN = new Set((
  'above abeam abort aborting accept advise advisories advisory affirmative after ahead airborne aircraft airport airspace all altimeter altitude approach approaching area arrival as at available ' +
  'back base before below behind between break by center circle circling class clear cleared clearance climb climbing closed closing cloud code comply contact copy correction cross crossing crosswind ' +
  'delivery depart departing departure descend descending descent destination direct discretion divert down downwind east eastbound easterly emergency engine enter entering established estimate execute exit exiting expect expedite ' +
  'extend extended failure field final filed fire fix flight flow fly flying following follow frequency fuel full go goes going ground guard have heading heavy hold holding holds hour ice icing ident immediate immediately in inbound inside intercept into intersection ' +
  'join joining knots land landing last leaving left level light line localizer looking low maintain maintaining make making mayday medical mile miles minimum minimums minute missed monitor negative no nose north northbound northeast northwest northerly not number ' +
  'off on option other out outbound outer outside over pan parallel parking passing past pattern position present procedure procedures proceed radar radio ramp read ready received remain remaining report reporting request requesting requested resume right roger rough route runway ' +
  'say sector sequence service short sight smoke south southbound southeast southwest southerly speed squawk stand standby stop straight takeoff taxi taxiway terminal terrain test through time touch tower traffic transit transition turbulence turn turning unable unicom until upwind ' +
  'vector vectors vfr ifr via visibility visual wait warning weather west westbound westerly wilco will wind with without wake wrong zone tail partial complete complex simulated practice information advised airplane ship same some any'
).split(' '))

export const STOP = new Set('the a an of and at to too for is are we we\'re were i im i\'m our my us will be been this that it its on in with have has just like so then well okay ok uh um there there\'s from by you your'.split(' '))
