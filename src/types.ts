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

export const STANDARD_WAREHOUSES: string[] = [
  'LBR1',
  'SPT1',
  'IDMG',
];

/**
 * Ensures any warehouse string (including legacy cached values) resolves strictly to one of the 3 valid warehouses: LBR1, SPT1, or IDMG.
 */
export function normalizeWarehouseCode(raw?: string | null): string {
  const clean = (raw || '').trim().toUpperCase();
  if (clean === 'LBR1') return 'LBR1';
  if (clean === 'SPT1' || clean === 'WH-AGM02' || clean === 'WH-KM101') return 'SPT1';
  if (clean === 'IDMG' || clean === 'WH-AGM03' || clean === 'WH-BUNATI') return 'IDMG';
  return 'LBR1';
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

  const cleanWarehouse = normalizeWarehouseCode(raw.warehouse || raw.supplier);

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
    warehouseAssigned: 'LBR1',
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

