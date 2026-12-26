import {
  DEPTH_CONTAMINANTS,
  ICAO_DIGITS,
  NATO_PHONETIC,
  WX_DICT,
} from '../data/aviationData';
import type { Airport, AtisFormState, ValidationIssue } from '../types/atis';

export function digitsToIcao(str: string | number): string {
  return String(str)
    .replace(/[^0-9]/g, '')
    .split('')
    .map((d) => ICAO_DIGITS[d] ?? d)
    .join(' ');
}

export function cycleNextLetter(current: string): string {
  const letters = Object.keys(NATO_PHONETIC);
  const idx = letters.indexOf(current.toUpperCase());
  if (idx === -1) return 'A';
  return letters[(idx + 1) % letters.length];
}

export function runwayToSpoken(rwy: string): string {
  const match = String(rwy).match(/^(\d+)([LRC])?$/i);
  if (!match) return rwy;
  const numSpoken = digitsToIcao(match[1]);
  const sideMap: Record<string, string> = {
    L: 'left',
    R: 'right',
    C: 'center',
  };
  const side = match[2] ? ` ${sideMap[match[2].toUpperCase()]}` : '';
  return `${numSpoken}${side}`;
}

export function runwayToHeadingDegrees(rwy: string): number {
  const match = String(rwy).match(/^(\d+)/);
  if (!match) return 360;
  const num = parseInt(match[1], 10);
  if (Number.isNaN(num) || num <= 0) return 360;
  const mod = num % 36;
  return mod === 0 ? 360 : mod * 10;
}

export function getOppositeRunway(rwy: string): string {
  const match = String(rwy).match(/^(\d{1,2})([LRC])?$/i);
  if (!match) return '';
  const num = parseInt(match[1], 10);
  if (Number.isNaN(num) || num < 1 || num > 36) return '';
  const oppNum = num <= 18 ? num + 18 : num - 18;
  const oppSideMap: Record<string, string> = { L: 'R', R: 'L', C: 'C' };
  const oppSide = match[2] ? oppSideMap[match[2].toUpperCase()] ?? '' : '';
  return `${String(oppNum).padStart(2, '0')}${oppSide}`;
}

export function numberToWords(value: number): string {
  const ones = [
    'zero',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'niner',
    'ten',
    'eleven',
    'twelve',
    'thirteen',
    'fourteen',
    'fifteen',
    'sixteen',
    'seventeen',
    'eighteen',
    'nineteen',
  ];
  const tens = [
    '',
    '',
    'twenty',
    'thirty',
    'forty',
    'fifty',
    'sixty',
    'seventy',
    'eighty',
    'ninety',
  ];

  const n = Math.round(Number(value));
  if (Number.isNaN(n) || n < 0) return 'zero';
  if (n < 20) return ones[n];
  if (n < 100) {
    const t = Math.floor(n / 10);
    const r = n % 10;
    return r === 0 ? tens[t] : `${tens[t]}-${ones[r]}`;
  }
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return r === 0
      ? `${ones[h]} hundred`
      : `${ones[h]} hundred ${numberToWords(r)}`;
  }
  const th = Math.floor(n / 1000);
  const r = n % 1000;
  const thWord = numberToWords(th);
  return r === 0
    ? `${thWord} thousand`
    : `${thWord} thousand ${numberToWords(r)}`;
}

