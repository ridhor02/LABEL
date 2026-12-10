import { Timestamp } from 'firebase/firestore';

/**
 * Verbatim validation constants synchronized with firebase-blueprint.json & firestore.rules
 */
export const BLUEPRINT_CONSTRAINTS = {
  ID_MAX_LEN: 128,
  ID_REGEX: /^[a-zA-Z0-9_\-]+$/,
  PART: {
    STOCK_CODE_MIN: 1,
    STOCK_CODE_MAX: 60,
    PART_NUMBER_MIN: 1,
    PART_NUMBER_MAX: 60,
    PART_NUMBER_REGEX: /^[A-Za-z0-9_.\-/ ]+$/,
    PART_NAME_MIN: 1,
    PART_NAME_MAX: 160,
    CATEGORY_MIN: 1,
    CATEGORY_MAX: 60,
    UNIT_MIN: 1,
    UNIT_MAX: 20,
    STANDARD_PACK_MIN: 1,
    STANDARD_PACK_MAX: 1000000,
    RACK_MIN: 1,
    RACK_MAX: 40,
    WAREHOUSE_MIN: 1,
    WAREHOUSE_MAX: 80,
    BARCODE_MIN: 1,
    BARCODE_MAX: 100,
  },
  TRANSACTION: {
    CODE_MAX: 50,
    OPERATOR_MAX: 60,
    REFERENCE_MAX: 60,
    LOT_MAX: 60,
    SUMMARY_MAX: 500,
    MAX_PART_NUMBERS_ARRAY: 10,
  },
} as const;

export type PartCategory =
  | 'Mechanical'
  | 'Electrical'
  | 'Fastener'
  | 'Raw Material'
  | 'Packaging'
  | 'Sparepart';

export type PartUnit = 'PCS' | 'BOX' | 'SET' | 'KG' | 'ROLL' | 'PACK' | 'LTR' | 'MTR';

/**
 * Builds the barcode value by concatenating Stock Code and Warehouse WITHOUT ANY SPACES.
 */
export function buildCombinedBarcode(stockCode: string, warehouse: string): string {
  const cleanStock = (stockCode || '').replace(/\s+/g, '').trim();
  const cleanWh = (warehouse || '').replace(/\s+/g, '').trim();
  const combined = `${cleanStock}${cleanWh}`;
  return (combined || 'SC001WH01').slice(0, BLUEPRINT_CONSTRAINTS.PART.BARCODE_MAX);
}

