import React from 'react';
import QRCode from 'qrcode';

/**
 * ISO/IEC 15417 Standard Code-128 pattern table (values 0..106)
 * for deterministic, razor-sharp 1D barcodes on 203 DPI / 300 DPI thermal label printers.
 */
export const CODE128_PATTERNS: string[] = [
  '11011001100', '11001101100', '11001100110', '10010011000', '10010001100',
  '10001001100', '10011001000', '10011000100', '10001100100', '11001001000',
  '11001000100', '11000100100', '10110011100', '10011011100', '10011001110',
  '10111001100', '10011101100', '10011100110', '11001110010', '11001011100',
  '11001001110', '11011100100', '11001110100', '11101101110', '11101001100',
  '11100101100', '11100100110', '11101100100', '11100110100', '11100110010',
  '11011011000', '11011000110', '11000110110', '10100011000', '10001011000',
  '10001000110', '10110001000', '10001101000', '10001100010', '11010001000',
  '11000101000', '11000100010', '10110111000', '10110001110', '10001101110',
  '10111011000', '10111000110', '10001110110', '11101110110', '11010001110',
  '11000101110', '11011101000', '11011100010', '11011101110', '11101011000',
  '11101000110', '11100010110', '11101101000', '11101100010', '11100011010',
  '11101111010', '11001000010', '11110001010', '10100110000', '10100001100',
  '10010110000', '10010000110', '10000101100', '10000100110', '10110010000',
  '10110000100', '10011010000', '10011000010', '10000110100', '10000110010',
  '11000010010', '11001010000', '11110111010', '11000010100', '10001111010',
  '10100111100', '10010111100', '10010011110', '10111100100', '10011110100',
  '10011110010', '11110100100', '11110010100', '11110010010', '11011011110',
  '11011110110', '11110110110', '10101111000', '10100011110', '10001011110',
  '10111101000', '10111100010', '11110101000', '11110100010', '10111011110',
  '10111101110', '11101011110', '11110101110', '11010000100', '11010010000',
  '11010011100', '1100011101011'
];

function countConsecutiveDigits(str: string, startIndex: number): number {
  let count = 0;
  for (let i = startIndex; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

/**
 * ISO/IEC 15417 Code-128 Auto Encoder (optimally switches between Subset B and Subset C for digit pairs).
 */
export function encodeCode128Auto(text: string): string {
  const clean =
    (text || 'SC001WH01')
      .replace(/\s+/g, '')
      .replace(/[^\x20-\x7E]/g, '')
      .slice(0, 48) || 'SC001WH01';

  const codes: number[] = [];
  const initialDigits = countConsecutiveDigits(clean, 0);
  let subset: 'B' | 'C' =
    initialDigits >= 4 || (initialDigits === 2 && clean.length === 2)
      ? 'C'
      : 'B';

  codes.push(subset === 'C' ? 105 : 104); // 105 = START_C, 104 = START_B

  let pos = 0;
  while (pos < clean.length) {
    if (subset === 'C') {
      const digitsLeft = countConsecutiveDigits(clean, pos);
      if (digitsLeft >= 2) {
        const pairVal = parseInt(clean.slice(pos, pos + 2), 10);
        codes.push(pairVal);
        pos += 2;
      } else {
        codes.push(100); // CODE_B
        subset = 'B';
      }
    } else {
      const digitsAhead = countConsecutiveDigits(clean, pos);
      if (digitsAhead >= 4) {
        if (digitsAhead % 2 === 1) {
          const charCode = clean.charCodeAt(pos) - 32;
          codes.push(charCode >= 0 && charCode < 95 ? charCode : 0);
          pos += 1;
        }
        codes.push(99); // CODE_C
        subset = 'C';
      } else {
        const charCode = clean.charCodeAt(pos) - 32;
        codes.push(charCode >= 0 && charCode < 95 ? charCode : 0);
        pos += 1;
      }
    }
  }

  let checksum = codes[0];
  for (let i = 1; i < codes.length; i++) {
    checksum += codes[i] * i;
  }

  codes.push(checksum % 103);
  codes.push(106); // STOP pattern (13 modules)

  return codes.map((c) => CODE128_PATTERNS[c]).join('');
}

/**
 * Renders a 203-DPI dot-aligned, high-contrast Code-128 SVG Barcode with mandatory ISO/IEC 15417 Quiet Zones
 * (10 white modules on left and right) and pure #000000 on #FFFFFF contrast so thermal printers never dither bars.
 */
export const Code128BarcodeSvg: React.FC<{
  value: string;
  heightPx?: number;
  maxWidthMm?: number;
  className?: string;
}> = ({ value, heightPx = 36, maxWidthMm = 63, className = '' }) => {
  const bits = encodeCode128Auto(value);
  const quietZoneModules = 10;
  const totalModules = bits.length + quietZoneModules * 2;

  const bars: { x: number; width: number }[] = [];
  let i = 0;
  while (i < bits.length) {
    if (bits[i] === '1') {
      let run = 0;
      const start = i;
      while (i < bits.length && bits[i] === '1') {
        run++;
        i++;
      }
      bars.push({ x: quietZoneModules + start, width: run });
    } else {
      i++;
    }
  }

  const maxDots203Dpi = Math.floor(maxWidthMm * (203 / 25.4));
  const dotsPerModule = Math.floor(maxDots203Dpi / totalModules);
  const exactWidthMm =
    dotsPerModule >= 2
      ? Math.min(maxWidthMm, (totalModules * dotsPerModule * 25.4) / 203)
      : maxWidthMm;

  return (
    <div className="w-full bg-white flex items-center justify-center overflow-hidden">
      <svg
        viewBox={`0 0 ${totalModules} ${heightPx}`}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        className={`block ${className}`}
        style={{
          width: `${exactWidthMm.toFixed(2)}mm`,
          maxWidth: '100%',
          height: `${heightPx}px`,
          shapeRendering: 'crispEdges',
          backgroundColor: '#ffffff',
        }}
        aria-label={`Barcode ${value}`}
      >
        <rect
          x={0}
          y={0}
          width={totalModules}
          height={heightPx}
          fill="#ffffff"
          shapeRendering="crispEdges"
        />
        {bars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y={0}
            width={bar.width}
            height={heightPx}
            fill="#000000"
            shapeRendering="crispEdges"
          />
        ))}
      </svg>
    </div>
  );
};

