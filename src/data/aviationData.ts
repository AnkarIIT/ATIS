import type {
  Airport,
  ApproachType,
  AtisFormState,
  AtisTrend,
  RcrCodeOption,
  StudioLanguage,
  StudioVoice,
  VoiceGender,
} from '../types/atis';

// Popular & busiest commercial airports in India (strictly sorted alphabetically by city/spoken name)
const INDIAN_AIRPORTS_LIST: Airport[] = [
  {
    icao: 'VAAH',
    displayName: 'Ahmedabad (VAAH) — Sardar Vallabhbhai Patel Intl',
    spokenName: 'Ahmedabad',
    freq: '126.800 MHz',
    runways: ['05', '23'],
  },
  {
    icao: 'VIAR',
    displayName: 'Amritsar (VIAR) — Sri Guru Ram Dass Jee Intl',
    spokenName: 'Amritsar',
    freq: '127.650 MHz',
    runways: ['16', '34'],
  },
  {
    icao: 'VEBD',
    displayName: 'Bagdogra (VEBD) — Bagdogra Intl',
    spokenName: 'Bagdogra',
    freq: '131.200 MHz',
    runways: ['18', '36'],
  },
  {
    icao: 'VOBL',
    displayName: 'Bengaluru (VOBL) — Kempegowda Intl',
    spokenName: 'Bengaluru',
    freq: '128.675 MHz',
    runways: ['09L', '27R', '09R', '27L'],
  },
  {
    icao: 'VABP',
    displayName: 'Bhopal (VABP) — Raja Bhoj Airport',
    spokenName: 'Bhopal',
    freq: '126.400 MHz',
    runways: ['12', '30'],
  },
  {
    icao: 'VEBS',
    displayName: 'Bhubaneswar (VEBS) — Biju Patnaik Intl',
    spokenName: 'Bhubaneswar',
    freq: '126.800 MHz',
    runways: ['14', '32'],
  },
  {
    icao: 'VICG',
    displayName: 'Chandigarh (VICG) — Shaheed Bhagat Singh Intl',
    spokenName: 'Chandigarh',
    freq: '126.200 MHz',
    runways: ['11', '29'],
  },
  {
    icao: 'VOMM',
    displayName: 'Chennai (VOMM) — Chennai Intl',
    spokenName: 'Chennai',
    freq: '127.450 MHz',
    runways: ['07', '25', '12', '30'],
  },
  {
    icao: 'VOCB',
    displayName: 'Coimbatore (VOCB) — Coimbatore Intl',
    spokenName: 'Coimbatore',
    freq: '128.050 MHz',
    runways: ['05', '23'],
  },
  {
    icao: 'VIDP',
    displayName: 'Delhi (VIDP) — Indira Gandhi Intl',
    spokenName: 'Delhi',
    freq: '126.400 MHz',
    runways: ['09', '27', '10', '28', '11L', '29R', '11R', '29L'],
  },
  {
    icao: 'VOGO',
    displayName: 'Goa Dabolim (VOGO) — Dabolim Intl',
    spokenName: 'Goa Dabolim',
    freq: '126.600 MHz',
    runways: ['08', '26'],
  },
  {
    icao: 'VOGA',
    displayName: 'Goa Mopa (VOGA) — Manohar Intl',
    spokenName: 'Goa Mopa',
    freq: '127.675 MHz',
    runways: ['10', '28'],
  },
  {
    icao: 'VEGT',
    displayName: 'Guwahati (VEGT) — Lokpriya Gopinath Bordoloi Intl',
    spokenName: 'Guwahati',
    freq: '126.600 MHz',
    runways: ['02', '20'],
  },
  {
    icao: 'VOHS',
    displayName: 'Hyderabad (VOHS) — Rajiv Gandhi Intl',
    spokenName: 'Hyderabad',
    freq: '126.475 MHz',
    runways: ['09R', '27L', '09L', '27R'],
  },
  {
    icao: 'VAID',
    displayName: 'Indore (VAID) — Devi Ahilya Bai Holkar Intl',
    spokenName: 'Indore',
    freq: '127.600 MHz',
    runways: ['07', '25'],
  },
  {
    icao: 'VIJP',
    displayName: 'Jaipur (VIJP) — Jaipur Intl',
    spokenName: 'Jaipur',
    freq: '126.600 MHz',
    runways: ['08', '26'],
  },
  {
    icao: 'VIJO',
    displayName: 'Jodhpur (VIJO) — Jodhpur Airport',
    spokenName: 'Jodhpur',
    freq: '126.400 MHz',
    runways: ['05', '23'],
  },
  {
    icao: 'VOCI',
    displayName: 'Kochi (VOCI) — Cochin Intl',
    spokenName: 'Kochi',
    freq: '126.200 MHz',
    runways: ['09', '27'],
  },
  {
    icao: 'VECC',
    displayName: 'Kolkata (VECC) — Netaji Subhash Chandra Bose Intl',
    spokenName: 'Kolkata',
    freq: '126.400 MHz',
    runways: ['01R', '19L', '01L', '19R'],
  },
  {
    icao: 'VOCL',
    displayName: 'Kozhikode (VOCL) — Calicut Intl',
    spokenName: 'Kozhikode',
    freq: '127.000 MHz',
    runways: ['10', '28'],
  },
  {
    icao: 'VILK',
    displayName: 'Lucknow (VILK) — Chaudhary Charan Singh Intl',
    spokenName: 'Lucknow',
    freq: '126.800 MHz',
    runways: ['09', '27'],
  },
  {
    icao: 'VOMD',
    displayName: 'Madurai (VOMD) — Madurai Airport',
    spokenName: 'Madurai',
    freq: '126.600 MHz',
    runways: ['09', '27'],
  },
  {
    icao: 'VOML',
    displayName: 'Mangaluru (VOML) — Mangaluru Intl',
    spokenName: 'Mangaluru',
    freq: '126.250 MHz',
    runways: ['06', '24'],
  },
  {
    icao: 'VABB',
    displayName: 'Mumbai (VABB) — Chhatrapati Shivaji Maharaj Intl',
    spokenName: 'Mumbai',
    freq: '126.400 MHz',
    runways: ['09', '27', '14', '32'],
  },
  {
    icao: 'VANP',
    displayName: 'Nagpur (VANP) — Dr. Babasaheb Ambedkar Intl',
    spokenName: 'Nagpur',
    freq: '126.600 MHz',
    runways: ['14', '32'],
  },
  {
    icao: 'VEPT',
    displayName: 'Patna (VEPT) — Jay Prakash Narayan Intl',
    spokenName: 'Patna',
    freq: '128.000 MHz',
    runways: ['07', '25'],
  },
  {
    icao: 'VAPO',
    displayName: 'Pune (VAPO) — Pune Intl',
    spokenName: 'Pune',
    freq: '126.200 MHz',
    runways: ['10', '28'],
  },
  {
    icao: 'VERP',
    displayName: 'Raipur (VERP) — Swami Vivekananda Airport',
    spokenName: 'Raipur',
    freq: '126.600 MHz',
    runways: ['06', '24'],
  },
  {
    icao: 'VERC',
    displayName: 'Ranchi (VERC) — Birsa Munda Airport',
    spokenName: 'Ranchi',
    freq: '126.400 MHz',
    runways: ['13', '31'],
  },
  {
    icao: 'VISR',
    displayName: 'Srinagar (VISR) — Sheikh ul-Alam Intl',
    spokenName: 'Srinagar',
    freq: '126.600 MHz',
    runways: ['13', '31'],
  },
  {
    icao: 'VASU',
    displayName: 'Surat (VASU) — Surat Intl',
    spokenName: 'Surat',
    freq: '127.075 MHz',
    runways: ['04', '22'],
  },
  {
    icao: 'VOTV',
    displayName: 'Thiruvananthapuram (VOTV) — Trivandrum Intl',
    spokenName: 'Thiruvananthapuram',
    freq: '126.600 MHz',
    runways: ['14', '32'],
  },
  {
    icao: 'VOTR',
    displayName: 'Tiruchirappalli (VOTR) — Tiruchirappalli Intl',
    spokenName: 'Tiruchirappalli',
    freq: '126.800 MHz',
    runways: ['09', '27'],
  },
  {
    icao: 'VAUD',
    displayName: 'Udaipur (VAUD) — Maharana Pratap Airport',
    spokenName: 'Udaipur',
    freq: '126.400 MHz',
    runways: ['08', '26'],
  },
  {
    icao: 'VIBN',
    displayName: 'Varanasi (VIBN) — Lal Bahadur Shastri Intl',
    spokenName: 'Varanasi',
    freq: '126.200 MHz',
    runways: ['09', '27'],
  },
  {
    icao: 'VOVZ',
    displayName: 'Visakhapatnam (VOVZ) — Visakhapatnam Intl',
    spokenName: 'Visakhapatnam',
    freq: '126.400 MHz',
    runways: ['05', '23', '10', '28'],
  },
];

