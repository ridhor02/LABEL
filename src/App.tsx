/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { LogIn, LogOut, Printer, ShieldCheck } from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  loginWithGoogle,
  logoutUser,
  OperationType,
} from './firebase';
import {
  BLUEPRINT_CONSTRAINTS,
  buildCombinedBarcode,
  LabelQueueItem,
  LabelTransactionRecord,
  PartInput,
  PartRecord,
  sanitizePartInput,
  ThermalLabelSettings,
  TransactionType,
} from './types';
import { DEMO_MASTER_PARTS } from './utils/excelUpload';
import {
  loadThermalPrintJob,
  saveThermalPrintJob,
} from './utils/thermalPrintEngine';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BatchPrintWorkspace } from './components/BatchPrintWorkspace';
import { MasterPartView } from './components/MasterPartView';
import { TransactionHistoryView } from './components/TransactionHistoryView';
import { ThermalLabel70x50 } from './components/ThermalLabel70x50';

type ActiveTab = 'PRINT_STATION' | 'MASTER_PART' | 'TRANSACTIONS' | 'CALIBRATION_GUIDE';

function generateSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function AppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('PRINT_STATION');

  const [parts, setParts] = useState<PartRecord[]>([]);
  const [partsLoading, setPartsLoading] = useState<boolean>(false);

  const [transactions, setTransactions] = useState<LabelTransactionRecord[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState<boolean>(false);

  const today = new Date().toISOString().slice(0, 10);

  const isStandalonePrintTab =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('agm_print') === '1';

  const storedJob = isStandalonePrintTab ? loadThermalPrintJob() : null;

  // Initial print queue pre-populated with 2 realistic 70x50mm items so user can inspect immediately
  const [queue, setQueue] = useState<LabelQueueItem[]>(() =>
    storedJob && Array.isArray(storedJob.queue) && storedJob.queue.length > 0
      ? storedJob.queue
      : [
          {
            queueId: 'init-1',
            stockCode: DEMO_MASTER_PARTS[0].stockCode,
            partNumber: DEMO_MASTER_PARTS[0].partNumber,
            partName: DEMO_MASTER_PARTS[0].partName,
            category: DEMO_MASTER_PARTS[0].category,
            unit: DEMO_MASTER_PARTS[0].unit,
            qtyPerLabel: DEMO_MASTER_PARTS[0].standardPack,
            lotNumber: `LOT-${today.replace(/-/g, '').slice(2)}-A01`,
            rackLocation: DEMO_MASTER_PARTS[0].rackLocation,
            warehouse: DEMO_MASTER_PARTS[0].warehouse,
            barcodeValue: buildCombinedBarcode(
              DEMO_MASTER_PARTS[0].stockCode,
              DEMO_MASTER_PARTS[0].warehouse
            ),
            prodDate: today,
            qcStatus: 'PASSED',
            copies: 2,
          },
          {
            queueId: 'init-2',
            stockCode: DEMO_MASTER_PARTS[1].stockCode,
            partNumber: DEMO_MASTER_PARTS[1].partNumber,
            partName: DEMO_MASTER_PARTS[1].partName,
            category: DEMO_MASTER_PARTS[1].category,
            unit: DEMO_MASTER_PARTS[1].unit,
            qtyPerLabel: DEMO_MASTER_PARTS[1].standardPack,
            lotNumber: `LOT-${today.replace(/-/g, '').slice(2)}-B02`,
            rackLocation: DEMO_MASTER_PARTS[1].rackLocation,
            warehouse: DEMO_MASTER_PARTS[1].warehouse,
            barcodeValue: buildCombinedBarcode(
              DEMO_MASTER_PARTS[1].stockCode,
              DEMO_MASTER_PARTS[1].warehouse
            ),
            prodDate: today,
            qcStatus: 'PASSED',
            copies: 1,
          },
        ]
  );

  const [settings, setSettings] = useState<ThermalLabelSettings>(() =>
    storedJob && storedJob.settings
      ? storedJob.settings
      : {
          widthMm: 70,
          heightMm: 50,
          gapMm: 3,
          marginSideMm: 1.5,
          codeMode: 'BARCODE_AND_QR',
          showSupplier: true,
          showRackLocation: true,
          showQcBadge: true,
          showCopyIndex: true,
          printGapMode: 'DRIVER_GAP_SENSOR',
          thermalDarkness: 'PEKAT_TEBAL',
          invertHeaderBlock: true,
          printOrientationMode: 'LANDSCAPE_AUTO',
        }
  );

  const [lastTransactionCode, setLastTransactionCode] = useState<string>(() =>
    storedJob?.transactionCode || `TRX-${today.replace(/-/g, '')}-001`
  );

  // Keep localStorage print job synchronized whenever queue or settings change
  useEffect(() => {
    if (!isStandalonePrintTab) {
      saveThermalPrintJob(queue, settings, lastTransactionCode);
    }
  }, [isStandalonePrintTab, queue, settings, lastTransactionCode]);

  // Auto-trigger native Windows Print Dialog when opened in the unsandboxed top-level print tab (?agm_print=1)
  useEffect(() => {
    if (!isStandalonePrintTab) return;
    const timer = window.setTimeout(() => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors
      }
      window.print();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isStandalonePrintTab]);

  // 1. Auth Readiness Subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // 2. Live Firestore Subscription for Master Parts (/parts)
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady || !uid) {
      setParts([]);
      return;
    }

    setPartsLoading(true);
    const partsPath = 'parts';
    const q = query(
      collection(db, partsPath),
      where('ownerId', '==', uid),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loaded: PartRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const stockCode = String(data.stockCode || data.partNumber || 'STK001');
          const warehouse = String(data.warehouse || data.supplier || 'WH-AGM01');
          return {
            id: docSnap.id,
            stockCode,
            partNumber: String(data.partNumber || stockCode),
            partName: String(data.partName || ''),
            category: String(data.category || 'Mechanical'),
            unit: String(data.unit || 'PCS'),
            standardPack: Number(data.standardPack || 1),
            rackLocation: String(data.rackLocation || ''),
            warehouse,
            supplier: warehouse,
            barcodeValue: buildCombinedBarcode(stockCode, warehouse),
            ownerId: String(data.ownerId || ''),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        loaded.sort((a, b) => a.stockCode.localeCompare(b.stockCode));
        setParts(loaded);
        setPartsLoading(false);
      },
      (error) => {
        setPartsLoading(false);
        handleFirestoreError(error, OperationType.LIST, partsPath);
      }
    );

    return unsubscribe;
  }, [authReady, user?.uid]);

  // 3. Live Firestore Subscription for Label Transactions (/label_transactions)
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady || !uid) {
      setTransactions([]);
      return;
    }

    setTransactionsLoading(true);
    const trxPath = 'label_transactions';
    const q = query(
      collection(db, trxPath),
      where('ownerId', '==', uid),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loaded: LabelTransactionRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            transactionCode: String(data.transactionCode || ''),
            transactionType: (data.transactionType as TransactionType) || 'INCOMING',
            operatorName: String(data.operatorName || ''),
            referenceNo: String(data.referenceNo || ''),
            totalItems: Number(data.totalItems || 1),
            totalLabelsPrinted: Number(data.totalLabelsPrinted || 1),
            labelWidthMm: Number(data.labelWidthMm || 70),
            labelHeightMm: Number(data.labelHeightMm || 50),
            gapMm: Number(data.gapMm || 3),
            primaryPartNumber: String(data.primaryPartNumber || ''),
            primaryPartName: String(data.primaryPartName || ''),
            lotNumber: String(data.lotNumber || ''),
            qtyPerLabel: Number(data.qtyPerLabel || 1),
            unit: String(data.unit || 'PCS'),
            rackLocation: String(data.rackLocation || ''),
            itemsSummary: String(data.itemsSummary || ''),
            partNumbers: Array.isArray(data.partNumbers)
              ? data.partNumbers.map(String)
              : [],
            ownerId: String(data.ownerId || ''),
            createdAt: data.createdAt,
          };
        });
        loaded.sort((a, b) => {
          const tA = a.createdAt?.toMillis() || 0;
          const tB = b.createdAt?.toMillis() || 0;
          return tB - tA;
        });
        setTransactions(loaded);
        setTransactionsLoading(false);
      },
      (error) => {
        setTransactionsLoading(false);
        handleFirestoreError(error, OperationType.LIST, trxPath);
      }
    );

    return unsubscribe;
  }, [authReady, user?.uid]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await loginWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Gagal masuk dengan Google.'
      );
    }
  };

  // Master Part CRUD Operations
  const handleCreatePart = async (input: PartInput) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const clean = sanitizePartInput(input);
    const docId = generateSafeDocId('part');
    const path = `parts/${docId}`;
    try {
      await setDoc(doc(db, 'parts', docId), {
        ...clean,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const handleBulkCreateParts = async (inputs: PartInput[]) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const batch = writeBatch(db);
    const slice = inputs.slice(0, 25);
    for (const raw of slice) {
      const clean = sanitizePartInput(raw);
      const docId = generateSafeDocId('part');
      batch.set(doc(db, 'parts', docId), {
        ...clean,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'parts');
    }
  };

  const handleUpdatePart = async (id: string, input: PartInput) => {
    if (!user) return;
    const clean = sanitizePartInput(input);
    const path = `parts/${id}`;
    try {
      await updateDoc(doc(db, 'parts', id), {
        stockCode: clean.stockCode,
        partNumber: clean.partNumber,
        partName: clean.partName,
        category: clean.category,
        unit: clean.unit,
        standardPack: clean.standardPack,
        rackLocation: clean.rackLocation,
        warehouse: clean.warehouse,
        supplier: clean.warehouse,
        barcodeValue: clean.barcodeValue,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const handleDeletePart = async (id: string) => {
    if (!user) return;
    const path = `parts/${id}`;
    try {
      await deleteDoc(doc(db, 'parts', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  // Send selected Master Parts into the 70x50mm Batch Print Queue
  const handleAddPartsToPrintQueue = (selectedParts: PartRecord[]) => {
    const newItems: LabelQueueItem[] = selectedParts.map((part, i) => ({
      queueId: `q-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      stockCode: part.stockCode || part.partNumber,
      partNumber: part.partNumber,
      partName: part.partName,
      category: part.category,
      unit: part.unit,
      qtyPerLabel: part.standardPack,
      lotNumber: `LOT-${today.replace(/-/g, '').slice(2)}-${String(
        queue.length + i + 1
      ).padStart(2, '0')}`,
      rackLocation: part.rackLocation,
      warehouse: part.warehouse || part.supplier || 'WH-AGM01',
      barcodeValue: buildCombinedBarcode(
        part.stockCode || part.partNumber,
        part.warehouse || part.supplier || 'WH-AGM01'
      ),
      prodDate: today,
      qcStatus: 'PASSED',
      copies: 2,
    }));

    setQueue((prev) => [...prev, ...newItems]);
    setActiveTab('PRINT_STATION');
  };

  // Execute Print & Save Transaction to Firestore
  const handleExecutePrintAndSaveTransaction = async ({
    transactionType,
    operatorName,
    referenceNo,
  }: {
    transactionType: TransactionType;
    operatorName: string;
    referenceNo: string;
  }): Promise<string> => {
    const trxCode = `TRX-${today.replace(/-/g, '')}-${String(
      transactions.length + 1
    ).padStart(3, '0')}`.slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.CODE_MAX);
    setLastTransactionCode(trxCode);

    if (!user) {
      // Allow local thermal printing even if not logged in yet
      return trxCode;
    }

    const first = queue[0];
    const totalItems = Math.min(500, Math.max(1, queue.length));
    const totalLabelsPrinted = Math.min(
      10000,
      Math.max(
        1,
        queue.reduce((acc, item) => acc + item.copies, 0)
      )
    );

    const summaryRaw = queue
      .map((item) => `${item.stockCode || item.partNumber} [${item.warehouse}] (${item.copies}x ${item.qtyPerLabel} ${item.unit})`)
      .join(' | ');
    const itemsSummary =
      summaryRaw.slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.SUMMARY_MAX) ||
      `${first.stockCode || first.partNumber} (${first.copies} Label)`;

    const partNumbers = queue
      .slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.MAX_PART_NUMBERS_ARRAY)
      .map((item) =>
        (item.partNumber || item.stockCode || 'PRT-001')
          .trim()
          .slice(0, BLUEPRINT_CONSTRAINTS.PART.PART_NUMBER_MAX)
      );

    const docId = generateSafeDocId('trx');
    const path = `label_transactions/${docId}`;

    try {
      await setDoc(doc(db, 'label_transactions', docId), {
        transactionCode: trxCode,
        transactionType,
        operatorName:
          operatorName
            .trim()
            .slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.OPERATOR_MAX) ||
          'Operator QC',
        referenceNo:
          referenceNo
            .trim()
            .slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.REFERENCE_MAX) ||
          'REF-001',
        totalItems,
        totalLabelsPrinted,
        labelWidthMm: Math.min(150, Math.max(20, Math.round(settings.widthMm))),
        labelHeightMm: Math.min(150, Math.max(20, Math.round(settings.heightMm))),
        gapMm: Math.min(20, Math.max(0, Math.round(settings.gapMm))),
        primaryPartNumber:
          (first.partNumber || first.stockCode || 'PRT-001')
            .trim()
            .slice(0, BLUEPRINT_CONSTRAINTS.PART.PART_NUMBER_MAX) || 'PRT-001',
        primaryPartName:
          (first.partName || 'Komponen')
            .trim()
            .slice(0, BLUEPRINT_CONSTRAINTS.PART.PART_NAME_MAX) || 'Komponen',
        lotNumber:
          (first.lotNumber || 'LOT-01')
            .trim()
            .slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.LOT_MAX) || 'LOT-01',
        qtyPerLabel: Math.min(
          1000000,
          Math.max(1, Math.round(first.qtyPerLabel || 1))
        ),
        unit:
          (first.unit || 'PCS')
            .trim()
            .slice(0, BLUEPRINT_CONSTRAINTS.PART.UNIT_MAX) || 'PCS',
        rackLocation:
          (first.rackLocation || 'RAK-A01')
            .trim()
            .slice(0, BLUEPRINT_CONSTRAINTS.PART.RACK_MAX) || 'RAK-A01',
        itemsSummary,
        partNumbers: partNumbers.length > 0 ? partNumbers : ['PRT-001'],
        ownerId: user.uid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return trxCode;
  };

  // Reprint from Transaction History
  const handleReprintTransaction = (trx: LabelTransactionRecord) => {
    const matchedItems: LabelQueueItem[] = [];

    for (let i = 0; i < trx.partNumbers.length; i++) {
      const pNo = trx.partNumbers[i];
      const masterMatch = parts.find(
        (p) =>
          p.partNumber.toLowerCase() === pNo.toLowerCase() ||
          p.stockCode.toLowerCase() === pNo.toLowerCase()
      );
      if (masterMatch) {
        matchedItems.push({
          queueId: `reprint-${Date.now()}-${i}`,
          stockCode: masterMatch.stockCode,
          partNumber: masterMatch.partNumber,
          partName: masterMatch.partName,
          category: masterMatch.category,
          unit: masterMatch.unit,
          qtyPerLabel: masterMatch.standardPack,
          lotNumber: trx.lotNumber,
          rackLocation: masterMatch.rackLocation,
          warehouse: masterMatch.warehouse,
          barcodeValue: buildCombinedBarcode(
            masterMatch.stockCode,
            masterMatch.warehouse
          ),
          prodDate: today,
          qcStatus: 'PASSED',
          copies: Math.max(
            1,
            Math.round(trx.totalLabelsPrinted / Math.max(1, trx.partNumbers.length))
          ),
        });
      }
    }

    if (matchedItems.length === 0) {
      matchedItems.push({
        queueId: `reprint-${Date.now()}-primary`,
        stockCode: trx.primaryPartNumber,
        partNumber: trx.primaryPartNumber,
        partName: trx.primaryPartName,
        category: 'Mechanical',
        unit: trx.unit,
        qtyPerLabel: trx.qtyPerLabel,
        lotNumber: trx.lotNumber,
        rackLocation: trx.rackLocation,
        warehouse: 'WH-AGM01',
        barcodeValue: buildCombinedBarcode(trx.primaryPartNumber, 'WH-AGM01'),
        prodDate: today,
        qcStatus: 'PASSED',
        copies: Math.min(100, Math.max(1, trx.totalLabelsPrinted)),
      });
    }

    setSettings((prev) => ({
      ...prev,
      widthMm: trx.labelWidthMm || 70,
      heightMm: trx.labelHeightMm || 50,
      gapMm: trx.gapMm ?? 3,
    }));
    setQueue(matchedItems);
    setActiveTab('PRINT_STATION');
  };

  const handleDeleteTransaction = async (id: string) => {
    if (!user) return;
    const path = `label_transactions/${id}`;
    try {
      await deleteDoc(doc(db, 'label_transactions', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  // Expand queue into individual stickers for the dedicated @media print sheet
  const printStickers: {
    item: LabelQueueItem;
    copyNumber: number;
    totalCopies: number;
  }[] = [];

  for (const item of queue) {
    const safeCopies = Math.min(100, Math.max(1, item.copies));
    for (let c = 1; c <= safeCopies; c++) {
      printStickers.push({
        item,
        copyNumber: c,
        totalCopies: safeCopies,
      });
    }
  }

  const effectivePrintHeightMm =
    settings.printGapMode === 'VISUAL_GAP_FEED'
      ? settings.heightMm + settings.gapMm
      : settings.heightMm;

  const pageSizeCss =
    settings.printOrientationMode === 'LANDSCAPE_70X50_LOCKED'
      ? `size: ${settings.widthMm}mm ${effectivePrintHeightMm}mm;`
      : settings.printOrientationMode === 'LANDSCAPE_ROTATE_90'
      ? `size: ${effectivePrintHeightMm}mm ${settings.widthMm}mm;`
      : `size: landscape;`;

  if (isStandalonePrintTab) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-200 text-slate-900">
        <style>
          {`
            @media print {
              @page {
                ${pageSizeCss}
                margin: 0mm !important;
              }
            }
          `}
        </style>

        {/* Top Control Bar in Standalone Print Window (Hidden when printing) */}
        <div className="no-print bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4 shadow-md sticky top-0 z-40">
          <div>
            <div className="text-sm font-bold">
              Jendela Cetak Langsung PT Antang Gunung Meratus ({settings.widthMm}×{settings.heightMm}mm Landscape · {printStickers.length} Keping Label)
            </div>
            <div className="text-xs text-slate-300 mt-0.5">
              Dialog print Windows terbuka otomatis. Jika tertutup, klik tombol biru di sebelah kanan atau tekan <strong>Ctrl + P</strong>.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={settings.printOrientationMode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  printOrientationMode:
                    e.target.value as ThermalLabelSettings['printOrientationMode'],
                })
              }
              className="px-3 py-2 text-xs font-semibold bg-slate-800 text-white border border-slate-700 rounded-lg"
            >
              <option value="LANDSCAPE_AUTO">Orientasi: Landscape Default</option>
              <option value="LANDSCAPE_70X50_LOCKED">
                Ukuran: Kunci 70×50mm Landscape
              </option>
              <option value="LANDSCAPE_ROTATE_90">
                Putar 90° (Untuk Roll Portrait 50×70mm)
              </option>
            </select>

            <button
              type="button"
              onClick={() => {
                window.focus();
                window.print();
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors cursor-pointer shadow-sm"
            >
              <Printer className="w-4 h-4" />
              Buka Dialog Print Windows (Ctrl + P)
            </button>

            <button
              type="button"
              onClick={() => window.close()}
              className="px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              Tutup Tab
            </button>
          </div>
        </div>

        {/* Visual Screen Preview of Stickers inside the Print Tab */}
        <div className="no-print flex-1 p-6 flex flex-col items-center gap-4">
          {printStickers.map((entry, idx) => (
            <div
              key={`screen-tab-${entry.item.queueId}-${entry.copyNumber}-${idx}`}
              className="bg-white shadow-md rounded-[4px] overflow-hidden"
            >
              <ThermalLabel70x50
                item={entry.item}
                settings={settings}
                copyNumber={entry.copyNumber}
                totalCopies={entry.totalCopies}
                transactionCode={lastTransactionCode}
              />
            </div>
          ))}
        </div>

        {/* Dedicated Print Sheet for @media print */}
        <div id="thermal-print-sheet" className="print-only-sheet">
          {printStickers.map((entry, idx) => {
            const isRotated90 =
              settings.printOrientationMode === 'LANDSCAPE_ROTATE_90';

            return (
              <div
                key={`print-tab-${entry.item.queueId}-${entry.copyNumber}-${idx}`}
                className="thermal-print-page"
                style={
                  isRotated90
                    ? {
                        width: `${effectivePrintHeightMm}mm`,
                        height: `${settings.widthMm}mm`,
                        position: 'relative',
                        overflow: 'hidden',
                      }
                    : {
                        width: `${settings.widthMm}mm`,
                        height: `${effectivePrintHeightMm}mm`,
                        paddingBottom:
                          settings.printGapMode === 'VISUAL_GAP_FEED'
                            ? `${settings.gapMm}mm`
                            : '0mm',
                      }
                }
              >
                <div
                  style={
                    isRotated90
                      ? {
                          width: `${settings.widthMm}mm`,
                          height: `${settings.heightMm}mm`,
                          position: 'absolute',
                          top: '0mm',
                          left: `${settings.heightMm}mm`,
                          transformOrigin: 'top left',
                          transform: 'rotate(90deg)',
                        }
                      : undefined
                  }
                >
                  <ThermalLabel70x50
                    item={entry.item}
                    settings={settings}
                    copyNumber={entry.copyNumber}
                    totalCopies={entry.totalCopies}
                    transactionCode={lastTransactionCode}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Dynamic @page rule defaulting to Landscape orientation when printing */}
      <style>
        {`
          @media print {
            @page {
              ${pageSizeCss}
              margin: 0mm !important;
            }
          }
        `}
      </style>

      {/* Top Bar Contract: strictly 3 zones separated by gap-8 (hidden during print) */}
      <header className="no-print bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element Brand wordmark */}
        <a
          href="#print-station"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('PRINT_STATION');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          ThermalLabel Pro 70x50
        </a>

        {/* Zone 2: 4 clean single-line navigation links */}
        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600 overflow-x-auto">
          <a
            href="#print-station"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('PRINT_STATION');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 ${
              activeTab === 'PRINT_STATION'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Cetak Label 70x50
          </a>

          <a
            href="#master-part"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('MASTER_PART');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 ${
              activeTab === 'MASTER_PART'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Master Part ({parts.length})
          </a>

          <a
            href="#transactions"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('TRANSACTIONS');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 ${
              activeTab === 'TRANSACTIONS'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Transaksi Label ({transactions.length})
          </a>

          <a
            href="#calibration"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('CALIBRATION_GUIDE');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 ${
              activeTab === 'CALIBRATION_GUIDE'
                ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Panduan Printer Thermal
          </a>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={logoutUser}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              title={`Masuk sebagai ${user.email || user.displayName || 'Pengguna'}`}
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar ({user.displayName?.split(' ')[0] || 'Akun'})
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              Masuk dengan Google
            </button>
          )}
        </div>
      </header>

      {/* Main Content Container (hidden during print) */}
      <main className="no-print flex-1 max-w-[1400px] w-full mx-auto px-6 py-6 space-y-6">
        {/* Cloud Sync / Authentication Callout Banner when not signed in */}
        {authReady && !user && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5 sm:mt-0" />
              <div className="text-xs text-slate-600">
                <strong className="text-slate-900">
                  Mode Pratinjau & Cetak Cepat Aktif:
                </strong>{' '}
                Anda dapat langsung menguji desain label thermal 70x50mm dan upload Excel di bawah ini. Masuk dengan akun Google untuk menyimpan database <strong>Master Part</strong> dan <strong>Riwayat Transaksi Label</strong> secara permanen di cloud.
                {authError && (
                  <span className="block text-red-600 mt-1">{authError}</span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              Aktifkan Penyimpanan Database
            </button>
          </div>
        )}

        {activeTab === 'PRINT_STATION' && (
          <BatchPrintWorkspace
            parts={parts}
            queue={queue}
            setQueue={setQueue}
            settings={settings}
            setSettings={setSettings}
            onExecutePrintAndSaveTransaction={handleExecutePrintAndSaveTransaction}
          />
        )}

        {activeTab === 'MASTER_PART' && (
          <MasterPartView
            parts={parts}
            loading={partsLoading}
            onCreatePart={handleCreatePart}
            onUpdatePart={handleUpdatePart}
            onDeletePart={handleDeletePart}
            onBulkCreateParts={handleBulkCreateParts}
            onAddPartsToPrintQueue={handleAddPartsToPrintQueue}
          />
        )}

        {activeTab === 'TRANSACTIONS' && (
          <TransactionHistoryView
            transactions={transactions}
            loading={transactionsLoading}
            onReprintTransaction={handleReprintTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onNavigateToPrintStation={() => setActiveTab('PRINT_STATION')}
          />
        )}

        {activeTab === 'CALIBRATION_GUIDE' && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Panduan Pengaturan Printer Label Thermal 70×50mm (Dengan Gap)
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Ikuti langkah berikut agar cetakan pada printer thermal (Zebra, TSC, Xprinter, Honeywell, Blueprint, Codeshop) tepat berhenti di garis sobekan (gap) tanpa bergeser.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
              <div className="border border-slate-200 rounded-xl p-5 space-y-2">
                <div className="font-mono font-bold text-blue-600">
                  01. Pengaturan Ukuran Kertas Driver
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  Set Paper Size 70mm × 50mm
                </h3>
                <p className="text-slate-600 leading-relaxed">
                  Pada <em>Printing Preferences</em> driver printer thermal di Windows/Mac, atur ukuran kertas (Paper Size / User Defined) ke <strong>Width: 70.0 mm</strong> dan <strong>Height: 50.0 mm</strong> dengan <strong>Sensor Type: Gap / Web Sensing (3.0 mm)</strong>.
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl p-5 space-y-2">
                <div className="font-mono font-bold text-blue-600">
                  02. Pengaturan Dialog Cetak Browser
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  Margins: None & Scale: 100%
                </h3>
                <p className="text-slate-600 leading-relaxed">
                  Saat jendela cetak muncul, pastikan <strong>Margins: None (Tidak Ada)</strong>, <strong>Scale: Default / 100%</strong>, dan matikan centang <em>Headers and Footers</em> agar setiap keping stiker dicetak 1:1 pada 1 halaman feed roll.
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl p-5 space-y-2">
                <div className="font-mono font-bold text-blue-600">
                  03. Upload Massal Excel / CSV
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  Cetak Banyak Item Sekaligus
                </h3>
                <p className="text-slate-600 leading-relaxed">
                  Unduh template Excel di menu <strong>Cetak Label 70x50</strong> atau <strong>Master Part</strong>, isi daftar kode part, nomor lot, qty, serta jumlah copy yang diinginkan, lalu klik <strong>Upload Excel / CSV</strong>.
                </p>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('PRINT_STATION')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                <Printer className="w-4 h-4" />
                Kembali ke Stasiun Cetak 70x50mm
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Clean Minimal Footer (hidden during print) */}
      <footer className="no-print border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
        <div>
          ThermalLabel Pro · Sistem Cetak Label Thermal {settings.widthMm}×{settings.heightMm}mm (Gap {settings.gapMm}mm)
        </div>
        <div className="font-mono tabular-nums">
          Total Antrean Aktif: {queue.length} Item · {printStickers.length} Keping Label
        </div>
      </footer>

      {/* DEDICATED PRINT-ONLY THERMAL LABEL SHEET (Visible ONLY during window.print()) */}
      <div id="thermal-print-sheet" className="print-only-sheet">
        {printStickers.map((entry, idx) => {
          const isRotated90 =
            settings.printOrientationMode === 'LANDSCAPE_ROTATE_90';

          return (
            <div
              key={`print-${entry.item.queueId}-${entry.copyNumber}-${idx}`}
              className="thermal-print-page"
              style={
                isRotated90
                  ? {
                      width: `${effectivePrintHeightMm}mm`,
                      height: `${settings.widthMm}mm`,
                      position: 'relative',
                      overflow: 'hidden',
                    }
                  : {
                      width: `${settings.widthMm}mm`,
                      height: `${effectivePrintHeightMm}mm`,
                      paddingBottom:
                        settings.printGapMode === 'VISUAL_GAP_FEED'
                          ? `${settings.gapMm}mm`
                          : '0mm',
                    }
              }
            >
              <div
                style={
                  isRotated90
                    ? {
                        width: `${settings.widthMm}mm`,
                        height: `${settings.heightMm}mm`,
                        position: 'absolute',
                        top: '0mm',
                        left: `${settings.heightMm}mm`,
                        transformOrigin: 'top left',
                        transform: 'rotate(90deg)',
                      }
                    : undefined
                }
              >
                <ThermalLabel70x50
                  item={entry.item}
                  settings={settings}
                  copyNumber={entry.copyNumber}
                  totalCopies={entry.totalCopies}
                  transactionCode={lastTransactionCode}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
