import type { AtisFormState } from '../types/atis';

export interface LiveMetarApiResponse {
  icaoId: string;
  name?: string | null;
  rawOb: string;
  obsTime?: number | null;
  reportTime?: string | null;
  wdir?: number | 'VRB' | null;
  wspd?: number | null;
  wgst?: number | null;
  visib?: number | string | null;
  wxString?: string | null;
  clouds?: Array<{
    cover: string;
    base: number | null;
    type?: string | null;
  }>;
  temp?: number | null;
  dewp?: number | null;
  altim?: number | null;
  cached?: boolean;
}

export interface ParsedMetarResult {
  icao: string;
  rawOb: string;
  obsTimeHHMM: string | null;
  obsDate: Date | null;
  stationName: string | null;
  isVariableWind: boolean;
  gustKt: number | null;
  patch: Partial<AtisFormState>;
  summaryFields: string[];
}

function parseFractionOrNumber(raw: string): number | null {
  const cleaned = raw.trim().toUpperCase().replace(/\+$/, '');
  if (!cleaned) return null;
  const mixed = cleaned.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    return den > 0 ? whole + num / den : null;
  }
  const frac = cleaned.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    return den > 0 ? num / den : null;
  }
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : null;
}

function parseObsTimeFromRaw(rawOb: string, obsTimeUnix?: number | null): string | null {
  const match = rawOb.match(/\b(\d{2})(\d{2})(\d{2})Z\b/);
  if (match) {
    return `${match[2]}${match[3]}`;
  }
  const shortMatch = rawOb.match(/\b(\d{2})(\d{2})Z\b/);
  if (shortMatch) {
    return `${shortMatch[1]}${shortMatch[2]}`;
  }
  if (typeof obsTimeUnix === 'number' && Number.isFinite(obsTimeUnix)) {
    const dt = new Date(obsTimeUnix * 1000);
    if (!Number.isNaN(dt.getTime())) {
      const hh = String(dt.getUTCHours()).padStart(2, '0');
      const mm = String(dt.getUTCMinutes()).padStart(2, '0');
      return `${hh}${mm}`;
    }
  }
  return null;
}

/** Full observation date (for staleness age) — METAR day-of-month + HHMM in UTC,
 *  rolled back a month when that lands implausibly in the future. */
function parseObsDateFromRaw(rawOb: string, obsTimeUnix?: number | null): Date | null {
  if (typeof obsTimeUnix === 'number' && Number.isFinite(obsTimeUnix)) {
    const dt = new Date(obsTimeUnix * 1000);
    if (!Number.isNaN(dt.getTime())) return dt;
  }
  const now = new Date();
  const full = rawOb.toUpperCase().match(/\b(\d{2})(\d{2})(\d{2})Z\b/);
  if (full) {
    const day = parseInt(full[1], 10);
    const hh = parseInt(full[2], 10);
    const mm = parseInt(full[3], 10);
    let dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day, hh, mm));
    if (dt.getTime() - now.getTime() > 12 * 3600e3) {
      dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, day, hh, mm));
    }
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const short = rawOb.toUpperCase().match(/\b(\d{2})(\d{2})Z\b/);
  if (short) {
    let dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), parseInt(short[1], 10), parseInt(short[2], 10)));
    if (dt.getTime() - now.getTime() > 12 * 3600e3) dt = new Date(dt.getTime() - 24 * 3600e3);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