export function parseWxCloudsToSpoken(raw: string): string {
  if (!raw || !raw.trim()) return '';
  const tokens = raw.trim().toUpperCase().split(/\s+/);
  const parts: string[] = [];

  tokens.forEach((rawTok) => {
    let tok = rawTok;
    let intensityPrefix = '';

    if (tok.startsWith('VC')) {
      intensityPrefix = 'in the vicinity ';
      tok = tok.slice(2);
    } else if (tok.startsWith('RE')) {
      intensityPrefix = 'recent ';
      tok = tok.slice(2);
    } else if (tok.startsWith('+')) {
      intensityPrefix = 'heavy ';
      tok = tok.slice(1);
    } else if (tok.startsWith('-')) {
      intensityPrefix = 'light ';
      tok = tok.slice(1);
    }

    if (WX_DICT[tok]) {
      parts.push(`${intensityPrefix}${WX_DICT[tok]}`);
      return;
    }

    if (tok === 'VV///') {
      parts.push('vertical visibility not observed');
      return;
    }

    const vvMatch = tok.match(/^VV(\d{3})$/);
    if (vvMatch) {
      const ft = parseInt(vvMatch[1], 10) * 100;
      parts.push(`vertical visibility ${numberToWords(ft)} feet`);
      return;
    }

    const cldMatch = tok.match(/^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/);
    if (cldMatch) {
      const covMap: Record<string, string> = {
        FEW: 'few',
        SCT: 'scattered',
        BKN: 'broken',
        OVC: 'overcast',
      };
      const ft = parseInt(cldMatch[2], 10) * 100;
      let phrase = `${covMap[cldMatch[1]]} at ${numberToWords(ft)} feet`;
      if (cldMatch[3] === 'CB') phrase += ' cumulonimbus';
      if (cldMatch[3] === 'TCU') phrase += ' towering cumulus';
      parts.push(phrase);
      return;
    }

    if (tok === 'CB') {
      if (parts.length > 0) {
        parts[parts.length - 1] += ' cumulonimbus';
      } else {
        parts.push('cumulonimbus');
      }
      return;
    }

    if (tok === 'TCU') {
      if (parts.length > 0) {
        parts[parts.length - 1] += ' towering cumulus';
      } else {
        parts.push('towering cumulus');
      }
      return;
    }

    parts.push(`${intensityPrefix}${tok.toLowerCase()}`);
  });

  return parts.join(', ');
}

function formatTempToken(raw: string): string {
  const num = parseInt(raw, 10);
  if (Number.isNaN(num)) return raw;
  if (num < 0) return `M${String(Math.abs(num)).padStart(2, '0')}`;
  return String(num).padStart(2, '0');
}

function formatQnhPadded(raw: string): string {
  const cleaned = raw.replace(/[^0-9]/g, '');
  if (!cleaned) return '';
  const num = parseInt(cleaned, 10);
  if (Number.isNaN(num)) return '';
  return String(num).padStart(4, '0');
}

function normalizeWindDir(dir: number, speed: number): number {
  if (speed <= 0) return 0;
  const rounded = Math.max(0, Math.min(360, Math.round(dir || 0)));
  return rounded === 0 ? 360 : rounded;
}

export function getCurrentUtcHHMM(): string {
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  return `${hh}${mm}`;
}

