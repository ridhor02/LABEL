import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/**
 * Standard Code-128B pattern table (values 0..106) for deterministic, razor-sharp SVG 1D barcodes
 * suitable for 203 DPI / 300 DPI thermal label printers.
 */
const CODE128_PATTERNS: string[] = [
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

function encodeCode128B(text: string): string {
  const clean = (text || 'PRT-001').replace(/[^\x20-\x7E]/g, '').slice(0, 48) || 'PRT-001';
  const startCode = 104; // Start B
  let checksum = startCode;
  let bits = CODE128_PATTERNS[startCode];

  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i) - 32;
    const safeCode = code >= 0 && code < 95 ? code : 0;
    checksum += safeCode * (i + 1);
    bits += CODE128_PATTERNS[safeCode];
  }

  const checkIndex = checksum % 103;
  bits += CODE128_PATTERNS[checkIndex];
  bits += CODE128_PATTERNS[106]; // Stop pattern
  return bits;
}

export const Code128BarcodeSvg: React.FC<{
  value: string;
  heightPx?: number;
  className?: string;
}> = ({ value, heightPx = 30, className = '' }) => {
  const bits = encodeCode128B(value);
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
      bars.push({ x: start, width: run });
    } else {
      i++;
    }
  }

  return (
    <svg
      viewBox={`0 0 ${bits.length} ${heightPx}`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      className={`w-full block ${className}`}
      style={{ height: `${heightPx}px`, shapeRendering: 'crispEdges' }}
      aria-label={`Barcode ${value}`}
    >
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
  );
};

export const QrCodeSvg: React.FC<{
  value: string;
  sizePx?: number;
}> = ({ value, sizePx = 54 }) => {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let active = true;
    const text = (value || 'PRT-001').trim();
    QRCode.toString(
      text,
      {
        type: 'svg',
        margin: 0,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#000000',
          light: '#ffffff',
        },
      },
      (err, str) => {
        if (!err && active && str) {
          // Force crispEdges on QR SVG so thermal printers never dither QR modules
          const crispSvg = str.replace(
            '<svg ',
            '<svg shape-rendering="crispEdges" style="shape-rendering:crispEdges;" '
          );
          setSvgMarkup(crispSvg);
        }
      }
    );
    return () => {
      active = false;
    };
  }, [value]);

  if (!svgMarkup) {
    return (
      <div
        style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
        className="border-2 border-black bg-white flex items-center justify-center text-[8px] font-mono font-black text-black"
      >
        QR
      </div>
    );
  }

  return (
    <div
      style={{
        width: `${sizePx}px`,
        height: `${sizePx}px`,
        shapeRendering: 'crispEdges',
      }}
      className="shrink-0 overflow-hidden bg-white"
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
};
