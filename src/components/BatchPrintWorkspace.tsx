import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  Flame,
  Image as ImageIcon,
  Layers,
  Lock,
  Minus,
  Plus,
  Printer,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ActiveStaffSession,
  ADMIN_ALL_PERMISSIONS,
  buildCombinedBarcode,
  isLargeLabelFormat,
  LABEL_SIZE_PRESETS,
  LabelQueueItem,
  LabelSizePresetId,
  normalizeWarehouseCode,
  PartRecord,
  RolePermissionMatrix,
  STANDARD_WAREHOUSES,
  ThermalDarknessLevel,
  ThermalLabelSettings,
  TransactionType,
} from '../types';
import {
  downloadPrintQueueTemplate,
  parseAba182ReportFile,
  parsePrintQueueFile,
} from '../utils/excelUpload';
import {
  downloadLabelAs300DpiPng,
  downloadStandalonePrintFile,
  isRunningInIframe,
  saveThermalPrintJob,
  triggerThermalPrint,
} from '../utils/thermalPrintEngine';
import { ThermalLabel70x50 } from './ThermalLabel70x50';

interface BatchPrintWorkspaceProps {
  parts: PartRecord[];
  queue: LabelQueueItem[];
  setQueue: React.Dispatch<React.SetStateAction<LabelQueueItem[]>>;
  settings: ThermalLabelSettings;
  setSettings: React.Dispatch<React.SetStateAction<ThermalLabelSettings>>;
  onExecutePrintAndSaveTransaction: (params: {
    transactionType: TransactionType;
    operatorName: string;
    referenceNo: string;
  }) => Promise<string>;
  permissions?: RolePermissionMatrix;
  activeSession?: ActiveStaffSession;
  availableWarehouses?: string[];
  transactionsCount?: number;
}

const TRANSACTION_TYPES: { value: TransactionType; label: string }[] = [
  { value: 'INCOMING', label: 'Incoming / Barang Masuk' },
  { value: 'PRODUCTION', label: 'Production / Hasil Produksi' },
  { value: 'REPACK', label: 'Repack / Kemas Ulang' },
  { value: 'SHIPPING', label: 'Shipping / Pengiriman' },
];

const DARKNESS_OPTIONS: {
  value: ThermalDarknessLevel;
  label: string;
  desc: string;
}[] = [
  {
    value: 'NORMAL',
    label: 'Standar Bold',
    desc: 'Hitam murni 100%, garis 1.5px',
  },
  {
    value: 'PEKAT_TEBAL',
    label: 'Pekat & Tebal (Thermal)',
    desc: 'Huruf dipertebal +0.32px, garis 2px (Anti-Kusam)',
  },
  {
    value: 'ULTRA_PEKAT',
    label: 'Ultra-Pekat (Extra Burn)',
    desc: 'Tebal maksimum +0.55px, garis 2.5px untuk kertas thermal tipis',
  },
];