export function isValidUtcHHMM(raw: string): boolean {
  if (!/^\d{4}$/.test(raw)) return false;
  const hh = parseInt(raw.slice(0, 2), 10);
  const mm = parseInt(raw.slice(2, 4), 10);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

/** Suggest a RWYCC from contaminant (+ depth), per the GRF assessment table
 *  already encoded in RCR_CODES descriptions. Depth >3mm on standing
 *  water/slush/wet-or-dry snow drops the code to 2. */
export function suggestRwycc(contam: string, depth: string): string {
  switch (contam) {
    case 'DRY':
      return '6';
    case 'WET':
      return '5';
    case 'FROST':
    case 'COMPACTED SNOW':
      return '4';
    case 'ICE':
      return '1';
    case 'STANDING WATER':
    case 'SLUSH':
    case 'WET SNOW':
    case 'DRY SNOW': {
      const mm = parseInt(depth.trim(), 10);
      return !Number.isNaN(mm) && mm > 3 ? '2' : '3';
    }
    default:
      return '5';
  }
}

export function validateAtisForm(form: AtisFormState): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (form.obsTime && !isValidUtcHHMM(form.obsTime.padStart(4, '0'))) {
    issues.push({
      id: 'obs-time',
      severity: 'error',
      message: `Observation time ${form.obsTime}Z is not a valid UTC time (0000–2359).`,
    });
  }

  if (form.rcrTime && !isValidUtcHHMM(form.rcrTime.padStart(4, '0'))) {
    issues.push({
      id: 'rcr-time',
      severity: 'error',
      message: `RCR time ${form.rcrTime}Z is not a valid UTC time (0000–2359).`,
    });
  }

  const tempVal = parseInt(form.tempC, 10);
  const dewVal = parseInt(form.dewPt, 10);
  if (
    form.tempC.trim() !== '' &&
    form.dewPt.trim() !== '' &&
    !Number.isNaN(tempVal) &&
    !Number.isNaN(dewVal) &&
    dewVal > tempVal
  ) {
    issues.push({
      id: 'dew-gt-temp',
      severity: 'error',
      message: `Dew point (${dewVal}°C) cannot exceed air temperature (${tempVal}°C).`,
    });
  }

  const qnhVal = parseInt(form.qnhHpa, 10);
  if (form.qnhHpa.trim() !== '' && (!Number.isNaN(qnhVal) && (qnhVal < 870 || qnhVal > 1085))) {
    issues.push({
      id: 'qnh-range',
      severity: 'warning',
      message: `QNH ${qnhVal} hPa is outside typical atmospheric bounds (870–1085 hPa).`,
    });
  }

  const gustVal = parseInt(form.windGust ?? '', 10);
  if (
    (form.windGust ?? '').trim() !== '' &&
    !Number.isNaN(gustVal) &&
    gustVal <= form.windSpeed
  ) {
    issues.push({
      id: 'gust-lt-wind',
      severity: 'warning',
      message: `Wind gust (${gustVal} KT) should exceed sustained speed (${form.windSpeed} KT).`,
    });
  }

  // ICAO GRF consistency checks per runway third
  const zoneNames = ['1st third (TDZ)', '2nd third (MID)', '3rd third (STOP END)'];
  form.thirds.forEach((third, idx) => {
    const label = zoneNames[idx];
    if (third.code === '6' && third.contam !== 'DRY') {
      issues.push({
        id: `grf-6-${idx}`,
        severity: 'warning',
        message: `${label}: RWYCC 6 indicates DRY, but contaminant is ${third.contam}.`,
      });
    }
    if (third.code !== '6' && third.contam === 'DRY') {
      issues.push({
        id: `grf-dry-${idx}`,
        severity: 'warning',
        message: `${label}: DRY surface normally carries RWYCC 6 (currently ${third.code}).`,
      });
    }
    if (third.contam === 'DRY' && third.cov !== 'NR') {
      issues.push({
        id: `grf-dry-cov-${idx}`,
        severity: 'warning',
        message: `${label}: ICAO GRF uses NR coverage for a DRY runway third.`,
      });
    }
    if (
      DEPTH_CONTAMINANTS.has(third.contam) &&
      third.depth.trim() !== '' &&
      Number(third.depth) > 3 &&
      (third.code === '5' || third.code === '4')
    ) {
      issues.push({
        id: `grf-depth-${idx}`,
        severity: 'warning',
        message: `${label}: ${third.contam} >3mm typically lowers RWYCC to 2 or 3 (currently ${third.code}).`,
      });
    }
  });

  return issues;
}

/** Parse the free-text extra-RVR field ("R27L/1200, R09R/0800") into entries. */
export function parseExtraRvr(raw: string | undefined): Array<{ runway: string; meters: string }> {
  if (!raw?.trim()) return [];
  const entries: Array<{ runway: string; meters: string }> = [];
  for (const part of raw.toUpperCase().split(',')) {
    const m = part.trim().match(/^R(\d{2}[LRC]?)\/(\d{3,4})$/);
    if (m) entries.push({ runway: m[1], meters: m[2] });
  }
  return entries;
}

