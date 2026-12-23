import * as XLSX from 'xlsx';
import {
  buildCombinedBarcode,
  LabelQueueItem,
  normalizeWarehouseCode,
  PartInput,
  sanitizePartInput,
} from '../types';

export const DEMO_MASTER_PARTS: PartInput[] = [
  {
    stockCode: 'SC-1002458',
    stockClass: 'A',
    partNumber: 'BRG-SKF-6204-2Z',
    partName:
      'Deep Groove Ball Bearing SKF 6204-2Z/C3 High Temp Heavy Duty Conveyor Idler Roller',
    category: 'PT Antang Gunung Meratus',
    unit: 'PCS',
    standardPack: 25,
    rackLocation: 'RAK-A01-02',
    warehouse: 'LBR1',
    barcodeValue: buildCombinedBarcode('SC-1002458', 'LBR1'),
  },
  {
    stockCode: 'SC-1003891',
    stockClass: 'S',
    partName:
      'Filter Element Hydraulic Return Line Komatsu HD785-7 High Pressure Assembly',
    partNumber: 'FLT-KMT-07063-51210',
    category: 'PT Antang Gunung Meratus',
    unit: 'PCS',
    standardPack: 10,
    rackLocation: 'RAK-B03-01',
    warehouse: 'LBR1',
    barcodeValue: buildCombinedBarcode('SC-1003891', 'LBR1'),
  },
  {
    stockCode: 'SC-1005120',
    stockClass: 'B',
    partNumber: 'BLT-HEX-M16X65-10.9',
    partName:
      'Hexagon High Tensile Structural Bolt M16 x 65mm Grade 10.9 With Heavy Hex Nut & Washer',
    category: 'PT Antang Gunung Meratus',
    unit: 'BOX',
    standardPack: 100,
    rackLocation: 'RAK-C02-04',
    warehouse: 'SPT1',
    barcodeValue: buildCombinedBarcode('SC-1005120', 'SPT1'),
  },
  {
    stockCode: 'SC-1006412',
    stockClass: 'A',
    partNumber: 'SL-NOK-TC-355510',
    partName:
      'Oil Seal Double Lip Fluoroelastomer Viton 35x55x10mm Gearbox Shaft Seal',
    category: 'PT Antang Gunung Meratus',
    unit: 'PACK',
    standardPack: 50,
    rackLocation: 'RAK-A04-03',
    warehouse: 'IDMG',
    barcodeValue: buildCombinedBarcode('SC-1006412', 'IDMG'),
  },
  {
    stockCode: 'SC-1007905',
    stockClass: 'C',
    partNumber: 'VLV-SMC-SY5120-5L',
    partName: 'Solenoid Valve 5 Port 24VDC Pneumatic Directional Control Manifold',
    category: 'PT Antang Gunung Meratus',
    unit: 'SET',
    standardPack: 5,
    rackLocation: 'RAK-B01-05',
    warehouse: 'LBR1',
    barcodeValue: buildCombinedBarcode('SC-1007905', 'LBR1'),
  },
  {
    stockCode: 'SC-1008234',
    stockClass: 'B',
    partNumber: 'CBL-NYYHY-4X2.5-BLK',
    partName:
      'Heavy Duty Flexible Mining Control Cable 4x2.5mm2 Pure Copper Flame Retardant',
    category: 'PT Antang Gunung Meratus',
    unit: 'ROLL',
    standardPack: 1,
    rackLocation: 'RAK-D01-01',
    warehouse: 'SPT1',
    barcodeValue: buildCombinedBarcode('SC-1008234', 'SPT1'),
  },
];

