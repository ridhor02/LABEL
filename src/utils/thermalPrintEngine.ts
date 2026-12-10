import QRCode from 'qrcode';
import {
  buildCombinedBarcode,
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
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Cetak Label Thermal PT Antang Gunung Meratus ${settings.widthMm}x${settings.heightMm}mm</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" />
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
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    }
    .font-mono {
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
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
 * Renders a crisp, binary-black 300 DPI PNG image (827x591 px for 70x50mm) of the PT Antang Gunung Meratus thermal label.
 */
export async function downloadLabelAs300DpiPng(
  item: LabelQueueItem,
  settings: ThermalLabelSettings,
  copyNumber: number,
  totalCopies: number,
  _transactionCode: string
): Promise<void> {
  const dpi = 300;
  const pxPerMm = dpi / 25.4;
  const widthPx = Math.round(settings.widthMm * pxPerMm);
  const heightPx = Math.round(settings.heightMm * pxPerMm);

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

  const darkness = settings.thermalDarkness || 'PEKAT_TEBAL';
  const lineThickness =
    darkness === 'ULTRA_PEKAT' ? 5 : darkness === 'PEKAT_TEBAL' ? 4 : 3;
  const mainTextStroke =
    darkness === 'ULTRA_PEKAT' ? 1.6 : darkness === 'PEKAT_TEBAL' ? 1.0 : 0;
  const subTextStroke =
    darkness === 'ULTRA_PEKAT' ? 1.0 : darkness === 'PEKAT_TEBAL' ? 0.5 : 0;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const frameLeft = 18;
  const frameTop = 16;
  const frameW = widthPx - frameLeft * 2;
  const frameH = heightPx - frameTop * 2;
  const padX = frameLeft + 14;

  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#000000';
  ctx.lineWidth = lineThickness;
  ctx.strokeRect(frameLeft, frameTop, frameW, frameH);

  // 1. Header Strip: PT ANTANG GUNUNG MERATUS (No TRX code)
  const headerH = 42;
  if (settings.invertHeaderBlock) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(frameLeft, frameTop, frameW, headerH);
  }
  const headerColor = settings.invertHeaderBlock ? '#ffffff' : '#000000';

  ctx.font = '900 23px "JetBrains Mono", monospace';
  drawThermalText(
    ctx,
    'PT ANTANG GUNUNG MERATUS',
    padX,
    frameTop + 29,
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
    frameLeft + frameW - 14 - rightW,
    frameTop + 29,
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

  // 2. Row 2: STOCK CODE & PART NO (Left 58%) | Prominent LOKASI RAK Box (Right 42%)
  const row2H = 104;
  const splitX = frameLeft + Math.round(frameW * 0.58);
  ctx.beginPath();
  ctx.moveTo(splitX, y);
  ctx.lineTo(splitX, y + row2H);
  ctx.moveTo(frameLeft, y + row2H);
  ctx.lineTo(frameLeft + frameW, y + row2H);
  ctx.stroke();

  ctx.font = '800 16px "JetBrains Mono", monospace';
  drawThermalText(ctx, 'STOCK CODE:', padX, y + 22, subTextStroke);
  ctx.font = '900 34px "JetBrains Mono", monospace';
  drawThermalText(
    ctx,
    (item.stockCode || item.partNumber).slice(0, 18),
    padX,
    y + 62,
    mainTextStroke
  );
  ctx.font = '800 20px "JetBrains Mono", monospace';
  drawThermalText(
    ctx,
    `PN: ${item.partNumber.slice(0, 22)}`,
    padX,
    y + 92,
    subTextStroke
  );

  // Right Box: LOKASI RAK / BIN
  const rackPadX = splitX + 14;
  ctx.font = '800 16px "JetBrains Mono", monospace';
  drawThermalText(ctx, 'LOKASI RAK / BIN:', rackPadX, y + 22, subTextStroke);
  ctx.font = '900 31px "JetBrains Mono", monospace';
  drawThermalText(
    ctx,
    (settings.showRackLocation ? item.rackLocation : '-').slice(0, 14),
    rackPadX,
    y + 62,
    mainTextStroke
  );
  ctx.font = '800 16px "JetBrains Mono", monospace';
  drawThermalText(ctx, `TGL: ${item.prodDate}`, rackPadX, y + 92, subTextStroke);

  y += row2H;

  // 3. Row 3: Full-Width NAMA BARANG (Multi-line for long item names)
  const row3H = 92;
  ctx.beginPath();
  ctx.moveTo(frameLeft, y + row3H);
  ctx.lineTo(frameLeft + frameW, y + row3H);
  ctx.stroke();

  ctx.font = '800 15px "JetBrains Mono", monospace';
  drawThermalText(ctx, 'NAMA BARANG / DESKRIPSI:', padX, y + 20, subTextStroke);

  const nameFontSize = (item.partName || '').length > 48 ? 20 : 23;
  ctx.font = `800 ${nameFontSize}px "Plus Jakarta Sans", sans-serif`;
  const wrappedLines = wrapCanvasText(ctx, item.partName, frameW - 28, 2);
  wrappedLines.forEach((line, idx) => {
    drawThermalText(
      ctx,
      line,
      padX,
      y + 48 + idx * (nameFontSize + 5),
      subTextStroke
    );
  });

  y += row3H;

  // 4. Row 4: WAREHOUSE | QTY / ISI | NO DOCUMENT NUMBER
  const row4H = 72;
  const col1W = Math.round(frameW * 0.36);
  const col2W = Math.round(frameW * 0.25);

  ctx.beginPath();
  ctx.moveTo(frameLeft + col1W, y);
  ctx.lineTo(frameLeft + col1W, y + row4H);
  ctx.moveTo(frameLeft + col1W + col2W, y);
  ctx.lineTo(frameLeft + col1W + col2W, y + row4H);
  ctx.moveTo(frameLeft, y + row4H);
  ctx.lineTo(frameLeft + frameW, y + row4H);
  ctx.stroke();

  ctx.font = '800 15px "JetBrains Mono", monospace';
  drawThermalText(ctx, 'WAREHOUSE', padX, y + 20, subTextStroke);
  drawThermalText(ctx, 'QTY / ISI', frameLeft + col1W + 12, y + 20, subTextStroke);
  ctx.font = '800 13.5px "JetBrains Mono", monospace';
  drawThermalText(
    ctx,
    'NO DOCUMENT NUMBER',
    frameLeft + col1W + col2W + 10,
    y + 20,
    subTextStroke
  );

  ctx.font = '900 26px "JetBrains Mono", monospace';
  drawThermalText(
    ctx,
    (settings.showSupplier ? item.warehouse : '-').slice(0, 12),
    padX,
    y + 56,
    mainTextStroke
  );
  drawThermalText(
    ctx,
    `${item.qtyPerLabel} ${item.unit}`,
    frameLeft + col1W + 12,
    y + 56,
    mainTextStroke
  );
  ctx.font = '900 22px "JetBrains Mono", monospace';
  drawThermalText(
    ctx,
    item.lotNumber.slice(0, 16),
    frameLeft + col1W + col2W + 10,
    y + 55,
    mainTextStroke
  );

  y += row4H;

  // 5. Bottom Barcode & QR Code Zone (Combined StockCode + Warehouse without spaces)
  const bottomTop = y + 8;
  const bottomAvailH = frameTop + frameH - bottomTop - 6;
  const qrSize =
    settings.codeMode === 'QR_ONLY'
      ? Math.min(182, Math.max(120, bottomAvailH - 4))
      : Math.min(144, Math.max(96, bottomAvailH - 4));

  if (
    settings.codeMode === 'BARCODE_AND_QR' ||
    settings.codeMode === 'BARCODE_ONLY'
  ) {
    const bits = encodeCode128Auto(combinedBarcode);
    const quietZoneModules = 10;
    const totalModules = bits.length + quietZoneModules * 2;
    const maxBarcodeW =
      settings.codeMode === 'BARCODE_AND_QR'
        ? frameW - 28 - qrSize - 20
        : frameW - 28;
    const barModuleW = Math.max(2, Math.floor(maxBarcodeW / totalModules));
    const totalBarcodeW = barModuleW * totalModules;
    const startX =
      padX +
      Math.max(0, Math.floor((maxBarcodeW - totalBarcodeW) / 2)) +
      quietZoneModules * barModuleW;
    const barcodeH = Math.max(68, bottomAvailH - 28);

    ctx.fillStyle = '#000000';
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === '1') {
        ctx.fillRect(startX + i * barModuleW, bottomTop, barModuleW, barcodeH);
      }
    }

    ctx.font = '900 22px "JetBrains Mono", monospace';
    const bcTextW = ctx.measureText(combinedBarcode).width;
    drawThermalText(
      ctx,
      combinedBarcode,
      padX + Math.max(0, Math.floor((maxBarcodeW - bcTextW) / 2)),
      bottomTop + barcodeH + 22,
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
          : frameLeft + frameW - 14 - actualQrSize;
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
        const textX = qrX + actualQrSize + 24;
        const textBaseY = qrY + Math.floor(actualQrSize / 2);
        ctx.fillStyle = '#000000';
        ctx.font = '900 31px "JetBrains Mono", monospace';
        drawThermalText(
          ctx,
          combinedBarcode,
          textX,
          textBaseY - 22,
          mainTextStroke
        );

        ctx.font = '800 21px "JetBrains Mono", monospace';
        drawThermalText(
          ctx,
          `SC: ${item.stockCode || item.partNumber} · WH: ${item.warehouse}`,
          textX,
          textBaseY + 10,
          subTextStroke
        );
        drawThermalText(
          ctx,
          `RAK: ${item.rackLocation}`,
          textX,
          textBaseY + 38,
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
    a.download = `Label_AGM_${combinedBarcode}_${copyNumber}of${totalCopies}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 'image/png');
}
