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
    STOCK_CLASS_MAX: 40,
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

export type LabelSizePresetId = '70x50' | '150x100';

export const LABEL_SIZE_PRESETS: Record<
  LabelSizePresetId,
  {
    id: LabelSizePresetId;
    label: string;
    shortLabel: string;
    widthMm: number;
    heightMm: number;
    gapMm: number;
    desc: string;
  }
> = {
  '70x50': {
    id: '70x50',
    label: 'Standar 70 × 50 mm',
    shortLabel: '70×50 mm',
    widthMm: 70,
    heightMm: 50,
    gapMm: 3,
    desc: 'Label standar bin & rak kecil (Lebar 70mm × Tinggi 50mm)',
  },
  '150x100': {
    id: '150x100',
    label: 'Besar 150 × 100 mm',
    shortLabel: '150×100 mm',
    widthMm: 150,
    heightMm: 100,
    gapMm: 3,
    desc: 'Format besar (Lebar 150mm × Tinggi 100mm) · Stock Code & Deskripsi diperbesar',
  },
};

export function isLargeLabelFormat(settings: Pick<ThermalLabelSettings, 'widthMm' | 'heightMm'>): boolean {
  return settings.widthMm >= 120 || settings.heightMm >= 80;
}

export type PartCategory =
  | 'Mechanical'
  | 'Electrical'
  | 'Fastener'
  | 'Raw Material'
  | 'Packaging'
  | 'Sparepart';

export type PartUnit = 'PCS' | 'BOX' | 'SET' | 'KG' | 'ROLL' | 'PACK' | 'LTR' | 'MTR';

export const STANDARD_WAREHOUSES: string[] = [
  'LBR1',
  'SPT1',
  'IDMG',
];

export const ALL_WAREHOUSES_CODE = 'ALL WH';

export function isAllWarehousesAssignment(raw?: string | null): boolean {
  const clean = (raw || '').trim().toUpperCase();
  return clean === 'ALL WH' || clean === 'ALL' || clean === 'ALL_WH';
}

/**
 * Ensures any physical warehouse string (for parts, labels, barcodes, transactions) resolves strictly
 * to one of the 3 valid physical warehouses: LBR1, SPT1, or IDMG.
 */
export function normalizeWarehouseCode(raw?: string | null): string {
  const clean = (raw || '').trim().toUpperCase();
  if (clean === 'LBR1') return 'LBR1';
  if (clean === 'SPT1' || clean === 'WH-AGM02' || clean === 'WH-KM101') return 'SPT1';
  if (clean === 'IDMG' || clean === 'WH-AGM03' || clean === 'WH-BUNATI') return 'IDMG';
  return 'LBR1';
}

/**
 * Normalizes a staff account's assigned warehouse:
 * - ADMIN accounts may be assigned to 'ALL WH' (full access across all warehouses) or a specific warehouse.
 * - STOREMAN accounts are strictly restricted to a single physical warehouse (LBR1, SPT1, or IDMG).
 */
export function normalizeAssignedWarehouse(
  raw?: string | null,
  role?: UserRole
): string {
  if (role === 'ADMIN' && isAllWarehousesAssignment(raw)) {
    return ALL_WAREHOUSES_CODE;
  }
  return normalizeWarehouseCode(raw);
}

/**
 * Builds the barcode value by concatenating Stock Code and Warehouse WITHOUT ANY SPACES.
 */
export function buildCombinedBarcode(stockCode: string, warehouse: string): string {
  const cleanStock = (stockCode || '').replace(/\s+/g, '').trim();
  const cleanWh = (warehouse || '').replace(/\s+/g, '').trim();
  const combined = `${cleanStock}${cleanWh}`;
  return (combined || 'SC001LBR1').slice(0, BLUEPRINT_CONSTRAINTS.PART.BARCODE_MAX);
}