export function formatDatisText(form: AtisFormState, airport: Airport | undefined): string {
  if (!airport) return '';

  const obsTime = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);
  const rcrTime = (form.rcrTime || '0000').padStart(4, '0').slice(0, 4);
  const wSpdVal = Math.max(0, Math.min(80, Math.round(form.windSpeed || 0)));
  const wDirVal = normalizeWindDir(form.windDir, wSpdVal);
  const wDirStr = form.windVariable ? 'VRB' : String(wDirVal).padStart(3, '0');
  const wSpdStr = String(wSpdVal).padStart(2, '0');
  const gustNum = parseInt((form.windGust ?? '').trim(), 10);
  const gustPart =
    wSpdVal > 0 && !Number.isNaN(gustNum) && gustNum > wSpdVal
      ? `G${String(Math.min(120, gustNum)).padStart(2, '0')}`
      : '';

  const visKm = Math.max(0, Math.min(25, Number(form.visKm) || 0));
  const visMeters = Math.round(visKm * 1000);
  const visToken = visKm >= 10 ? '9999' : `${visMeters}M`;
  const rvrRaw = (form.rvrMeters ?? '').replace(/[^0-9]/g, '');

  const trl = form.transLevel.trim().toUpperCase();
  const wxClouds = form.wxClouds.trim().toUpperCase();
  const tempC = form.tempC.trim();
  const dewPt = form.dewPt.trim();
  const qnhPadded = formatQnhPadded(form.qnhHpa);
  const qfePadded = formatQnhPadded(form.qfeHpa ?? '');
  const trend = form.trend ?? 'NOSIG';
  const approach = form.approachType && form.approachType !== 'NONE' ? form.approachType : '';
  const remarks = (form.remarks ?? '').trim().toUpperCase();

  const opActionDatis =
    form.opMode === 'DEP'
      ? `DEP RWY ${form.runway}`
      : approach
      ? `EXP ${approach} APCH RWY ${form.runway}`
      : `ARR RWY ${form.runway}`;

  const codesStr = form.thirds.map((t) => t.code).join('/');
  const covStr = form.thirds.map((t) => t.cov).join('/');
  const contamDatisArr = form.thirds.map((t) => {
    if (DEPTH_CONTAMINANTS.has(t.contam) && t.depth.trim()) {
      const mm = parseInt(t.depth.trim(), 10);
      if (!Number.isNaN(mm)) {
        return `${String(mm).padStart(2, '0')}MM ${t.contam}`;
      }
    }
    return t.contam;
  });

  let datis = `${airport.icao} ${form.opMode} ATIS INFO ${form.infoLetter} ${obsTime}Z. ${opActionDatis}. `;
  datis += `RWY ${form.runway} RCR ${codesStr} ${covStr} ${contamDatisArr.join(' / ')} OBS AT ${rcrTime}Z. `;
  if (trl) datis += `TRL ${trl}. `;

  if (wSpdVal === 0) {
    datis += `WIND 00000KT`;
  } else {
    datis += `WIND ${wDirStr}/${wSpdStr}${gustPart}KT`;
  }

  datis += ` VIS ${visToken}`;
  if (rvrRaw) {
    datis += ` R${form.runway}/${rvrRaw.padStart(4, '0')}`;
  }
  for (const extra of parseExtraRvr(form.extraRvr)) {
    datis += ` R${extra.runway}/${extra.meters.padStart(4, '0')}`;
  }
  if (wxClouds) datis += ` ${wxClouds}`;
  if (tempC !== '' || dewPt !== '') {
    const tTok = tempC !== '' ? formatTempToken(tempC) : '//';
    const dTok = dewPt !== '' ? formatTempToken(dewPt) : '//';
    datis += ` T${tTok}/DP${dTok}`;
  }
  if (qnhPadded) datis += ` Q${qnhPadded}`;
  if (qfePadded) datis += ` QFE${qfePadded}`;
  if (trend !== 'NONE') datis += ` ${trend}`;
  if (remarks) datis += `. RMK ${remarks}`;
  datis += `. ACK INFO ${form.infoLetter}.`;

  return datis;
}

