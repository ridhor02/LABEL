import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Download,
  History,
  Lock,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Square,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import {
  ActiveStaffSession,
  ADMIN_ALL_PERMISSIONS,
  ALL_WAREHOUSES_CODE,
  extractTransactionWarehouse,
  isAllWarehousesAssignment,
  LabelTransactionRecord,
  normalizeWarehouseCode,
  PartRecord,
  resolveTransactionItems,
  RolePermissionMatrix,
  STANDARD_WAREHOUSES,
  TransactionItemSnapshot,
  TransactionType,
} from '../types';

interface TransactionHistoryViewProps {
  transactions: LabelTransactionRecord[];
  parts?: PartRecord[];
  activeSession?: ActiveStaffSession;
  loading: boolean;
  onReprintTransaction: (
    trx: LabelTransactionRecord,
    selectedItems?: TransactionItemSnapshot[]
  ) => void;
  onDeleteTransaction: (id: string) => Promise<void>;
  onResetTransactions?: (targetWarehouse: string | 'ALL') => Promise<number>;
  onNavigateToPrintStation: () => void;
  permissions?: RolePermissionMatrix;
}

interface SelectableReprintRow {
  rowKey: string;
  selected: boolean;
  item: TransactionItemSnapshot;
}

const TYPE_LABELS: Record<TransactionType, string> = {
  INCOMING: 'Incoming / Barang Masuk',
  PRODUCTION: 'Production / Produksi',
  REPACK: 'Repack / Kemas Ulang',
  SHIPPING: 'Shipping / Pengiriman',
};

