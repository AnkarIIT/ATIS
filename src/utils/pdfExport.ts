import { jsPDF } from 'jspdf';
import { DEPTH_CONTAMINANTS, NATO_PHONETIC, RCR_CODES } from '../data/aviationData';
import type { Airport, AtisFormState } from '../types/atis';
import {
  calculateWindComponents,
  runwayToHeadingDegrees,
} from './atisFormatter';

export interface AtisPdfSummaryInput {
  form: AtisFormState;
  airport: Airport | undefined;
  activeRunway: string;
  datisText: string;
  spokenText: string;
  isDatisEdited: boolean;
  isSpokenEdited: boolean;
  rate: number;
  liveMetarRaw?: string | null;
  liveMetarIcao?: string | null;
}

const RCR_CODE_MAP = new Map(RCR_CODES.map((c) => [c.val, c]));
const ZONE_NAMES = ['1st Third (TDZ)', '2nd Third (MID)', '3rd Third (STOP END)'];

function getRwyccRgb(code: string): [number, number, number] {
  switch (code) {
    case '6':
    case '5':
      return [16, 128, 84]; // Emerald
    case '4':
      return [14, 116, 144]; // Cyan/sky
    case '3':
      return [180, 108, 12]; // Amber
    case '2':
      return [194, 65, 12]; // Orange
    case '1':
    case '0':
    default:
      return [185, 28, 28]; // Rose/red
  }
}

function sanitizeFilenamePart(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase() || 'STATION';
}

