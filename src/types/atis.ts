export type OpMode = 'ARR' | 'DEP';

export type AppView = 'builder' | 'airports' | 'phonetics';

export type SpeechStatus = 'IDLE' | 'LOADING' | 'SPEAKING' | 'PAUSED';

export type VoiceGender = 'male' | 'female';

export type StudioVoice =
  | 'am_michael'
  | 'am_fenrir'
  | 'am_puck'
  | 'bm_george'
  | 'bm_fable'
  | 'af_heart'
  | 'af_bella'
  | 'af_nicole'
  | 'af_kore'
  | 'bf_emma'
  | 'bf_isabella';

export type StudioLanguage = 'en-US' | 'en-GB';

export interface Airport {
  icao: string;
  displayName: string;
  spokenName: string;
  freq: string;
  runways: string[];
  isCustom?: boolean;
}

export interface RcrThird {
  code: string;
  cov: string;
  contam: string;
  depth: string;
}

export interface RcrCodeOption {
  val: string;
  shortLabel: string;
  description: string;
  brakingAction: string;
}

export interface AtisFormState {
  icao: string;
  opMode: OpMode;
  infoLetter: string;
  obsTime: string;
  runway: string;
  rcrTime: string;
  thirds: [RcrThird, RcrThird, RcrThird];
  windDir: number;
  windSpeed: number;
  visKm: number;
  transLevel: string;
  wxClouds: string;
  tempC: string;
  dewPt: string;
  qnhHpa: string;
}

export interface ToastItem {
  id: number;
  message: string;
  tone?: 'default' | 'success' | 'warning';
}
