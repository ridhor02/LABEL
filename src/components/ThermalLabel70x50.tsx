import React from 'react';
import {
  buildCombinedBarcode,
  isLargeLabelFormat,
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
 * Renders a Landscape thermal label tailored for PT Antang Gunung Meratus supporting 2 official formats:
 * 1. Standard Format: 70mm x 50mm (compact high-clarity bin/rack label)
 * 2. Large Format: 150mm x 100mm (pallet/carton/large bin label with significantly enlarged STOCK CODE & DESCRIPTION)
 *
 * Typography uses Montserrat & Plus Jakarta Sans (clean round hollow '0' with no dot or slash)
 * so thermal ink never bleeds inside '0' to look like '8'. All label formats include STOCK CLASS.
 */
export const ThermalLabel70x50: React.FC<ThermalLabel70x50Props> = ({
  item,
  settings,
  copyNumber = 1,
  totalCopies = 1,
}) => {
  const isLarge = isLargeLabelFormat(settings);
  const combinedBarcode = buildCombinedBarcode(
    item.stockCode || item.partNumber,
    item.warehouse
  );
  const qrPayload = combinedBarcode;
  const stockClassText = (item.stockClass || '-').trim().toUpperCase() || '-';

  const darkness = settings.thermalDarkness || 'PEKAT_TEBAL';

  // Balanced stroke weights keep the wide hollow center of '0' completely open without thermal ink bleed into '8'
  const borderPx = isLarge
    ? darkness === 'ULTRA_PEKAT'
      ? '4px'
      : darkness === 'PEKAT_TEBAL'
      ? '3px'
      : '2px'
    : darkness === 'ULTRA_PEKAT'
    ? '2.5px'
    : darkness === 'PEKAT_TEBAL'
    ? '2px'
    : '1.5px';

  const primaryStroke = isLarge
    ? darkness === 'ULTRA_PEKAT'
      ? '0.55px #000000'
      : darkness === 'PEKAT_TEBAL'
      ? '0.32px #000000'
      : '0px #000000'
    : darkness === 'ULTRA_PEKAT'
    ? '0.35px #000000'
    : darkness === 'PEKAT_TEBAL'
    ? '0.2px #000000'
    : '0px #000000';

  const secondaryStroke = isLarge
    ? darkness === 'ULTRA_PEKAT'
      ? '0.32px #000000'
      : darkness === 'PEKAT_TEBAL'
      ? '0.18px #000000'
      : '0px #000000'
    : darkness === 'ULTRA_PEKAT'
    ? '0.22px #000000'
    : darkness === 'PEKAT_TEBAL'
    ? '0.12px #000000'
    : '0px #000000';

  const headerInvertStroke = isLarge
    ? darkness === 'ULTRA_PEKAT'
      ? '0.35px #ffffff'
      : darkness === 'PEKAT_TEBAL'
      ? '0.18px #ffffff'
      : '0px #ffffff'
    : darkness === 'ULTRA_PEKAT'
    ? '0.25px #ffffff'
    : darkness === 'PEKAT_TEBAL'
    ? '0.12px #ffffff'
    : '0px #ffffff';

  const scText = item.stockCode || item.partNumber || '';
  const nameLen = (item.partName || '').length;
  const rackLen = (item.rackLocation || '').length;

  // =========================================================================
  // LARGE FORMAT: 150mm × 100mm (Enlarged STOCK CODE & DESCRIPTION + STOCK CLASS)
  // =========================================================================
  if (isLarge) {
    const largeScFontSize =
      scText.length > 18
        ? '18pt'
        : scText.length > 14
        ? '21.5pt'
        : scText.length > 10
        ? '25pt'
        : '28pt';

    const largeDescFontSize =
      nameLen > 105
        ? '13pt'
        : nameLen > 75
        ? '15pt'
        : nameLen > 45
        ? '17.5pt'
        : '20pt';

    const largeRackFontSize =
      rackLen > 14 ? '13.5pt' : rackLen > 10 ? '15.5pt' : '18pt';

    return (
      <div
        style={{
          width: `${settings.widthMm}mm`,
          height: `${settings.heightMm}mm`,
          padding: '2.2mm 2.8mm',
          boxSizing: 'border-box',
          backgroundColor: '#ffffff',
          color: '#000000',
          WebkitFontSmoothing: 'none',
          MozOsxFontSmoothing: 'grayscale',
          textRendering: 'geometricPrecision',
        }}
        className="bg-white text-black font-label-desc select-none flex flex-col justify-between overflow-hidden"
      >
        {/* Outer Solid Black Frame */}
        <div
          style={{ border: `${borderPx} solid #000000` }}
          className="w-full h-full flex flex-col justify-between overflow-hidden bg-white"
        >
          {/* 1. Compact Header Strip */}
          <div
            style={{
              borderBottom: `${borderPx} solid #000000`,
              backgroundColor: settings.invertHeaderBlock ? '#000000' : '#ffffff',
              color: settings.invertHeaderBlock ? '#ffffff' : '#000000',
              WebkitTextStroke: settings.invertHeaderBlock
                ? headerInvertStroke
                : secondaryStroke,
            }}
            className="flex items-center justify-between px-[3mm] py-[1.2mm] shrink-0"
          >
            <span className="font-label-code font-bold text-[12.5pt] leading-none tracking-wide uppercase truncate">
              PT ANTANG GUNUNG MERATUS
            </span>

            <div className="flex items-center gap-[2.5mm] shrink-0">
              {settings.showQcBadge && (
                <span
                  style={{
                    border: settings.invertHeaderBlock
                      ? '2px solid #ffffff'
                      : '2px solid #000000',
                  }}
                  className="font-label-code font-bold text-[10pt] leading-none px-[2mm] py-[0.5mm] uppercase"
                >
                  {item.qcStatus}
                </span>
              )}
              {settings.showCopyIndex && (
                <span className="font-label-code font-bold text-[11.5pt] leading-none">
                  #{copyNumber}/{totalCopies}
                </span>
              )}
            </div>
          </div>

          {/* 2. Hero STOCK CODE (Enlarged) & LOKASI RAK Split */}
          <div
            style={{ borderBottom: `${borderPx} solid #000000` }}
            className="grid grid-cols-12 text-black shrink-0"
          >
            {/* Left 8 Cols: Extra-Large STOCK CODE + Part Number */}
            <div
              style={{ borderRight: `${borderPx} solid #000000` }}
              className="col-span-8 px-[3mm] py-[1.4mm] flex flex-col justify-center min-w-0"
            >
              <span
                style={{ WebkitTextStroke: secondaryStroke }}
                className="font-label-code font-bold text-[8.5pt] uppercase leading-none tracking-wider"
              >
                STOCK CODE:
              </span>
              <div
                style={{
                  WebkitTextStroke: primaryStroke,
                  fontSize: largeScFontSize,
                  letterSpacing: '0.015em',
                }}
                className="font-label-code font-bold leading-[1.06] text-black break-all mt-[0.6mm]"
              >
                {scText}
              </div>
              <div
                style={{
                  WebkitTextStroke: secondaryStroke,
                  letterSpacing: '0.02em',
                }}
                className="font-label-code font-bold text-[11pt] leading-tight text-black break-all mt-[0.6mm]"
              >
                PN: {item.partNumber}
              </div>
            </div>

            {/* Right 4 Cols: BIN LOCATION */}
            <div className="col-span-4 px-[2.8mm] py-[1.4mm] flex flex-col justify-center bg-white min-w-0">
              <div
                style={{ WebkitTextStroke: secondaryStroke }}
                className="font-label-code font-bold text-[8.5pt] uppercase leading-none"
              >
                BIN LOCATION:
              </div>
              <div
                style={{
                  WebkitTextStroke: primaryStroke,
                  fontSize: largeRackFontSize,
                  letterSpacing: '0.02em',
                }}
                className="font-label-code font-bold leading-[1.1] text-black break-all mt-[0.8mm]"
              >
                {settings.showRackLocation ? item.rackLocation : '-'}
              </div>
              <div
                style={{ WebkitTextStroke: secondaryStroke }}
                className="font-label-code font-bold text-[9.5pt] leading-none mt-[1mm]"
              >
                TGL: {item.prodDate}
              </div>
            </div>
          </div>

          {/* 3. Hero Full-Width Enlarged NAMA BARANG / DESCRIPTION */}
          <div
            style={{ borderBottom: `${borderPx} solid #000000` }}
            className="px-[3mm] py-[1.6mm] flex-1 flex flex-col justify-center min-h-0"
          >
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-label-code font-bold text-[8.5pt] uppercase leading-none text-black tracking-wider"
            >
              NAMA BARANG / DESKRIPSI:
            </div>
            <div
              style={{
                WebkitTextStroke: secondaryStroke,
                fontSize: largeDescFontSize,
              }}
              className="font-label-desc font-bold leading-[1.14] text-black line-clamp-3 break-words mt-[0.8mm]"
            >
              {item.partName}
            </div>
          </div>

          {/* 4. 4-Column Data Strip: WAREHOUSE | STOCK CLASS | QTY / ISI | NO DOCUMENT NUMBER */}
          <div
            style={{
              borderBottom: `${borderPx} solid #000000`,
              gridTemplateColumns: '21% 24% 19% 36%',
            }}
            className="grid text-black shrink-0"
          >
            <div
              style={{ borderRight: `${borderPx} solid #000000` }}
              className="px-[2mm] py-[1.2mm] min-w-0"
            >
              <div
                style={{ WebkitTextStroke: secondaryStroke }}
                className="font-label-code font-bold text-[7.5pt] tracking-tight uppercase leading-none whitespace-nowrap"
              >
                WAREHOUSE
              </div>
              <div
                style={{
                  WebkitTextStroke: primaryStroke,
                  letterSpacing: '0.015em',
                }}
                className="font-label-code font-bold text-[14.5pt] leading-tight mt-[0.6mm] break-all"
              >
                {settings.showSupplier ? item.warehouse : '-'}
              </div>
            </div>

            <div
              style={{ borderRight: `${borderPx} solid #000000` }}
              className="px-[2mm] py-[1.2mm] min-w-0"
            >
              <div
                style={{ WebkitTextStroke: secondaryStroke }}
                className="font-label-code font-bold text-[7.5pt] tracking-tight uppercase leading-none whitespace-nowrap"
              >
                STOCK CLASS
              </div>
              <div
                style={{
                  WebkitTextStroke: primaryStroke,
                  letterSpacing: '0.015em',
                }}
                className="font-label-code font-bold text-[14.5pt] leading-tight mt-[0.6mm] break-all"
              >
                {stockClassText}
              </div>
            </div>

            <div
              style={{ borderRight: `${borderPx} solid #000000` }}
              className="px-[2mm] py-[1.2mm] min-w-0"
            >
              <div
                style={{ WebkitTextStroke: secondaryStroke }}
                className="font-label-code font-bold text-[7.5pt] tracking-tight uppercase leading-none whitespace-nowrap"
              >
                QTY / ISI
              </div>
              <div
                style={{
                  WebkitTextStroke: primaryStroke,
                  letterSpacing: '0.015em',
                }}
                className="font-label-code font-bold text-[14pt] leading-tight mt-[0.6mm] truncate"
              >
                {item.qtyPerLabel}{' '}
                <span className="text-[10.5pt]">{item.unit}</span>
              </div>
            </div>

            <div className="px-[2mm] py-[1.2mm] min-w-0">
              <div
                style={{ WebkitTextStroke: secondaryStroke }}
                className="font-label-code font-bold text-[7.5pt] tracking-tight uppercase leading-none whitespace-nowrap"
              >
                NO DOCUMENT NUMBER
              </div>
              <div
                style={{
                  WebkitTextStroke: primaryStroke,
                  letterSpacing: '0.015em',
                }}
                className="font-label-code font-bold text-[13pt] leading-tight mt-[0.6mm] break-all"
              >
                {item.lotNumber}
              </div>
            </div>
          </div>

          {/* 5. Bottom High-Clarity Barcode / QR Zone */}
          <div className="px-[3mm] py-[1.4mm] flex items-center justify-between gap-[4mm] shrink-0 min-h-[24mm] bg-white">
            {(settings.codeMode === 'BARCODE_AND_QR' ||
              settings.codeMode === 'BARCODE_ONLY') && (
              <div className="flex-1 min-w-0 flex flex-col items-center justify-center bg-white">
                <Code128BarcodeSvg
                  value={combinedBarcode}
                  heightPx={settings.codeMode === 'BARCODE_ONLY' ? 66 : 58}
                  maxWidthMm={settings.codeMode === 'BARCODE_ONLY' ? 136 : 102}
                />
                <div
                  style={{
                    WebkitTextStroke: secondaryStroke,
                    letterSpacing: '0.06em',
                  }}
                  className="font-label-code text-[12.5pt] font-bold text-center leading-none mt-[1.2mm] text-black break-all max-w-full"
                >
                  {combinedBarcode}
                </div>
              </div>
            )}

            {(settings.codeMode === 'BARCODE_AND_QR' ||
              settings.codeMode === 'QR_ONLY') && (
              <div
                className={`flex items-center gap-[5mm] ${
                  settings.codeMode === 'QR_ONLY' ? 'w-full min-w-0' : 'shrink-0'
                }`}
              >
                <QrCodeSvg
                  value={qrPayload}
                  sizePx={settings.codeMode === 'QR_ONLY' ? 92 : 76}
                />
                {settings.codeMode === 'QR_ONLY' && (
                  <div
                    style={{ WebkitTextStroke: secondaryStroke }}
                    className="font-label-code text-[12pt] font-bold leading-snug text-black min-w-0 flex-1"
                  >
                    <div
                      style={{
                        WebkitTextStroke: primaryStroke,
                        letterSpacing: '0.04em',
                      }}
                      className="font-bold text-[16pt] break-all"
                    >
                      {combinedBarcode}
                    </div>
                    <div className="text-[11pt] mt-[0.6mm] break-all">
                      SC: {scText} · WH: {item.warehouse} · CLASS: {stockClassText}
                    </div>
                    <div className="text-[11pt] break-all">
                      BIN: {item.rackLocation}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STANDARD FORMAT: 70mm × 50mm (Landscape) with STOCK CLASS & Clean Round-Zero Font
  // =========================================================================
  const partNameFontSize =
    nameLen > 75 ? '6.0pt' : nameLen > 45 ? '6.8pt' : '7.7pt';

  const scFontSize =
    scText.length > 16 ? '7.8pt' : scText.length > 12 ? '9.0pt' : '10.0pt';

  const rackFontSize =
    rackLen > 14 ? '7.2pt' : rackLen > 10 ? '8.2pt' : '9.2pt';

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
      className="bg-white text-black font-label-desc select-none flex flex-col justify-between overflow-hidden"
    >
      {/* Outer Solid Black Frame */}
      <div
        style={{
          border: `${borderPx} solid #000000`,
        }}
        className="w-full h-full flex flex-col justify-between overflow-hidden bg-white"
      >
        {/* 1. Top Header Strip: PT ANTANG GUNUNG MERATUS */}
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
          <span className="font-label-code font-bold text-[7.2pt] leading-none tracking-tight uppercase truncate">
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
                className="font-label-code font-bold text-[5.7pt] leading-none px-[0.9mm] py-[0.15mm] uppercase"
              >
                {item.qcStatus}
              </span>
            )}
            {settings.showCopyIndex && (
              <span className="font-label-code font-bold text-[6.5pt] leading-none">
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
                className="font-label-code font-bold text-[5.3pt] uppercase leading-none"
              >
                STOCK CODE:
              </span>
            </div>
            <div
              style={{
                WebkitTextStroke: primaryStroke,
                fontSize: scFontSize,
                letterSpacing: '0.01em',
              }}
              className="font-label-code font-bold leading-[1.06] text-black break-all mt-[0.1mm]"
            >
              {scText}
            </div>
            <div
              style={{
                WebkitTextStroke: secondaryStroke,
                letterSpacing: '0.015em',
              }}
              className="font-label-code font-bold text-[6.1pt] leading-tight text-black break-all mt-[0.1mm]"
            >
              PN: {item.partNumber}
            </div>
          </div>

          {/* Right 5 Cols: Dedicated High-Visibility BIN LOCATION Box */}
          <div className="col-span-5 px-[1.3mm] py-[0.35mm] flex flex-col justify-center bg-white min-w-0">
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-label-code font-bold text-[5.3pt] uppercase leading-none"
            >
              BIN LOCATION:
            </div>
            <div
              style={{
                WebkitTextStroke: primaryStroke,
                fontSize: rackFontSize,
                letterSpacing: '0.02em',
              }}
              className="font-label-code font-bold leading-[1.08] text-black break-all mt-[0.15mm]"
            >
              {settings.showRackLocation ? item.rackLocation : '-'}
            </div>
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-label-code font-bold text-[5.2pt] leading-none mt-[0.15mm]"
            >
              TGL: {item.prodDate}
            </div>
          </div>
        </div>

        {/* 3. Full-Width NAMA BARANG Section */}
        <div
          style={{
            borderBottom: `${borderPx} solid #000000`,
          }}
          className="px-[1.4mm] py-[0.35mm] shrink-0"
        >
          <div
            style={{ WebkitTextStroke: secondaryStroke }}
            className="font-label-code font-bold text-[5.2pt] uppercase leading-none text-black"
          >
            NAMA BARANG / DESKRIPSI:
          </div>
          <div
            style={{
              WebkitTextStroke: secondaryStroke,
              fontSize: partNameFontSize,
            }}
            className="font-label-desc font-bold leading-[1.08] text-black line-clamp-2 break-words mt-[0.2mm]"
          >
            {item.partName}
          </div>
        </div>

        {/* 4. Middle Data Grid: WAREHOUSE | STOCK CLASS | QTY / ISI | NO DOCUMENT NUMBER */}
        <div
          style={{
            borderBottom: `${borderPx} solid #000000`,
            gridTemplateColumns: '21% 24% 19% 36%',
          }}
          className="grid text-black shrink-0"
        >
          <div
            style={{ borderRight: `${borderPx} solid #000000` }}
            className="px-[0.65mm] py-[0.35mm] min-w-0"
          >
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-label-code font-bold text-[4.1pt] tracking-tighter uppercase leading-none whitespace-nowrap"
            >
              WAREHOUSE
            </div>
            <div
              style={{
                WebkitTextStroke: primaryStroke,
                letterSpacing: '0.01em',
              }}
              className="font-label-code font-bold text-[7.3pt] leading-tight mt-[0.15mm] break-all"
            >
              {settings.showSupplier ? item.warehouse : '-'}
            </div>
          </div>

          <div
            style={{ borderRight: `${borderPx} solid #000000` }}
            className="px-[0.65mm] py-[0.35mm] min-w-0"
          >
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-label-code font-bold text-[4.1pt] tracking-tighter uppercase leading-none whitespace-nowrap"
            >
              STOCK CLASS
            </div>
            <div
              style={{
                WebkitTextStroke: primaryStroke,
                letterSpacing: '0.01em',
              }}
              className="font-label-code font-bold text-[7.3pt] leading-tight mt-[0.15mm] break-all"
            >
              {stockClassText}
            </div>
          </div>

          <div
            style={{ borderRight: `${borderPx} solid #000000` }}
            className="px-[0.65mm] py-[0.35mm] min-w-0"
          >
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-label-code font-bold text-[4.1pt] tracking-tighter uppercase leading-none whitespace-nowrap"
            >
              QTY / ISI
            </div>
            <div
              style={{
                WebkitTextStroke: primaryStroke,
                letterSpacing: '0.01em',
              }}
              className="font-label-code font-bold text-[7.2pt] leading-tight mt-[0.15mm] truncate"
            >
              {item.qtyPerLabel}{' '}
              <span className="text-[5.5pt]">{item.unit}</span>
            </div>
          </div>

          <div className="px-[0.65mm] py-[0.35mm] min-w-0">
            <div
              style={{ WebkitTextStroke: secondaryStroke }}
              className="font-label-code font-bold text-[4.1pt] tracking-tighter uppercase leading-none whitespace-nowrap"
            >
              NO DOCUMENT NUMBER
            </div>
            <div
              style={{
                WebkitTextStroke: primaryStroke,
                letterSpacing: '0.01em',
              }}
              className="font-label-code font-bold text-[6.7pt] leading-tight mt-[0.15mm] break-all"
            >
              {item.lotNumber}
            </div>
          </div>
        </div>

        {/* 5. Bottom High-Clarity Barcode / QR Code Zone */}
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
                style={{
                  WebkitTextStroke: secondaryStroke,
                  letterSpacing: '0.05em',
                }}
                className="font-label-code text-[6.7pt] font-bold text-center leading-none mt-[0.45mm] text-black break-all max-w-full"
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
                  className="font-label-code text-[7.1pt] font-bold leading-tight text-black min-w-0 flex-1"
                >
                  <div
                    style={{ letterSpacing: '0.025em' }}
                    className="font-bold text-[8.4pt] break-all"
                  >
                    {combinedBarcode}
                  </div>
                  <div className="text-[6.0pt] mt-[0.25mm] break-all">
                    SC: {scText} · WH: {item.warehouse}
                  </div>
                  <div className="text-[6.0pt] break-all">
                    CLASS: {stockClassText} · BIN: {item.rackLocation}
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