export interface PartRecord {
  id: string;
  stockCode: string;
  stockClass: string;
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
  stockClass?: string;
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
  stockClass: string;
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
  widthMm: number;       // Default: 70 (Standar 70x50) or 150 (Besar 150x100)
  heightMm: number;      // Default: 50 (Standar 70x50) or 100 (Besar 150x100)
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

export interface TransactionItemSnapshot {
  stockCode: string;
  stockClass: string;
  partNumber: string;
  partName: string;
  warehouse: string;
  rackLocation: string;
  qtyPerLabel: number;
  unit: string;
  lotNumber: string;
  copies: number;
  qcStatus: 'PASSED' | 'INSPECTED' | 'HOLD';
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
  stockClass?: string;
  warehouse?: string;
  itemsPayload?: string;
  lotNumber: string;
  qtyPerLabel: number;
  unit: string;
  rackLocation: string;
  itemsSummary: string;
  partNumbers: string[];
  ownerId: string;
  createdAt?: Timestamp;
}

/**
 * Extracts the official warehouse code (LBR1, SPT1, IDMG) for a transaction,
 * supporting both explicit `warehouse` field and legacy `itemsSummary` tags like `[SPT1]`.
 */
export function extractTransactionWarehouse(
  trx: Pick<LabelTransactionRecord, 'warehouse' | 'itemsSummary' | 'itemsPayload'>
): string {
  if (trx.warehouse && trx.warehouse.trim()) {
    return normalizeWarehouseCode(trx.warehouse);
  }
  if (trx.itemsPayload) {
    try {
      const parsed = JSON.parse(trx.itemsPayload) as Partial<TransactionItemSnapshot>[];
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.warehouse) {
        return normalizeWarehouseCode(parsed[0].warehouse);
      }
    } catch {
      // Ignore parse error
    }
  }
  const summaryMatch = (trx.itemsSummary || '').match(/\[(LBR1|SPT1|IDMG)\]/i);
  if (summaryMatch && summaryMatch[1]) {
    return normalizeWarehouseCode(summaryMatch[1]);
  }
  return 'LBR1';
}

/**
 * Serializes queue items into a bounded JSON string (<= 58 KB) for Firestore storage.
 */
export function serializeTransactionItems(queue: LabelQueueItem[]): string {
  const snapshots: TransactionItemSnapshot[] = [];
  let charBudget = 2;
  const MAX_CHARS = 58000;

  for (const item of queue) {
    const snap: TransactionItemSnapshot = {
      stockCode: (item.stockCode || item.partNumber || 'SC-001').slice(0, 60),
      stockClass: (item.stockClass || '-').trim().toUpperCase().slice(0, 40) || '-',
      partNumber: (item.partNumber || item.stockCode || 'PRT-001').slice(0, 60),
      partName: (item.partName || 'Komponen').slice(0, 160),
      warehouse: normalizeWarehouseCode(item.warehouse),
      rackLocation: (item.rackLocation || 'RAK-A01').slice(0, 40),
      qtyPerLabel: Math.min(1000000, Math.max(1, Math.round(item.qtyPerLabel || 1))),
      unit: (item.unit || 'PCS').slice(0, 20),
      lotNumber: (item.lotNumber || 'DOC-01').slice(0, 60),
      copies: Math.min(100, Math.max(1, Math.round(item.copies || 1))),
      qcStatus:
        item.qcStatus === 'HOLD'
          ? 'HOLD'
          : item.qcStatus === 'INSPECTED'
          ? 'INSPECTED'
          : 'PASSED',
    };
    const serialized = JSON.stringify(snap);
    if (charBudget + serialized.length + 2 > MAX_CHARS && snapshots.length > 0) {
      break;
    }
    snapshots.push(snap);
    charBudget += serialized.length + 1;
  }

  return JSON.stringify(snapshots);
}

/**
 * Resolves all selectable items inside a transaction record so users can choose specific items to reprint.
 * Works for both new transactions (`itemsPayload`) and legacy transactions (`itemsSummary` + `partNumbers` + Master Part lookup).
 */