export const DEFAULT_AIRPORTS: Record<string, Airport> = Object.fromEntries(
  INDIAN_AIRPORTS_LIST.sort((a, b) =>
    a.spokenName.localeCompare(b.spokenName, 'en', { sensitivity: 'base' })
  ).map((ap) => [ap.icao, ap])
);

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
  { val: '5', shortLabel: '5 — Good', description: 'Damp, wet, or thin contaminant (≤3mm)', brakingAction: 'Good' },
  { val: '4', shortLabel: '4 — Good to Medium', description: 'Compacted snow or frost conditions', brakingAction: 'Good to Medium' },
  { val: '3', shortLabel: '3 — Medium', description: 'Standing water, slush, or wet snow (≤3mm)', brakingAction: 'Medium' },
  { val: '2', shortLabel: '2 — Medium to Poor', description: 'Greater than 3mm standing water or slush', brakingAction: 'Medium to Poor' },
  { val: '1', shortLabel: '1 — Poor', description: 'Ice on runway surface', brakingAction: 'Poor' },
  { val: '0', shortLabel: '0 — Nil', description: 'Wet ice or extremely low friction', brakingAction: 'Less than Poor' },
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
  SN: 'snow',
  SHSN: 'snow showers',
  RASN: 'rain and snow',
  GR: 'hail',
  GS: 'small hail',
  SG: 'snow grains',
  PL: 'ice pellets',
  SQ: 'squalls',
  FG: 'fog',
  FZFG: 'freezing fog',
  MIFG: 'shallow fog',
  BCFG: 'patches of fog',
  PRFG: 'partial fog',
  BR: 'mist',
  HZ: 'haze',
  FU: 'smoke',
  DU: 'widespread dust',
  SA: 'sand',
  DS: 'duststorm',
  SS: 'sandstorm',
  TS: 'thunderstorm',
  CAVOK: 'ceiling and visibility okay',
  NSC: 'no significant cloud',
  NCD: 'no cloud detected',
  SKC: 'sky clear',
  CLR: 'clear below one two thousand feet',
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
  'NSC',
];