export function formatObsAge(ageMs: number): string {
  const mins = Math.max(0, Math.round(ageMs / 60000));
  if (mins < 60) return `${mins} min old`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} h old` : `${h} h ${m} min old`;
}

function parseVisibilityKm(data: LiveMetarApiResponse): number | null {
  const raw = data.rawOb.toUpperCase();

  if (/\bCAVOK\b/.test(raw)) {
    return 10;
  }

  // Note: no leading \b before KT/MPS — in "27007KT" there is no word
  // boundary between the speed digits and the unit, so \bKT never matches.
  const metricMatch = raw.match(/(?:KT|MPS|\b\d{3}V\d{3}\b)\s+(\d{4})(?:\b|[A-Z]{2})/);
  if (metricMatch) {
    const meters = parseInt(metricMatch[1], 10);
    if (!Number.isNaN(meters)) {
      if (meters >= 9999) return 10;
      return Math.max(0, Math.min(25, Number((meters / 1000).toFixed(1))));
    }
  }

  const smMatch = raw.match(/\b(P)?(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)SM\b/);
  if (smMatch) {
    const val = parseFractionOrNumber(smMatch[2]);
    if (val !== null) {
      const km = val * 1.60934;
      return Math.max(0, Math.min(25, Number(km.toFixed(1))));
    }
  }

  if (typeof data.visib === 'number' && Number.isFinite(data.visib)) {
    const km = data.visib * 1.60934;
    return Math.max(0, Math.min(25, Number(km.toFixed(1))));
  }
  if (typeof data.visib === 'string') {
    const parsedSm = parseFractionOrNumber(data.visib);
    if (parsedSm !== null) {
      const km = parsedSm * 1.60934;
      return Math.max(0, Math.min(25, Number(km.toFixed(1))));
    }
  }

  return null;
}

function buildWxAndClouds(data: LiveMetarApiResponse): string {
  const raw = data.rawOb.toUpperCase();
  if (/\bCAVOK\b/.test(raw)) {
    return 'CAVOK';
  }

  const tokens: string[] = [];

  if (data.wxString && data.wxString.trim()) {
    tokens.push(...data.wxString.trim().toUpperCase().split(/\s+/));
  } else {
    // Fallback WX token scan for pasted raw METARs
    const wxRegex = /\b(?:\+|-|VC|RE)?(?:MI|BC|PR|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)+\b/g;
    const body = raw
      .replace(/\b(?:METAR|SPECI|COR|AUTO|NOSIG|BECMG|TEMPO|RMK.*)\b/g, ' ')
      .replace(/\b[A-Z]{4}\b/g, ' ');
    const matched = body.match(wxRegex);
    if (matched) {
      tokens.push(...matched);
    }
  }

  if (Array.isArray(data.clouds) && data.clouds.length > 0) {
    data.clouds.forEach((cld) => {
      const cover = cld.cover.trim().toUpperCase();
      if (!cover) return;
      if (cover === 'CLR' || cover === 'SKC' || cover === 'NSC' || cover === 'NCD' || cover === 'CAVOK') {
        tokens.push(cover);
        return;
      }
      if (typeof cld.base === 'number' && Number.isFinite(cld.base)) {
        const hundreds = Math.max(0, Math.round(cld.base / 100));
        const suffix = cld.type ? cld.type.trim().toUpperCase() : '';
        tokens.push(`${cover}${String(hundreds).padStart(3, '0')}${suffix}`);
      } else {
        tokens.push(cover);
      }
    });
  } else {
    const cldMatches = raw.match(/\b(?:FEW|SCT|BKN|OVC|VV)\d{3}(?:CB|TCU)?\b|\bVV\/\/\/\b|\b(?:NSC|NCD|SKC|CLR)\b/g);
    if (cldMatches) {
      tokens.push(...cldMatches);
    }
  }

  return Array.from(new Set(tokens.filter(Boolean))).join(' ');
}

function parseWindFromData(data: LiveMetarApiResponse): {
  windDir: number | null;
  windSpeed: number | null;
  isVariableWind: boolean;
  gustKt: number | null;
} {
  let windDir: number | null = null;
  let windSpeed: number | null = null;
  let isVariableWind = false;
  let gustKt: number | null = typeof data.wgst === 'number' ? Math.round(data.wgst) : null;

  if (data.wdir === 'VRB') {
    isVariableWind = true;
    windDir = 0;
  } else if (typeof data.wdir === 'number' && Number.isFinite(data.wdir)) {
    windDir = Math.max(0, Math.min(360, Math.round(data.wdir)));
  }

  if (typeof data.wspd === 'number' && Number.isFinite(data.wspd)) {
    windSpeed = Math.max(0, Math.min(80, Math.round(data.wspd)));
  }

  const windMatch = data.rawOb
    .toUpperCase()
    .match(/\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)\b/);

  if (windMatch) {
    const [, dirTok, spdTok, gstTok, unit] = windMatch;
    const factor = unit === 'MPS' ? 1.94384 : 1;

    if (dirTok === 'VRB') {
      isVariableWind = true;
      if (windDir === null) windDir = 0;
    } else if (windDir === null) {
      windDir = Math.max(0, Math.min(360, parseInt(dirTok, 10)));
    }

    if (windSpeed === null) {
      const kt = Math.round(parseInt(spdTok, 10) * factor);
      windSpeed = Math.max(0, Math.min(80, kt));
    }

    if (gustKt === null && gstTok) {
      gustKt = Math.round(parseInt(gstTok, 10) * factor);
    }
  }

  if (windSpeed === 0) {
    windDir = 0;
    isVariableWind = false;
  } else if (windDir === 0 && !isVariableWind) {
    windDir = 360;
  }

  return { windDir, windSpeed, isVariableWind, gustKt };
}

function parseTempDewFromData(data: LiveMetarApiResponse): {
  tempC: string | null;
  dewPt: string | null;
} {
  let tempC: string | null =
    typeof data.temp === 'number' && Number.isFinite(data.temp)
      ? String(Math.round(data.temp))
      : null;
  let dewPt: string | null =
    typeof data.dewp === 'number' && Number.isFinite(data.dewp)
      ? String(Math.round(data.dewp))
      : null;

  if (tempC === null || dewPt === null) {
    const tdMatch = data.rawOb.toUpperCase().match(/\b(M?\d{2})\/(M?\d{2})\b/);
    if (tdMatch) {
      const decode = (tok: string) =>
        tok.startsWith('M') ? String(-parseInt(tok.slice(1), 10)) : String(parseInt(tok, 10));
      if (tempC === null) tempC = decode(tdMatch[1]);
      if (dewPt === null) dewPt = decode(tdMatch[2]);
    }
  }

  return { tempC, dewPt };
}

function parseQnhFromData(data: LiveMetarApiResponse): string | null {
  const raw = data.rawOb.toUpperCase();

  const qMatch = raw.match(/\bQ(\d{4})\b/);
  if (qMatch) {
    return qMatch[1];
  }

  const aMatch = raw.match(/\bA(\d{4})\b/);
  if (aMatch) {
    const inHg = parseInt(aMatch[1], 10) / 100;
    const hpa = Math.round(inHg * 33.8639);
    if (hpa >= 870 && hpa <= 1085) {
      return String(hpa).padStart(4, '0');
    }
  }

  if (typeof data.altim === 'number' && Number.isFinite(data.altim)) {
    const hpa = Math.round(data.altim);
    if (hpa >= 870 && hpa <= 1085) {
      return String(hpa).padStart(4, '0');
    }
  }

  return null;
}

function parseTrendFromRaw(rawOb: string): AtisFormState['trend'] | null {
  const upper = rawOb.toUpperCase();
  if (/\bTEMPO\b/.test(upper)) return 'TEMPO';
  if (/\bBECMG\b/.test(upper)) return 'BECMG';
  if (/\bNOSIG\b/.test(upper)) return 'NOSIG';
  return null;
}

/** Wind shear group, e.g. "WS R29LDG" / "WS ALL RWY" — surfaces in remarks. */
function parseWindShearFromRaw(rawOb: string): string | null {
  // Longest-first alternatives: "R29RLDG" = RWY 29R landing, "R29LDG" = RWY 29 landing.
  const m = rawOb.toUpperCase().match(/\bWS\s+(ALL\s+RWY|R\d{2}(?:[LRC](?:LDG|TKOF)|LDG|TKOF)?(?:\s+R\d{2}(?:[LRC](?:LDG|TKOF)|LDG|TKOF)?)?)/);
  return m ? `WINDSHEAR ${m[1].trim()}` : null;
}

function parseRvrsFromRaw(rawOb: string): Array<{ runway: string; meters: string }> {
  const results: Array<{ runway: string; meters: string }> = [];
  const re = /\bR(\d{2}[LRC]?)\/[MP]?(\d{4})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawOb.toUpperCase())) !== null) {
    results.push({ runway: m[1], meters: m[2] });
  }
  return results;
}

export function parseLiveMetar(data: LiveMetarApiResponse): ParsedMetarResult {
  const patch: Partial<AtisFormState> = {};
  const summaryFields: string[] = [];

  const obsTimeHHMM = parseObsTimeFromRaw(data.rawOb, data.obsTime);
  if (obsTimeHHMM) {
    patch.obsTime = obsTimeHHMM;
    summaryFields.push(`${obsTimeHHMM}Z`);
  }

  const { windDir, windSpeed, isVariableWind, gustKt } = parseWindFromData(data);
  if (windDir !== null) patch.windDir = windDir;
  patch.windVariable = isVariableWind;
  if (windSpeed !== null) {
    patch.windSpeed = windSpeed;
    summaryFields.push('wind');
  }
  patch.windGust = gustKt !== null && windSpeed !== null && gustKt > windSpeed ? String(gustKt) : '';

  const visKm = parseVisibilityKm(data);
  if (visKm !== null) {
    patch.visKm = visKm;
    summaryFields.push('visibility');
  }

  const rvrs = parseRvrsFromRaw(data.rawOb);
  if (rvrs.length > 0) {
    patch.rvrMeters = rvrs[0].meters;
    if (rvrs.length > 1) {
      patch.extraRvr = rvrs.slice(1).map((e) => `R${e.runway}/${e.meters}`).join(', ');
    }
    summaryFields.push('RVR');
  }

  const wxClouds = buildWxAndClouds(data);
  if (wxClouds) {
    patch.wxClouds = wxClouds;
  }

  const trend = parseTrendFromRaw(data.rawOb);
  if (trend) {
    patch.trend = trend;
  }

  const { tempC, dewPt } = parseTempDewFromData(data);
  if (tempC !== null) {
    patch.tempC = tempC;
    summaryFields.push('temp');
  }
  if (dewPt !== null) {
    patch.dewPt = dewPt;
  }

  const qnhHpa = parseQnhFromData(data);
  if (qnhHpa !== null) {
    patch.qnhHpa = qnhHpa;
    summaryFields.push('QNH');
  }

  const windShear = parseWindShearFromRaw(data.rawOb);
  if (windShear) {
    patch.remarks = windShear;
    summaryFields.push('wind shear');
  }

  return {
    icao: data.icaoId.toUpperCase(),
    rawOb: data.rawOb.trim(),
    obsTimeHHMM,
    obsDate: parseObsDateFromRaw(data.rawOb, data.obsTime),
    stationName: data.name ?? null,
    isVariableWind,
    gustKt,
    patch,
    summaryFields,
  };
}

export function parseRawMetarText(rawText: string, fallbackIcao = 'XXXX'): ParsedMetarResult | null {
  const cleaned = rawText.trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned.length < 8) return null;
  const upper = cleaned.toUpperCase();
  const icaoMatch = upper.match(/^(?:(?:METAR|SPECI|COR)\s+)*([A-Z][A-Z0-9]{3})\b/);
  const icao = icaoMatch ? icaoMatch[1] : fallbackIcao;
  return parseLiveMetar({
    icaoId: icao,
    rawOb: cleaned,
  });
}
