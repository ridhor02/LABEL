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
    partNumber: 'BRG-SKF-6204-2Z',
    partName:
      'Deep Groove Ball Bearing SKF 6204-2Z/C3 High Temp Heavy Duty Conveyor Idler Roller',
    category: 'PT Antang Gunung Meratus',
    unit: 'PCS',
    standardPack: 25,
    rackLocation: 'RAK-A01-02',
    warehouse: 'WH-AGM01',
    barcodeValue: buildCombinedBarcode('SC-1002458', 'WH-AGM01'),
  },
  {
    stockCode: 'SC-1003891',
    partName:
      'Filter Element Hydraulic Return Line Komatsu HD785-7 High Pressure Assembly',
    partNumber: 'FLT-KMT-07063-51210',
    category: 'PT Antang Gunung Meratus',
    unit: 'PCS',
    standardPack: 10,
    rackLocation: 'RAK-B03-01',
    warehouse: 'WH-AGM01',
    barcodeValue: buildCombinedBarcode('SC-1003891', 'WH-AGM01'),
  },
  {
    stockCode: 'SC-1005120',
    partNumber: 'BLT-HEX-M16X65-10.9',
    partName:
      'Hexagon High Tensile Structural Bolt M16 x 65mm Grade 10.9 With Heavy Hex Nut & Washer',
    category: 'PT Antang Gunung Meratus',
    unit: 'BOX',
    standardPack: 100,
    rackLocation: 'RAK-C02-04',
    warehouse: 'WH-KM101',
    barcodeValue: buildCombinedBarcode('SC-1005120', 'WH-KM101'),
  },
  {
    stockCode: 'SC-1006412',
    partNumber: 'SL-NOK-TC-355510',
    partName:
      'Oil Seal Double Lip Fluoroelastomer Viton 35x55x10mm Gearbox Shaft Seal',
    category: 'PT Antang Gunung Meratus',
    unit: 'PACK',
    standardPack: 50,
    rackLocation: 'RAK-A04-03',
    warehouse: 'WH-BUNATI',
    barcodeValue: buildCombinedBarcode('SC-1006412', 'WH-BUNATI'),
  },
  {
    stockCode: 'SC-1007905',
    partNumber: 'VLV-SMC-SY5120-5L',
    partName: 'Solenoid Valve 5 Port 24VDC Pneumatic Directional Control Manifold',
    category: 'PT Antang Gunung Meratus',
    unit: 'SET',
    standardPack: 5,
    rackLocation: 'RAK-B01-05',
    warehouse: 'WH-AGM01',
    barcodeValue: buildCombinedBarcode('SC-1007905', 'WH-AGM01'),
  },
  {
    stockCode: 'SC-1008234',
    partNumber: 'CBL-NYYHY-4X2.5-BLK',
    partName:
      'Heavy Duty Flexible Mining Control Cable 4x2.5mm2 Pure Copper Flame Retardant',
    category: 'PT Antang Gunung Meratus',
    unit: 'ROLL',
    standardPack: 1,
    rackLocation: 'RAK-D01-01',
    warehouse: 'WH-KM101',
    barcodeValue: buildCombinedBarcode('SC-1008234', 'WH-KM101'),
  },
];

function findColumnValue(row: Record<string, unknown>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const candidate of candidates) {
    const target = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
    const matchedKey = keys.find(
      (k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === target
    );
    if (
      matchedKey !== undefined &&
      row[matchedKey] !== undefined &&
      row[matchedKey] !== null
    ) {
      return String(row[matchedKey]).trim();
    }
  }
  return '';
}

/**
 * Parses an uploaded Excel (.xlsx, .xls) or CSV (.csv) file into validated Master Part inputs.
 */
export async function parseMasterPartFile(file: File): Promise<PartInput[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const worksheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
  });

  const parsedParts: PartInput[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const stockCode = findColumnValue(row, [
      'stockCode',
      'Stock Code',
      'Stock_Code',
      'Kode Stok',
      'Kode Stock',
      'Material Code',
      'SC',
    ]);
    const partNumber = findColumnValue(row, [
      'partNumber',
      'Kode Part',
      'Part No',
      'Part Number',
      'Part_Number',
      'SKU',
      'Kode Barang',
      'No Part',
      'Kode',
    ]);
    const partName = findColumnValue(row, [
      'partName',
      'Nama Barang',
      'Nama Part',
      'Deskripsi',
      'Description',
      'Part_Name',
      'Nama',
    ]);

    if (!stockCode && !partNumber && !partName) continue;

    const unit = findColumnValue(row, ['unit', 'Satuan', 'UOM']) || 'PCS';
    const packStr = findColumnValue(row, [
      'standardPack',
      'Standar Pack',
      'Qty Pack',
      'Qty',
      'Isi',
      'Std Pack',
    ]);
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
        'Kode Gudang',
        'Lokasi Gudang',
        'supplier',
        'Supplier',
      ]) || 'WH-AGM01';

    const effectiveStockCode =
      stockCode || partNumber || `SC-${String(i + 1).padStart(4, '0')}`;
    const effectivePartNumber = partNumber || effectiveStockCode;

    parsedParts.push(
      sanitizePartInput({
        stockCode: effectiveStockCode,
        partNumber: effectivePartNumber,
        partName: partName || 'Barang Impor',
        category: 'PT Antang Gunung Meratus',
        unit,
        standardPack: Number(packStr) || 10,
        rackLocation,
        warehouse,
      })
    );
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
      findColumnValue(row, ['lotNumber', 'No Lot', 'Lot', 'Batch', 'Lot No']) ||
      `LOT-${today.replace(/-/g, '').slice(2)}-0${i + 1}`;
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
      ]) || 'WH-AGM01';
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

    const effectiveStockCode =
      stockCode || partNumber || `SC-${String(i + 1).padStart(4, '0')}`;
    const effectivePartNumber = partNumber || effectiveStockCode;

    const cleanPart = sanitizePartInput({
      stockCode: effectiveStockCode,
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
  XLSX.writeFile(workbook, 'Template_Master_Part_AGM_70x50.xlsx');
}

/**
 * Generates and downloads an Excel (.xlsx) template for Batch Print Queue upload.
 */
export function downloadPrintQueueTemplate() {
  const today = new Date().toISOString().slice(0, 10);
  const sampleRows = DEMO_MASTER_PARTS.slice(0, 4).map((p, idx) => ({
    'Stock Code': p.stockCode,
    'Part Number': p.partNumber,
    'Nama Barang': p.partName,
    'Warehouse': p.warehouse,
    'Lokasi Rak': p.rackLocation,
    'Qty Per Label': p.standardPack,
    'Satuan': p.unit,
    'No Lot': `LOT-2612-A0${idx + 1}`,
    'Tanggal': today,
    'Status QC': 'PASSED',
    'Jumlah Copy': idx === 0 ? 3 : 2,
  }));

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Antrean_Cetak_AGM');
  XLSX.writeFile(workbook, 'Template_Antrean_Cetak_AGM_70x50.xlsx');
}