/**
 * Synchronous, 203-DPI dot-aligned QR Code SVG renderer.
 * Uses QRCode.create() synchronously (no async flash) with mandatory 2-module Quiet Zone
 * and merged horizontal row runs on an explicit #FFFFFF background so 203 DPI thermal printers
 * print large, ultra-sharp, 100% solid black QR modules that scan instantaneously.
 */
export const QrCodeSvg: React.FC<{
  value: string;
  sizePx?: number;
}> = ({ value, sizePx = 44 }) => {
  const cleanText = (value || 'SC001WH01').trim() || 'SC001WH01';

  let matrixSize = 21;
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  const quietZone = 2;

  try {
    const qr = QRCode.create(cleanText, {
      errorCorrectionLevel: 'M',
    });
    matrixSize = qr.modules.size;
    const data = qr.modules.data;

    for (let r = 0; r < matrixSize; r++) {
      let c = 0;
      while (c < matrixSize) {
        if (data[r * matrixSize + c]) {
          const startC = c;
          let runW = 0;
          while (c < matrixSize && data[r * matrixSize + c]) {
            runW++;
            c++;
          }
          rects.push({
            x: quietZone + startC,
            y: quietZone + r,
            w: runW,
            h: 1,
          });
        } else {
          c++;
        }
      }
    }
  } catch {
    // Fallback minimal frame if QR generation fails
  }

  const totalModules = matrixSize + quietZone * 2;

  // Snap physical QR size to integer multiples of 203-DPI thermal printer dots
  const targetMm = (sizePx * 25.4) / 96;
  const maxDots = Math.max(totalModules * 2, Math.round(targetMm * (203 / 25.4)));
  const dotsPerModule = Math.max(2, Math.round(maxDots / totalModules));
  const exactSizeMm = (totalModules * dotsPerModule * 25.4) / 203;

  return (
    <div
      style={{
        width: `${exactSizeMm.toFixed(2)}mm`,
        height: `${exactSizeMm.toFixed(2)}mm`,
        backgroundColor: '#ffffff',
        shapeRendering: 'crispEdges',
      }}
      className="shrink-0 overflow-hidden bg-white flex items-center justify-center"
    >
      <svg
        viewBox={`0 0 ${totalModules} ${totalModules}`}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          shapeRendering: 'crispEdges',
          backgroundColor: '#ffffff',
        }}
        aria-label={`QR Code ${cleanText}`}
      >
        <rect
          x={0}
          y={0}
          width={totalModules}
          height={totalModules}
          fill="#ffffff"
          shapeRendering="crispEdges"
        />
        {rects.map((cell, idx) => (
          <rect
            key={idx}
            x={cell.x}
            y={cell.y}
            width={cell.w}
            height={cell.h}
            fill="#000000"
            shapeRendering="crispEdges"
          />
        ))}
      </svg>
    </div>
  );
};
