import QRCode from 'qrcode';
import {
  buildCombinedBarcode,
  isLargeLabelFormat,
  LabelQueueItem,
  ThermalLabelSettings,
} from '../types';
import { encodeCode128Auto } from '../components/BarcodeAndQr';

function buildStandalonePrintHtml(
  sheetInnerHtml: string,
  settings: ThermalLabelSettings,
  autoPrint: boolean
): string {
  const pageHeightMm =
    settings.printGapMode === 'VISUAL_GAP_FEED'
      ? settings.heightMm + settings.gapMm
      : settings.heightMm;

  const pageSizeRule =
    settings.printOrientationMode === 'LANDSCAPE_70X50_LOCKED'
      ? `size: ${settings.widthMm}mm ${pageHeightMm}mm;`
      : settings.printOrientationMode === 'LANDSCAPE_ROTATE_90'
      ? `size: ${pageHeightMm}mm ${settings.widthMm}mm;`
      : `size: landscape;`;

  return `<!doctype html>
<html lang="id" translate="no" class="notranslate">
<head>
  <meta charset="UTF-8" />
  <meta name="google" content="notranslate" />
  <title>Cetak Label Thermal PT Antang Gunung Meratus ${settings.widthMm}x${settings.heightMm}mm</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet" />
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <style>
    @page {
      ${pageSizeRule}
      margin: 0mm !important;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      -webkit-font-smoothing: none !important;
      font-smooth: never !important;
      text-rendering: geometricPrecision !important;
    }
    svg, svg * {
      shape-rendering: crispEdges !important;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: 'Plus Jakarta Sans', 'Montserrat', 'Arial', 'Helvetica Neue', sans-serif;
    }
    .font-mono, .font-label-code {
      font-family: 'Montserrat', 'Plus Jakarta Sans', 'Arial', 'Helvetica Neue', sans-serif;
      font-variant-numeric: tabular-nums lining-nums;
      font-feature-settings: "zero" 0, "tnum" 1, "lnum" 1;
    }
    .font-label-desc {
      font-family: 'Plus Jakarta Sans', 'Montserrat', 'Arial', 'Helvetica Neue', sans-serif;
      font-variant-numeric: tabular-nums lining-nums;
      font-feature-settings: "zero" 0, "tnum" 1, "lnum" 1;
    }
    .thermal-print-page {
      page-break-after: always !important;
      break-after: page !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      overflow: hidden;
      background: #ffffff !important;
      color: #000000 !important;
    }
    .thermal-print-page:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
    @media screen {
      body {
        background: #e2e8f0 !important;
        padding: 16px !important;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }
      .screen-toolbar {
        background: #0f172a;
        color: #ffffff;
        padding: 10px 16px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 13px;
      }
      .screen-toolbar button {
        background: #2563eb;
        color: #ffffff;
        border: none;
        padding: 6px 14px;
        border-radius: 6px;
        font-weight: 600;
        cursor: pointer;
      }
    }
    @media print {
      .screen-toolbar {
        display: none !important;
      }
    }
  </style>
</head>
<body>
  <div class="screen-toolbar">
    <span>Dokumen Siap Cetak PT Antang Gunung Meratus (${settings.widthMm}×${settings.heightMm}mm Landscape)</span>
    <button onclick="window.print()">Cetak Sekarang (Ctrl+P)</button>
  </div>
  ${sheetInnerHtml}
  ${
    autoPrint
      ? `<script>
          window.addEventListener('load', function() {
            setTimeout(function() {
              window.focus();
              window.print();
            }, 250);
          });
        </script>`
      : ''
  }
</body>
</html>`;
}

export const THERMAL_PRINT_STORAGE_KEY = 'AGM_THERMAL_PRINT_STATE_V1';

export interface StoredThermalPrintJob {
  queue: LabelQueueItem[];
  settings: ThermalLabelSettings;
  transactionCode: string;
  savedAt: number;
}