function findRawColumnValue(
  row: Record<string, unknown>,
  candidates: string[]
): unknown {
  const keys = Object.keys(row);
  // 1. Exact normalized match
  for (const candidate of candidates) {
    const target = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
    const matchedKey = keys.find(
      (k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === target
    );
    if (
      matchedKey !== undefined &&
      row[matchedKey] !== undefined &&
      row[matchedKey] !== null &&
      String(row[matchedKey]).trim() !== ''
    ) {
      return row[matchedKey];
    }
  }
  // 2. Substring normalized match for flexible Excel headers
  for (const candidate of candidates) {
    const target = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (target.length < 3) continue;
    const matchedKey = keys.find((k) =>
      k.toLowerCase().replace(/[^a-z0-9]/g, '').includes(target)
    );
    if (
      matchedKey !== undefined &&
      row[matchedKey] !== undefined &&
      row[matchedKey] !== null &&
      String(row[matchedKey]).trim() !== ''
    ) {
      return row[matchedKey];
    }
  }
  return '';
}

function findColumnValue(row: Record<string, unknown>, candidates: string[]): string {
  const raw = findRawColumnValue(row, candidates);
  if (raw === undefined || raw === null) return '';
  return String(raw).trim();
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  peb: 2,
  februari: 2,
  pebruari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  nop: 11,
  november: 11,
  nopember: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

function formatValidIsoDate(year: number, month: number, day: number): string | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return null;
  }
  const fullYear =
    year >= 0 && year < 100 ? (year >= 70 ? 1900 + year : 2000 + year) : year;
  if (fullYear < 1900 || fullYear > 2150) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const check = new Date(Date.UTC(fullYear, month - 1, day));
  if (
    check.getUTCFullYear() !== fullYear ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(fullYear).padStart(4, '0')}-${String(month).padStart(
    2,
    '0'
  )}-${String(day).padStart(2, '0')}`;
}

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * Normalizes any Excel/CSV date value (Excel serial number, Date instance, DD/MM/YYYY, DD-MM-YYYY,
 * MM/DD/YYYY, YYYY/MM/DD, YYYYMMDD, or Indonesian/English named month strings like "14 Des 2026" / "14-Dec-26")
 * into strict YYYY-MM-DD format required by <input type="date"> and thermal labels.
 */
export function normalizeExcelDateToIso(
  rawValue: unknown,
  fallbackIso: string = getLocalTodayIso()
): string {
  if (rawValue === undefined || rawValue === null) return fallbackIso;

  // 1. JS Date object
  if (rawValue instanceof Date && !Number.isNaN(rawValue.getTime())) {
    // Shift by +12h when converting from UTC-midnight SheetJS Date objects to avoid timezone off-by-one shifts
    const shifted = new Date(rawValue.getTime() + 12 * 3600 * 1000);
    return (
      formatValidIsoDate(
        shifted.getUTCFullYear(),
        shifted.getUTCMonth() + 1,
        shifted.getUTCDate()
      ) || fallbackIso
    );
  }

  // 2. Numeric Excel serial date (e.g., 46369) or 8-digit compact numeric date (e.g., 20261214)
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    const intVal = Math.floor(rawValue);
    if (intVal >= 19000101 && intVal <= 21501231) {
      const s = String(intVal);
      const iso = formatValidIsoDate(
        Number(s.slice(0, 4)),
        Number(s.slice(4, 6)),
        Number(s.slice(6, 8))
      );
      if (iso) return iso;
    }
    if (rawValue >= 1 && rawValue <= 100000) {
      const parsed = XLSX.SSF.parse_date_code(rawValue);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        const iso = formatValidIsoDate(parsed.y, parsed.m, parsed.d);
        if (iso) return iso;
      }
    }
  }

  const text = String(rawValue)
    .replace(/\u00a0/g, ' ')
    .replace(/^'+/, '')
    .trim();
  if (!text) return fallbackIso;

  // 3. Stringified Excel serial number (e.g., "46369" or "46369.5")
  if (/^\d{4,6}(?:\.\d+)?$/.test(text)) {
    const serial = Number(text);
    if (serial >= 1 && serial <= 100000) {
      const parsed = XLSX.SSF.parse_date_code(serial);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        const iso = formatValidIsoDate(parsed.y, parsed.m, parsed.d);
        if (iso) return iso;
      }
    }
  }

  // 4. Compact 8-digit string ("20261214" or "14122026")
  if (/^\d{8}$/.test(text)) {
    const first4 = Number(text.slice(0, 4));
    if (first4 >= 1900 && first4 <= 2150) {
      const iso = formatValidIsoDate(
        first4,
        Number(text.slice(4, 6)),
        Number(text.slice(6, 8))
      );
      if (iso) return iso;
    } else {
      const iso = formatValidIsoDate(
        Number(text.slice(4, 8)),
        Number(text.slice(2, 4)),
        Number(text.slice(0, 2))
      );
      if (iso) return iso;
    }
  }

  // 5. Year-first formats: YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD (with optional time)
  const ymdMatch = text.match(
    /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})(?:[T\s].*)?$/
  );
  if (ymdMatch) {
    const iso = formatValidIsoDate(
      Number(ymdMatch[1]),
      Number(ymdMatch[2]),
      Number(ymdMatch[3])
    );
    if (iso) return iso;
  }

  // 6. Day-first (Indonesian default) or Month-first numeric formats: DD/MM/YYYY, DD-MM-YY, MM/DD/YYYY, DD.MM.YYYY
  const dmyMatch = text.match(
    /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})(?:[T\s].*)?$/
  );
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);

    // If second > 12 and first <= 12, it is unambiguously MM/DD/YYYY (US Excel format)
    if (second > 12 && first <= 12) {
      const iso = formatValidIsoDate(year, first, second);
      if (iso) return iso;
    }
    // Otherwise default to DD/MM/YYYY (Indonesian standard)
    const iso = formatValidIsoDate(year, second, first);
    if (iso) return iso;
  }

  // 7. Named month formats: "14 Des 2026", "14-Dec-2026", "14-Dec-26", "14/Jan/2026"
  const dMonYMatch = text.match(
    /^(\d{1,2})[\s\-/.,]+([A-Za-z]+)[\s\-/.,]+(\d{2,4})(?:[\s,].*)?$/
  );
  if (dMonYMatch) {
    const mNum = MONTH_NAME_MAP[dMonYMatch[2].toLowerCase()];
    if (mNum) {
      const iso = formatValidIsoDate(
        Number(dMonYMatch[3]),
        mNum,
        Number(dMonYMatch[1])
      );
      if (iso) return iso;
    }
  }

  // 8. Named month first: "Dec 14, 2026", "Desember 14 2026"
  const monDYMatch = text.match(
    /^([A-Za-z]+)[\s\-/.,]+(\d{1,2})[\s\-/.,]+(\d{2,4})(?:[\s,].*)?$/
  );
  if (monDYMatch) {
    const mNum = MONTH_NAME_MAP[monDYMatch[1].toLowerCase()];
    if (mNum) {
      const iso = formatValidIsoDate(
        Number(monDYMatch[3]),
        mNum,
        Number(monDYMatch[2])
      );
      if (iso) return iso;
    }
  }

  // 9. Year + named month + day: "2026-Dec-14", "2026 Des 14"
  const yMonDMatch = text.match(
    /^(\d{4})[\s\-/.,]+([A-Za-z]+)[\s\-/.,]+(\d{1,2})(?:[\s,].*)?$/
  );
  if (yMonDMatch) {
    const mNum = MONTH_NAME_MAP[yMonDMatch[2].toLowerCase()];
    if (mNum) {
      const iso = formatValidIsoDate(
        Number(yMonDMatch[1]),
        mNum,
        Number(yMonDMatch[3])
      );
      if (iso) return iso;
    }
  }

  // 10. Final native Date.parse fallback (e.g., RFC / long string dates)
  const nativeMs = Date.parse(text);
  if (!Number.isNaN(nativeMs)) {
    const dt = new Date(nativeMs);
    const iso = formatValidIsoDate(
      dt.getFullYear(),
      dt.getMonth() + 1,
      dt.getDate()
    );
    if (iso) return iso;
  }

  return fallbackIso;
}

const IDB_NAME = 'AGM_LABEL_PRO_DB_V1';
const IDB_STORE = 'master_parts_store';
const IDB_KEY = 'all_master_parts';

function openPartsIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePersistedMasterParts<T>(parts: T[]): Promise<void> {
  try {
    localStorage.setItem('AGM_LOCAL_PARTS_CACHE', JSON.stringify(parts));
  } catch {
    // If parts exceed 5MB localStorage quota, IndexedDB below handles unlimited storage
  }
  try {
    const db = await openPartsIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(parts, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IDB errors
  }
}

export async function loadPersistedMasterParts<T>(): Promise<T[] | null> {
  try {
    const db = await openPartsIndexedDB();
    const result = await new Promise<T[] | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as T[]) || null);
      req.onerror = () => reject(req.error);
    });
    if (Array.isArray(result) && result.length > 0) {
      return result;
    }
  } catch {
    // Fallback to localStorage
  }
  try {
    const raw = localStorage.getItem('AGM_LOCAL_PARTS_CACHE');
    if (raw) {
      const parsed = JSON.parse(raw) as T[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

/**
 * Parses an uploaded Excel (.xlsx, .xls) or CSV (.csv) file into validated Master Part inputs.
 * Supports thousands of rows across all sheets without any row count cap.
 */
export async function parseMasterPartFile(file: File): Promise<PartInput[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) return [];

  const parsedParts: PartInput[] = [];

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;

    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
      defval: '',
    });
    if (rows.length === 0) continue;

    // Detect if the sheet tab name itself is one of the 3 warehouses (LBR1, SPT1, IDMG)
    const sheetUpper = sheetName.trim().toUpperCase();
    const sheetWarehouseHint =
      sheetUpper.includes('SPT1')
        ? 'SPT1'
        : sheetUpper.includes('IDMG')
        ? 'IDMG'
        : sheetUpper.includes('LBR1')
        ? 'LBR1'
        : 'LBR1';

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      let stockCode = findColumnValue(row, [
        'stockCode',
        'Stock Code',
        'Stock_Code',
        'Kode Stok',
        'Kode Stock',
        'Material Code',
        'Material',
        'Kode Material',
        'Item Code',
        'Stock No',
        'No Stock',
        'MATNR',
        'SC',
      ]);
      let partNumber = findColumnValue(row, [
        'partNumber',
        'Kode Part',
        'Part No',
        'Part Number',
        'Part_Number',
        'PartNo',
        'Mnemonic',
        'SKU',
        'Kode Barang',
        'No Part',
        'PN',
        'Kode',
      ]);
      let partName = findColumnValue(row, [
        'partName',
        'Nama Barang',
        'Nama Part',
        'Nama Material',
        'Material Description',
        'Item Description',
        'Short Text',
        'Deskripsi',
        'Description',
        'Part_Name',
        'Uraian',
        'Nama',
      ]);

      // Positional fallback if custom headers were used in the Excel file
      if (!stockCode && !partNumber && !partName) {
        const nonEmptyValues = Object.values(row)
          .map((v) => (v !== null && v !== undefined ? String(v).trim() : ''))
          .filter(Boolean);
        if (nonEmptyValues.length >= 2) {
          stockCode = nonEmptyValues[0];
          partName = nonEmptyValues[1];
          partNumber = nonEmptyValues[2] || nonEmptyValues[0];
        }
      }

      if (!stockCode && !partNumber && !partName) continue;

      const unit =
        findColumnValue(row, ['unit', 'Satuan', 'UOM', 'Base Unit', 'BUn']) ||
        'PCS';
      const packStr = findColumnValue(row, [
        'standardPack',
        'Standar Pack',
        'Qty Pack',
        'Qty',
        'Isi',
        'Std Pack',
        'Stock',
        'SOH',
      ]);
      const rackLocation =
        findColumnValue(row, [
          'rackLocation',
          'Lokasi Rak',
          'Posisi Rak',
          'Storage Bin',
          'Bin Location',
          'Rak',
          'Rack',
          'Lokasi',
          'Bin',
        ]) || 'RAK-A01-01';
      const warehouse =
        findColumnValue(row, [
          'warehouse',
          'Warehouse',
          'Gudang',
          'WH',
          'Kode Gudang',
          'Lokasi Gudang',
          'SLoc',
          'Storage Location',
          'Plant',
          'Site',
          'supplier',
          'Supplier',
        ]) || sheetWarehouseHint;

      const stockClass =
        findColumnValue(row, [
          'stockClass',
          'Stock Class',
          'Stock_Class',
          'Class',
          'Kelas Stok',
          'Kelas Stock',
          'Kelas',
          'ABC Class',
          'ABC',
          'STK CLASS',
          'SCLASS',
        ]) || '-';

      const effectiveStockCode =
        stockCode || partNumber || `SC-${String(parsedParts.length + 1).padStart(4, '0')}`;
      const effectivePartNumber = partNumber || effectiveStockCode;

      parsedParts.push(
        sanitizePartInput({
          stockCode: effectiveStockCode,
          stockClass,
          partNumber: effectivePartNumber,
          partName: partName || effectivePartNumber,
          category: 'PT Antang Gunung Meratus',
          unit,
          standardPack: Number(packStr) || 1,
          rackLocation,
          warehouse,
        })
      );
    }
  }

  return parsedParts;
}

/**
 * Finds the "PO - SC" worksheet inside an ABA182 Excel report workbook.
 */
function findAba182PoScSheetName(sheetNames: string[]): string | null {
  const normalizeSheet = (s: string) =>
    s.trim().toLowerCase().replace(/[\s\-–—_]+/g, '');
  const exact = sheetNames.find((name) => normalizeSheet(name) === 'posc');
  if (exact) return exact;
  const fuzzy = sheetNames.find((name) => /\bpo\s*[-–—_/]?\s*sc\b/i.test(name));
  return fuzzy || null;
}

/**
 * Parses a numeric quantity value from Excel (handles numbers, Indonesian "1.250,00", or US "1,250.00").
 */
function parseExcelQuantity(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const str = String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!str) return 0;

  // Remove non-numeric units/symbols except digits, dot, comma, minus
  const cleaned = str.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return 0;

  // Determine decimal vs thousand separator
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Whichever appears last is the decimal separator
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    const normalized =
      lastComma > lastDot
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : 0;
  }

  if (cleaned.includes(',')) {
    const parts = cleaned.split(',');
    // e.g. "12,00" or "2,5" -> decimal; "1,000" -> thousand
    const normalized =
      parts.length === 2 && parts[1].length !== 3
        ? cleaned.replace(',', '.')
        : cleaned.replace(/,/g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : 0;
  }

  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export interface Aba182ParsedEntry {
  item: LabelQueueItem;
  hasExplicitWarehouse: boolean;
}

export interface Aba182ParseResult {
  sheetName: string;
  entries: Aba182ParsedEntry[];
  skippedStockClassPCount: number;
}

const ABA182_HEADER_SIGNATURES = [
  'stockcode',
  'stockclass',
  'partnumber',
  'description',
  'warehouse',
  'binloc',
  'uoi',
  'pono',
  'receiveddateonsite',
  'qtyreceiveduoi',
];

function extractWorksheetRowsWithAutoHeader(
  worksheet: XLSX.WorkSheet
): Record<string, unknown>[] {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: true,
  });
  if (matrix.length === 0) return [];

  // Scan the first 35 rows to locate the actual table header row (BI Launchpad / Ellipse reports often have title/filter rows at top)
  let bestHeaderIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(35, matrix.length);

  for (let r = 0; r < maxScan; r++) {
    const rowCells = matrix[r];
    if (!Array.isArray(rowCells)) continue;
    let score = 0;
    for (const cell of rowCells) {
      const norm = String(cell ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      if (!norm) continue;
      if (ABA182_HEADER_SIGNATURES.includes(norm)) {
        score += 3;
      } else if (
        ABA182_HEADER_SIGNATURES.some(
          (sig) => sig.length >= 5 && norm.includes(sig)
        )
      ) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestHeaderIdx = r;
    }
  }

  const headerRow = matrix[bestHeaderIdx];
  if (!Array.isArray(headerRow)) return [];

  const headers = headerRow.map((cell, idx) => {
    const cleaned = String(cell ?? '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned || `__COL_${idx}`;
  });

  const records: Record<string, unknown>[] = [];
  for (let r = bestHeaderIdx + 1; r < matrix.length; r++) {
    const rowCells = matrix[r];
    if (!Array.isArray(rowCells)) continue;
    const obj: Record<string, unknown> = {};
    let hasAnyValue = false;
    for (let c = 0; c < headers.length; c++) {
      const val = c < rowCells.length ? rowCells[c] : '';
      if (val !== '' && val !== null && val !== undefined) {
        hasAnyValue = true;
      }
      obj[headers[c]] = val;
    }
    if (hasAnyValue) {
      records.push(obj);
    }
  }
  return records;
}

function findAba182RawCell(
  row: Record<string, unknown>,
  candidates: string[]
): unknown {
  const keys = Object.keys(row);
  const normalizedKeys = keys.map((k) => ({
    key: k,
    norm: k.toLowerCase().replace(/[^a-z0-9]/g, ''),
  }));

  // 1. Exact normalized header match — if the column exists in the sheet, trust it directly (even if blank on this row)
  for (const candidate of candidates) {
    const target = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = normalizedKeys.find((entry) => entry.norm === target);
    if (exact) {
      return row[exact.key];
    }
  }

  // 2. Fallback substring match only for specific multi-character header names (>= 5 chars) when exact column wasn't present
  for (const candidate of candidates) {
    const target = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (target.length < 5) continue;
    const partial = normalizedKeys.find((entry) => entry.norm.includes(target));
    if (partial) {
      return row[partial.key];
    }
  }

  return '';
}

function findAba182TextCell(
  row: Record<string, unknown>,
  candidates: string[]
): string {
  const raw = findAba182RawCell(row, candidates);
  if (raw === undefined || raw === null) return '';
  return String(raw).trim();
}

function extractAba182StockClass(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || /^[-–—]+$/.test(trimmed)) return '-';
  const match = trimmed.match(/[-–—]\s*(.+)$/);
  if (match && match[1] && match[1].trim()) {
    return match[1].trim();
  }
  return trimmed;
}

function parseAba182Worksheet(
  worksheet: XLSX.WorkSheet,
  sheetName: string
): Aba182ParseResult {
  const rows = extractWorksheetRowsWithAutoHeader(worksheet);
  const today = getLocalTodayIso();
  const entries: Aba182ParsedEntry[] = [];
  let skippedStockClassPCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    const stockCode = findAba182TextCell(row, [
      'Stock Code',
      'StockCode',
      'Stock_Code',
      'Kode Stok',
      'Kode Stock',
    ]);
    const rawStockClass = findAba182TextCell(row, [
      'Stock Class',
      'StockClass',
      'Stock_Class',
      'SClass',
      'Class',
    ]);
    const stockClass = extractAba182StockClass(rawStockClass);
    const partNumber = findAba182TextCell(row, [
      'Part Number',
      'PartNumber',
      'Part_Number',
      'Part No',
      'PartNo',
      'Mnemonic',
    ]);
    const description = findAba182TextCell(row, [
      'Description',
      'Item Description',
      'Stock Description',
      'Material Description',
      'Desc',
      'Nama Barang',
    ]);
    const rawWarehouse = findAba182TextCell(row, [
      'Warehouse',
      'Warehouse Code',
      'WH',
      'Whse',
    ]);
    const binLoc =
      findAba182TextCell(row, [
        'Bin Loc',
        'BinLoc',
        'Bin_Loc',
        'Bin Location',
        'Storage Bin',
        'Bin',
      ]) || '-';
    const uoi = (
      findAba182TextCell(row, ['UOI', 'Unit of Issue', 'UOM', 'Unit', 'Satuan']) ||
      'PCS'
    ).toUpperCase();
    const poNo =
      findAba182TextCell(row, [
        'PO No',
        'PONo',
        'PO_No',
        'PO Number',
        'PONumber',
        'Purchase Order',
        'No PO',
        'Document Number',
      ]) || `DOC-${today.replace(/-/g, '').slice(2)}-${String(i + 1).padStart(2, '0')}`;
    const rawReceivedDate = findAba182RawCell(row, [
      'Received Date (Onsite)',
      'Received Date Onsite',
      'Recv Date (Onsite)',
      'Recv Date Onsite',
      'Receipt Date (Onsite)',
      'Received Date',
      'Onsite Date',
      'Receipt Date',
      'Tanggal Terima',
      'Tanggal',
    ]);
    const rawQtyReceived = findAba182RawCell(row, [
      'Qty Received (UOI)',
      'Qty Received UOI',
      'Qty Recv (UOI)',
      'Qty Recv UOI',
      'Received Qty (UOI)',
      'Qty Received',
      'Received Qty',
    ]);

    // Skip blank, repeated-header, or summary Total rows
    const scLower = stockCode.toLowerCase();
    const descLower = description.toLowerCase();
    if (!stockCode && !partNumber && !description) continue;
    if (scLower === 'stock code' || descLower === 'description') continue;
    if (
      /^(grand\s*)?total$|^sub\s*total$/i.test(scLower) ||
      (!stockCode && /^(grand\s*)?total$|^sub\s*total$/i.test(descLower))
    ) {
      continue;
    }

    // Filter ABA182: hanya Stock Class selain "P" yang boleh masuk; Stock Class "P" otomatis dilewati
    if (stockClass.trim().toUpperCase() === 'P') {
      skippedStockClassPCount++;
      continue;
    }

    const effectiveStockCode =
      stockCode || partNumber || `SC-${String(entries.length + 1).padStart(4, '0')}`;
    const effectivePartNumber = partNumber || effectiveStockCode;
    const prodDate = normalizeExcelDateToIso(rawReceivedDate, today);

    const parsedQtyReceived = parseExcelQuantity(rawQtyReceived);
    const copies = Math.min(
      100,
      Math.max(1, Math.round(parsedQtyReceived > 0 ? parsedQtyReceived : 1))
    );

    const cleanWarehouse = normalizeWarehouseCode(rawWarehouse || 'LBR1');
    const cleanPart = sanitizePartInput({
      stockCode: effectiveStockCode,
      stockClass,
      partNumber: effectivePartNumber,
      partName: description || effectivePartNumber,
      category: 'PT Antang Gunung Meratus',
      unit: uoi,
      standardPack: 1, // Qty Per Label otomatis angka 1 sesuai spesifikasi ABA182
      rackLocation: binLoc,
      warehouse: cleanWarehouse,
    });

    entries.push({
      hasExplicitWarehouse: Boolean(rawWarehouse.trim()),
      item: {
        queueId: `aba182-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        stockCode: cleanPart.stockCode,
        stockClass: cleanPart.stockClass,
        partNumber: cleanPart.partNumber,
        partName: cleanPart.partName,
        category: 'PT Antang Gunung Meratus',
        unit: cleanPart.unit,
        qtyPerLabel: 1, // Otomatis angka 1
        lotNumber: poNo.slice(0, 60), // PO No -> No Document Number
        rackLocation: cleanPart.rackLocation, // Bin Loc -> Bin Location
        warehouse: cleanPart.warehouse,
        barcodeValue: buildCombinedBarcode(cleanPart.stockCode, cleanPart.warehouse),
        prodDate: prodDate.slice(0, 20), // Received Date (Onsite) -> Tanggal
        qcStatus: 'PASSED', // Otomatis PASSED
        copies, // Qty Received (UOI) -> Jumlah Copy
      },
    });
  }

  return { sheetName, entries, skippedStockClassPCount };
}

