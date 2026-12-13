import * as XLSX from 'xlsx';
import {
  buildCombinedBarcode,
  LabelQueueItem,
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

function findColumnValue(row: Record<string, unknown>, candidates: string[]): string {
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
      return String(row[matchedKey]).trim();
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
      return String(row[matchedKey]).trim();
    }
  }
  return '';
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
 * Parses an uploaded Excel (.xlsx, .xls) or CSV (.csv) file directly into the 70x50mm Batch Print Queue.
 */
export async function parsePrintQueueFile(file: File): Promise<LabelQueueItem[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
  });
  const today = new Date().toISOString().slice(0, 10);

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
        'rackLocation',
        'Lokasi Rak',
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
    const prodDate =
      findColumnValue(row, ['prodDate', 'Tanggal', 'Tgl Produksi', 'Date']) ||
      today;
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
  const today = new Date().toISOString().slice(0, 10);
  const sampleRows = DEMO_MASTER_PARTS.slice(0, 4).map((p, idx) => ({
    'Stock Code': p.stockCode,
    'Stock Class': p.stockClass || '-',
    'Part Number': p.partNumber,
    'Nama Barang': p.partName,
    'Warehouse': p.warehouse,
    'Lokasi Rak': p.rackLocation,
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