export function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function saveThermalPrintJob(
  queue: LabelQueueItem[],
  settings: ThermalLabelSettings,
  transactionCode: string
): void {
  try {
    const payload: StoredThermalPrintJob = {
      queue,
      settings,
      transactionCode,
      savedAt: Date.now(),
    };
    localStorage.setItem(THERMAL_PRINT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadThermalPrintJob(): StoredThermalPrintJob | null {
  try {
    const raw = localStorage.getItem(THERMAL_PRINT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredThermalPrintJob;
  } catch {
    return null;
  }
}

export function triggerThermalPrint(_settings?: ThermalLabelSettings): void {
  if (!isRunningInIframe()) {
    try {
      window.focus();
    } catch {
      // Ignore focus errors
    }
    window.print();
    return;
  }

  // Inside a sandboxed preview iframe (where Chromium blocks window.print() due to missing allow-modals),
  // open the app's dedicated top-level print route which escapes the sandbox via allow-popups-to-escape-sandbox
  // and immediately opens the native Windows print dialog.
  const a = document.createElement('a');
  a.href = `${window.location.pathname}?agm_print=1&t=${Date.now()}`;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function downloadStandalonePrintFile(
  settings: ThermalLabelSettings,
  transactionCode: string
): void {
  const sheetEl = document.getElementById('thermal-print-sheet');
  if (!sheetEl) return;

  const html = buildStandalonePrintHtml(sheetEl.innerHTML, settings, true);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Siap_Cetak_AGM_${settings.widthMm}x${settings.heightMm}mm_${transactionCode}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function drawThermalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  strokeWidthPx: number,
  color: string = '#000000'
) {
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  if (strokeWidthPx > 0) {
    ctx.strokeStyle = color;
    ctx.lineWidth = strokeWidthPx;
    ctx.strokeText(text, x, y);
  }
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = (text || '').split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
      if (lines.length >= maxLines - 1) break;
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine);
  }
  return lines;
}

/**
 * Renders a crisp, binary-black 300 DPI PNG image of the PT Antang Gunung Meratus thermal label:
 * - 70x50mm Standard: 827 x 591 px
 * - 150x100mm Large: 1772 x 1181 px (with significantly enlarged STOCK CODE & DESCRIPTION)
 * Uses Montserrat & Plus Jakarta Sans (clean round hollow '0' with no dot or slash) so thermal ink never bleeds '0' into '8'.
 */
export async function downloadLabelAs300DpiPng(
  item: LabelQueueItem,
  settings: ThermalLabelSettings,
  copyNumber: number,
  totalCopies: number,
  _transactionCode: string
): Promise<void> {
  try {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Proceed even if font readiness API is unavailable
  }

  const dpi = 300;
  const pxPerMm = dpi / 25.4;
  const widthPx = Math.round(settings.widthMm * pxPerMm);
  const heightPx = Math.round(settings.heightMm * pxPerMm);
  const isLarge = isLargeLabelFormat(settings);
  const sx = widthPx / 827;
  const sy = heightPx / 591;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.imageSmoothingEnabled = false;

  const combinedBarcode = buildCombinedBarcode(
    item.stockCode || item.partNumber,
    item.warehouse
  );
  const stockClassText = (item.stockClass || '-').trim().toUpperCase() || '-';
  const scText = item.stockCode || item.partNumber || '';

  const darkness = settings.thermalDarkness || 'PEKAT_TEBAL';
  const lineThickness = Math.round(
    (darkness === 'ULTRA_PEKAT' ? 5 : darkness === 'PEKAT_TEBAL' ? 4 : 3) *
      (isLarge ? 1.5 : 1)
  );
  // Keep strokes crisp so wide round hollow '0' stays completely open without bleeding into '8'
  const mainTextStroke =
    (darkness === 'ULTRA_PEKAT' ? 1.2 : darkness === 'PEKAT_TEBAL' ? 0.65 : 0) *
    (isLarge ? 1.5 : 1);
  const subTextStroke =
    (darkness === 'ULTRA_PEKAT' ? 0.7 : darkness === 'PEKAT_TEBAL' ? 0.35 : 0) *
    (isLarge ? 1.4 : 1);

  const codeFont = '"Montserrat", "Plus Jakarta Sans", "Arial", sans-serif';
  const descFont = '"Plus Jakarta Sans", "Montserrat", "Arial", sans-serif';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const frameLeft = Math.round(18 * sx);
  const frameTop = Math.round(16 * sy);
  const frameW = widthPx - frameLeft * 2;
  const frameH = heightPx - frameTop * 2;
  const padX = frameLeft + Math.round(14 * sx);

  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#000000';
  ctx.lineWidth = lineThickness;
  ctx.strokeRect(frameLeft, frameTop, frameW, frameH);

  // 1. Header Strip: PT ANTANG GUNUNG MERATUS
  const headerH = isLarge ? Math.round(80) : Math.round(42 * sy);
  if (settings.invertHeaderBlock) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(frameLeft, frameTop, frameW, headerH);
  }
  const headerColor = settings.invertHeaderBlock ? '#ffffff' : '#000000';

  ctx.font = `700 ${isLarge ? 44 : Math.round(22 * sy)}px ${codeFont}`;
  drawThermalText(
    ctx,
    'PT ANTANG GUNUNG MERATUS',
    padX,
    frameTop + Math.round(headerH * 0.7),
    subTextStroke,
    headerColor
  );

  const rightHeader = `${settings.showQcBadge ? `${item.qcStatus} ` : ''}${
    settings.showCopyIndex ? `#${copyNumber}/${totalCopies}` : ''
  }`.trim();
  const rightW = ctx.measureText(rightHeader).width;
  drawThermalText(
    ctx,
    rightHeader,
    frameLeft + frameW - Math.round(14 * sx) - rightW,
    frameTop + Math.round(headerH * 0.7),
    subTextStroke,
    headerColor
  );

  let y = frameTop + headerH;
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = lineThickness;
  ctx.beginPath();
  ctx.moveTo(frameLeft, y);
  ctx.lineTo(frameLeft + frameW, y);
  ctx.stroke();

  // 2. Row 2: STOCK CODE & PART NO (Enlarged on 150x100mm) | Prominent LOKASI RAK Box
  const row2H = isLarge ? 255 : Math.round(104 * sy);
  const splitX = frameLeft + Math.round(frameW * (isLarge ? 0.66 : 0.58));
  ctx.beginPath();
  ctx.moveTo(splitX, y);
  ctx.lineTo(splitX, y + row2H);
  ctx.moveTo(frameLeft, y + row2H);
  ctx.lineTo(frameLeft + frameW, y + row2H);
  ctx.stroke();

  ctx.font = `700 ${isLarge ? 30 : Math.round(16 * sy)}px ${codeFont}`;
  drawThermalText(
    ctx,
    'STOCK CODE:',
    padX,
    y + (isLarge ? 44 : Math.round(22 * sy)),
    subTextStroke
  );

  const scCanvasPx = isLarge
    ? scText.length > 18
      ? 68
      : scText.length > 14
      ? 82
      : scText.length > 10
      ? 96
      : 108
    : Math.round((scText.length > 14 ? 28 : 33) * sy);
  ctx.font = `700 ${scCanvasPx}px ${codeFont}`;
  drawThermalText(
    ctx,
    scText.slice(0, 22),
    padX,
    y + (isLarge ? 156 : Math.round(62 * sy)),
    mainTextStroke
  );

  ctx.font = `700 ${isLarge ? 40 : Math.round(19 * sy)}px ${codeFont}`;
  drawThermalText(
    ctx,
    `PN: ${item.partNumber.slice(0, 26)}`,
    padX,
    y + (isLarge ? 226 : Math.round(92 * sy)),
    subTextStroke
  );

  // Right Box: BIN LOCATION
  const rackPadX = splitX + Math.round(14 * sx);
  ctx.font = `700 ${isLarge ? 30 : Math.round(16 * sy)}px ${codeFont}`;
  drawThermalText(
    ctx,
    'BIN LOCATION:',
    rackPadX,
    y + (isLarge ? 44 : Math.round(22 * sy)),
    subTextStroke
  );
  const rackStr = (settings.showRackLocation ? item.rackLocation : '-').slice(0, 16);
  ctx.font = `700 ${
    isLarge ? (rackStr.length > 12 ? 52 : 66) : Math.round(30 * sy)
  }px ${codeFont}`;
  drawThermalText(
    ctx,
    rackStr,
    rackPadX,
    y + (isLarge ? 148 : Math.round(62 * sy)),
    mainTextStroke
  );
  ctx.font = `700 ${isLarge ? 34 : Math.round(16 * sy)}px ${codeFont}`;
  drawThermalText(
    ctx,
    `TGL: ${item.prodDate}`,
    rackPadX,
    y + (isLarge ? 226 : Math.round(92 * sy)),
    subTextStroke
  );

  y += row2H;

  // 3. Row 3: Full-Width NAMA BARANG / DESCRIPTION (Significantly enlarged on 150x100mm)
  const row3H = isLarge ? 310 : Math.round(92 * sy);
  ctx.beginPath();
  ctx.moveTo(frameLeft, y + row3H);
  ctx.lineTo(frameLeft + frameW, y + row3H);
  ctx.stroke();

  ctx.font = `700 ${isLarge ? 30 : Math.round(15 * sy)}px ${codeFont}`;
  drawThermalText(
    ctx,
    'NAMA BARANG / DESKRIPSI:',
    padX,
    y + (isLarge ? 42 : Math.round(20 * sy)),
    subTextStroke
  );

  const nameLen = (item.partName || '').length;
  const nameFontSize = isLarge
    ? nameLen > 105
      ? 52
      : nameLen > 75
      ? 60
      : nameLen > 45
      ? 70
      : 80
    : Math.round((nameLen > 48 ? 20 : 23) * sy);
  ctx.font = `700 ${nameFontSize}px ${descFont}`;
  const maxDescLines = isLarge ? 3 : 2;
  const wrappedLines = wrapCanvasText(
    ctx,
    item.partName,
    frameW - Math.round(28 * sx),
    maxDescLines
  );
  wrappedLines.forEach((line, idx) => {
    drawThermalText(
      ctx,
      line,
      padX,
      y +
        (isLarge ? 115 : Math.round(48 * sy)) +
        idx * Math.round(nameFontSize + (isLarge ? 16 : 5 * sy)),
      subTextStroke
    );
  });

  y += row3H;

  // 4. Row 4: WAREHOUSE | STOCK CLASS | QTY / ISI | NO DOCUMENT NUMBER (21% | 24% | 19% | 36%)
  const row4H = isLarge ? 160 : Math.round(72 * sy);
  const c1W = Math.round(frameW * 0.21);
  const c2W = Math.round(frameW * 0.24);
  const c3W = Math.round(frameW * 0.19);

  ctx.beginPath();
  ctx.moveTo(frameLeft + c1W, y);
  ctx.lineTo(frameLeft + c1W, y + row4H);
  ctx.moveTo(frameLeft + c1W + c2W, y);
  ctx.lineTo(frameLeft + c1W + c2W, y + row4H);
  ctx.moveTo(frameLeft + c1W + c2W + c3W, y);
  ctx.lineTo(frameLeft + c1W + c2W + c3W, y + row4H);
  ctx.moveTo(frameLeft, y + row4H);
  ctx.lineTo(frameLeft + frameW, y + row4H);
  ctx.stroke();

  const colPad = Math.round(8 * sx);
  const lblY = y + (isLarge ? 42 : Math.round(20 * sy));
  const valY = y + (isLarge ? 124 : Math.round(55 * sy));

  ctx.font = `700 ${isLarge ? 25 : Math.round(11.5 * sy)}px ${codeFont}`;
  drawThermalText(ctx, 'WAREHOUSE', frameLeft + colPad, lblY, subTextStroke);
  drawThermalText(
    ctx,
    'STOCK CLASS',
    frameLeft + c1W + colPad,
    lblY,
    subTextStroke
  );
  drawThermalText(
    ctx,
    'QTY / ISI',
    frameLeft + c1W + c2W + colPad,
    lblY,
    subTextStroke
  );
  drawThermalText(
    ctx,
    'NO DOCUMENT NUMBER',
    frameLeft + c1W + c2W + c3W + colPad,
    lblY,
    subTextStroke
  );

  ctx.font = `700 ${isLarge ? 56 : Math.round(24 * sy)}px ${codeFont}`;
  drawThermalText(
    ctx,
    (settings.showSupplier ? item.warehouse : '-').slice(0, 10),
    frameLeft + colPad,
    valY,
    mainTextStroke
  );
  drawThermalText(
    ctx,
    stockClassText.slice(0, 10),
    frameLeft + c1W + colPad,
    valY,
    mainTextStroke
  );
  drawThermalText(
    ctx,
    `${item.qtyPerLabel} ${item.unit}`.slice(0, 12),
    frameLeft + c1W + c2W + colPad,
    valY,
    mainTextStroke
  );
  ctx.font = `700 ${isLarge ? 48 : Math.round(21 * sy)}px ${codeFont}`;
  drawThermalText(
    ctx,
    item.lotNumber.slice(0, 18),
    frameLeft + c1W + c2W + c3W + colPad,
    valY,
    mainTextStroke
  );

  y += row4H;

  // 5. Bottom Barcode & QR Code Zone (Combined StockCode + Warehouse without spaces)
  const bottomTop = y + Math.round(10 * sy);
  const bottomAvailH = frameTop + frameH - bottomTop - Math.round(8 * sy);
  const qrSize =
    settings.codeMode === 'QR_ONLY'
      ? Math.min(isLarge ? 300 : 182, Math.max(120, bottomAvailH - 6))
      : Math.min(isLarge ? 245 : 144, Math.max(96, bottomAvailH - 6));

  if (
    settings.codeMode === 'BARCODE_AND_QR' ||
    settings.codeMode === 'BARCODE_ONLY'
  ) {
    const bits = encodeCode128Auto(combinedBarcode);
    const quietZoneModules = 10;
    const totalModules = bits.length + quietZoneModules * 2;
    const maxBarcodeW =
      settings.codeMode === 'BARCODE_AND_QR'
        ? frameW - Math.round(28 * sx) - qrSize - Math.round(24 * sx)
        : frameW - Math.round(28 * sx);
    const barModuleW = Math.max(2, Math.floor(maxBarcodeW / totalModules));
    const totalBarcodeW = barModuleW * totalModules;
    const startX =
      padX +
      Math.max(0, Math.floor((maxBarcodeW - totalBarcodeW) / 2)) +
      quietZoneModules * barModuleW;
    const barcodeTextSpace = isLarge ? 56 : 28;
    const barcodeH = Math.max(68, bottomAvailH - barcodeTextSpace);

    ctx.fillStyle = '#000000';
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === '1') {
        ctx.fillRect(startX + i * barModuleW, bottomTop, barModuleW, barcodeH);
      }
    }

    ctx.font = `700 ${isLarge ? 44 : 22}px ${codeFont}`;
    const bcTextW = ctx.measureText(combinedBarcode).width;
    drawThermalText(
      ctx,
      combinedBarcode,
      padX + Math.max(0, Math.floor((maxBarcodeW - bcTextW) / 2)),
      bottomTop + barcodeH + (isLarge ? 46 : 22),
      subTextStroke
    );
  }

  if (
    settings.codeMode === 'BARCODE_AND_QR' ||
    settings.codeMode === 'QR_ONLY'
  ) {
    try {
      const qr = QRCode.create(combinedBarcode, {
        errorCorrectionLevel: 'M',
      });
      const matrixSize = qr.modules.size;
      const qrQuiet = 1;
      const totalQrModules = matrixSize + qrQuiet * 2;
      const qrModulePx = Math.max(4, Math.floor(qrSize / totalQrModules));
      const actualQrSize = qrModulePx * totalQrModules;
      const qrX =
        settings.codeMode === 'QR_ONLY'
          ? padX
          : frameLeft + frameW - Math.round(14 * sx) - actualQrSize;
      const qrY =
        bottomTop + Math.max(0, Math.floor((bottomAvailH - actualQrSize) / 2));

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(qrX, qrY, actualQrSize, actualQrSize);

      ctx.fillStyle = '#000000';
      for (let r = 0; r < matrixSize; r++) {
        for (let c = 0; c < matrixSize; c++) {
          if (qr.modules.data[r * matrixSize + c]) {
            ctx.fillRect(
              qrX + (qrQuiet + c) * qrModulePx,
              qrY + (qrQuiet + r) * qrModulePx,
              qrModulePx,
              qrModulePx
            );
          }
        }
      }

      if (settings.codeMode === 'QR_ONLY') {
        const textX = qrX + actualQrSize + (isLarge ? 48 : 24);
        const textBaseY = qrY + Math.floor(actualQrSize / 2);
        ctx.fillStyle = '#000000';
        ctx.font = `700 ${isLarge ? 60 : 30}px ${codeFont}`;
        drawThermalText(
          ctx,
          combinedBarcode,
          textX,
          textBaseY - (isLarge ? 44 : 22),
          mainTextStroke
        );

        ctx.font = `700 ${isLarge ? 40 : 20}px ${codeFont}`;
        drawThermalText(
          ctx,
          `SC: ${scText} · WH: ${item.warehouse}`,
          textX,
          textBaseY + (isLarge ? 16 : 10),
          subTextStroke
        );
        drawThermalText(
          ctx,
          `CLASS: ${stockClassText} · BIN: ${item.rackLocation}`,
          textX,
          textBaseY + (isLarge ? 70 : 38),
          subTextStroke
        );
      }
    } catch {
      // Ignore QR error
    }
  }

  // Apply strict 1-bit monochrome binary thresholding so not a single gray anti-aliased pixel exists
  const imgData = ctx.getImageData(0, 0, widthPx, heightPx);
  const data = imgData.data;
  for (let p = 0; p < data.length; p += 4) {
    const lum = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
    const binary = lum < 195 ? 0 : 255;
    data[p] = binary;
    data[p + 1] = binary;
    data[p + 2] = binary;
    data[p + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Label_AGM_${settings.widthMm}x${settings.heightMm}mm_${combinedBarcode}_${copyNumber}of${totalCopies}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 'image/png');
}