function formatUtcTimestamp(): string {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const min = String(now.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}Z`;
}

export function exportAtisSummaryPdf(input: AtisPdfSummaryInput): { filename: string; blob: Blob } {
  const {
    form,
    airport,
    activeRunway,
    datisText,
    spokenText,
    isDatisEdited,
    isSpokenEdited,
    rate,
    liveMetarRaw,
    liveMetarIcao,
  } = input;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 16;

  const ensureSpace = (neededMm: number, cursorY: number): number => {
    if (cursorY + neededMm <= bottomLimit) return cursorY;
    doc.addPage();
    return 16;
  };

  const icao = airport?.icao ?? form.icao;
  const stationTitle = airport?.displayName ?? icao;
  const freq = airport?.freq ?? '—';
  const obsTime = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);
  const rcrTime = (form.rcrTime || '0000').padStart(4, '0').slice(0, 4);
  const phonetic = NATO_PHONETIC[form.infoLetter] ?? form.infoLetter;
  const generatedUtc = formatUtcTimestamp();

  const rwyHeading = runwayToHeadingDegrees(activeRunway);

  // Header band
  doc.setFillColor(15, 23, 34);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(125, 211, 252);
  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.text('ATIS · GRF BRIEFING SUMMARY', margin, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`${icao} ${form.opMode} ATIS`, margin, 20);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(stationTitle, margin, 26.5);

  doc.setTextColor(148, 163, 184);
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.text(`FREQ ${freq}  ·  GENERATED ${generatedUtc}`, margin, 31.2);

  // Right Info badge
  doc.setFillColor(14, 165, 233);
  doc.roundedRect(pageWidth - margin - 34, 7.5, 34, 19, 2, 2, 'F');
  doc.setTextColor(11, 17, 23);
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.text('INFO', pageWidth - margin - 17, 12.8, { align: 'center' });
  doc.setFontSize(15);
  doc.text(form.infoLetter, pageWidth - margin - 17, 19.6, { align: 'center' });
  doc.setFontSize(6.5);
  doc.text(phonetic.toUpperCase(), pageWidth - margin - 17, 24, { align: 'center' });

  let y = 42;

  // 1. Metadata strip
  const metaItems: Array<{ label: string; value: string }> = [
    { label: 'OPERATION', value: form.opMode === 'DEP' ? 'DEPARTURE (DEP)' : 'ARRIVAL (ARR)' },
    { label: 'ACTIVE RWY', value: `RWY ${activeRunway} (${String(rwyHeading).padStart(3, '0')}°)` },
    { label: 'OBS TIME', value: `${obsTime}Z` },
    { label: 'RCR TIME', value: `${rcrTime}Z` },
    { label: 'TRL', value: form.transLevel.trim().toUpperCase() || '—' },
  ];

  const colW = contentWidth / metaItems.length;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentWidth, 14.5, 1.5, 1.5, 'FD');

  metaItems.forEach((item, idx) => {
    const x = margin + idx * colW;
    if (idx > 0) {
      doc.setDrawColor(203, 213, 225);
      doc.line(x, y + 2.5, x, y + 12);
    }
    doc.setTextColor(100, 116, 139);
    doc.setFont('courier', 'bold');
    doc.setFontSize(6.5);
    doc.text(item.label, x + 3, y + 5.2);

    doc.setTextColor(15, 23, 42);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.text(item.value, x + 3, y + 10.7);
  });

  y += 20;

  // Optional raw METAR banner
  if (liveMetarRaw && liveMetarRaw.trim()) {
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    const metarLines = doc.splitTextToSize(liveMetarRaw.trim(), contentWidth - 6) as string[];
    const boxH = 8 + metarLines.length * 3.8;
    y = ensureSpace(boxH + 4, y);
    doc.setFillColor(240, 249, 255);
    doc.setDrawColor(125, 211, 252);
    doc.roundedRect(margin, y, contentWidth, boxH, 1.5, 1.5, 'FD');

    doc.setTextColor(3, 105, 161);
    doc.setFont('courier', 'bold');
    doc.setFontSize(6.5);
    doc.text(
      `SOURCE METAR${liveMetarIcao ? ` (${liveMetarIcao})` : ''}`,
      margin + 3,
      y + 4.4
    );

    doc.setTextColor(15, 23, 42);
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.text(metarLines, margin + 3, y + 8.5);
    y += boxH + 5;
  }

  // Section helper
  const drawSectionHeading = (title: string, rightNote?: string) => {
    doc.setTextColor(15, 23, 42);
    doc.setFont('courier', 'bold');
    doc.setFontSize(9);
    doc.text(title, margin, y);
    if (rightNote) {
      doc.setTextColor(100, 116, 139);
      doc.setFont('courier', 'normal');
      doc.setFontSize(7.5);
      doc.text(rightNote, pageWidth - margin, y, { align: 'right' });
    }
    y += 2;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.45);
    doc.line(margin, y, pageWidth - margin, y);
    y += 4;
  };

  // 2. Runway Condition Report Table (GRF / RCR)
  y = ensureSpace(46, y);
  const rcrCodesLine = form.thirds.map((t) => t.code).join('/');
  drawSectionHeading(
    `01. RUNWAY CONDITION REPORT (GRF / RCR) — RWY ${activeRunway}`,
    `CODES ${rcrCodesLine} · OBS ${rcrTime}Z`
  );

  // Table header
  const cols = [
    { label: 'RUNWAY THIRD', x: margin, w: 40 },
    { label: 'RWYCC', x: margin + 40, w: 20 },
    { label: 'BRAKING ACTION', x: margin + 60, w: 36 },
    { label: 'COV', x: margin + 96, w: 18 },
    { label: 'CONTAMINANT', x: margin + 114, w: 44 },
    { label: 'DEPTH', x: margin + 158, w: contentWidth - 158 },
  ];

  doc.setFillColor(226, 232, 240);
  doc.rect(margin, y, contentWidth, 7.5, 'F');
  doc.setTextColor(30, 41, 59);
  doc.setFont('courier', 'bold');
  doc.setFontSize(7);
  cols.forEach((col) => {
    doc.text(col.label, col.x + 2.5, y + 5);
  });
  y += 7.5;

  form.thirds.forEach((third, idx) => {
    const info = RCR_CODE_MAP.get(third.code);
    const hasDepth = DEPTH_CONTAMINANTS.has(third.contam) && third.depth.trim() !== '';
    const depthStr = hasDepth ? `${third.depth.trim().padStart(2, '0')} mm` : 'NR';
    const rowH = 10;

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, rowH, 'F');
    }
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(margin, y + rowH, pageWidth - margin, y + rowH);

    // Zone
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(ZONE_NAMES[idx] ?? `Third ${idx + 1}`, cols[0].x + 2.5, y + 6.2);

    // RWYCC badge
    const [r, g, b] = getRwyccRgb(third.code);
    doc.setFillColor(r, g, b);
    doc.roundedRect(cols[1].x + 2.5, y + 2, 10, 6, 1, 1, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.text(third.code, cols[1].x + 7.5, y + 6.1, { align: 'center' });

    // Braking action
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(info?.brakingAction ?? '—', cols[2].x + 2.5, y + 6.2);

    // Coverage
    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    doc.text(third.cov, cols[3].x + 2.5, y + 6.2);

    // Contaminant
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.8);
    doc.text(third.contam, cols[4].x + 2.5, y + 6.2);

    // Depth
    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    doc.text(depthStr, cols[5].x + 2.5, y + 6.2);

    y += rowH;
  });

  y += 7;

  // 3. Surface Wind & Meteorological Summary
  y = ensureSpace(38, y);
  drawSectionHeading('02. SURFACE WIND & METEOROLOGICAL SUMMARY');

  const windDirVal = Math.max(0, Math.min(360, Math.round(form.windDir || 0)));
  const windSpdVal = Math.max(0, Math.min(80, Math.round(form.windSpeed || 0)));
  const normWindDir = windSpdVal > 0 && windDirVal === 0 ? 360 : windDirVal;
  const gustNum = parseInt((form.windGust ?? '').trim(), 10);
  const gustText =
    windSpdVal > 0 && !Number.isNaN(gustNum) && gustNum > windSpdVal
      ? ` G${String(gustNum).padStart(2, '0')}`
      : '';
  const { headwind, crosswind, crosswindSide } = form.windVariable
    ? { headwind: 0, crosswind: 0, crosswindSide: '' as const }
    : calculateWindComponents(rwyHeading, normWindDir, windSpdVal);
  const visKm = Math.max(0, Math.min(25, Number(form.visKm) || 0));
  const visMeters = Math.round(visKm * 1000);
  const rvrStr = (form.rvrMeters ?? '').trim();
  const qnhPadded = form.qnhHpa.trim()
    ? form.qnhHpa.replace(/[^0-9]/g, '').padStart(4, '0')
    : '';
  const qfePadded = (form.qfeHpa ?? '').trim()
    ? (form.qfeHpa ?? '').replace(/[^0-9]/g, '').padStart(4, '0')
    : '';

  const windDirStr = String(normWindDir).padStart(3, '0');
  const windSpdStr = String(windSpdVal).padStart(2, '0');
  const windSummary =
    windSpdVal === 0
      ? 'CALM (00000KT)'
      : form.windVariable
      ? `VRB / ${windSpdStr}${gustText} KT`
      : `${windDirStr}° / ${windSpdStr}${gustText} KT`;
  const hwSummary =
    windSpdVal === 0
      ? 'Calm'
      : form.windVariable
      ? 'Variable'
      : headwind > 0
      ? `${headwind} kt headwind`
      : headwind < 0
      ? `${Math.abs(headwind)} kt tailwind`
      : 'No headwind';
  const xwSummary =
    windSpdVal === 0 || form.windVariable || crosswind === 0
      ? form.windVariable
        ? 'Check wind cone'
        : 'No crosswind'
      : `${crosswind} kt from ${crosswindSide === 'R' ? 'right' : 'left'}`;

  const metGrid: Array<{ label: string; value: string; sub?: string }> = [
    { label: 'SURFACE WIND (MAG)', value: windSummary, sub: `${hwSummary} · ${xwSummary}` },
    {
      label: 'PREVAILING VISIBILITY',
      value: visKm >= 10 ? '9999 (10 KM+)' : `${visMeters} M`,
      sub: rvrStr
        ? `RVR ${rvrStr} M${form.extraRvr?.trim() ? ` · ${form.extraRvr.trim().toUpperCase()}` : ''}`
        : `${visKm.toFixed(1)} km`,
    },
    {
      label: 'PRESENT WX / CLOUD',
      value: form.wxClouds.trim().toUpperCase() || 'NIL',
      sub: form.trend && form.trend !== 'NONE' ? `Trend: ${form.trend}` : undefined,
    },
    {
      label: 'TEMP / DEW POINT',
      value: `${form.tempC.trim() || '—'}°C / ${form.dewPt.trim() || '—'}°C`,
      sub: form.remarks?.trim() ? `RMK: ${form.remarks.trim().slice(0, 22)}` : undefined,
    },
    {
      label: 'QNH ALTIMETER',
      value: qnhPadded ? `${qnhPadded} hPa` : '—',
      sub: qfePadded ? `QFE ${qfePadded} hPa` : undefined,
    },
    {
      label: 'TRL / APPROACH',
      value: `${form.transLevel.trim().toUpperCase() || '—'}`,
      sub:
        form.opMode === 'ARR' && form.approachType && form.approachType !== 'NONE'
          ? `${form.approachType} APCH`
          : undefined,
    },
  ];

  const halfW = (contentWidth - 4) / 2;
  const cellH = 12.5;
  metGrid.forEach((cell, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = margin + col * (halfW + 4);
    const cy = y + row * (cellH + 2.5);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, cy, halfW, cellH, 1.2, 1.2, 'FD');

    doc.setTextColor(100, 116, 139);
    doc.setFont('courier', 'bold');
    doc.setFontSize(6.5);
    doc.text(cell.label, cx + 3, cy + 4.3);

    doc.setTextColor(15, 23, 42);
    doc.setFont('courier', 'bold');
    doc.setFontSize(9);
    const clippedValue = doc.splitTextToSize(cell.value, halfW - 6) as string[];
    doc.text(clippedValue[0] ?? '—', cx + 3, cy + 9);

    if (cell.sub) {
      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.text(cell.sub, cx + halfW - 3, cy + 4.3, { align: 'right' });
    }
  });

  y += Math.ceil(metGrid.length / 2) * (cellH + 2.5) + 5;

  // 4. D-ATIS Uplink Message
  doc.setFont('courier', 'bold');
  doc.setFontSize(9);
  const datisLines = doc.splitTextToSize(datisText.trim() || '—', contentWidth - 8) as string[];
  const datisBoxH = Math.max(16, datisLines.length * 4.6 + 8);
  y = ensureSpace(datisBoxH + 14, y);
  drawSectionHeading(
    '03. D-ATIS UPLINK MESSAGE',
    `${datisText.length} chars${isDatisEdited ? ' · MANUAL OVERRIDE' : ''}`
  );

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentWidth, datisBoxH, 1.5, 1.5, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('courier', 'bold');
  doc.setFontSize(8.8);
  doc.text(datisLines, margin + 4, y + 6);
  y += datisBoxH + 7;

  // 5. ICAO Spoken RTF Voice Script
  const wordCount = spokenText.trim() ? spokenText.trim().split(/\s+/).length : 0;
  const estSeconds = wordCount > 0 ? Math.max(1, Math.round(wordCount / (2.5 * rate))) : 0;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const spokenLines = doc.splitTextToSize(spokenText.trim() || '—', contentWidth - 8) as string[];
  const spokenBoxH = Math.max(18, spokenLines.length * 4.8 + 8);
  y = ensureSpace(spokenBoxH + 14, y);
  drawSectionHeading(
    '04. ICAO SPOKEN RTF VOICE SCRIPT',
    `${wordCount} words · ~${estSeconds}s TX${isSpokenEdited ? ' · MANUAL OVERRIDE' : ''}`
  );

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentWidth, spokenBoxH, 1.5, 1.5, 'FD');

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(spokenLines, margin + 4, y + 6.5);

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(
      'ATIS — Formatted summary for training, briefing & simulation. Verify official ATS publications.',
      margin,
      pageHeight - 7.5
    );
    doc.setFont('courier', 'normal');
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const filename = `${sanitizeFilenamePart(icao)}_${sanitizeFilenamePart(form.opMode)}_ATIS_INFO_${sanitizeFilenamePart(form.infoLetter)}_${sanitizeFilenamePart(obsTime)}Z.pdf`;
  const blob = doc.output('blob');
  doc.save(filename);
  return { filename, blob };
}