/**
 * Parses an uploaded ABA182 Report Excel file (.xlsx, .xls, .xlsm) specifically reading the "PO - SC" sheet.
 */
export async function parseAba182ReportFile(
  file: File
): Promise<Aba182ParseResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('File Excel kosong atau tidak memiliki sheet.');
  }

  const targetSheetName = findAba182PoScSheetName(workbook.SheetNames);
  if (!targetSheetName) {
    throw new Error(
      `Sheet "PO - SC" tidak ditemukan pada file ABA182 ini (Sheet tersedia: ${workbook.SheetNames.join(
        ', '
      )}).`
    );
  }

  const worksheet = workbook.Sheets[targetSheetName];
  if (!worksheet) {
    throw new Error(`Sheet "${targetSheetName}" tidak dapat dibaca.`);
  }

  return parseAba182Worksheet(worksheet, targetSheetName);
}

/**
 * Parses an uploaded Excel (.xlsx, .xls) or CSV (.csv) file directly into the Batch Print Queue.
 * Automatically detects and parses ABA182 workbooks if a "PO - SC" sheet is present.
 */
export async function parsePrintQueueFile(file: File): Promise<LabelQueueItem[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) return [];

  // Auto-detect ABA182 workbook if user uploaded it via the standard Excel upload button
  const abaSheet = findAba182PoScSheetName(workbook.SheetNames);
  if (abaSheet && workbook.Sheets[abaSheet]) {
    return parseAba182Worksheet(workbook.Sheets[abaSheet], abaSheet).entries.map(
      (e) => e.item
    );
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
    raw: true,
  });
  const today = getLocalTodayIso();

  const items: LabelQueueItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const stockCode = findColumnValue(row, [
      'stockCode',
      'Stock Code',
      'Stock_Code',
      'Kode Stok',
      'Kode Stock',
      'SC',
    ]);
    const partNumber = findColumnValue(row, [
      'partNumber',
      'Kode Part',
      'Part No',
      'Part Number',
      'SKU',
      'Kode Barang',
      'Kode',
    ]);
    const partName = findColumnValue(row, [
      'partName',
      'Nama Barang',
      'Nama Part',
      'Deskripsi',
      'Description',
    ]);

    if (!stockCode && !partNumber && !partName) continue;

    const unit = (
      findColumnValue(row, ['unit', 'Satuan', 'UOM']) || 'PCS'
    ).toUpperCase();
    const qtyStr = findColumnValue(row, [
      'qtyPerLabel',
      'Qty',
      'Isi',
      'Standar Pack',
      'Qty Per Label',
    ]);
    const lotNumber =
      findColumnValue(row, [
        'documentNumber',
        'No Document Number',
        'Document Number',
        'No Dokumen',
        'Doc No',
        'lotNumber',
        'No Lot',
        'Lot',
        'Batch',
        'Lot No',
      ]) || `DOC-${today.replace(/-/g, '').slice(2)}-0${i + 1}`;
    const rackLocation =
      findColumnValue(row, [
        'binLocation',
        'Bin Location',
        'rackLocation',
        'Lokasi Rak',
        'Storage Bin',
        'Rak',
        'Rack',
        'Lokasi',
        'Bin',
      ]) || 'RAK-A01-01';
    const warehouse =
      findColumnValue(row, [
        'warehouse',
        'Warehouse',
        'Gudang',
        'WH',
        'supplier',
        'Supplier',
      ]) || 'LBR1';
    const rawProdDate = findRawColumnValue(row, [
      'prodDate',
      'Tanggal',
      'Tgl',
      'Tgl Produksi',
      'Tanggal Produksi',
      'Tanggal Cetak',
      'Tgl Cetak',
      'Tanggal Masuk',
      'Tgl Masuk',
      'Tanggal Terima',
      'Tgl Terima',
      'Tanggal Dokumen',
      'Tgl Dokumen',
      'Tgl Dok',
      'Receive Date',
      'Receipt Date',
      'Posting Date',
      'Doc Date',
      'Document Date',
      'Print Date',
      'Trans Date',
      'Date',
    ]);
    const prodDate = normalizeExcelDateToIso(rawProdDate, today);
    const copiesStr = findColumnValue(row, [
      'copies',
      'Jumlah Copy',
      'Jml Label',
      'Cetak',
      'Copy',
    ]);
    const qcRaw = findColumnValue(row, [
      'qcStatus',
      'Status QC',
      'QC',
    ]).toUpperCase();
    const qcStatus: 'PASSED' | 'INSPECTED' | 'HOLD' =
      qcRaw === 'HOLD'
        ? 'HOLD'
        : qcRaw === 'INSPECTED'
        ? 'INSPECTED'
        : 'PASSED';

    const stockClass =
      findColumnValue(row, [
        'stockClass',
        'Stock Class',
        'Stock_Class',
        'Class',
        'Kelas Stok',
        'Kelas Stock',
        'Kelas',
        'ABC Class',
        'ABC',
      ]) || '-';

    const effectiveStockCode =
      stockCode || partNumber || `SC-${String(i + 1).padStart(4, '0')}`;
    const effectivePartNumber = partNumber || effectiveStockCode;

    const cleanPart = sanitizePartInput({
      stockCode: effectiveStockCode,
      stockClass,
      partNumber: effectivePartNumber,
      partName: partName || 'Komponen Gudang AGM',
      category: 'PT Antang Gunung Meratus',
      unit,
      standardPack: Number(qtyStr) || 25,
      rackLocation,
      warehouse,
    });

    const copies = Math.min(100, Math.max(1, Math.round(Number(copiesStr) || 2)));

    items.push({
      queueId: `q-${Date.now()}-${i}`,
      stockCode: cleanPart.stockCode,
      stockClass: cleanPart.stockClass,
      partNumber: cleanPart.partNumber,
      partName: cleanPart.partName,
      category: 'PT Antang Gunung Meratus',
      unit: cleanPart.unit,
      qtyPerLabel: cleanPart.standardPack,
      lotNumber: lotNumber.slice(0, 60),
      rackLocation: cleanPart.rackLocation,
      warehouse: cleanPart.warehouse,
      barcodeValue: buildCombinedBarcode(cleanPart.stockCode, cleanPart.warehouse),
      prodDate: prodDate.slice(0, 20),
      qcStatus,
      copies,
    });
  }

  return items;
}

