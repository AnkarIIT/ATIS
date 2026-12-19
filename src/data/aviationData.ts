import type {
  Airport,
  AtisFormState,
  RcrCodeOption,
  StudioLanguage,
  StudioVoice,
  VoiceGender,
} from '../types/atis';

export const DEFAULT_AIRPORTS: Record<string, Airport> = {
  VOHS: {
    icao: 'VOHS',
    displayName: 'Hyderabad (VOHS) — Rajiv Gandhi Intl',
    spokenName: 'Hyderabad',
    freq: '126.475 MHz',
    runways: ['09R', '27L', '09L', '27R'],
  },
  VIDP: {
    icao: 'VIDP',
    displayName: 'Delhi (VIDP) — Indira Gandhi Intl',
    spokenName: 'Delhi',
    freq: '126.400 MHz',
    runways: ['09', '27', '10', '28', '11L', '29R', '11R', '29L'],
  },
};

export const NATO_PHONETIC: Record<string, string> = {
  A: 'Alpha',
  B: 'Bravo',
  C: 'Charlie',
  D: 'Delta',
  E: 'Echo',
  F: 'Foxtrot',
  G: 'Golf',
  H: 'Hotel',
  I: 'India',
  J: 'Juliett',
  K: 'Kilo',
  L: 'Lima',
  M: 'Mike',
  N: 'November',
  O: 'Oscar',
  P: 'Papa',
  Q: 'Quebec',
  R: 'Romeo',
  S: 'Sierra',
  T: 'Tango',
  U: 'Uniform',
  V: 'Victor',
  W: 'Whiskey',
  X: 'X-ray',
  Y: 'Yankee',
  Z: 'Zulu',
};

export const ICAO_DIGITS: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'niner',
};

export const RCR_CODES: RcrCodeOption[] = [
  { val: '6', shortLabel: '6 — Dry', description: 'Dry runway surface', brakingAction: 'Normal' },
  { val: '5', shortLabel: '5 — Good', description: 'Damp, wet, or thin contaminant', brakingAction: 'Good' },
  { val: '4', shortLabel: '4 — Good to Medium', description: 'Compacted snow or frost conditions', brakingAction: 'Good to Medium' },
  { val: '3', shortLabel: '3 — Medium', description: 'Standing water, slush, or wet snow', brakingAction: 'Medium' },
  { val: '2', shortLabel: '2 — Medium to Poor', description: 'Greater than 3mm standing water/slush', brakingAction: 'Medium to Poor' },
  { val: '1', shortLabel: '1 — Poor', description: 'Ice on runway surface', brakingAction: 'Poor' },
  { val: '0', shortLabel: '0 — Nil', description: 'Wet ice or extreme low friction', brakingAction: 'Less than Poor' },
];

export const RCR_SELECT_ORDER = ['6', '5', '4', '3', '2', '1', '0'];

export const COV_OPTIONS = ['100%', '75%', '50%', '25%', 'NR'];

export const CONTAM_OPTIONS = [
  'WET',
  'DRY',
  'STANDING WATER',
  'SLUSH',
  'WET SNOW',
  'DRY SNOW',
  'COMPACTED SNOW',
  'ICE',
  'FROST',
];

export const DEPTH_CONTAMINANTS = new Set([
  'STANDING WATER',
  'SLUSH',
  'WET SNOW',
  'DRY SNOW',
]);

export const WX_DICT: Record<string, string> = {
  SHRA: 'rain showers',
  TSRA: 'thunderstorm with rain',
  RA: 'rain',
  DZ: 'drizzle',
  FG: 'fog',
  BR: 'mist',
  HZ: 'haze',
  FU: 'smoke',
  TS: 'thunderstorm',
  CAVOK: 'ceiling and visibility okay',
};

export const WX_QUICK_TOKENS = [
  'CAVOK',
  'SHRA',
  'TSRA',
  'FG',
  'BR',
  'HZ',
  'VV002',
  'SCT015',
  'BKN025',
  'CB',
];

export const PRESET_VOHS: AtisFormState = {
  icao: 'VOHS',
  opMode: 'DEP',
  infoLetter: 'G',
  obsTime: '0830',
  runway: '09R',
  rcrTime: '0815',
  thirds: [
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
    { code: '3', cov: '75%', contam: 'STANDING WATER', depth: '04' },
  ],
  windDir: 110,
  windSpeed: 10,
  visKm: 2.5,
  transLevel: 'FL80',
  wxClouds: 'SHRA SCT015 BKN025 CB',
  tempC: '24',
  dewPt: '22',
  qnhHpa: '1012',
};

export const PRESET_VIDP: AtisFormState = {
  icao: 'VIDP',
  opMode: 'DEP',
  infoLetter: 'D',
  obsTime: '0340',
  runway: '29R',
  rcrTime: '0325',
  thirds: [
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
  ],
  windDir: 270,
  windSpeed: 7,
  visKm: 0.8,
  transLevel: '70',
  wxClouds: 'FG VV002',
  tempC: '10',
  dewPt: '09',
  qnhHpa: '1017',
};

export const STUDIO_VOICES: Array<{
  value: StudioVoice;
  label: string;
  gender: VoiceGender;
  language: StudioLanguage;
}> = [
  // US Male
  { value: 'am_michael', label: 'Michael — Deep, composed tower', gender: 'male', language: 'en-US' },
  { value: 'am_fenrir', label: 'Fenrir — Crisp, firm controller', gender: 'male', language: 'en-US' },
  { value: 'am_puck', label: 'Puck — Neutral, natural clear', gender: 'male', language: 'en-US' },
  // UK Male
  { value: 'bm_george', label: 'George — Crisp British ATC', gender: 'male', language: 'en-GB' },
  { value: 'bm_fable', label: 'Fable — Clear British broadcast', gender: 'male', language: 'en-GB' },
  // US Female
  { value: 'af_heart', label: 'Heart — Natural flagship clarity', gender: 'female', language: 'en-US' },
  { value: 'af_bella', label: 'Bella — Warm, articulate announcer', gender: 'female', language: 'en-US' },
  { value: 'af_nicole', label: 'Nicole — Smooth close-mic radio', gender: 'female', language: 'en-US' },
  { value: 'af_kore', label: 'Kore — Clear, poised tower', gender: 'female', language: 'en-US' },
  // UK Female
  { value: 'bf_emma', label: 'Emma — Crisp British ATIS', gender: 'female', language: 'en-GB' },
  { value: 'bf_isabella', label: 'Isabella — Calm British broadcast', gender: 'female', language: 'en-GB' },
];

export const STUDIO_LANGUAGES: Array<{ value: StudioLanguage; label: string }> = [
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
];