export interface PartRecord {
  id: string;
  stockCode: string;
  partNumber: string;
  partName: string;
  category: string;
  unit: string;
  standardPack: number;
  rackLocation: string;
  warehouse: string;
  supplier: string; // Stored for Firestore backward compatibility (mirrors warehouse)
  barcodeValue: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PartInput {
  stockCode: string;
  partNumber: string;
  partName: string;
  category: string;
  unit: string;
  standardPack: number;
  rackLocation: string;
  warehouse: string;
  supplier?: string;
  barcodeValue?: string;
}

export type TransactionType = 'INCOMING' | 'PRODUCTION' | 'REPACK' | 'SHIPPING';

export interface LabelQueueItem {
  queueId: string;
  stockCode: string;
  partNumber: string;
  partName: string;
  category: string;
  unit: string;
  qtyPerLabel: number;
  lotNumber: string;
  rackLocation: string;
  warehouse: string;
  barcodeValue: string;
  prodDate: string;
  qcStatus: 'PASSED' | 'INSPECTED' | 'HOLD';
  copies: number;
}

export type ThermalDarknessLevel = 'NORMAL' | 'PEKAT_TEBAL' | 'ULTRA_PEKAT';

export type ThermalOrientationMode =
  | 'LANDSCAPE_AUTO'
  | 'LANDSCAPE_70X50_LOCKED'
  | 'LANDSCAPE_ROTATE_90';

export interface ThermalLabelSettings {
  widthMm: number;       // Default: 70 (Landscape width)
  heightMm: number;      // Default: 50 (Landscape height)
  gapMm: number;         // Default: 3 (Gap pitch between labels on thermal roll)
  marginSideMm: number;  // Default: 1.5 (Backing paper left/right liner edge)
  codeMode: 'BARCODE_AND_QR' | 'BARCODE_ONLY' | 'QR_ONLY';
  showSupplier: boolean; // Toggles Warehouse visibility on label
  showRackLocation: boolean;
  showQcBadge: boolean;
  showCopyIndex: boolean; // e.g., 1/3, 2/3, 3/3
  printGapMode: 'DRIVER_GAP_SENSOR' | 'VISUAL_GAP_FEED';
  thermalDarkness: ThermalDarknessLevel;
  invertHeaderBlock: boolean;
  printOrientationMode: ThermalOrientationMode;
}

export interface LabelTransactionRecord {
  id: string;
  transactionCode: string;
  transactionType: TransactionType;
  operatorName: string;
  referenceNo: string;
  totalItems: number;
  totalLabelsPrinted: number;
  labelWidthMm: number;
  labelHeightMm: number;
  gapMm: number;
  primaryPartNumber: string;
  primaryPartName: string;
  lotNumber: string;
  qtyPerLabel: number;
  unit: string;
  rackLocation: string;
  itemsSummary: string;
  partNumbers: string[];
  ownerId: string;
  createdAt?: Timestamp;
}

export function sanitizePartInput(raw: Partial<PartInput>) {
  const cleanPartNumber =
    (raw.partNumber || raw.stockCode || 'PRT-001')
      .trim()
      .replace(/[^A-Za-z0-9_.\-/ ]/g, '-')
      .slice(0, BLUEPRINT_CONSTRAINTS.PART.PART_NUMBER_MAX) || 'PRT-001';

  const cleanStockCode =
    (raw.stockCode || cleanPartNumber)
      .trim()
      .slice(0, BLUEPRINT_CONSTRAINTS.PART.STOCK_CODE_MAX) || cleanPartNumber;

  const cleanPartName =
    (raw.partName || 'Komponen Standar')
      .trim()
      .slice(0, BLUEPRINT_CONSTRAINTS.PART.PART_NAME_MAX) || 'Komponen Standar';

  const cleanCategory =
    (raw.category || 'PT Antang Gunung Meratus')
      .trim()
      .slice(0, BLUEPRINT_CONSTRAINTS.PART.CATEGORY_MAX) ||
    'PT Antang Gunung Meratus';

  const cleanUnit =
    (raw.unit || 'PCS')
      .trim()
      .toUpperCase()
      .slice(0, BLUEPRINT_CONSTRAINTS.PART.UNIT_MAX) || 'PCS';

  const parsedPack = Math.round(Number(raw.standardPack) || 1);
  const cleanStandardPack = Math.min(
    BLUEPRINT_CONSTRAINTS.PART.STANDARD_PACK_MAX,
    Math.max(BLUEPRINT_CONSTRAINTS.PART.STANDARD_PACK_MIN, parsedPack)
  );

  const cleanRack =
    (raw.rackLocation || 'RAK-A01-01')
      .trim()
      .slice(0, BLUEPRINT_CONSTRAINTS.PART.RACK_MAX) || 'RAK-A01-01';

  const cleanWarehouse =
    (raw.warehouse || raw.supplier || 'WH-AGM01')
      .trim()
      .slice(0, BLUEPRINT_CONSTRAINTS.PART.WAREHOUSE_MAX) || 'WH-AGM01';

  // Barcode is always StockCode + Warehouse without spaces
  const cleanBarcode = buildCombinedBarcode(cleanStockCode, cleanWarehouse);

  return {
    stockCode: cleanStockCode,
    partNumber: cleanPartNumber,
    partName: cleanPartName,
    category: cleanCategory,
    unit: cleanUnit,
    standardPack: cleanStandardPack,
    rackLocation: cleanRack,
    warehouse: cleanWarehouse,
    supplier: cleanWarehouse,
    barcodeValue: cleanBarcode,
  };
}