export const TREND_OPTIONS: Array<{ value: AtisTrend; label: string }> = [
  { value: 'NOSIG', label: 'NOSIG' },
  { value: 'TEMPO', label: 'TEMPO' },
  { value: 'BECMG', label: 'BECMG' },
  { value: 'NONE', label: 'Omit' },
];

export const APPROACH_OPTIONS: Array<{ value: ApproachType; label: string }> = [
  { value: 'ILS', label: 'ILS' },
  { value: 'RNP', label: 'RNP' },
  { value: 'VOR', label: 'VOR' },
  { value: 'GLS', label: 'GLS' },
  { value: 'VISUAL', label: 'Visual' },
  { value: 'NONE', label: 'None' },
];

export const PRESET_VOHS: AtisFormState = {
  icao: 'VOHS',
  opMode: 'DEP',
  infoLetter: 'G',
  obsTime: '0830',
  runway: '09R',
  approachType: 'ILS',
  rcrTime: '0815',
  thirds: [
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
    { code: '3', cov: '75%', contam: 'STANDING WATER', depth: '04' },
  ],
  windDir: 110,
  windSpeed: 10,
  windGust: '',
  windVariable: false,
  visKm: 2.5,
  rvrMeters: '',
  transLevel: 'FL80',
  wxClouds: 'SHRA SCT015 BKN025 CB',
  trend: 'TEMPO',
  tempC: '24',
  dewPt: '22',
  qnhHpa: '1012',
  qfeHpa: '',
  remarks: '',
};

export const PRESET_VIDP: AtisFormState = {
  icao: 'VIDP',
  opMode: 'ARR',
  infoLetter: 'D',
  obsTime: '0340',
  runway: '29R',
  approachType: 'ILS',
  rcrTime: '0325',
  thirds: [
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
    { code: '5', cov: '100%', contam: 'WET', depth: '' },
  ],
  windDir: 270,
  windSpeed: 7,
  windGust: '',
  windVariable: false,
  visKm: 0.8,
  rvrMeters: '550',
  transLevel: 'FL70',
  wxClouds: 'FG VV002',
  trend: 'NOSIG',
  tempC: '10',
  dewPt: '09',
  qnhHpa: '1017',
  qfeHpa: '',
  remarks: 'LVP IN FORCE',
};

export const PRESET_VABB_CAVOK: AtisFormState = {
  icao: 'VABB',
  opMode: 'DEP',
  infoLetter: 'A',
  obsTime: '0600',
  runway: '27',
  approachType: 'ILS',
  rcrTime: '0545',
  thirds: [
    { code: '6', cov: 'NR', contam: 'DRY', depth: '' },
    { code: '6', cov: 'NR', contam: 'DRY', depth: '' },
    { code: '6', cov: 'NR', contam: 'DRY', depth: '' },
  ],
  windDir: 280,
  windSpeed: 8,
  windGust: '',
  windVariable: false,
  visKm: 10,
  rvrMeters: '',
  transLevel: 'FL70',
  wxClouds: 'CAVOK',
  trend: 'NOSIG',
  tempC: '30',
  dewPt: '19',
  qnhHpa: '1010',
  qfeHpa: '',
  remarks: '',
};

export const SCENARIO_PRESETS: Array<{ id: string; label: string; preset: AtisFormState }> = [
  { id: 'vohs', label: 'VOHS Monsoon', preset: PRESET_VOHS },
  { id: 'vidp', label: 'VIDP Fog / LVP', preset: PRESET_VIDP },
  { id: 'vabb', label: 'VABB CAVOK', preset: PRESET_VABB_CAVOK },
];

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