export const BatchPrintWorkspace: React.FC<BatchPrintWorkspaceProps> = ({
  parts,
  queue,
  setQueue,
  settings,
  setSettings,
  onExecutePrintAndSaveTransaction,
  permissions = ADMIN_ALL_PERMISSIONS,
  activeSession,
  transactionsCount = 0,
}) => {
  const isAdmin = (activeSession?.role || 'ADMIN') === 'ADMIN';
  const userWarehouse = normalizeWarehouseCode(activeSession?.warehouseAssigned);
  const [adminDefaultWarehouse, setAdminDefaultWarehouse] = useState<string>(
    userWarehouse
  );

  // Only the 3 official warehouses: LBR1, SPT1, IDMG
  const warehouseOptions = STANDARD_WAREHOUSES;

  // Non-admin can ONLY access & pick Master Parts belonging to their login warehouse; Admin can access all warehouses
  const accessibleParts = useMemo(
    () =>
      isAdmin
        ? parts
        : parts.filter(
            (p) =>
              normalizeWarehouseCode(p.warehouse || p.supplier) === userWarehouse
          ),
    [parts, isAdmin, userWarehouse]
  );

  const today = new Date().toISOString().slice(0, 10);
  const todayCompact = today.replace(/-/g, '');
  const dailySeqStorageKey = `AGM_DAILY_PO_SEQ_${todayCompact}`;

  const [selectedPartIdToAdd, setSelectedPartIdToAdd] = useState<string>('');
  const [partSearchFilter, setPartSearchFilter] = useState<string>('');
  const [transactionType, setTransactionType] = useState<TransactionType>('INCOMING');

  // Nama Operator otomatis menyesuaikan nama akun yang sedang login
  const loggedInOperatorName = activeSession?.fullName
    ? activeSession.fullName
    : activeSession?.username || 'Operator Gudang AGM';
  const [operatorName, setOperatorName] = useState<string>(loggedInOperatorName);

  // Nomor urut otomatis gabungan PO-tanggal-nomor_urut (misal: PO-20261210-001)
  const [poSequence, setPoSequence] = useState<number>(() => {
    try {
      const savedSeq = Number(localStorage.getItem(dailySeqStorageKey) || 0);
      return Math.max(1, savedSeq, transactionsCount + 1);
    } catch {
      return Math.max(1, transactionsCount + 1);
    }
  });

  const buildAutoPoReference = (seq: number) =>
    `PO-${todayCompact}-${String(seq).padStart(3, '0')}`;

  const [referenceNo, setReferenceNo] = useState<string>(() =>
    buildAutoPoReference(poSequence)
  );

  const [isPrinting, setIsPrinting] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [showSettingsPanel, setShowSettingsPanel] = useState<boolean>(false);
  const [printModalOpen, setPrintModalOpen] = useState<boolean>(false);
  const [activeTrxCode, setActiveTrxCode] = useState<string>(
    `TRX-${todayCompact}-001`
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const aba182FileInputRef = useRef<HTMLInputElement | null>(null);

  // Keep PO sequence synchronized if transactionsCount increases
  React.useEffect(() => {
    setPoSequence((prev) => {
      let savedSeq = 0;
      try {
        savedSeq = Number(localStorage.getItem(dailySeqStorageKey) || 0);
      } catch {
        // Ignore
      }
      const next = Math.max(prev, savedSeq, transactionsCount + 1);
      setReferenceNo(buildAutoPoReference(next));
      return next;
    });
  }, [transactionsCount, dailySeqStorageKey, todayCompact]);

  // Sync operator name to logged-in user, normalize legacy warehouses, & enforce non-admin warehouse on queue items
  React.useEffect(() => {
    setOperatorName(
      activeSession?.fullName || activeSession?.username || 'Operator Gudang AGM'
    );
    setQueue((prev) =>
      prev.map((item) => {
        const targetWh = !isAdmin
          ? userWarehouse
          : normalizeWarehouseCode(item.warehouse);
        if (item.warehouse === targetWh) return item;
        return {
          ...item,
          warehouse: targetWh,
          barcodeValue: buildCombinedBarcode(
            item.stockCode || item.partNumber,
            targetWh
          ),
        };
      })
    );
  }, [activeSession?.username, activeSession?.fullName, isAdmin, userWarehouse, setQueue]);

  const totalUniqueItems = queue.length;
  const totalStickerCopies = queue.reduce((acc, item) => acc + item.copies, 0);

  const expandedStickers: {
    item: LabelQueueItem;
    copyNumber: number;
    totalCopies: number;
    globalIndex: number;
  }[] = [];

  let globalCounter = 1;
  for (const item of queue) {
    const safeCopies = Math.min(100, Math.max(1, item.copies));
    for (let c = 1; c <= safeCopies; c++) {
      expandedStickers.push({
        item,
        copyNumber: c,
        totalCopies: safeCopies,
        globalIndex: globalCounter++,
      });
    }
  }

  const handleAddFromMasterPart = (partId: string) => {
    const found = accessibleParts.find((p) => p.id === partId);
    if (!found) return;

    const sc = found.stockCode || found.partNumber;
    // Non-admin strictly uses their logged-in warehouse; Admin uses part's warehouse or chosen warehouse
    const wh = isAdmin
      ? normalizeWarehouseCode(
          found.warehouse || found.supplier || adminDefaultWarehouse
        )
      : userWarehouse;

    const newItem: LabelQueueItem = {
      queueId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      stockCode: sc,
      stockClass: found.stockClass || '-',
      partNumber: found.partNumber,
      partName: found.partName,
      category: 'PT Antang Gunung Meratus',
      unit: found.unit,
      qtyPerLabel: found.standardPack,
      lotNumber: `DOC-${today.replace(/-/g, '').slice(2)}-${String(
        queue.length + 1
      ).padStart(2, '0')}`,
      rackLocation: found.rackLocation,
      warehouse: wh,
      barcodeValue: buildCombinedBarcode(sc, wh),
      prodDate: today,
      qcStatus: 'PASSED',
      copies: 2,
    };

    setQueue((prev) => [...prev, newItem]);
    setSelectedPartIdToAdd('');
  };

  const handleAddManualBlankItem = () => {
    const nextNum = queue.length + 1;
    const sc = `SC-100${nextNum}`;
    const wh = isAdmin ? adminDefaultWarehouse : userWarehouse;
    const newItem: LabelQueueItem = {
      queueId: `q-${Date.now()}-${nextNum}`,
      stockCode: sc,
      stockClass: 'A',
      partNumber: `PRT-2026-00${nextNum}`,
      partName: 'Komponen Sparepart Baru PT Antang Gunung Meratus',
      category: 'PT Antang Gunung Meratus',
      unit: 'PCS',
      qtyPerLabel: 25,
      lotNumber: `DOC-${today.replace(/-/g, '').slice(2)}-0${nextNum}`,
      rackLocation: 'RAK-A01-01',
      warehouse: wh,
      barcodeValue: buildCombinedBarcode(sc, wh),
      prodDate: today,
      qcStatus: 'PASSED',
      copies: 2,
    };
    setQueue((prev) => [...prev, newItem]);
  };

  const isLargeFormat = isLargeLabelFormat(settings);
  const activeSizePreset: LabelSizePresetId = isLargeFormat ? '150x100' : '70x50';

  const handleSelectSizePreset = (presetId: LabelSizePresetId) => {
    const preset = LABEL_SIZE_PRESETS[presetId];
    setSettings((prev) => ({
      ...prev,
      widthMm: preset.widthMm,
      heightMm: preset.heightMm,
      gapMm: preset.gapMm,
    }));
  };

  const handleApplyAdminWarehouseToAll = (chosenWh: string) => {
    if (!isAdmin) return;
    setAdminDefaultWarehouse(chosenWh);
    setQueue((prev) =>
      prev.map((item) => ({
        ...item,
        warehouse: chosenWh,
        barcodeValue: buildCombinedBarcode(
          item.stockCode || item.partNumber,
          chosenWh
        ),
      }))
    );
  };

  const updateQueueItem = (queueId: string, patch: Partial<LabelQueueItem>) => {
    setQueue((prev) =>
      prev.map((item) => {
        if (item.queueId !== queueId) return item;
        const updated = { ...item, ...patch };
        // Enforce logged-in warehouse for non-admin
        if (!isAdmin) {
          updated.warehouse = userWarehouse;
        }
        updated.barcodeValue = buildCombinedBarcode(
          updated.stockCode || updated.partNumber,
          updated.warehouse
        );
        return updated;
      })
    );
  };

  const removeQueueItem = (queueId: string) => {
    setQueue((prev) => prev.filter((item) => item.queueId !== queueId));
  };

  const handleUploadQueueFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploadedItems = await parsePrintQueueFile(file);
      if (uploadedItems.length === 0) {
        setBannerMessage('File Excel/CSV tidak memiliki baris item cetak yang valid.');
      } else {
        const normalizedItems = uploadedItems.map((it) => {
          const wh = isAdmin ? it.warehouse || adminDefaultWarehouse : userWarehouse;
          return {
            ...it,
            warehouse: wh,
            barcodeValue: buildCombinedBarcode(it.stockCode || it.partNumber, wh),
          };
        });
        setQueue((prev) => [...prev, ...normalizedItems]);
        setBannerMessage(
          `Berhasil memuat ${normalizedItems.length} baris item dari file "${file.name}" ke antrean cetak ${settings.widthMm}×${settings.heightMm}mm${
            !isAdmin ? ` (Warehouse otomatis diset ke ${userWarehouse} sesuai user login)` : ''
          }.`
        );
      }
    } catch (err) {
      setBannerMessage(
        `Gagal membaca file: ${err instanceof Error ? err.message : 'Format tidak valid'}`
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleUploadAba182File = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { sheetName, entries, skippedStockClassPCount } =
        await parseAba182ReportFile(file);
      if (entries.length === 0) {
        setBannerMessage(
          skippedStockClassPCount > 0
            ? `Semua ${skippedStockClassPCount} baris pada Report ABA182 Sheet "${sheetName}" memiliki Stock Class P sehingga tidak dimuat (hanya Stock Class selain P yang masuk).`
            : `Sheet "${sheetName}" pada file "${file.name}" tidak memiliki baris data yang valid.`
        );
        return;
      }

      let skippedOtherWhCount = 0;
      const readyItems: LabelQueueItem[] = [];

      for (const entry of entries) {
        const it = entry.item;
        if (isAdmin) {
          const wh = entry.hasExplicitWarehouse
            ? normalizeWarehouseCode(it.warehouse)
            : adminDefaultWarehouse;
          readyItems.push({
            ...it,
            warehouse: wh,
            barcodeValue: buildCombinedBarcode(it.stockCode || it.partNumber, wh),
          });
        } else {
          // Non-admin: strictly only load items for their logged-in warehouse (or rows without explicit warehouse)
          if (
            entry.hasExplicitWarehouse &&
            normalizeWarehouseCode(it.warehouse) !== userWarehouse
          ) {
            skippedOtherWhCount++;
            continue;
          }
          readyItems.push({
            ...it,
            warehouse: userWarehouse,
            barcodeValue: buildCombinedBarcode(
              it.stockCode || it.partNumber,
              userWarehouse
            ),
          });
        }
      }

      if (readyItems.length === 0) {
        setBannerMessage(
          `Report ABA182 "${file.name}" (Sheet "${sheetName}") memiliki ${entries.length} baris selain Stock Class P, namun tidak ada yang sesuai dengan Warehouse login Anda (${userWarehouse})${
            skippedStockClassPCount > 0
              ? ` (${skippedStockClassPCount} baris Stock Class P dilewati)`
              : ''
          }.`
        );
        return;
      }

      const totalCopiesLoaded = readyItems.reduce((sum, it) => sum + it.copies, 0);
      setQueue((prev) => [...prev, ...readyItems]);
      setBannerMessage(
        `Berhasil memuat ${readyItems.length} item (${totalCopiesLoaded} label) dari Report ABA182 Sheet "${sheetName}" ("${file.name}") · Qty/Label otomatis 1 · Status QC PASSED${
          skippedStockClassPCount > 0
            ? ` · ${skippedStockClassPCount} baris Stock Class P dilewati`
            : ''
        }${
          skippedOtherWhCount > 0
            ? ` · ${skippedOtherWhCount} baris warehouse lain dilewati (akses ${userWarehouse})`
            : ''
        }.`
      );
    } catch (err) {
      setBannerMessage(
        `Gagal membaca Report ABA182: ${
          err instanceof Error ? err.message : 'Format file tidak valid'
        }`
      );
    } finally {
      if (aba182FileInputRef.current) {
        aba182FileInputRef.current.value = '';
      }
    }
  };

  const handlePrintNow = () => {
    if (queue.length === 0) return;

    // 0. Save current queue & settings synchronously for top-level print window
    saveThermalPrintJob(queue, settings, activeTrxCode);

    // 1. Trigger native browser print dialog IMMEDIATELY in Landscape mode
    triggerThermalPrint(settings);

    // 2. Open the output modal and save the transaction in the background
    setPrintModalOpen(true);
    setIsPrinting(true);
    const currentRefNo = referenceNo.trim() || buildAutoPoReference(poSequence);
    const currentOperator =
      activeSession?.fullName ||
      activeSession?.username ||
      operatorName.trim() ||
      'Operator Gudang AGM';

    // Advance PO-date-sequence number automatically for the next print transaction
    const nextSeq = poSequence + 1;
    setPoSequence(nextSeq);
    setReferenceNo(buildAutoPoReference(nextSeq));
    try {
      localStorage.setItem(dailySeqStorageKey, String(nextSeq));
    } catch {
      // Ignore quota error
    }

    onExecutePrintAndSaveTransaction({
      transactionType,
      operatorName: currentOperator,
      referenceNo: currentRefNo,
    })
      .then((trxCode) => {
        setActiveTrxCode(trxCode);
        setBannerMessage(
          `Transaksi ${trxCode} (Ref: ${currentRefNo} · Operator: ${currentOperator}) berhasil disimpan (${totalStickerCopies} keping label Landscape ${settings.widthMm}x${settings.heightMm}mm).`
        );
      })
      .catch((err) => {
        setBannerMessage(
          `Catatan: Cetak tetap berjalan, namun penyimpanan transaksi terkendala (${
            err instanceof Error ? err.message : 'Kesalahan'
          }).`
        );
      })
      .finally(() => {
        setIsPrinting(false);
      });
  };

  const handleDownloadAllPngs = async () => {
    for (let i = 0; i < expandedStickers.length; i++) {
      const entry = expandedStickers[i];
      await downloadLabelAs300DpiPng(
        entry.item,
        settings,
        entry.copyNumber,
        entry.totalCopies,
        activeTrxCode
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Workspace Header & Unified Utility Strip */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        {/* Upper Tier: Brand Eyebrow, Crisp Title & Single Primary Print CTA */}
        <div className="px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
              <span>PT Antang Gunung Meratus</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-700">
                {settings.widthMm}×{settings.heightMm} mm Landscape
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-1 text-balance">
              Stasiun Cetak Label
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Barcode otomatis StockCode + Warehouse tanpa spasi · Bin Location &amp; Stock Class aktif
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={queue.length === 0 || !permissions.canPrintLabels}
              onClick={handlePrintNow}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 tabular-nums cursor-pointer bg-blue-600 text-white hover:bg-blue-700 shadow-xs disabled:bg-slate-100 disabled:text-slate-400 disabled:border disabled:border-slate-200 disabled:shadow-none disabled:cursor-not-allowed"
            >
              <Printer className="w-4 h-4" />
              {isPrinting
                ? 'Menyimpan...'
                : `Cetak ${totalStickerCopies} Label`}
            </button>
          </div>
        </div>

        {/* Lower Tier: Segmented Format Switcher + Clean Utility Actions */}
        <div className="px-6 py-3 bg-slate-50/75 border-t border-slate-200/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleUploadQueueFile}
            className="hidden"
          />
          <input
            ref={aba182FileInputRef}
            type="file"
            accept=".xlsx,.xls,.xlsm"
            onChange={handleUploadAba182File}
            className="hidden"
          />

          {/* 2-Format Label Size Segmented Control */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              Format Label
            </span>
            <div
              className="inline-flex items-center p-1 bg-slate-200/75 rounded-lg gap-1"
              role="group"
              aria-label="Pilih ukuran label thermal"
            >
              {(['70x50', '150x100'] as LabelSizePresetId[]).map((presetKey) => {
                const preset = LABEL_SIZE_PRESETS[presetKey];
                const isActive = activeSizePreset === presetKey;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => handleSelectSizePreset(presetKey)}
                    title={preset.desc}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap cursor-pointer tabular-nums ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {preset.shortLabel}{' '}
                    <span
                      className={`font-normal ${
                        isActive ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    >
                      · {presetKey === '70x50' ? 'Standar' : 'Besar'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quiet Grouped Utility Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={downloadPrintQueueTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg border border-transparent hover:border-slate-200/90 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              Template Excel
            </button>

            {permissions.canUploadExcelQueue && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 rounded-lg border border-slate-200/90 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-500" />
                  Upload Excel
                </button>

                <button
                  type="button"
                  onClick={() => aba182FileInputRef.current?.click()}
                  title='Upload Report ABA182 (otomatis membaca Sheet "PO - SC")'
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50/90 hover:bg-blue-100/90 rounded-lg border border-blue-200/90 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
                  Upload ABA182
                </button>
              </>
            )}

            {(permissions.canPrintLabels ||
              permissions.canChangeThermalSettings) && (
              <span
                aria-hidden="true"
                className="hidden sm:inline-block h-4 w-px bg-slate-200 mx-1"
              />
            )}

            {permissions.canPrintLabels && (
              <button
                type="button"
                onClick={() => setPrintModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg border border-transparent hover:border-slate-200/90 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                Export PNG / HTML
              </button>
            )}

            {permissions.canChangeThermalSettings && (
              <button
                type="button"
                onClick={() => setShowSettingsPanel((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  showSettingsPanel
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:bg-white hover:border-slate-200/90'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                Pengaturan Thermal
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Status Banner */}
      {bannerMessage && (
        <div className="bg-slate-900 text-white px-4 py-3 rounded-xl flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{bannerMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-slate-400 hover:text-white ml-4 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Thermal Calibration, Darkness / Burn Density & Gap Configuration Bar */}
      {showSettingsPanel && permissions.canChangeThermalSettings && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-3 gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Pengaturan Kertas Thermal Landscape ({settings.widthMm}×{settings.heightMm}mm), Gap Sensor & Kepekatan Hitam
              </h2>
              <p className="text-xs text-slate-500">
                Mendukung 2 format ukuran standar (70×50mm) dan besar (150×100mm dengan Stock Code & Deskripsi diperbesar).
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setSettings({
                  widthMm: 70,
                  heightMm: 50,
                  gapMm: 3,
                  marginSideMm: 1.5,
                  codeMode: 'QR_ONLY',
                  showSupplier: true,
                  showRackLocation: true,
                  showQcBadge: true,
                  showCopyIndex: true,
                  printGapMode: 'DRIVER_GAP_SENSOR',
                  thermalDarkness: 'PEKAT_TEBAL',
                  invertHeaderBlock: true,
                  printOrientationMode: 'LANDSCAPE_AUTO',
                })
              }
              className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap shrink-0"
            >
              Reset Default Landscape 70×50mm (Gap 3mm)
            </button>
          </div>

          {/* 1-Click Thermal Darkness / Density Preset Cards */}
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-2">
              Tingkat Ketebalan & Kepekatan Teks/Garis Kertas Thermal:
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {DARKNESS_OPTIONS.map((opt) => {
                const active = settings.thermalDarkness === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setSettings({ ...settings, thermalDarkness: opt.value })
                    }
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                      active
                        ? 'border-2 border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                    }`}
                  >
                    <Flame
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        active ? 'text-amber-400' : 'text-slate-500'
                      }`}
                    />
                    <div>
                      <div className="font-bold">{opt.label}</div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {opt.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 text-xs">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block font-semibold text-blue-700 mb-1">
                Orientasi Cetak Default (Landscape)
              </label>
              <select
                value={settings.printOrientationMode}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    printOrientationMode:
                      e.target.value as ThermalLabelSettings['printOrientationMode'],
                  })
                }
                className="w-full px-3 py-2 font-semibold border-2 border-blue-600 rounded-lg bg-blue-50/40 text-slate-900"
              >
                <option value="LANDSCAPE_AUTO">
                  Default Landscape di Dialog Print (@page landscape)
                </option>
                <option value="LANDSCAPE_70X50_LOCKED">
                  Kunci Ukuran Kertas Custom ({settings.widthMm}mm × {settings.heightMm}mm Landscape)
                </option>
                <option value="LANDSCAPE_ROTATE_90">
                  Putar Label 90° Landscape (Untuk Roll Portrait {settings.heightMm}×{settings.widthMm}mm)
                </option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Lebar Landscape (mm)
              </label>
              <input
                type="number"
                min={30}
                max={150}
                value={settings.widthMm}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    widthMm: Math.max(
                      30,
                      Math.min(150, Number(e.target.value) || 70)
                    ),
                  })
                }
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Tinggi Landscape (mm)
              </label>
              <input
                type="number"
                min={25}
                max={150}
                value={settings.heightMm}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    heightMm: Math.max(
                      25,
                      Math.min(150, Number(e.target.value) || 50)
                    ),
                  })
                }
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Jarak Gap Stiker (mm)
              </label>
              <input
                type="number"
                min={0}
                max={15}
                value={settings.gapMm}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    gapMm: Math.max(0, Math.min(15, Number(e.target.value) || 0)),
                  })
                }
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Tampilan Kode Scan
              </label>
              <select
                value={settings.codeMode}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    codeMode: e.target.value as ThermalLabelSettings['codeMode'],
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="QR_ONLY">QR Code 2D (Default)</option>
                <option value="BARCODE_AND_QR">Barcode 1D + QR Code 2D</option>
                <option value="BARCODE_ONLY">
                  Barcode 1D Lebar Penuh
                </option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-900">
                <input
                  type="checkbox"
                  checked={settings.invertHeaderBlock}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      invertHeaderBlock: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300"
                />
                <span>Blok Header Hitam Kontras (PT Antang Gunung Meratus)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showRackLocation}
                  onChange={(e) =>
                    setSettings({ ...settings, showRackLocation: e.target.checked })
                  }
                  className="rounded border-slate-300"
                />
                <span>Tampilkan Lokasi Rak</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showSupplier}
                  onChange={(e) =>
                    setSettings({ ...settings, showSupplier: e.target.checked })
                  }
                  className="rounded border-slate-300"
                />
                <span>Tampilkan Warehouse</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showQcBadge}
                  onChange={(e) =>
                    setSettings({ ...settings, showQcBadge: e.target.checked })
                  }
                  className="rounded border-slate-300"
                />
                <span>Tampilkan Status QC</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showCopyIndex}
                  onChange={(e) =>
                    setSettings({ ...settings, showCopyIndex: e.target.checked })
                  }
                  className="rounded border-slate-300"
                />
                <span>Tampilkan Nomor Urut (#1/3)</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Main Two-Column Split: Left (Batch Queue & Metadata) | Right (Live 70x50mm Thermal Roll + Gap Preview) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols): Transaction Info & Multi-Item Batch Editor */}
        <div className="xl:col-span-7 min-w-0 space-y-5">
          {/* Transaction Header Form */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 min-w-0 overflow-hidden">
            <h2 className="text-sm font-bold text-slate-900 mb-3">
              1. Informasi Transaksi Label (Tercatat di Riwayat Transaksi)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Jenis Transaksi
                </label>
                <select
                  value={transactionType}
                  onChange={(e) =>
                    setTransactionType(e.target.value as TransactionType)
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
                >
                  {TRANSACTION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  No. Referensi (PO / WO / SJ) — Otomatis
                </label>
                <div className="w-full px-3 py-2 font-mono font-bold bg-slate-100 border border-slate-300 text-slate-900 rounded-lg flex flex-wrap items-center justify-between gap-2 select-all">
                  <span className="break-all">{referenceNo}</span>
                  <span className="text-[10px] font-sans font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded shrink-0">
                    PO-Tanggal-Urut #{String(poSequence).padStart(3, '0')}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Operator / Petugas Gudang (Sesuai Login)
                </label>
                <div
                  className="w-full px-3 py-2 font-semibold bg-amber-50/70 border border-amber-300 text-slate-900 rounded-lg flex flex-wrap items-center justify-between gap-2 select-none"
                  title="Otomatis terisi sesuai nama pengguna yang sedang login"
                >
                  <span className="break-words">{loggedInOperatorName}</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded shrink-0">
                    <Lock className="w-3 h-3 text-amber-700" />
                    {activeSession?.username || 'login'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Multi-Item Print Queue Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 min-w-0 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">
                  2. Daftar Item yang Akan Dicetak ({totalUniqueItems} Item · {totalStickerCopies} Keping Label)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isAdmin
                    ? 'Mode ADMIN: Anda dapat memilih Warehouse pada setiap baris item atau mengubah Warehouse seluruh antrean sekaligus.'
                    : `Mode ${activeSession?.role || 'STOREMAN'}: Kolom Warehouse otomatis terisi sesuai warehouse login Anda (${userWarehouse}).`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {isAdmin ? (
                  <div className="inline-flex items-center gap-1.5 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5 text-xs">
                    <span className="font-semibold text-blue-900 whitespace-nowrap">
                      Set Warehouse (Admin):
                    </span>
                    <select
                      value={adminDefaultWarehouse}
                      onChange={(e) =>
                        handleApplyAdminWarehouseToAll(e.target.value)
                      }
                      className="font-mono font-bold text-blue-900 bg-white border border-blue-300 rounded px-2 py-0.5 text-xs cursor-pointer"
                      title="Pilih warehouse untuk diterapkan ke semua item di antrean"
                    >
                      {warehouseOptions.map((wh) => (
                        <option key={wh} value={wh}>
                          {wh}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                    <Lock className="w-3.5 h-3.5 text-amber-700" />
                    Warehouse Login: {userWarehouse}
                  </span>
                )}

                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQueue([])}
                    className="text-xs font-medium text-red-600 hover:text-red-700 whitespace-nowrap shrink-0"
                  >
                    Kosongkan Antrean
                  </button>
                )}
              </div>
            </div>

            {/* Quick Add Toolbar — Responsive 2-Row Box (Never overflows card boundaries) */}
            <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-3 my-4 space-y-2.5 min-w-0">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 min-w-0">
                <div className="md:col-span-5 min-w-0">
                  <input
                    type="text"
                    value={partSearchFilter}
                    onChange={(e) => setPartSearchFilter(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const q = partSearchFilter.trim().toLowerCase();
                        if (!q) return;
                        const match = accessibleParts.find(
                          (p) =>
                            (p.stockCode || '').toLowerCase().includes(q) ||
                            p.partNumber.toLowerCase().includes(q) ||
                            p.partName.toLowerCase().includes(q)
                        );
                        if (match) {
                          handleAddFromMasterPart(match.id);
                          setPartSearchFilter('');
                        } else if (!isAdmin) {
                          const existsInOtherWh = parts.some(
                            (p) =>
                              (p.stockCode || '').toLowerCase().includes(q) ||
                              p.partNumber.toLowerCase().includes(q)
                          );
                          if (existsInOtherWh) {
                            setBannerMessage(
                              `Part "${partSearchFilter.trim()}" terdaftar di warehouse lain. Akun ${userWarehouse} hanya dapat memilih Master Part milik Warehouse ${userWarehouse} (kecuali Admin).`
                            );
                          }
                        }
                      }
                    }}
                    placeholder={
                      isAdmin
                        ? `Cari dari ${accessibleParts.length.toLocaleString('id-ID')} Part Semua WH (Enter = Tambah)...`
                        : `Cari dari ${accessibleParts.length.toLocaleString('id-ID')} Part ${userWarehouse} (Enter = Tambah)...`
                    }
                    className="w-full min-w-0 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="md:col-span-7 min-w-0">
                  <select
                    value={selectedPartIdToAdd}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedPartIdToAdd(val);
                      if (val) handleAddFromMasterPart(val);
                    }}
                    className="w-full min-w-0 max-w-full truncate px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
                  >
                    <option value="">
                      {isAdmin
                        ? `+ Pilih & Tambah Item dari Master Part (${accessibleParts.length.toLocaleString('id-ID')} part semua warehouse)...`
                        : `+ Pilih & Tambah Item dari Master Part ${userWarehouse} (${accessibleParts.length.toLocaleString('id-ID')} part tersedia)...`}
                    </option>
                    {(() => {
                      const q = partSearchFilter.trim().toLowerCase();
                      const filtered = q
                        ? accessibleParts.filter(
                            (p) =>
                              (p.stockCode || '').toLowerCase().includes(q) ||
                              p.partNumber.toLowerCase().includes(q) ||
                              p.partName.toLowerCase().includes(q) ||
                              p.rackLocation.toLowerCase().includes(q)
                          )
                        : accessibleParts;
                      return filtered.slice(0, 300).map((p) => {
                        const shortName =
                          p.partName.length > 48
                            ? `${p.partName.slice(0, 48)}...`
                            : p.partName;
                        return (
                          <option key={p.id} value={p.id}>
                            {p.stockCode || p.partNumber} ({p.partNumber}) — {shortName} [{normalizeWarehouseCode(p.warehouse)} · {p.rackLocation}]
                          </option>
                        );
                      });
                    })()}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] text-slate-500">
                  {isAdmin
                    ? 'Mode Admin: dapat memilih Master Part dari seluruh warehouse (LBR1, SPT1, IDMG). Ketik lalu tekan Enter atau pilih dari dropdown:'
                    : `Hanya Master Part milik Warehouse ${userWarehouse} yang tersedia untuk dipilih. Ketik lalu tekan Enter atau pilih dari dropdown:`}
                </span>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleAddManualBlankItem}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Baris Manual
                  </button>

                  {permissions.canUploadExcelQueue && (
                    <>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload Excel
                      </button>

                      <button
                        type="button"
                        onClick={() => aba182FileInputRef.current?.click()}
                        title='Upload Report ABA182 (Sheet "PO - SC")'
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Upload ABA182
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Queue Items List */}
            {queue.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center">
                <Layers className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Antrean Cetak Masih Kosong
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-4">
                  Pilih part dari dropdown di atas, upload file Excel / Report ABA182 (Sheet PO - SC), atau tambahkan baris manual untuk mulai mencetak label {settings.widthMm}×{settings.heightMm}mm.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleAddManualBlankItem}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Item Cetak Pertama
                  </button>
                  {permissions.canUploadExcelQueue && (
                    <>
                      <button
                        type="button"
                        onClick={() => aba182FileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Upload ABA182 (PO - SC)
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload Excel / CSV
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3.5">
                {queue.map((item, idx) => {
                  const combinedBc = buildCombinedBarcode(
                    item.stockCode || item.partNumber,
                    item.warehouse
                  );

                  return (
                    <div
                      key={item.queueId}
                      className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 hover:bg-white transition-colors space-y-3"
                    >
                      {/* Row 1: Top bar (Index + Copy Stepper) & 3-Column Identity Grid */}
                      <div className="space-y-2.5 pb-2.5 border-b border-slate-200/80">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-200/80 font-mono text-xs font-bold text-slate-800 tabular-nums">
                            Item #{idx + 1}
                          </span>

                          {/* Copy Count Stepper & Remove */}
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-semibold text-slate-600">
                              Jml Label:
                            </span>
                            <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white">
                              <button
                                type="button"
                                onClick={() =>
                                  updateQueueItem(item.queueId, {
                                    copies: Math.max(1, item.copies - 1),
                                  })
                                }
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                                title="Kurangi Jumlah Copy"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={item.copies}
                                onChange={(e) =>
                                  updateQueueItem(item.queueId, {
                                    copies: Math.max(
                                      1,
                                      Math.min(100, Number(e.target.value) || 1)
                                    ),
                                  })
                                }
                                className="w-11 text-center font-mono text-xs font-bold text-slate-900 focus:outline-none tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateQueueItem(item.queueId, {
                                    copies: Math.min(100, item.copies + 1),
                                  })
                                }
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                                title="Tambah Jumlah Copy"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => removeQueueItem(item.queueId)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                              title="Hapus Item dari Antrean"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          <div>
                            <span className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                              STOCK CODE
                            </span>
                            <input
                              type="text"
                              value={item.stockCode}
                              onChange={(e) =>
                                updateQueueItem(item.queueId, {
                                  stockCode: e.target.value,
                                })
                              }
                              placeholder="Stock Code"
                              className="w-full font-mono font-bold text-slate-900 bg-white px-2.5 py-1.5 border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                            />
                          </div>

                          <div>
                            <span className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                              PART NUMBER (PN)
                            </span>
                            <input
                              type="text"
                              value={item.partNumber}
                              onChange={(e) =>
                                updateQueueItem(item.queueId, {
                                  partNumber: e.target.value,
                                })
                              }
                              placeholder="Part Number"
                              className="w-full font-mono font-semibold text-slate-800 bg-white px-2.5 py-1.5 border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                            />
                          </div>

                          <div>
                            <span className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                              BARCODE OTOMATIS (STOCKCODE+WH)
                            </span>
                            <div className="w-full font-mono font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1.5 rounded-md break-all">
                              {combinedBc}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Row 2: Full-width Nama Barang Input (for long descriptions) */}
                      <div className="text-[11px]">
                        <label className="block font-semibold text-slate-600 mb-0.5">
                          Nama Barang / Deskripsi (Otomatis 2 baris & ukuran huruf menyesuaikan jika nama panjang)
                        </label>
                        <input
                          type="text"
                          maxLength={160}
                          value={item.partName}
                          onChange={(e) =>
                            updateQueueItem(item.queueId, {
                              partName: e.target.value,
                            })
                          }
                          placeholder="Masukkan nama atau deskripsi lengkap barang..."
                          className="w-full px-2.5 py-1.5 font-medium text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-slate-900"
                        />
                      </div>

                      {/* Row 3: Warehouse, Stock Class, Lokasi Rak, Qty/Isi, Satuan, No Document Number, Tanggal */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-[11px]">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-0.5">
                            {isAdmin ? 'Pilih Warehouse *' : 'Warehouse (Sesuai Login)'}
                          </label>
                          {isAdmin ? (
                            <select
                              value={item.warehouse}
                              onChange={(e) =>
                                updateQueueItem(item.queueId, {
                                  warehouse: e.target.value,
                                })
                              }
                              className="w-full px-2.5 py-1.5 font-mono font-bold bg-white border border-blue-400 text-slate-900 rounded-md cursor-pointer focus:outline-none focus:ring-1 focus:ring-blue-600"
                            >
                              {Array.from(
                                new Set([...warehouseOptions, item.warehouse])
                              ).map((wh) => (
                                <option key={wh} value={wh}>
                                  {wh}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div
                              className="w-full px-2.5 py-1.5 font-mono font-bold bg-amber-50/80 border border-amber-300 text-amber-950 rounded-md flex items-center justify-between gap-1 select-none"
                              title={`Otomatis terisi sesuai Warehouse pengguna login (${userWarehouse})`}
                            >
                              <span>{userWarehouse}</span>
                              <Lock className="w-3 h-3 text-amber-700 shrink-0" />
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-700 mb-0.5">
                            Stock Class *
                          </label>
                          <input
                            type="text"
                            maxLength={40}
                            value={item.stockClass || ''}
                            onChange={(e) =>
                              updateQueueItem(item.queueId, {
                                stockClass: e.target.value.toUpperCase(),
                              })
                            }
                            placeholder="Misal: A / B / C / S"
                            className="w-full px-2.5 py-1.5 font-mono font-bold bg-white border border-slate-300 rounded-md"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-700 mb-0.5">
                            Lokasi Rak / Bin *
                          </label>
                          <input
                            type="text"
                            value={item.rackLocation}
                            onChange={(e) =>
                              updateQueueItem(item.queueId, {
                                rackLocation: e.target.value,
                              })
                            }
                            placeholder="RAK-A01-02"
                            className="w-full px-2.5 py-1.5 font-mono font-bold bg-white border border-slate-300 rounded-md"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-500 mb-0.5">
                            Qty / Isi Label
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={item.qtyPerLabel}
                            onChange={(e) =>
                              updateQueueItem(item.queueId, {
                                qtyPerLabel: Math.max(
                                  1,
                                  Number(e.target.value) || 1
                                ),
                              })
                            }
                            className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md tabular-nums"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-500 mb-0.5">
                            Satuan
                          </label>
                          <input
                            type="text"
                            value={item.unit}
                            onChange={(e) =>
                              updateQueueItem(item.queueId, {
                                unit: e.target.value.toUpperCase(),
                              })
                            }
                            className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-slate-500 mb-0.5">
                            No Document Number
                          </label>
                          <input
                            type="text"
                            value={item.lotNumber}
                            placeholder="Masukkan No Document Number..."
                            onChange={(e) =>
                              updateQueueItem(item.queueId, {
                                lotNumber: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-500 mb-0.5">
                            Tanggal
                          </label>
                          <input
                            type="date"
                            value={item.prodDate}
                            onChange={(e) =>
                              updateQueueItem(item.queueId, {
                                prodDate: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): Live Thermal Roll 70x50mm + Gap Visual Simulator */}
        <div className="xl:col-span-5 min-w-0 bg-white border border-slate-200 rounded-xl p-5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Pratinjau Roll Thermal {settings.widthMm}×{settings.heightMm}mm + Gap {settings.gapMm}mm
              </h2>
              <p className="text-xs text-slate-500">
                PT Antang Gunung Meratus · Mode <strong className="text-slate-900">{settings.thermalDarkness}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href="/?agm_print=1"
                target="_blank"
                rel="noopener"
                onMouseDown={() =>
                  saveThermalPrintJob(queue, settings, activeTrxCode)
                }
                onClick={(e) => {
                  if (expandedStickers.length === 0) {
                    e.preventDefault();
                    return;
                  }
                  saveThermalPrintJob(queue, settings, activeTrxCode);
                  if (!isRunningInIframe()) {
                    e.preventDefault();
                    triggerThermalPrint(settings);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  expandedStickers.length === 0 ? 'opacity-40 pointer-events-none' : ''
                }`}
                title="Langsung buka dialog printer Windows"
              >
                <Printer className="w-3.5 h-3.5" />
                Tes Cetak Pekat
              </a>
            </div>
          </div>

          {/* Quick Darkness Selector above Preview */}
          <div className="flex items-center justify-between gap-1 p-1 bg-slate-100 rounded-lg mb-3 text-[11px]">
            {(
              ['NORMAL', 'PEKAT_TEBAL', 'ULTRA_PEKAT'] as ThermalDarknessLevel[]
            ).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() =>
                  setSettings({ ...settings, thermalDarkness: lvl })
                }
                className={`flex-1 py-1.5 px-2 font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  settings.thermalDarkness === lvl
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lvl === 'NORMAL'
                  ? 'Standar'
                  : lvl === 'PEKAT_TEBAL'
                  ? 'Pekat & Tebal'
                  : 'Ultra-Pekat'}
              </button>
            ))}
          </div>

          {/* Dimension Specification Legend */}
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 mb-4 tabular-nums">
            <span>LANDSCAPE: {settings.widthMm}×{settings.heightMm} mm</span>
            <span>·</span>
            <span>GAP: {settings.gapMm} mm</span>
            <span>·</span>
            <span>BC: SC+WH</span>
          </div>

          {expandedStickers.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-400">
              Tambahkan item di sebelah kiri untuk melihat pratinjau roll thermal {settings.widthMm}×{settings.heightMm}mm.
            </div>
          ) : (
            <div className="max-h-[680px] w-full overflow-y-auto overflow-x-auto pr-1 flex flex-col items-center">
              {/* Thermal Roll Backing Paper Liner Container */}
              <div
                style={{
                  paddingLeft: `${settings.marginSideMm * 2.2}mm`,
                  paddingRight: `${settings.marginSideMm * 2.2}mm`,
                  paddingTop: `${Math.max(2, settings.gapMm)}mm`,
                  paddingBottom: `${Math.max(2, settings.gapMm)}mm`,
                }}
                className="bg-sky-100/90 border-x-2 border-sky-300 shadow-inner flex flex-col items-center shrink-0"
              >
                {/* Top Roll Feed Direction Header */}
                <div className="w-full text-center font-mono text-[9px] text-sky-800 pb-1.5 border-b border-dashed border-sky-300 mb-2">
                  ▲ ARAH KELUAR KERTAS PRINTER THERMAL ({settings.widthMm}×{settings.heightMm}mm{isLargeFormat ? ' · SKALA PRATINJAU 60%' : ''}) ▲
                </div>

                {expandedStickers.slice(0, 20).map((entry, idx) => {
                  const previewScale = isLargeFormat ? 0.58 : 1;
                  return (
                    <React.Fragment
                      key={`${entry.item.queueId}-${entry.copyNumber}`}
                    >
                      {/* Die-cut Thermal Sticker + Non-overlapping Action Bar */}
                      <div className="flex flex-col items-center">
                        <div
                          style={{
                            width: `${settings.widthMm * previewScale}mm`,
                            height: `${settings.heightMm * previewScale}mm`,
                          }}
                          className="rounded-[5px] shadow-xs overflow-hidden bg-white relative"
                        >
                          <div
                            style={{
                              width: `${settings.widthMm}mm`,
                              height: `${settings.heightMm}mm`,
                              transform:
                                previewScale !== 1
                                  ? `scale(${previewScale})`
                                  : undefined,
                              transformOrigin: 'top left',
                            }}
                          >
                            <ThermalLabel70x50
                              item={entry.item}
                              settings={settings}
                              copyNumber={entry.copyNumber}
                              totalCopies={entry.totalCopies}
                            />
                          </div>
                        </div>
                        <div className="w-full flex items-center justify-between px-1 pt-1">
                          <span className="text-[10px] font-mono font-semibold text-sky-900">
                            Keping #{idx + 1} ({entry.item.stockCode || entry.item.partNumber})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              downloadLabelAs300DpiPng(
                                entry.item,
                                settings,
                                entry.copyNumber,
                                entry.totalCopies,
                                activeTrxCode
                              )
                            }
                            className="bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-medium px-2 py-0.5 rounded inline-flex items-center gap-1 transition-colors cursor-pointer"
                            title="Download Label Ini (PNG 300 DPI Hitam Pekat)"
                          >
                            <ImageIcon className="w-3 h-3" />
                            PNG 300 DPI
                          </button>
                        </div>
                      </div>

                      {/* Physical Gap Pitch Visualizer between labels on the roll */}
                      {idx < Math.min(expandedStickers.length, 20) - 1 && (
                        <div
                          style={{
                            height: `${Math.max(14, settings.gapMm * 4.5)}px`,
                          }}
                          className="w-full flex items-center justify-between px-1 my-0.5 relative"
                        >
                          <div className="w-2 h-1.5 bg-sky-300/80 rounded-r-xs" />
                          <div className="flex-1 border-t border-dashed border-sky-400 mx-1 flex items-center justify-center">
                            <span className="bg-sky-100 px-1.5 text-[9px] font-mono font-semibold text-sky-700 -mt-2 tabular-nums">
                              GAP {settings.gapMm} mm
                            </span>
                          </div>
                          <div className="w-2 h-1.5 bg-sky-300/80 rounded-l-xs" />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}

                {expandedStickers.length > 20 && (
                  <div className="mt-3 text-[11px] font-mono text-sky-900 bg-white/80 px-3 py-1.5 rounded-md">
                    + {expandedStickers.length - 20} keping label lainnya siap dicetak...
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* READY-TO-PRINT MODAL */}
      {printModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Panel Output Cetak Printer Thermal — PT Antang Gunung Meratus ({settings.widthMm}×{settings.heightMm}mm Landscape)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Total {totalStickerCopies} keping label hitam pekat siap dicetak. Pilih metode cetak sesuai perangkat printer Anda:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPrintModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 3 Guaranteed Output Methods */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <a
                href="/?agm_print=1"
                target="_blank"
                rel="noopener"
                onMouseDown={() =>
                  saveThermalPrintJob(queue, settings, activeTrxCode)
                }
                onClick={(e) => {
                  saveThermalPrintJob(queue, settings, activeTrxCode);
                  if (!isRunningInIframe()) {
                    e.preventDefault();
                    triggerThermalPrint(settings);
                  }
                }}
                className="flex flex-col items-start justify-between p-4 border-2 border-blue-600 bg-blue-50/60 hover:bg-blue-100/70 rounded-xl text-left transition-colors cursor-pointer"
              >
                <div>
                  <Printer className="w-5 h-5 text-blue-600 mb-2" />
                  <div className="font-bold text-slate-900">
                    1. Cetak Langsung (Dialog Printer)
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Buka jendela cetak sistem Landscape untuk printer thermal USB/LAN (Zebra, Xprinter, TSC, Blueprint).
                  </p>
                </div>
                <span className="mt-3 inline-block font-semibold text-blue-700 underline">
                  Buka Dialog Print Sekarang →
                </span>
              </a>

              <button
                type="button"
                onClick={() =>
                  downloadStandalonePrintFile(settings, activeTrxCode)
                }
                className="flex flex-col items-start justify-between p-4 border border-slate-200 bg-slate-50 hover:bg-slate-100 rounded-xl text-left transition-colors cursor-pointer"
              >
                <div>
                  <FileCode2 className="w-5 h-5 text-slate-800 mb-2" />
                  <div className="font-bold text-slate-900">
                    2. File Siap-Cetak {settings.widthMm}×{settings.heightMm}mm (.HTML)
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Jika dialog cetak diblokir oleh preview browser, unduh & buka file ini untuk langsung otomatis Ctrl+P.
                  </p>
                </div>
                <span className="mt-3 inline-block font-semibold text-slate-900 underline">
                  Unduh Dokumen Cetak →
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownloadAllPngs}
                className="flex flex-col items-start justify-between p-4 border border-slate-200 bg-slate-50 hover:bg-slate-100 rounded-xl text-left transition-colors cursor-pointer"
              >
                <div>
                  <ImageIcon className="w-5 h-5 text-emerald-700 mb-2" />
                  <div className="font-bold text-slate-900">
                    3. Gambar Label 300 DPI (.PNG)
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Resolusi tajam {Math.round((settings.widthMm * 300) / 25.4)}×{Math.round((settings.heightMm * 300) / 25.4)} px hitam pekat untuk aplikasi printer thermal Bluetooth / HP / RawBT.
                  </p>
                </div>
                <span className="mt-3 inline-block font-semibold text-emerald-700 underline">
                  Unduh Semua PNG ({totalStickerCopies}) →
                </span>
              </button>
            </div>

            {/* Live Preview of Pages inside Modal */}
            <div className="flex-1 overflow-y-auto bg-slate-100 border border-slate-200 rounded-xl p-4 flex flex-col items-center gap-3">
              <div className="text-[11px] font-mono text-slate-600">
                Pratinjau Keping Label ({totalStickerCopies} Halaman Landscape @ {settings.widthMm}×{settings.heightMm}mm):
              </div>
              {expandedStickers.map((entry) => {
                const modalScale = isLargeFormat ? 0.72 : 1;
                return (
                  <div
                    key={`modal-preview-${entry.item.queueId}-${entry.copyNumber}`}
                    style={{
                      width: `${settings.widthMm * modalScale}mm`,
                      height: `${settings.heightMm * modalScale}mm`,
                    }}
                    className="bg-white shadow-sm rounded-[4px] overflow-hidden shrink-0"
                  >
                    <div
                      style={{
                        width: `${settings.widthMm}mm`,
                        height: `${settings.heightMm}mm`,
                        transform:
                          modalScale !== 1 ? `scale(${modalScale})` : undefined,
                        transformOrigin: 'top left',
                      }}
                    >
                      <ThermalLabel70x50
                        item={entry.item}
                        settings={settings}
                        copyNumber={entry.copyNumber}
                        totalCopies={entry.totalCopies}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPrintModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
              >
                Tutup Panel
              </button>
              <a
                href="/?agm_print=1"
                target="_blank"
                rel="noopener"
                onMouseDown={() =>
                  saveThermalPrintJob(queue, settings, activeTrxCode)
                }
                onClick={(e) => {
                  saveThermalPrintJob(queue, settings, activeTrxCode);
                  if (!isRunningInIframe()) {
                    e.preventDefault();
                    triggerThermalPrint(settings);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Cetak ke Printer Sekarang
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
