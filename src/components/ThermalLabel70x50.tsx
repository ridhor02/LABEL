import React from 'react';
import {
  buildCombinedBarcode,
  LabelQueueItem,
  ThermalLabelSettings,
} from '../types';
import { Code128BarcodeSvg, QrCodeSvg } from './BarcodeAndQr';

interface ThermalLabel70x50Props {
  item: LabelQueueItem;
  settings: ThermalLabelSettings;
  copyNumber?: number;
  totalCopies?: number;
  transactionCode?: string;
  scale?: number;
}

/**
 * Renders a 70mm x 50mm Landscape thermal label tailored for PT Antang Gunung Meratus:
 * - Header: "PT ANTANG GUNUNG MERATUS" (no TRX code)
 * - Stock Code & Part Number on top-left + Prominent High-Visibility LOKASI RAK box on top-right
 * - Multi-line adaptive font size for NAMA BARANG to anticipate long item descriptions without truncation
 * - Warehouse (replacing Supplier) + QTY / ISI + NO. LOT
 * - Barcode: strictly StockCode + Warehouse concatenated without spaces
 */
export const ThermalLabel70x50: React.FC<ThermalLabel70x50Props> = ({
  item,
  settings,
  copyNumber = 1,
  totalCopies = 1,
}) => {
  const combinedBarcode = buildCombinedBarcode(
    item.stockCode || item.partNumber,
    item.warehouse
  );
  // Compact QR payload (StockCode + Warehouse without spaces) keeps QR at Version 1/2 (21x21-25x25 large modules) for instant thermal scanning
  const qrPayload = combinedBarcode;

  const darkness = settings.thermalDarkness || 'PEKAT_TEBAL';

  const borderPx =
    darkness === 'ULTRA_PEKAT'
      ? '2.5px'
      : darkness === 'PEKAT_TEBAL'
      ? '2px'
      : '1.5px';

  const primaryStroke =
    darkness === 'ULTRA_PEKAT'
      ? '0.55px #000000'
      : darkness === 'PEKAT_TEBAL'
      ? '0.32px #000000'
      : '0px #000000';

  const secondaryStroke =
    darkness === 'ULTRA_PEKAT'
      ? '0.32px #000000'
      : darkness === 'PEKAT_TEBAL'
      ? '0.16px #000000'
      : '0px #000000';

  const headerInvertStroke =
    darkness === 'ULTRA_PEKAT'
      ? '0.35px #ffffff'
      : darkness === 'PEKAT_TEBAL'
      ? '0.18px #ffffff'
      : '0px #ffffff';

  // Adaptive font sizing for long item names (NAMA BARANG)
  const nameLen = (item.partName || '').length;
  const partNameFontSize =
    nameLen > 75 ? '6.1pt' : nameLen > 45 ? '6.9pt' : '7.9pt';

  // Adaptive font sizing for STOCK CODE so long codes remain 100% visible
  const scText = item.stockCode || item.partNumber || '';
  const scFontSize =
    scText.length > 16 ? '7.8pt' : scText.length > 12 ? '9.0pt' : '10.2pt';

  // Adaptive font sizing for LOKASI RAK so long rack codes remain 100% visible
  const rackLen = (item.rackLocation || '').length;
  const rackFontSize =
    rackLen > 14 ? '7.4pt' : rackLen > 10 ? '8.4pt' : '9.5pt';

  return (
    <div
      style={{
        width: `${settings.widthMm}mm`,
        height: `${settings.heightMm}mm`,
        padding: '1.1mm 1.4mm',
        boxSizing: 'border-box',
        backgroundColor: '#ffffff',
        color: '#000000',
        WebkitFontSmoothing: 'none',
        MozOsxFontSmoothing: 'grayscale',
        textRendering: 'geometricPrecision',
      }}
      className="bg-white text-black font-sans select-none flex flex-col justify-between overflow-hidden"
    >
      {/* Outer Solid Black Frame */}
      <div
        style={{
          border: `${borderPx} solid #000000`,
        }}
        className="w-full h-full flex flex-col justify-between overflow-hidden bg-white"
      >
        {/* 1. Top Header Strip: PT ANTANG GUNUNG MERATUS (No TRX code) */}
        <div
          style={{
            borderBottom: `${borderPx} solid #000000`,
            backgroundColor: settings.invertHeaderBlock ? '#000000' : '#ffffff',
            color: settings.invertHeaderBlock ? '#ffffff' : '#000000',
            WebkitTextStroke: settings.invertHeaderBlock
              ? headerInvertStroke
              : secondaryStroke,
          }}
          className="flex items-center justify-between px-[1.4mm] py-[0.45mm] shrink-0"
        >
          <span className="font-mono font-black text-[7.5pt] leading-none tracking-tight uppercase truncate">
            PT ANTANG GUNUNG MERATUS
          </span>

          <div className="flex items-center gap-[1.2mm] shrink-0">
            {settings.showQcBadge && (
              <span
                style={{
                  border: settings.invertHeaderBlock
                    ? '1.5px solid #ffffff'
                    : '1.5px solid #000000',
                }}
                className="font-mono font-black text-[5.9pt] leading-none px-[0.9mm] py-[0.15mm] uppercase"
              >
                {item.qcStatus}
              </span>
            )}
            {settings.showCopyIndex && (
              <span className="font-mono font-black text-[6.8pt] leading-none tabular-nums">
                #{copyNumber}/{totalCopies}
              </span>
            )}
          </div>
        </div>

        {/* 2. Top Data Split: Left (STOCK CODE & PART NO) | Right (Prominent LOKASI RAK Box) */}
        <div
          style={{
            borderBottom: `${borderPx} solid #000000`,
          }}
          className="grid grid-cols-12 text-black shrink-0"
        >
          {/* Left 7 Cols: Stock Code + Part Number */}
          <div
            style={{ borderRight: `${borderPx} solid #000000` }}
            className="col-span-7 px-[1.3mm] py-[0.35mm] flex flex-col justify-center min-w-0"
          >
            <div className="flex items-baseline justify-between gap-1">
              <span
                style={{ WebkitTextStroke: secondaryStroke }}
                className="font-mono font-extrabold text-[5.5pt] uppercase leading-none"
              >
                STOCK CODE:
              </span>
            </div>
            <div
              style={{
                WebkitTextStroke: primaryStroke,
                fontSize: scFontSize,
              }}
              className="font-mono font-black leading-[1.05] tracking-tight text-black break-all mt-[0.1mm]"
            >
              {scText}
            </div>
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-mono font-extrabold text-[6.3pt] leading-tight text-black break-all mt-[0.1mm]"
            >
              PN: {item.partNumber}
            </div>
          </div>

          {/* Right 5 Cols: Dedicated High-Visibility LOKASI RAK Box so position is always clearly visible */}
          <div className="col-span-5 px-[1.3mm] py-[0.35mm] flex flex-col justify-center bg-white min-w-0">
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-mono font-extrabold text-[5.5pt] uppercase leading-none"
            >
              LOKASI RAK / BIN:
            </div>
            <div
              style={{
                WebkitTextStroke: primaryStroke,
                fontSize: rackFontSize,
              }}
              className="font-mono font-black leading-[1.08] text-black break-all mt-[0.15mm]"
            >
              {settings.showRackLocation ? item.rackLocation : '-'}
            </div>
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-mono font-bold text-[5.4pt] leading-none tabular-nums mt-[0.15mm]"
            >
              TGL: {item.prodDate}
            </div>
          </div>
        </div>

        {/* 3. Full-Width NAMA BARANG Section (Anticipates Long Item Names up to 2 lines without truncation) */}
        <div
          style={{
            borderBottom: `${borderPx} solid #000000`,
          }}
          className="px-[1.4mm] py-[0.35mm] shrink-0"
        >
          <div
            style={{ WebkitTextStroke: secondaryStroke }}
            className="font-mono font-extrabold text-[5.4pt] uppercase leading-none text-black"
          >
            NAMA BARANG / DESKRIPSI:
          </div>
          <div
            style={{
              WebkitTextStroke: secondaryStroke,
              fontSize: partNameFontSize,
            }}
            className="font-extrabold leading-[1.08] text-black line-clamp-2 break-words mt-[0.2mm]"
          >
            {item.partName}
          </div>
        </div>

        {/* 4. Middle Data Grid: WAREHOUSE | QTY / ISI | NO DOCUMENT NUMBER */}
        <div
          style={{
            borderBottom: `${borderPx} solid #000000`,
          }}
          className="grid grid-cols-12 text-black shrink-0"
        >
          <div
            style={{ borderRight: `${borderPx} solid #000000` }}
            className="col-span-4 px-[1.1mm] py-[0.4mm] min-w-0"
          >
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-mono font-extrabold text-[5.4pt] uppercase leading-none"
            >
              WAREHOUSE
            </div>
            <div
              style={{ WebkitTextStroke: primaryStroke }}
              className="font-mono font-black text-[8pt] leading-tight mt-[0.15mm] break-all"
            >
              {settings.showSupplier ? item.warehouse : '-'}
            </div>
          </div>

          <div
            style={{ borderRight: `${borderPx} solid #000000` }}
            className="col-span-3 px-[1.1mm] py-[0.4mm] min-w-0"
          >
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-mono font-extrabold text-[5.4pt] uppercase leading-none"
            >
              QTY / ISI
            </div>
            <div
              style={{ WebkitTextStroke: primaryStroke }}
              className="font-mono font-black text-[8.2pt] leading-tight tabular-nums mt-[0.15mm] truncate"
            >
              {item.qtyPerLabel} <span className="text-[6.4pt]">{item.unit}</span>
            </div>
          </div>

          <div className="col-span-5 px-[1.1mm] py-[0.4mm] min-w-0">
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-mono font-extrabold text-[5pt] tracking-tighter uppercase leading-none truncate"
            >
              NO DOCUMENT NUMBER
            </div>
            <div
              style={{ WebkitTextStroke: primaryStroke }}
              className="font-mono font-black text-[7.2pt] leading-tight tabular-nums mt-[0.15mm] break-all"
            >
              {item.lotNumber}
            </div>
          </div>
        </div>

        {/* 5. Bottom High-Clarity Barcode Zone (Combined StockCode + Warehouse without spaces) */}
        <div className="px-[1.1mm] py-[0.35mm] flex items-center justify-between gap-[1.5mm] flex-1 min-h-0 bg-white">
          {(settings.codeMode === 'BARCODE_AND_QR' ||
            settings.codeMode === 'BARCODE_ONLY') && (
            <div className="flex-1 min-w-0 flex flex-col items-center justify-center bg-white">
              <Code128BarcodeSvg
                value={combinedBarcode}
                heightPx={settings.codeMode === 'BARCODE_ONLY' ? 33 : 29}
                maxWidthMm={settings.codeMode === 'BARCODE_ONLY' ? 63.5 : 45.0}
              />
              <div
                style={{ WebkitTextStroke: secondaryStroke }}
                className="font-mono text-[6.9pt] font-black tracking-widest text-center leading-none mt-[0.45mm] text-black break-all max-w-full"
              >
                {combinedBarcode}
              </div>
            </div>
          )}

          {(settings.codeMode === 'BARCODE_AND_QR' ||
            settings.codeMode === 'QR_ONLY') && (
            <div
              className={`flex items-center gap-[2.5mm] ${
                settings.codeMode === 'QR_ONLY' ? 'w-full min-w-0' : 'shrink-0'
              }`}
            >
              <QrCodeSvg
                value={qrPayload}
                sizePx={settings.codeMode === 'QR_ONLY' ? 56 : 42}
              />
              {settings.codeMode === 'QR_ONLY' && (
                <div
                  style={{ WebkitTextStroke: secondaryStroke }}
                  className="font-mono text-[7.4pt] font-extrabold leading-tight text-black min-w-0 flex-1"
                >
                  <div className="font-black text-[8.8pt] tracking-tight break-all">
                    {combinedBarcode}
                  </div>
                  <div className="text-[6.3pt] mt-[0.25mm] break-all">
                    SC: {item.stockCode || item.partNumber} · WH: {item.warehouse}
                  </div>
                  <div className="text-[6.3pt] break-all">
                    RAK: {item.rackLocation}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
