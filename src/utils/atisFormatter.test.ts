import { describe, expect, it } from 'vitest';
import { DEFAULT_AIRPORTS, PRESET_VOHS, PRESET_VIDP } from '../data/aviationData';
import type { AtisFormState } from '../types/atis';
import {
  cycleNextLetter,
  formatDatisText,
  formatSpokenScript,
  numberToWords,
  parseWxCloudsToSpoken,
  runwayToSpoken,
  suggestRwycc,
  validateAtisForm,
} from './atisFormatter';

const vohs = DEFAULT_AIRPORTS.VOHS;

describe('formatDatisText', () => {
  it('formats the VOHS preset with RCR, wind and trend', () => {
    const t = formatDatisText(PRESET_VOHS, vohs);
    expect(t).toContain('VOHS DEP ATIS INFO G 0830Z');
    expect(t).toContain('RWY 09R RCR 5/5/3');
    expect(t).toContain('04MM STANDING WATER');
    expect(t).toContain('WIND 110/10KT');
    expect(t).toContain('VIS 2500M');
    expect(t).toContain('TEMPO');
    expect(t).toContain('ACK INFO G');
  });

  it('calm wind, VRB and gust handling', () => {
    const calm: AtisFormState = { ...PRESET_VIDP, windSpeed: 0, windDir: 270, windGust: '' };
    expect(formatDatisText(calm, DEFAULT_AIRPORTS.VIDP)).toContain('WIND 00000KT');

    const vrb: AtisFormState = { ...PRESET_VIDP, windVariable: true, windSpeed: 3, windGust: '12' };
    expect(formatDatisText(vrb, DEFAULT_AIRPORTS.VIDP)).toContain('WIND VRB/03G12KT');

    const gustTooLow: AtisFormState = { ...PRESET_VIDP, windSpeed: 10, windGust: '08' };
    expect(formatDatisText(gustTooLow, DEFAULT_AIRPORTS.VIDP)).not.toContain('G08');
  });

  it('appends extra runway RVRs to D-ATIS and spoken script', () => {
    const f: AtisFormState = { ...PRESET_VIDP, extraRvr: 'R11L/1200, R09/800' };
    const datis = formatDatisText(f, DEFAULT_AIRPORTS.VIDP);
    expect(datis).toContain('R29R/0550 R11L/1200 R09/0800');
    const spoken = formatSpokenScript(f, DEFAULT_AIRPORTS.VIDP);
    expect(spoken).toContain('runway one one left runway visual range one thousand two hundred meters');
    expect(spoken).toContain('runway zero niner runway visual range eight hundred meters');
  });

  it('includes RVR padded and QFE when present', () => {
    const t = formatDatisText(PRESET_VIDP, DEFAULT_AIRPORTS.VIDP);
    expect(t).toContain('R29R/0550');
    expect(t).toContain('Q1017');

    const qfe: AtisFormState = { ...PRESET_VIDP, qfeHpa: '950' };
    expect(formatDatisText(qfe, DEFAULT_AIRPORTS.VIDP)).toContain('QFE0950');
  });
});

describe('formatSpokenScript', () => {
  it('speaks digits ICAO-style and runway side', () => {
    const t = formatSpokenScript(PRESET_VIDP, DEFAULT_AIRPORTS.VIDP);
    expect(t).toContain('Delhi Arrival Information Delta');
    expect(t).toContain('runway two niner right');
    expect(t).toContain('QNH one zero one seven');
    expect(t).toContain('Acknowledge Information Delta');
  });

  it('calm wind wording', () => {
    const calm: AtisFormState = { ...PRESET_VIDP, windSpeed: 0 };
    expect(formatSpokenScript(calm, DEFAULT_AIRPORTS.VIDP)).toContain('Wind calm');
  });
});

describe('helpers', () => {
  it('cycleNextLetter wraps Z -> A and handles junk', () => {
    expect(cycleNextLetter('G')).toBe('H');
    expect(cycleNextLetter('Z')).toBe('A');
    expect(cycleNextLetter('?')).toBe('A');
  });

  it('runwayToSpoken', () => {
    expect(runwayToSpoken('09L')).toBe('zero niner left');
    expect(runwayToSpoken('27')).toBe('two seven');
    expect(runwayToSpoken('11C')).toBe('one one center');
  });

  it('numberToWords', () => {
    expect(numberToWords(0)).toBe('zero');
    expect(numberToWords(1012)).toBe('one thousand twelve');
    expect(numberToWords(550)).toBe('five hundred fifty');
  });

  it('parseWxCloudsToSpoken handles clouds, VV, CB suffix', () => {
    expect(parseWxCloudsToSpoken('FG VV002')).toContain('fog');
    expect(parseWxCloudsToSpoken('FG VV002')).toContain('vertical visibility two hundred feet');
    expect(parseWxCloudsToSpoken('SCT015 BKN025CB')).toContain('scattered at one thousand five hundred feet');
    expect(parseWxCloudsToSpoken('SCT015 BKN025CB')).toContain('cumulonimbus');
    expect(parseWxCloudsToSpoken('CAVOK')).toContain('ceiling and visibility okay');
    expect(parseWxCloudsToSpoken('-RA')).toContain('light rain');
  });
});

describe('suggestRwycc', () => {
  it('maps contaminants per GRF table', () => {
    expect(suggestRwycc('DRY', '')).toBe('6');
    expect(suggestRwycc('WET', '')).toBe('5');
    expect(suggestRwycc('FROST', '')).toBe('4');
    expect(suggestRwycc('COMPACTED SNOW', '')).toBe('4');
    expect(suggestRwycc('ICE', '')).toBe('1');
    expect(suggestRwycc('STANDING WATER', '03')).toBe('3');
    expect(suggestRwycc('STANDING WATER', '04')).toBe('2');
    expect(suggestRwycc('SLUSH', '')).toBe('3');
  });
});

describe('validateAtisForm', () => {
  it('clean preset has no errors', () => {
    const issues = validateAtisForm(PRESET_VOHS);
    expect(issues.filter((i) => i.severity === 'error')).toHaveLength(0);
  });

  it('flags dew point above temperature', () => {
    const f: AtisFormState = { ...PRESET_VOHS, tempC: '20', dewPt: '25' };
    expect(validateAtisForm(f).some((i) => i.id === 'dew-gt-temp')).toBe(true);
  });

  it('flags RWYCC 6 with non-DRY contaminant', () => {
    const f: AtisFormState = {
      ...PRESET_VOHS,
      thirds: [
        { code: '6', cov: '100%', contam: 'WET', depth: '' },
        PRESET_VOHS.thirds[1],
        PRESET_VOHS.thirds[2],
      ],
    };
    expect(validateAtisForm(f).some((i) => i.id.startsWith('grf-6'))).toBe(true);
  });

  it('flags gust not exceeding sustained wind', () => {
    const f: AtisFormState = { ...PRESET_VOHS, windSpeed: 15, windGust: '10' };
    expect(validateAtisForm(f).some((i) => i.id === 'gust-lt-wind')).toBe(true);
  });
});
