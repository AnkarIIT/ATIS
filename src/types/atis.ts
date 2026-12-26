export type OpMode = 'ARR' | 'DEP';

export type AppView = 'builder' | 'output' | 'history' | 'airports' | 'phonetics';

export type SpeechStatus = 'IDLE' | 'LOADING' | 'SPEAKING' | 'PAUSED';

export type VoiceGender = 'male' | 'female';

export type AtisTrend = 'NOSIG' | 'BECMG' | 'TEMPO' | 'NONE';

export type ApproachType =
  | 'ILS'
  | 'RNP'
  | 'VOR'
  | 'GLS'
  | 'VISUAL'
  | 'NONE';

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
  approachType?: ApproachType;
  rcrTime: string;
  thirds: [RcrThird, RcrThird, RcrThird];
  windDir: number;
  windSpeed: number;
  windGust?: string;
  windVariable?: boolean;
  visKm: number;
  rvrMeters?: string;
  /** Additional runway RVRs beyond the active runway, e.g. "R27L/1200, R09R/0800". */
  extraRvr?: string;
  transLevel: string;
  wxClouds: string;
  trend?: AtisTrend;
  tempC: string;
  dewPt: string;
  qnhHpa: string;
  qfeHpa?: string;
  remarks?: string;
}

export interface ValidationIssue {
  id: string;
  severity: 'warning' | 'error';
  message: string;
}

export interface ToastItem {
  id: number;
  message: string;
  tone?: 'default' | 'success' | 'warning';
}

export interface AtisHistoryEntry {
  id: string;
  createdAt: number;
  icao: string;
  airportName: string;
  opMode: OpMode;
  infoLetter: string;
  obsTime: string;
  runway: string;
  datisText: string;
  spokenText: string;
  voice: StudioVoice;
  voiceLabel: string;
  durationSec: number;
  hasAudio: boolean;
  wavFilename: string;
  hasPdf?: boolean;
  pdfFilename?: string;
  isEdited?: boolean;
}