export function formatSpokenScript(form: AtisFormState, airport: Airport | undefined): string {
  if (!airport) return '';

  const phonetic = NATO_PHONETIC[form.infoLetter] ?? form.infoLetter;
  const obsTime = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);
  const rcrTime = (form.rcrTime || '0000').padStart(4, '0').slice(0, 4);
  const wSpdVal = Math.max(0, Math.min(80, Math.round(form.windSpeed || 0)));
  const wDirVal = normalizeWindDir(form.windDir, wSpdVal);
  const wDirStr = String(wDirVal).padStart(3, '0');
  const wSpdStr = String(wSpdVal).padStart(2, '0');
  const gustNum = parseInt((form.windGust ?? '').trim(), 10);

  const visKm = Math.max(0, Math.min(25, Number(form.visKm) || 0));
  const visMeters = Math.round(visKm * 1000);
  const rvrRaw = (form.rvrMeters ?? '').replace(/[^0-9]/g, '');
  const trl = form.transLevel.trim().toUpperCase();
  const wxClouds = form.wxClouds.trim().toUpperCase();
  const tempC = form.tempC.trim();
  const dewPt = form.dewPt.trim();
  const qnhPadded = formatQnhPadded(form.qnhHpa);
  const qfePadded = formatQnhPadded(form.qfeHpa ?? '');
  const trend = form.trend ?? 'NOSIG';
  const approach = form.approachType && form.approachType !== 'NONE' ? form.approachType : '';
  const remarks = (form.remarks ?? '').trim();

  const opSpokenTitle = form.opMode === 'DEP' ? 'Departure' : 'Arrival';
  const rwySpoken = runwayToSpoken(form.runway);
  const approachSpoken =
    approach === 'ILS'
      ? 'ILS'
      : approach === 'RNP'
      ? 'RNP'
      : approach === 'VOR'
      ? 'VOR'
      : approach === 'GLS'
      ? 'GLS'
      : approach === 'VISUAL'
      ? 'visual'
      : '';

  const opSpokenRwy =
    form.opMode === 'DEP'
      ? `Departures runway ${rwySpoken}`
      : approachSpoken
      ? `Expect ${approachSpoken} approach, runway ${rwySpoken}`
      : `Arrivals runway ${rwySpoken}`;

  const codesSpoken = form.thirds
    .map((t) => ICAO_DIGITS[t.code] ?? t.code)
    .join(', ');

  const contamSpoken = form.thirds
    .map((t) => {
      const base = t.contam.toLowerCase();
      if (DEPTH_CONTAMINANTS.has(t.contam) && t.depth.trim()) {
        const mm = parseInt(t.depth.trim(), 10);
        if (!Number.isNaN(mm)) {
          return `${base} ${numberToWords(mm)} ${mm === 1 ? 'millimeter' : 'millimeters'}`;
        }
      }
      return base;
    })
    .join(', ');

  const covSpoken = form.thirds
    .map((t) => {
      if (t.cov === 'NR') return 'not reported';
      return `${numberToWords(parseInt(t.cov, 10))} percent`;
    })
    .join(', ');

  let spoken = `${airport.spokenName} ${opSpokenTitle} Information ${phonetic}, time ${digitsToIcao(obsTime)}. `;
  spoken += `${opSpokenRwy}. `;
  spoken += `Runway ${rwySpoken} condition report at ${digitsToIcao(rcrTime)}, codes ${codesSpoken}; ${contamSpoken}; coverage ${covSpoken}. `;

  if (trl) {
    if (trl.startsWith('FL')) {
      spoken += `Transition level flight level ${digitsToIcao(trl.slice(2))}. `;
    } else {
      spoken += `Transition level ${digitsToIcao(trl)}. `;
    }
  }

  if (wSpdVal === 0) {
    spoken += 'Wind calm, ';
  } else if (form.windVariable) {
    spoken += `Wind variable at ${digitsToIcao(wSpdStr)} knots`;
    if (!Number.isNaN(gustNum) && gustNum > wSpdVal) {
      spoken += `, gusting ${digitsToIcao(String(gustNum).padStart(2, '0'))} knots`;
    }
    spoken += ', ';
  } else {
    spoken += `Wind ${digitsToIcao(wDirStr)} at ${digitsToIcao(wSpdStr)} knots`;
    if (!Number.isNaN(gustNum) && gustNum > wSpdVal) {
      spoken += `, gusting ${digitsToIcao(String(gustNum).padStart(2, '0'))} knots`;
    }
    spoken += ', ';
  }

  spoken +=
    visKm >= 10
      ? 'visibility one zero kilometers or more'
      : `visibility ${numberToWords(visMeters)} meters`;

  if (rvrRaw) {
    spoken += `, runway visual range ${numberToWords(parseInt(rvrRaw, 10))} meters`;
  }
  for (const extra of parseExtraRvr(form.extraRvr)) {
    spoken += `, runway ${runwayToSpoken(extra.runway)} runway visual range ${numberToWords(parseInt(extra.meters, 10))} meters`;
  }

  const wxSpoken = parseWxCloudsToSpoken(wxClouds);
  if (wxSpoken) spoken += `, ${wxSpoken}`;

  if (tempC !== '') {
    const tVal = parseInt(tempC, 10);
    if (!Number.isNaN(tVal)) {
      const tStr =
        tVal < 0
          ? `minus ${digitsToIcao(String(Math.abs(tVal)).padStart(2, '0'))}`
          : digitsToIcao(String(tVal).padStart(2, '0'));
      spoken += `, temperature ${tStr}`;
    }
  }

  if (dewPt !== '') {
    const dVal = parseInt(dewPt, 10);
    if (!Number.isNaN(dVal)) {
      const dStr =
        dVal < 0
          ? `minus ${digitsToIcao(String(Math.abs(dVal)).padStart(2, '0'))}`
          : digitsToIcao(String(dVal).padStart(2, '0'));
      spoken += `, dew point ${dStr}`;
    }
  }

  if (qnhPadded) {
    spoken += `, QNH ${digitsToIcao(qnhPadded)}`;
  }

  if (qfePadded) {
    spoken += `, QFE ${digitsToIcao(qfePadded)}`;
  }

  if (trend === 'NOSIG') {
    spoken += '. No significant change';
  } else if (trend === 'TEMPO') {
    spoken += '. Trend temporary fluctuations expected';
  } else if (trend === 'BECMG') {
    spoken += '. Trend becoming';
  }

  if (remarks) {
    spoken += `. Remarks: ${remarks}`;
  }

  spoken += `. Acknowledge Information ${phonetic}.`;
  return spoken;
}

export function calculateWindComponents(
  runwayHeadingDeg: number,
  windDirDeg: number,
  windSpeedKt: number
): { headwind: number; crosswind: number; crosswindSide: 'L' | 'R' | '' } {
  if (windSpeedKt === 0) {
    return { headwind: 0, crosswind: 0, crosswindSide: '' };
  }
  const rad = ((windDirDeg - runwayHeadingDeg) * Math.PI) / 180;
  const hw = Math.round(windSpeedKt * Math.cos(rad));
  const rawXw = windSpeedKt * Math.sin(rad);
  const xw = Math.round(Math.abs(rawXw));
  const crosswindSide = xw === 0 ? '' : rawXw > 0 ? 'R' : 'L';
  return { headwind: hw, crosswind: xw, crosswindSide };
}
