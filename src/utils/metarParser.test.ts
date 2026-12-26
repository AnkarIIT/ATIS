import { describe, expect, it } from 'vitest';
import { parseLiveMetar, parseRawMetarText } from './metarParser';

const parse = (rawOb: string) =>
  parseLiveMetar({ icaoId: 'VIDP', rawOb });

describe('parseLiveMetar', () => {
  it('parses wind, visibility, fog, VV, temp/dew and QNH', () => {
    const r = parse('METAR VIDP 261330Z 27007KT 0800 FG VV002 10/09 Q1017 NOSIG');
    expect(r.patch.windDir).toBe(270);
    expect(r.patch.windSpeed).toBe(7);
    expect(r.patch.visKm).toBeCloseTo(0.8);
    expect(r.patch.tempC).toBe('10');
    expect(r.patch.dewPt).toBe('9'); // parser strips zero-pad; formatter re-pads
    expect(r.patch.qnhHpa).toBe('1017');
    expect(r.patch.wxClouds).toContain('FG');
    expect(r.patch.wxClouds).toContain('VV002');
    expect(r.patch.trend).toBe('NOSIG');
    expect(r.obsTimeHHMM).toBe('1330');
  });

  it('parses gust, VRB and RVR', () => {
    const r = parse('METAR VOHS 261330Z VRB03G18KT 1200 BR SCT010 24/22 Q1008');
    expect(r.patch.windVariable).toBe(true);
    expect(r.patch.windGust).toBe('18');
    const r2 = parse('METAR VIDP 261330Z 27007KT 0800 R29R/0550 FG VV002 10/09 Q1017');
    expect(r2.patch.rvrMeters).toBe('0550');
  });

  it('converts MPS wind and A2992 altimeter to knots/hPa', () => {
    const r = parse('METAR EGLL 261330Z 27005MPS 9999 SCT020 12/08 A2992');
    expect(r.patch.windSpeed).toBe(10); // 5 m/s ≈ 10 kt
    expect(r.patch.visKm).toBe(10); // 9999 => 10 km+
    expect(Number(r.patch.qnhHpa)).toBeGreaterThan(1010);
    expect(Number(r.patch.qnhHpa)).toBeLessThan(1020);
  });

  it('parses negative temp/dew and TEMPO trend', () => {
    const r = parse('METAR EDDM 261330Z 18010KT 4000 -SN BKN008 M02/M05 Q1002 TEMPO 1000');
    expect(r.patch.tempC).toBe('-2');
    expect(r.patch.dewPt).toBe('-5');
    expect(r.patch.trend).toBe('TEMPO');
    expect(r.patch.wxClouds).toContain('SN');
  });

  it('handles CAVOK visibility', () => {
    const r = parse('METAR VABB 261330Z 28008KT CAVOK 30/19 Q1010 NOSIG');
    expect(r.patch.visKm).toBe(10);
    expect(r.patch.wxClouds).toBe('CAVOK');
  });

  it('calm wind zeroes direction', () => {
    const r = parse('METAR VIDP 261330Z 00000KT CAVOK 30/19 Q1010');
    expect(r.patch.windSpeed).toBe(0);
    expect(r.patch.windVariable).toBe(false);
  });
});

describe('parseRawMetarText', () => {
  it('extracts ICAO with METAR prefix', () => {
    const r = parseRawMetarText('SPECI VOBL 261340Z 09005KT 6000 SCT015 29/24 Q1009');
    expect(r?.icao).toBe('VOBL');
    expect(r?.patch.windDir).toBe(90);
  });

  it('falls back to given ICAO and rejects junk', () => {
    expect(parseRawMetarText('27007KT 0800 FG 10/09 Q1017', 'VIDP')?.icao).toBe('VIDP');
    expect(parseRawMetarText('short')).toBeNull();
  });
});