export const TransactionHistoryView: React.FC<TransactionHistoryViewProps> = ({
  transactions,
  parts = [],
  activeSession,
  loading,
  onReprintTransaction,
  onDeleteTransaction,
  onResetTransactions,
  onNavigateToPrintStation,
  permissions = ADMIN_ALL_PERMISSIONS,
}) => {
  const isAdmin = (activeSession?.role || 'ADMIN') === 'ADMIN';
  const isAdminAllWh =
    isAdmin && isAllWarehousesAssignment(activeSession?.warehouseAssigned);
  const userWarehouse = normalizeWarehouseCode(activeSession?.warehouseAssigned);
  const defaultWarehouseFilter = isAdminAllWh ? 'ALL' : userWarehouse;

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState<string>(
    defaultWarehouseFilter
  );

  // Selective item reprint modal state
  const [activeReprintTrx, setActiveReprintTrx] =
    useState<LabelTransactionRecord | null>(null);
  const [reprintRows, setReprintRows] = useState<SelectableReprintRow[]>([]);
  const [modalSearch, setModalSearch] = useState('');

  // Reset transaction history modal & status state
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetScope, setResetScope] = useState<string>('SCOPED');
  const [isResetting, setIsResetting] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  // Keep default warehouse filter aligned with logged-in user's warehouse whenever login changes
  useEffect(() => {
    setWarehouseFilter(defaultWarehouseFilter);
  }, [defaultWarehouseFilter]);

  // 1. Scope transactions strictly to login warehouse (STOREMAN locked; ADMIN defaults to login warehouse & can switch)
  const effectiveWarehouseFilter = isAdmin ? warehouseFilter : userWarehouse;

  const warehouseScopedTransactions = useMemo(() => {
    if (isAdmin && effectiveWarehouseFilter === 'ALL') {
      return transactions;
    }
    return transactions.filter(
      (trx) => extractTransactionWarehouse(trx) === effectiveWarehouseFilter
    );
  }, [transactions, isAdmin, effectiveWarehouseFilter]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return warehouseScopedTransactions.filter((trx) => {
      const matchesType =
        typeFilter === 'ALL' || trx.transactionType === typeFilter;
      const matchesSearch =
        !q ||
        trx.transactionCode.toLowerCase().includes(q) ||
        trx.referenceNo.toLowerCase().includes(q) ||
        trx.operatorName.toLowerCase().includes(q) ||
        trx.itemsSummary.toLowerCase().includes(q) ||
        trx.primaryPartNumber.toLowerCase().includes(q) ||
        trx.lotNumber.toLowerCase().includes(q) ||
        extractTransactionWarehouse(trx).toLowerCase().includes(q);
      return matchesType && matchesSearch;
    });
  }, [warehouseScopedTransactions, typeFilter, searchQuery]);

  const totalLabelsPrintedScoped = useMemo(
    () =>
      warehouseScopedTransactions.reduce(
        (sum, t) => sum + t.totalLabelsPrinted,
        0
      ),
    [warehouseScopedTransactions]
  );

  const totalBatchItemsScoped = useMemo(
    () => warehouseScopedTransactions.reduce((sum, t) => sum + t.totalItems, 0),
    [warehouseScopedTransactions]
  );

  const handleOpenReprintSelector = (trx: LabelTransactionRecord) => {
    const resolved = resolveTransactionItems(trx, parts);
    setReprintRows(
      resolved.map((item, idx) => ({
        rowKey: `${trx.id}-${idx}-${item.stockCode}`,
        selected: true,
        item,
      }))
    );
    setModalSearch('');
    setActiveReprintTrx(trx);
  };

  const handleCloseReprintSelector = () => {
    setActiveReprintTrx(null);
    setReprintRows([]);
    setModalSearch('');
  };

  const handleToggleRow = (rowKey: string) => {
    setReprintRows((prev) =>
      prev.map((row) =>
        row.rowKey === rowKey ? { ...row, selected: !row.selected } : row
      )
    );
  };

  const handleSelectAllVisible = (selectState: boolean) => {
    const visibleKeys = new Set(visibleReprintRows.map((r) => r.rowKey));
    setReprintRows((prev) =>
      prev.map((row) =>
        visibleKeys.has(row.rowKey) ? { ...row, selected: selectState } : row
      )
    );
  };

  const handleUpdateRowCopies = (rowKey: string, nextCopies: number) => {
    const clamped = Math.min(100, Math.max(1, Math.round(nextCopies || 1)));
    setReprintRows((prev) =>
      prev.map((row) =>
        row.rowKey === rowKey
          ? {
              ...row,
              selected: true,
              item: { ...row.item, copies: clamped },
            }
          : row
      )
    );
  };

  const visibleReprintRows = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    if (!q) return reprintRows;
    return reprintRows.filter(
      ({ item }) =>
        item.stockCode.toLowerCase().includes(q) ||
        item.partNumber.toLowerCase().includes(q) ||
        item.partName.toLowerCase().includes(q) ||
        item.stockClass.toLowerCase().includes(q) ||
        item.rackLocation.toLowerCase().includes(q) ||
        item.lotNumber.toLowerCase().includes(q)
    );
  }, [reprintRows, modalSearch]);

  const selectedReprintRows = useMemo(
    () => reprintRows.filter((r) => r.selected),
    [reprintRows]
  );

  const totalSelectedCopies = useMemo(
    () => selectedReprintRows.reduce((sum, r) => sum + r.item.copies, 0),
    [selectedReprintRows]
  );

  const handleConfirmSelectedReprint = () => {
    if (!activeReprintTrx || selectedReprintRows.length === 0) return;
    onReprintTransaction(
      activeReprintTrx,
      selectedReprintRows.map((r) => r.item)
    );
    handleCloseReprintSelector();
  };

  const handleExportTransactionsExcel = () => {
    if (warehouseScopedTransactions.length === 0) return;
    const rows = warehouseScopedTransactions.map((t) => ({
      'No. Transaksi': t.transactionCode,
      Warehouse: extractTransactionWarehouse(t),
      'Jenis Transaksi': t.transactionType,
      'No. Referensi (PO/WO)': t.referenceNo,
      'Operator / QC': t.operatorName,
      'Ukuran Label': `${t.labelWidthMm}x${t.labelHeightMm}mm (Gap ${t.gapMm}mm)`,
      'Jumlah Baris Item': t.totalItems,
      'Total Keping Label': t.totalLabelsPrinted,
      'Part Utama': `${t.primaryPartNumber} - ${t.primaryPartName}`,
      'Stock Class': t.stockClass || '-',
      'No Document Number': t.lotNumber,
      'Ringkasan Item': t.itemsSummary,
      'Waktu Cetak': t.createdAt
        ? t.createdAt.toDate().toLocaleString('id-ID')
        : '-',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Transaksi_Label');
    const suffix =
      effectiveWarehouseFilter === 'ALL' ? 'ALL_WH' : effectiveWarehouseFilter;
    XLSX.writeFile(wb, `Riwayat_Transaksi_Label_${suffix}_AGM.xlsx`);
  };

  const activeWhLabel =
    effectiveWarehouseFilter === 'ALL'
      ? 'Semua Warehouse'
      : `Warehouse ${effectiveWarehouseFilter}`;

  const handleOpenResetModal = () => {
    setResetScope(effectiveWarehouseFilter === 'ALL' ? 'ALL' : effectiveWarehouseFilter);
    setResetModalOpen(true);
  };

  const resetTargetCount = useMemo(() => {
    if (isAdmin && resetScope === 'ALL') {
      return transactions.length;
    }
    const whTarget = isAdmin ? resetScope : userWarehouse;
    return transactions.filter(
      (t) => extractTransactionWarehouse(t) === whTarget
    ).length;
  }, [transactions, isAdmin, resetScope, userWarehouse]);

  const handleConfirmResetTransactions = async () => {
    if (!onResetTransactions || isResetting) return;
    setIsResetting(true);
    try {
      const target: string | 'ALL' = isAdmin
        ? resetScope === 'ALL'
          ? 'ALL'
          : resetScope
        : userWarehouse;
      const deletedCount = await onResetTransactions(target);
      setResetModalOpen(false);
      setResetNotice(
        deletedCount > 0
          ? `Berhasil mereset ${deletedCount.toLocaleString('id-ID')} riwayat transaksi label (${
              target === 'ALL' ? 'Semua Warehouse' : `Warehouse ${target}`
            }).`
          : 'Tidak ada riwayat transaksi yang perlu dihapus.'
      );
    } catch (err) {
      setResetNotice(
        `Gagal mereset riwayat transaksi: ${
          err instanceof Error ? err.message : 'Kesalahan sistem'
        }`
      );
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Riwayat Transaksi Label Thermal
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono font-bold rounded-md bg-blue-50 text-blue-800 border border-blue-200">
              <Warehouse className="w-3.5 h-3.5" />
              {activeWhLabel}
            </span>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            {isAdminAllWh
              ? `Menampilkan log transaksi cetak seluruh warehouse (${ALL_WAREHOUSES_CODE}).`
              : `Menampilkan log transaksi cetak sesuai warehouse login (${userWarehouse}).`}{' '}
            Klik{' '}
            <strong className="text-slate-900">Pilih &amp; Cetak Ulang</strong> untuk memilih item tertentu saja atau seluruh item dalam transaksi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={warehouseScopedTransactions.length === 0}
            onClick={handleExportTransactionsExcel}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Export Log Excel
          </button>

          {permissions.canDeleteTransactions &&
            onResetTransactions &&
            transactions.length > 0 && (
              <button
                type="button"
                disabled={
                  !isAdmin && warehouseScopedTransactions.length === 0
                }
                onClick={handleOpenResetModal}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                title="Bersihkan riwayat transaksi label yang sudah menumpuk"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Reset Riwayat
              </button>
            )}

          <button
            type="button"
            onClick={onNavigateToPrintStation}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Buat Transaksi Cetak Baru
          </button>
        </div>
      </div>

      {/* Reset Status Notice */}
      {resetNotice && (
        <div className="bg-slate-900 text-white px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{resetNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setResetNotice(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Transaksi ({activeWhLabel})
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {warehouseScopedTransactions.length.toLocaleString('id-ID')}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Tersaring otomatis sesuai warehouse aktif
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Keping Label Tercetak ({activeWhLabel})
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {totalLabelsPrintedScoped.toLocaleString('id-ID')}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Akumulasi seluruh copy label (70×50mm &amp; 150×100mm)
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Baris Item Part Diproses
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {totalBatchItemsScoped.toLocaleString('id-ID')}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Bisa pilih item satuan saat cetak ulang transaksi
          </div>
        </div>
      </div>

      {/* Warehouse Scope + Search + Transaction Type Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Warehouse Filter / Lock Indicator */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5">
              <Warehouse className="w-3.5 h-3.5 text-slate-500" />
              Warehouse:
            </span>

            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {STANDARD_WAREHOUSES.map((wh) => {
                  const countForWh = transactions.filter(
                    (t) => extractTransactionWarehouse(t) === wh
                  ).length;
                  const isActive = warehouseFilter === wh;
                  const isLoginWh = !isAdminAllWh && wh === userWarehouse;
                  return (
                    <button
                      key={wh}
                      type="button"
                      onClick={() => setWarehouseFilter(wh)}
                      className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                      }`}
                      title={
                        isLoginWh
                          ? `Warehouse Login Aktif (${wh})`
                          : `Lihat transaksi Warehouse ${wh}`
                      }
                    >
                      {wh}
                      {isLoginWh ? ' (Login)' : ''} · {countForWh}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setWarehouseFilter('ALL')}
                  className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    warehouseFilter === 'ALL'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  {isAdminAllWh ? `${ALL_WAREHOUSES_CODE} (Login)` : 'Semua'} ·{' '}
                  {transactions.length}
                </button>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                <Lock className="w-3.5 h-3.5 text-amber-700" />
                Terkunci ke Warehouse Login: {userWarehouse}
              </span>
            )}
          </div>

          {/* Transaction Type Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['ALL', 'INCOMING', 'PRODUCTION', 'REPACK', 'SHIPPING'] as const).map(
              (typeKey) => (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setTypeFilter(typeKey)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    typeFilter === typeKey
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {typeKey === 'ALL' ? 'Semua Tipe' : typeKey}
                </button>
              )
            )}
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari No. Transaksi, PO/WO, Stock Code, No Document Number, atau Operator..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900 transition-colors"
          />
        </div>
      </div>

      {/* Transaction History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="p-12 text-center">
            <History className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <h3 className="text-base font-semibold text-slate-900">
              Belum Ada Riwayat Transaksi untuk {activeWhLabel}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-5">
              Setiap kali transaksi cetak label dilakukan di {activeWhLabel}, riwayat akan tercatat otomatis di sini dan Anda dapat memilih item tertentu untuk dicetak ulang.
            </p>
            <button
              type="button"
              onClick={onNavigateToPrintStation}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Buka Stasiun Cetak Label
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">No. Transaksi &amp; Warehouse</th>
                  <th className="py-3 px-4">Tipe · No. Referensi · Operator</th>
                  <th className="py-3 px-4">Ringkasan Item Part &amp; No Document Number</th>
                  <th className="py-3 px-4">Ukuran Thermal</th>
                  <th className="py-3 px-4 text-right">Total Cetak</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredTransactions.map((trx) => {
                  const trxWh = extractTransactionWarehouse(trx);
                  const dateFormatted = trx.createdAt
                    ? trx.createdAt.toDate().toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Baru saja';

                  return (
                    <tr
                      key={trx.id}
                      className="hover:bg-slate-50/90 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {trx.transactionCode}
                          </span>
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {trxWh}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          {dateFormatted}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-700">
                        <div className="font-medium text-slate-900">
                          {TYPE_LABELS[trx.transactionType] || trx.transactionType}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono">{trx.referenceNo}</span>
                          <span aria-hidden="true" className="mx-1.5">
                            ·
                          </span>
                          <span>PIC: {trx.operatorName}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-md">
                        <div className="font-medium text-slate-900 truncate">
                          {trx.itemsSummary}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                          No Document Number: {trx.lotNumber} · Lokasi: {trx.rackLocation}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-slate-700 tabular-nums">
                        {trx.labelWidthMm}×{trx.labelHeightMm}mm
                        <div className="text-[11px] text-slate-500">
                          Gap {trx.gapMm}mm
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <div className="font-bold text-slate-900">
                          {trx.totalLabelsPrinted} Label
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {trx.totalItems} jenis item
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {permissions.canPrintLabels && (
                            <button
                              type="button"
                              onClick={() => handleOpenReprintSelector(trx)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              title="Pilih item tertentu dari transaksi ini untuk dicetak ulang"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Pilih &amp; Cetak Ulang
                            </button>
                          )}

                          {permissions.canDeleteTransactions && (
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(trx.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                              title="Hapus Riwayat Transaksi"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selective Item Reprint Modal */}
      {activeReprintTrx && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reprint-selector-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-slate-50/70">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="reprint-selector-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Pilih Item untuk Cetak Ulang
                  </h2>
                  <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-slate-900 text-white">
                    {activeReprintTrx.transactionCode}
                  </span>
                  <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-blue-50 text-blue-800 border border-blue-200">
                    {extractTransactionWarehouse(activeReprintTrx)}
                  </span>
                  <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-slate-100 text-slate-700 border border-slate-200">
                    {activeReprintTrx.labelWidthMm}×{activeReprintTrx.labelHeightMm}mm
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Centang item yang ingin dicetak ulang saja (tidak harus semua) dan sesuaikan jumlah copy label bila perlu.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCloseReprintSelector}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer shrink-0"
                aria-label="Tutup dialog pilih item"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Selection Toolbar */}
            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectAllVisible(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAllVisible(false)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 text-slate-500" />
                  Batal Pilih Semua
                </button>
              </div>

              <div className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                Terpilih:{' '}
                <span className="text-blue-700">
                  {selectedReprintRows.length} / {reprintRows.length} item
                </span>{' '}
                ·{' '}
                <span className="text-slate-900">
                  {totalSelectedCopies} keping label
                </span>
              </div>
            </div>

            {reprintRows.length > 4 && (
              <div className="px-5 pt-3 bg-white">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={modalSearch}
                    onChange={(e) => setModalSearch(e.target.value)}
                    placeholder="Filter Stock Code, Part Number, Nama Barang, atau Lokasi Rak..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900"
                  />
                </div>
              </div>
            )}

            {/* Selectable Items List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5 bg-slate-50/40">
              {visibleReprintRows.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Tidak ada item yang cocok dengan pencarian Anda.
                </div>
              ) : (
                visibleReprintRows.map((row) => {
                  const { item, selected, rowKey } = row;
                  return (
                    <div
                      key={rowKey}
                      onClick={() => handleToggleRow(rowKey)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        selected
                          ? 'bg-blue-50/50 border-blue-400 ring-1 ring-blue-200'
                          : 'bg-white border-slate-200 hover:border-slate-300 opacity-75'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => handleToggleRow(rowKey)}
                          onClick={(e) => e.stopPropagation()}
                          className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                        />

                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-sm text-slate-900 tabular-nums">
                              {item.stockCode}
                            </span>
                            {item.stockClass && item.stockClass !== '-' && (
                              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                                CLASS: {item.stockClass}
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {item.warehouse}
                            </span>
                          </div>

                          <div className="text-xs font-medium text-slate-800 break-words">
                            {item.partName}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                            <span>PN: {item.partNumber}</span>
                            <span>
                              Qty: {item.qtyPerLabel} {item.unit}
                            </span>
                            <span>Rak: {item.rackLocation}</span>
                            <span>Doc: {item.lotNumber}</span>
                          </div>
                        </div>
                      </div>

                      {/* Per-item Copy Stepper */}
                      <div
                        className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-7 sm:pl-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-[11px] font-medium text-slate-500">
                          Copy:
                        </span>
                        <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateRowCopies(rowKey, item.copies - 1)
                            }
                            className="p-1.5 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                            aria-label="Kurangi jumlah copy"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={item.copies}
                            onChange={(e) =>
                              handleUpdateRowCopies(
                                rowKey,
                                parseInt(e.target.value, 10) || 1
                              )
                            }
                            className="w-11 text-center text-xs font-mono font-bold text-slate-900 py-1 focus:outline-none tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateRowCopies(rowKey, item.copies + 1)
                            }
                            className="p-1.5 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                            aria-label="Tambah jumlah copy"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-500">
                Item terpilih akan dimuat ke Stasiun Cetak dengan ukuran{' '}
                <strong className="font-mono text-slate-800">
                  {activeReprintTrx.labelWidthMm}×{activeReprintTrx.labelHeightMm}mm
                </strong>
                .
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCloseReprintSelector}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={selectedReprintRows.length === 0}
                  onClick={handleConfirmSelectedReprint}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Cetak Ulang {selectedReprintRows.length} Item Terpilih (
                  {totalSelectedCopies} Label)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Reset Transaction History Modal */}
      {resetModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-trx-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-red-50/70 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-red-100 text-red-700 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h2
                    id="reset-trx-modal-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Reset Riwayat Transaksi Label
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Bersihkan data riwayat transaksi yang sudah terlalu banyak agar daftar kembali ringan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setResetModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Tutup dialog reset"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {isAdmin ? (
                <div className="space-y-2">
                  <label className="block font-semibold text-slate-800">
                    Pilih Cakupan Riwayat yang Akan Direset:
                  </label>
                  <div className="space-y-2">
                    {effectiveWarehouseFilter !== 'ALL' && (
                      <label
                        className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-colors ${
                          resetScope === effectiveWarehouseFilter
                            ? 'bg-red-50/60 border-red-400 text-slate-900'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="radio"
                            name="resetScope"
                            checked={resetScope === effectiveWarehouseFilter}
                            onChange={() =>
                              setResetScope(effectiveWarehouseFilter)
                            }
                            className="text-red-600 focus:ring-red-500"
                          />
                          <div>
                            <div className="font-bold">
                              Warehouse {effectiveWarehouseFilter} Saja
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Riwayat warehouse lain tetap aman
                            </div>
                          </div>
                        </div>
                        <span className="font-mono font-bold text-slate-900">
                          {warehouseScopedTransactions.length} trx
                        </span>
                      </label>
                    )}

                    <label
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-colors ${
                        resetScope === 'ALL'
                          ? 'bg-red-50/60 border-red-400 text-slate-900'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="resetScope"
                          checked={resetScope === 'ALL'}
                          onChange={() => setResetScope('ALL')}
                          className="text-red-600 focus:ring-red-500"
                        />
                        <div>
                          <div className="font-bold">
                            Semua Warehouse (LBR1, SPT1, IDMG)
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Kosongkan seluruh riwayat transaksi di database
                          </div>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-slate-900">
                        {transactions.length} trx
                      </span>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                  Seluruh{' '}
                  <strong className="font-mono">
                    {warehouseScopedTransactions.length.toLocaleString('id-ID')}
                  </strong>{' '}
                  riwayat transaksi milik{' '}
                  <strong className="font-mono">Warehouse {userWarehouse}</strong>{' '}
                  akan dihapus permanen dari database.
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-600">
                  Disarankan simpan arsip Excel terlebih dahulu sebelum mereset.
                </span>
                <button
                  type="button"
                  disabled={warehouseScopedTransactions.length === 0}
                  onClick={handleExportTransactionsExcel}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Backup Excel
                </button>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setResetModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isResetting || resetTargetCount === 0}
                onClick={() => void handleConfirmResetTransactions()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isResetting
                  ? 'Menghapus Riwayat...'
                  : `Ya, Reset ${resetTargetCount.toLocaleString('id-ID')} Transaksi`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