/**
 * Generates and downloads an Excel (.xlsx) template for Master Part upload.
 */
export function downloadMasterPartTemplate() {
  const sampleRows = DEMO_MASTER_PARTS.map((p) => ({
    'Stock Code': p.stockCode,
    'Stock Class': p.stockClass || '-',
    'Part Number': p.partNumber,
    'Nama Barang': p.partName,
    'Warehouse': p.warehouse,
    'Lokasi Rak': p.rackLocation,
    'Standar Pack': p.standardPack,
    'Satuan': p.unit,
    'Barcode Otomatis (StockCode+Warehouse)': buildCombinedBarcode(
      p.stockCode,
      p.warehouse
    ),
  }));

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Master_Part_AGM');
  XLSX.writeFile(workbook, 'Template_Master_Part_AGM.xlsx');
}

/**
 * Generates and downloads an Excel (.xlsx) template for Batch Print Queue upload.
 */
export function downloadPrintQueueTemplate() {
  const today = getLocalTodayIso();
  const sampleRows = DEMO_MASTER_PARTS.slice(0, 4).map((p, idx) => ({
    'Stock Code': p.stockCode,
    'Stock Class': p.stockClass || '-',
    'Part Number': p.partNumber,
    'Nama Barang': p.partName,
    'Warehouse': p.warehouse,
    'Bin Location': p.rackLocation,
    'Qty Per Label': p.standardPack,
    'Satuan': p.unit,
    'No Document Number': `DOC-2612-A0${idx + 1}`,
    'Tanggal': today,
    'Status QC': 'PASSED',
    'Jumlah Copy': idx === 0 ? 3 : 2,
  }));

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Antrean_Cetak_AGM');
  XLSX.writeFile(workbook, 'Template_Antrean_Cetak_AGM.xlsx');
}
