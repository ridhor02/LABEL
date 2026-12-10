import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  History,
  Printer,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  ADMIN_ALL_PERMISSIONS,
  LabelTransactionRecord,
  RolePermissionMatrix,
  TransactionType,
} from '../types';

interface TransactionHistoryViewProps {
  transactions: LabelTransactionRecord[];
  loading: boolean;
  onReprintTransaction: (trx: LabelTransactionRecord) => void;
  onDeleteTransaction: (id: string) => Promise<void>;
  onNavigateToPrintStation: () => void;
  permissions?: RolePermissionMatrix;
}

const TYPE_LABELS: Record<TransactionType, string> = {
  INCOMING: 'Incoming / Barang Masuk',
  PRODUCTION: 'Production / Produksi',
  REPACK: 'Repack / Kemas Ulang',
  SHIPPING: 'Shipping / Pengiriman',
};

export const TransactionHistoryView: React.FC<TransactionHistoryViewProps> = ({
  transactions,
  loading,
  onReprintTransaction,
  onDeleteTransaction,
  onNavigateToPrintStation,
  permissions = ADMIN_ALL_PERMISSIONS,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  const filteredTransactions = transactions.filter((trx) => {
    const matchesType =
      typeFilter === 'ALL' || trx.transactionType === typeFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      trx.transactionCode.toLowerCase().includes(q) ||
      trx.referenceNo.toLowerCase().includes(q) ||
      trx.operatorName.toLowerCase().includes(q) ||
      trx.itemsSummary.toLowerCase().includes(q) ||
      trx.primaryPartNumber.toLowerCase().includes(q);
    return matchesType && matchesSearch;
  });

  const totalLabelsPrintedAll = transactions.reduce(
    (sum, t) => sum + t.totalLabelsPrinted,
    0
  );
  const totalBatchItemsAll = transactions.reduce(
    (sum, t) => sum + t.totalItems,
    0
  );

  const handleExportTransactionsExcel = () => {
    if (transactions.length === 0) return;
    const rows = transactions.map((t) => ({
      'No. Transaksi': t.transactionCode,
      'Jenis Transaksi': t.transactionType,
      'No. Referensi (PO/WO)': t.referenceNo,
      'Operator / QC': t.operatorName,
      'Ukuran Label': `${t.labelWidthMm}x${t.labelHeightMm}mm (Gap ${t.gapMm}mm)`,
      'Jumlah Baris Item': t.totalItems,
      'Total Keping Label': t.totalLabelsPrinted,
      'Part Utama': `${t.primaryPartNumber} - ${t.primaryPartName}`,
      'No Document Number': t.lotNumber,
      'Ringkasan Item': t.itemsSummary,
      'Waktu Cetak': t.createdAt
        ? t.createdAt.toDate().toLocaleString('id-ID')
        : '-',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Transaksi_Label');
    XLSX.writeFile(wb, 'Riwayat_Transaksi_Label_70x50.xlsx');
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Riwayat Transaksi Label Thermal
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Log pencetakan label incoming, produksi, repacking, dan pengiriman lengkap dengan fitur cetak ulang (reprint) 1 klik.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={transactions.length === 0}
            onClick={handleExportTransactionsExcel}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Export Log Excel
          </button>

          <button
            type="button"
            onClick={onNavigateToPrintStation}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Buat Transaksi Cetak Baru
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Transaksi Pencetakan
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {transactions.length.toLocaleString('id-ID')}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Tercatat otomatis setiap sesi cetak batch
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Keping Label 70x50mm Tercetak
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {totalLabelsPrintedAll.toLocaleString('id-ID')}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Akumulasi seluruh copy label thermal
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Baris Item Part Diproses
          </div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {totalBatchItemsAll.toLocaleString('id-ID')}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Standar kalibrasi 70×50mm dengan Gap 3mm
          </div>
        </div>
      </div>

      {/* Search & Transaction Type Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari No. Transaksi, PO/WO, Kode Part, atau Operator..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900 transition-colors"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['ALL', 'INCOMING', 'PRODUCTION', 'REPACK', 'SHIPPING'] as const).map(
            (typeKey) => (
              <button
                key={typeKey}
                type="button"
                onClick={() => setTypeFilter(typeKey)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === typeKey
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {typeKey === 'ALL' ? 'Semua Transaksi' : typeKey}
              </button>
            )
          )}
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
              Belum Ada Riwayat Transaksi Label
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-5">
              Setiap kali Anda mencetak satu atau beberapa item di menu Cetak Label 70x50mm, riwayat transaksi akan tercatat otomatis di sini untuk audit dan cetak ulang.
            </p>
            <button
              type="button"
              onClick={onNavigateToPrintStation}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <Printer className="w-4 h-4" />
              Buka Stasiun Cetak 70x50mm
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">No. Transaksi & Waktu</th>
                  <th className="py-3 px-4">Tipe · No. Referensi · Operator</th>
                  <th className="py-3 px-4">Ringkasan Item Part & No Document Number</th>
                  <th className="py-3 px-4">Ukuran Thermal</th>
                  <th className="py-3 px-4 text-right">Total Cetak</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredTransactions.map((trx) => {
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
                        <div className="font-mono font-bold text-slate-900 tabular-nums">
                          {trx.transactionCode}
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
                              onClick={() => onReprintTransaction(trx)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                              title="Muat ke Antrean & Cetak Ulang"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Cetak Ulang
                            </button>
                          )}

                          {permissions.canDeleteTransactions && (
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(trx.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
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
    </div>
  );
};