export function resolveTransactionItems(
  trx: LabelTransactionRecord,
  parts: PartRecord[]
): TransactionItemSnapshot[] {
  const trxWh = extractTransactionWarehouse(trx);

  // 1. Prefer exact saved item snapshots when present
  if (trx.itemsPayload) {
    try {
      const parsed = JSON.parse(trx.itemsPayload) as Partial<TransactionItemSnapshot>[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((raw) => {
          const sc = String(raw.stockCode || raw.partNumber || trx.primaryPartNumber || 'SC-001');
          const pn = String(raw.partNumber || sc);
          return {
            stockCode: sc,
            stockClass: String(raw.stockClass || trx.stockClass || '-').toUpperCase(),
            partNumber: pn,
            partName: String(raw.partName || trx.primaryPartName || 'Komponen'),
            warehouse: normalizeWarehouseCode(raw.warehouse || trxWh),
            rackLocation: String(raw.rackLocation || trx.rackLocation || 'RAK-A01'),
            qtyPerLabel: Math.max(1, Math.round(Number(raw.qtyPerLabel) || trx.qtyPerLabel || 1)),
            unit: String(raw.unit || trx.unit || 'PCS').toUpperCase(),
            lotNumber: String(raw.lotNumber || trx.lotNumber || 'DOC-01'),
            copies: Math.min(100, Math.max(1, Math.round(Number(raw.copies) || 1))),
            qcStatus:
              raw.qcStatus === 'HOLD'
                ? 'HOLD'
                : raw.qcStatus === 'INSPECTED'
                ? 'INSPECTED'
                : 'PASSED',
          };
        });
      }
    } catch {
      // Fallback to summary / partNumbers parsing below
    }
  }

  // 2. Legacy fallback: parse pipe-separated `itemsSummary` entries (e.g. "SC-100 [LBR1] (2x 25 PCS)")
  const summarySegments = (trx.itemsSummary || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  if (summarySegments.length > 0) {
    const parsedFromSummary: TransactionItemSnapshot[] = [];
    for (let i = 0; i < summarySegments.length; i++) {
      const seg = summarySegments[i];
      const match = seg.match(
        /^(.+?)\s*(?:\[([^\]]+)\])?\s*\((\d+)x\s+(\d+)\s+([^)]+)\)/i
      );
      const codeFromSeg = match ? match[1].trim() : (trx.partNumbers[i] || trx.primaryPartNumber);
      const whFromSeg = match && match[2] ? normalizeWarehouseCode(match[2]) : trxWh;
      const copiesFromSeg = match ? Math.min(100, Math.max(1, Number(match[3]) || 1)) : 1;
      const qtyFromSeg = match ? Math.max(1, Number(match[4]) || trx.qtyPerLabel || 1) : (trx.qtyPerLabel || 1);
      const unitFromSeg = match ? match[5].trim().toUpperCase() : (trx.unit || 'PCS');

      const pNoCandidate = trx.partNumbers[i] || codeFromSeg;
      const masterMatch = parts.find(
        (p) =>
          p.stockCode.toLowerCase() === codeFromSeg.toLowerCase() ||
          p.partNumber.toLowerCase() === codeFromSeg.toLowerCase() ||
          p.partNumber.toLowerCase() === pNoCandidate.toLowerCase()
      );

      parsedFromSummary.push({
        stockCode: masterMatch?.stockCode || codeFromSeg || trx.primaryPartNumber,
        stockClass: masterMatch?.stockClass || trx.stockClass || '-',
        partNumber: masterMatch?.partNumber || pNoCandidate || codeFromSeg,
        partName:
          masterMatch?.partName ||
          (i === 0 ? trx.primaryPartName : `Part ${codeFromSeg}`),
        warehouse: whFromSeg,
        rackLocation: masterMatch?.rackLocation || trx.rackLocation || 'RAK-A01',
        qtyPerLabel: qtyFromSeg,
        unit: unitFromSeg,
        lotNumber: trx.lotNumber || 'DOC-01',
        copies: copiesFromSeg,
        qcStatus: 'PASSED',
      });
    }
    if (parsedFromSummary.length > 0) {
      return parsedFromSummary;
    }
  }

  // 3. Final fallback: build from `partNumbers` or primary item
  const codes = trx.partNumbers.length > 0 ? trx.partNumbers : [trx.primaryPartNumber];
  return codes.map((code, i) => {
    const masterMatch = parts.find(
      (p) =>
        p.partNumber.toLowerCase() === code.toLowerCase() ||
        p.stockCode.toLowerCase() === code.toLowerCase()
    );
    return {
      stockCode: masterMatch?.stockCode || code,
      stockClass: masterMatch?.stockClass || trx.stockClass || '-',
      partNumber: masterMatch?.partNumber || code,
      partName:
        masterMatch?.partName || (i === 0 ? trx.primaryPartName : `Part ${code}`),
      warehouse: masterMatch?.warehouse ? normalizeWarehouseCode(masterMatch.warehouse) : trxWh,
      rackLocation: masterMatch?.rackLocation || trx.rackLocation || 'RAK-A01',
      qtyPerLabel: masterMatch?.standardPack || trx.qtyPerLabel || 1,
      unit: masterMatch?.unit || trx.unit || 'PCS',
      lotNumber: trx.lotNumber || 'DOC-01',
      copies: Math.max(
        1,
        Math.round(trx.totalLabelsPrinted / Math.max(1, codes.length))
      ),
      qcStatus: 'PASSED',
    };
  });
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

  const cleanStockClass =
    (raw.stockClass || '-')
      .trim()
      .toUpperCase()
      .slice(0, BLUEPRINT_CONSTRAINTS.PART.STOCK_CLASS_MAX) || '-';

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

  const cleanWarehouse = normalizeWarehouseCode(raw.warehouse || raw.supplier);

  // Barcode is always StockCode + Warehouse without spaces
  const cleanBarcode = buildCombinedBarcode(cleanStockCode, cleanWarehouse);

  return {
    stockCode: cleanStockCode,
    stockClass: cleanStockClass,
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

export type UserRole = 'ADMIN' | 'STOREMAN';

export interface RolePermissionMatrix {
  canPrintLabels: boolean;
  canUploadExcelQueue: boolean;
  canChangeThermalSettings: boolean;
  canViewMasterParts: boolean;
  canCreateMasterPart: boolean;
  canEditMasterPart: boolean;
  canDeleteMasterPart: boolean;
  canViewTransactions: boolean;
  canDeleteTransactions: boolean;
}

export const ADMIN_ALL_PERMISSIONS: RolePermissionMatrix = {
  canPrintLabels: true,
  canUploadExcelQueue: true,
  canChangeThermalSettings: true,
  canViewMasterParts: true,
  canCreateMasterPart: true,
  canEditMasterPart: true,
  canDeleteMasterPart: true,
  canViewTransactions: true,
  canDeleteTransactions: true,
};

export const DEFAULT_STOREMAN_PERMISSIONS: RolePermissionMatrix = {
  canPrintLabels: true,
  canUploadExcelQueue: true,
  canChangeThermalSettings: true,
  canViewMasterParts: true,
  canCreateMasterPart: false,
  canEditMasterPart: false,
  canDeleteMasterPart: false,
  canViewTransactions: true,
  canDeleteTransactions: false,
};

export interface StaffAccountRecord {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  pinCode: string;
  warehouseAssigned: string;
  active: boolean;
  mustResetPassword?: boolean;
  activeSessionToken?: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffAccountInput {
  username: string;
  fullName: string;
  role: UserRole;
  pinCode: string;
  warehouseAssigned: string;
  active: boolean;
  mustResetPassword?: boolean;
}

export interface ActiveStaffSession {
  username: string;
  fullName: string;
  role: UserRole;
  warehouseAssigned: string;
  authMode: 'GOOGLE' | 'STAFF_PIN';
  sessionToken?: string;
}

export const DEFAULT_STAFF_ACCOUNTS: StaffAccountRecord[] = [
  {
    id: 'default-admin-main',
    username: 'admin',
    fullName: 'Administrator Utama AGM',
    role: 'ADMIN',
    pinCode: 'admin123',
    warehouseAssigned: ALL_WAREHOUSES_CODE,
    active: true,
    ownerId: 'system',
  },
  {
    id: 'default-storeman-main',
    username: 'storeman',
    fullName: 'Petugas Storeman Gudang LBR1',
    role: 'STOREMAN',
    pinCode: 'storeman123',
    warehouseAssigned: 'LBR1',
    active: true,
    ownerId: 'system',
  },
  {
    id: 'default-admin-1',
    username: 'admin.agm',
    fullName: 'Supervisor Admin Gudang AGM',
    role: 'ADMIN',
    pinCode: 'admin123',
    warehouseAssigned: 'LBR1',
    active: true,
    ownerId: 'system',
  },
  {
    id: 'default-storeman-1',
    username: 'storeman.agm',
    fullName: 'Storeman Logistik SPT1',
    role: 'STOREMAN',
    pinCode: 'storeman123',
    warehouseAssigned: 'SPT1',
    active: true,
    ownerId: 'system',
  },
];

