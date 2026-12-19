import {
  DEPTH_CONTAMINANTS,
  ICAO_DIGITS,
  NATO_PHONETIC,
  WX_DICT,
} from '../data/aviationData';
import type { Airport, AtisFormState } from '../types/atis';

export function digitsToIcao(str: string | number): string {
  return String(str)
    .replace(/[^0-9]/g, '')
    .split('')
    .map((d) => ICAO_DIGITS[d] ?? d)
    .join(' ');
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
  if (!match) return 0;
  const num = parseInt(match[1], 10);
  if (Number.isNaN(num)) return 0;
  return ((num % 36) * 10) % 360;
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

  tokens.forEach((tok) => {
    if (WX_DICT[tok]) {
      parts.push(WX_DICT[tok]);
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

    parts.push(tok.toLowerCase());
  });

  return parts.join(', ');
}

function formatTempToken(raw: string): string {
  const num = parseInt(raw, 10);
  if (Number.isNaN(num)) return raw;
  if (num < 0) return `M${String(Math.abs(num)).padStart(2, '0')}`;
  return String(num).padStart(2, '0');
}

export function getCurrentUtcHHMM(): string {
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  return `${hh}${mm}`;
}

export function formatDatisText(form: AtisFormState, airport: Airport | undefined): string {
  if (!airport) return '';

  const obsTime = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);
  const rcrTime = (form.rcrTime || '0000').padStart(4, '0').slice(0, 4);
  const wDirVal = Math.max(0, Math.min(360, Math.round(form.windDir || 0)));
  const wDirStr = String(wDirVal).padStart(3, '0');
  const wSpdVal = Math.max(0, Math.min(40, Math.round(form.windSpeed || 0)));
  const wSpdStr = String(wSpdVal).padStart(2, '0');
  const visKm = Math.max(0, Math.min(25, Number(form.visKm) || 0));
  const visMeters = Math.round(visKm * 1000);
  const trl = form.transLevel.trim().toUpperCase();
  const wxClouds = form.wxClouds.trim().toUpperCase();
  const tempC = form.tempC.trim();
  const dewPt = form.dewPt.trim();
  const qnh = form.qnhHpa.trim();

  const opActionDatis =
    form.opMode === 'DEP' ? `DEP RWY ${form.runway}` : `ARR RWY ${form.runway}`;
  const codesStr = form.thirds.map((t) => t.code).join('/');
  const covStr = form.thirds.map((t) => t.cov).join('/');
  const contamDatisArr = form.thirds.map((t) => {
    if (DEPTH_CONTAMINANTS.has(t.contam) && t.depth.trim()) {
      const mm = parseInt(t.depth.trim(), 10);
      if (!Number.isNaN(mm)) {
        return `${String(mm).padStart(2, '0')}MM`;
      }
    }
    return t.contam;
  });

  let datis = `${airport.icao} ${form.opMode} ATIS INFO ${form.infoLetter} ${obsTime}Z. ${opActionDatis}. `;
  datis += `RWY ${form.runway} RCR ${codesStr} ${covStr} ${contamDatisArr.join(' ')} OBS AT ${rcrTime}Z. `;
  if (trl) datis += `TRL ${trl}. `;
  datis += `WIND ${wDirStr}/${wSpdStr}KT VIS ${visMeters}M`;
  if (wxClouds) datis += ` ${wxClouds}`;
  if (tempC !== '' && dewPt !== '') {
    datis += ` T${formatTempToken(tempC)}/DP${formatTempToken(dewPt)}`;
  }
  if (qnh) datis += ` Q${qnh}`;
  datis += ` NOSIG. ACK INFO ${form.infoLetter}.`;

  return datis;
}

export function formatSpokenScript(form: AtisFormState, airport: Airport | undefined): string {
  if (!airport) return '';

  const phonetic = NATO_PHONETIC[form.infoLetter] ?? form.infoLetter;
  const obsTime = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);
  const rcrTime = (form.rcrTime || '0000').padStart(4, '0').slice(0, 4);
  const wDirVal = Math.max(0, Math.min(360, Math.round(form.windDir || 0)));
  const wDirStr = String(wDirVal).padStart(3, '0');
  const wSpdVal = Math.max(0, Math.min(40, Math.round(form.windSpeed || 0)));
  const wSpdStr = String(wSpdVal).padStart(2, '0');
  const visKm = Math.max(0, Math.min(25, Number(form.visKm) || 0));
  const visMeters = Math.round(visKm * 1000);
  const trl = form.transLevel.trim().toUpperCase();
  const wxClouds = form.wxClouds.trim().toUpperCase();
  const tempC = form.tempC.trim();
  const dewPt = form.dewPt.trim();
  const qnh = form.qnhHpa.trim();

  const opSpokenTitle = form.opMode === 'DEP' ? 'Departure' : 'Arrival';
  const rwySpoken = runwayToSpoken(form.runway);
  const opSpokenRwy =
    form.opMode === 'DEP'
      ? `Departures runway ${rwySpoken}`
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
      return numberToWords(parseInt(t.cov, 10));
    })
    .join(', ');

  let spoken = `${airport.spokenName} ${opSpokenTitle} Information ${phonetic}, time ${digitsToIcao(obsTime)}. `;
  spoken += `${opSpokenRwy}. `;
  spoken += `Runway ${rwySpoken} condition report at ${digitsToIcao(rcrTime)}, codes ${codesSpoken}; ${contamSpoken}; coverage ${covSpoken} percent. `;

  if (trl) {
    if (trl.startsWith('FL')) {
      spoken += `Transition level flight level ${digitsToIcao(trl.slice(2))}. `;
    } else {
      spoken += `Transition level ${digitsToIcao(trl)}. `;
    }
  }

  if (wSpdVal === 0) {
    spoken += 'Wind calm, ';
  } else {
    spoken += `Wind ${digitsToIcao(wDirStr)} at ${digitsToIcao(wSpdStr)} knots, `;
  }

  spoken += `visibility ${numberToWords(visMeters)} meters`;

  const wxSpoken = parseWxCloudsToSpoken(wxClouds);
  if (wxSpoken) spoken += `, ${wxSpoken}`;

  if (tempC !== '') {
    const tVal = parseInt(tempC, 10);
    if (!Number.isNaN(tVal)) {
      const tStr =
        tVal < 0
          ? `minus ${digitsToIcao(Math.abs(tVal))}`
          : digitsToIcao(String(tVal).padStart(2, '0'));
      spoken += `, temperature ${tStr}`;
    }
  }

  if (dewPt !== '') {
    const dVal = parseInt(dewPt, 10);
    if (!Number.isNaN(dVal)) {
      const dStr =
        dVal < 0
          ? `minus ${digitsToIcao(Math.abs(dVal))}`
          : digitsToIcao(String(dVal).padStart(2, '0'));
      spoken += `, dew point ${dStr}`;
    }
  }

  if (qnh) {
    spoken += `, QNH ${digitsToIcao(qnh)}`;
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
