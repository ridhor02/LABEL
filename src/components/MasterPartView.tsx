import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Cloud,
  Download,
  Edit3,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ActiveStaffSession,
  ADMIN_ALL_PERMISSIONS,
  BLUEPRINT_CONSTRAINTS,
  buildCombinedBarcode,
  normalizeWarehouseCode,
  PartInput,
  PartRecord,
  PartUnit,
  RolePermissionMatrix,
  sanitizePartInput,
  STANDARD_WAREHOUSES,
  UserRole,
} from '../types';
import {
  DEMO_MASTER_PARTS,
  downloadMasterPartTemplate,
  parseMasterPartFile,
} from '../utils/excelUpload';

interface MasterPartViewProps {
  parts: PartRecord[];
  loading: boolean;
  onCreatePart: (input: PartInput) => Promise<void>;
  onUpdatePart: (id: string, input: PartInput) => Promise<void>;
  onDeletePart: (id: string) => Promise<void>;
  onBulkCreateParts: (inputs: PartInput[], replaceExisting?: boolean) => Promise<void>;
  onClearAllParts?: () => Promise<void>;
  onAddPartsToPrintQueue: (selectedParts: PartRecord[]) => void;
  permissions?: RolePermissionMatrix;
  activeRole?: UserRole;
  activeSession?: ActiveStaffSession;
  availableWarehouses?: string[];
  cloudUserEmail?: string | null;
  cloudCatalogItemCount?: number | null;
  cloudSyncing?: boolean;
  cloudSyncMessage?: string | null;
  onSyncAllPartsToCloud?: () => Promise<void>;
  onConnectCloudDatabase?: () => Promise<void>;
}

const UNITS: PartUnit[] = ['PCS', 'BOX', 'SET', 'KG', 'ROLL', 'PACK', 'LTR', 'MTR'];

const EMPTY_FORM: PartInput = {
  stockCode: '',
  stockClass: 'A',
  partNumber: '',
  partName: '',
  category: 'PT Antang Gunung Meratus',
  unit: 'PCS',
  standardPack: 25,
  rackLocation: 'RAK-A01-01',
  warehouse: 'LBR1',
};

export const MasterPartView: React.FC<MasterPartViewProps> = ({
  parts,
  loading,
  onCreatePart,
  onUpdatePart,
  onDeletePart,
  onBulkCreateParts,
  onClearAllParts,
  onAddPartsToPrintQueue,
  permissions = ADMIN_ALL_PERMISSIONS,
  activeRole = 'ADMIN',
  activeSession,
  cloudUserEmail,
  cloudCatalogItemCount,
  cloudSyncing,
  cloudSyncMessage,
  onSyncAllPartsToCloud,
  onConnectCloudDatabase,
}) => {
  const isAdmin = (activeSession?.role || activeRole) === 'ADMIN';
  const userWarehouse = normalizeWarehouseCode(activeSession?.warehouseAssigned);

  const [searchQuery, setSearchQuery] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');
  const [pageSize, setPageSize] = useState<number>(100);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPart, setEditingPart] = useState<PartRecord | null>(null);
  const [formData, setFormData] = useState<PartInput>({
    ...EMPTY_FORM,
    warehouse: userWarehouse,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Only the 3 official warehouses: LBR1, SPT1, IDMG
  const warehouseOptions = STANDARD_WAREHOUSES;
  const distinctWarehouses = STANDARD_WAREHOUSES;

  // Non-admin strictly sees & selects ONLY Master Parts matching their login warehouse; Admin accesses all warehouses
  const accessibleParts = useMemo(
    () =>
      isAdmin
        ? parts
        : parts.filter(
            (part) =>
              normalizeWarehouseCode(part.warehouse || part.supplier) ===
              userWarehouse
          ),
    [parts, isAdmin, userWarehouse]
  );

  useEffect(() => {
    setSelectedIds(new Set());
    setCurrentPage(1);
  }, [userWarehouse, isAdmin]);

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accessibleParts.filter((part) => {
      const partWh = normalizeWarehouseCode(part.warehouse || part.supplier);
      const matchesWh =
        !isAdmin ||
        warehouseFilter === 'ALL' ||
        partWh.toLowerCase() === warehouseFilter.toLowerCase();
      const matchesSearch =
        !q ||
        (part.stockCode || '').toLowerCase().includes(q) ||
        (part.stockClass || '').toLowerCase().includes(q) ||
        part.partNumber.toLowerCase().includes(q) ||
        part.partName.toLowerCase().includes(q) ||
        part.rackLocation.toLowerCase().includes(q) ||
        partWh.toLowerCase().includes(q);
      return matchesWh && matchesSearch;
    });
  }, [accessibleParts, isAdmin, warehouseFilter, searchQuery]);

  const totalPages = Math.max(
    1,
    pageSize > 0 ? Math.ceil(filteredParts.length / pageSize) : 1
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginatedParts =
    pageSize > 0
      ? filteredParts.slice((safePage - 1) * pageSize, safePage * pageSize)
      : filteredParts;

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    const pageIds = paginatedParts.map((p) => p.id);
    const allPageSelected =
      pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleSendSelectedToQueue = () => {
    const selected = accessibleParts.filter((p) => selectedIds.has(p.id));
    if (selected.length === 0) return;
    onAddPartsToPrintQueue(selected);
    setSelectedIds(new Set());
  };

  const openCreateModal = () => {
    setEditingPart(null);
    setFormData({
      ...EMPTY_FORM,
      warehouse: userWarehouse,
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (part: PartRecord) => {
    setEditingPart(part);
    setFormData({
      stockCode: part.stockCode || part.partNumber,
      stockClass: part.stockClass || '-',
      partNumber: part.partNumber,
      partName: part.partName,
      category: 'PT Antang Gunung Meratus',
      unit: part.unit,
      standardPack: part.standardPack,
      rackLocation: part.rackLocation,
      warehouse: isAdmin
        ? normalizeWarehouseCode(part.warehouse || part.supplier)
        : userWarehouse,
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.stockCode.trim()) {
      setFormError('Stock Code wajib diisi.');
      return;
    }
    const effectivePartNumber =
      formData.partNumber.trim() || formData.stockCode.trim();
    if (!BLUEPRINT_CONSTRAINTS.PART.PART_NUMBER_REGEX.test(effectivePartNumber)) {
      setFormError(
        'Part Number hanya boleh berisi huruf, angka, spasi, titik, garis miring, atau tanda hubung.'
      );
      return;
    }
    if (!formData.partName.trim()) {
      setFormError('Nama Barang wajib diisi.');
      return;
    }

    const sanitized = sanitizePartInput({
      ...formData,
      warehouse: isAdmin ? formData.warehouse : userWarehouse,
      partNumber: effectivePartNumber,
      category: 'PT Antang Gunung Meratus',
    });

    setIsSubmitting(true);
    try {
      if (editingPart) {
        await onUpdatePart(editingPart.id, sanitized);
      } else {
        await onCreatePart(sanitized);
      }
      setIsModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan data part.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadStatus('Memproses seluruh baris data dari file Excel/CSV...');
    try {
      const parsed = await parseMasterPartFile(file);
      if (parsed.length === 0) {
        setUploadStatus(
          'Tidak ditemukan baris data part yang valid di dalam file.'
        );
      } else {
        const allItems = parsed.map((item) => ({
          ...item,
          warehouse: isAdmin ? item.warehouse || userWarehouse : userWarehouse,
        }));
        // Replace if previous dataset was just the old 25-item partial import
        const shouldReplace = parts.length <= 25 && allItems.length > 25;
        await onBulkCreateParts(allItems, shouldReplace);
        setCurrentPage(1);
        setUploadStatus(
          `Berhasil mengimpor SELURUH ${allItems.length.toLocaleString('id-ID')} item Master Part PT Antang Gunung Meratus tanpa batas jumlah baris${
            !isAdmin ? ` (Warehouse otomatis diset ke ${userWarehouse})` : ''
          }.`
        );
      }
    } catch (err) {
      setUploadStatus(
        `Gagal membaca file: ${
          err instanceof Error ? err.message : 'Format tidak didukung'
        }`
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleLoadDemoParts = async () => {
    setUploadStatus(
      'Memuat 6 contoh data Master Part PT Antang Gunung Meratus...'
    );
    try {
      await onBulkCreateParts(DEMO_MASTER_PARTS);
      setUploadStatus(
        'Berhasil menambahkan 6 contoh data Master Part PT Antang Gunung Meratus.'
      );
    } catch (err) {
      setUploadStatus(
        `Gagal memuat contoh data: ${
          err instanceof Error ? err.message : 'Kesalahan'
        }`
      );
    }
  };

  const previewCombinedBarcode = buildCombinedBarcode(
    formData.stockCode || formData.partNumber,
    formData.warehouse
  );

  return (
    <div className="space-y-6">
      {/* Top Action & Upload Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Database Master Part — PT Antang Gunung Meratus
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Kelola Stock Code, Part Number, Nama Barang, Lokasi Rak, dan Warehouse. Barcode dibuat otomatis dari gabungan <strong>StockCode + Warehouse (Tanpa Spasi)</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={downloadMasterPartTemplate}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            Format Excel AGM
          </button>

          {permissions.canCreateMasterPart ? (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-700" />
                Upload Excel / CSV (Tanpa Batas Baris)
              </button>

              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Part Baru
              </button>

              {isAdmin && parts.length > 0 && onClearAllParts && (
                confirmClearAll ? (
                  <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 px-2.5 py-1.5 rounded-lg text-xs">
                    <span className="font-semibold text-red-800">Hapus {parts.length.toLocaleString('id-ID')} data?</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await onClearAllParts();
                        setConfirmClearAll(false);
                        setSelectedIds(new Set());
                        setUploadStatus('Seluruh data Master Part telah dikosongkan. Silakan upload ulang file Excel/CSV Anda.');
                      }}
                      className="px-2 py-0.5 font-bold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                    >
                      Ya, Kosongkan
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2 py-0.5 font-medium text-slate-700 bg-white border border-slate-300 rounded cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Kosongkan seluruh database Master Part untuk upload ulang"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Reset Database
                  </button>
                )
              )}
            </>
          ) : (
            <span className="px-3 py-2 text-xs font-mono font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
              Mode {activeRole}: Input Part Baru Dibatasi Admin
            </span>
          )}
        </div>
      </div>

      {/* Cloud Sync Status Strip for Full Multi-Browser Master Part Sync (35,000+ rows) */}
      <div
        className={`border rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
          cloudSyncing
            ? 'bg-blue-50 border-blue-200 text-blue-950'
            : cloudCatalogItemCount === parts.length && parts.length > 0
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : 'bg-slate-50 border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Cloud className="w-4 h-4 shrink-0" />
          <div className="min-w-0">
            {cloudSyncing ? (
              <span className="font-medium">
                {cloudSyncMessage ||
                  'Menyinkronkan seluruh Master Part dengan Database Cloud...'}
              </span>
            ) : isAdmin ? (
              <span>
                <strong>Database Cloud Aktif Otomatis:</strong> Tersimpan di
                Cloud{' '}
                <strong className="font-mono">
                  {(cloudCatalogItemCount ?? 0).toLocaleString('id-ID')}
                </strong>{' '}
                dari{' '}
                <strong className="font-mono">
                  {parts.length.toLocaleString('id-ID')}
                </strong>{' '}
                Master Part (Semua Warehouse).
                {cloudSyncMessage ? ` · ${cloudSyncMessage}` : ''}
              </span>
            ) : (
              <span>
                <strong>Akses Master Part Warehouse {userWarehouse}:</strong>{' '}
                <strong className="font-mono">
                  {accessibleParts.length.toLocaleString('id-ID')}
                </strong>{' '}
                item tersedia sesuai warehouse login Anda (Master Part warehouse lain dikunci).
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && parts.length > 0 && onSyncAllPartsToCloud && (
            <button
              type="button"
              disabled={cloudSyncing}
              onClick={() => void onSyncAllPartsToCloud()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-blue-800 bg-white border border-blue-300 hover:bg-blue-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${cloudSyncing ? 'animate-spin' : ''}`}
              />
              {cloudSyncing
                ? 'Menyinkronkan...'
                : 'Sinkronkan Semua ke Cloud'}
            </button>
          )}
        </div>
      </div>

      {/* Upload Feedback Notice */}
      {uploadStatus && (
        <div className="bg-slate-900 text-white px-4 py-3 rounded-lg flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{uploadStatus}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadStatus(null)}
            className="text-slate-400 hover:text-white ml-4"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search, Warehouse Filter & Multi-Item Selection Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari Stock Code, Part No, Nama Barang, Rak, atau Warehouse..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-900 transition-colors"
            />
          </div>

          {/* Interactive Warehouse Filter / Non-Admin Indicator */}
          {isAdmin ? (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              <button
                type="button"
                onClick={() => setWarehouseFilter('ALL')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  warehouseFilter === 'ALL'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua Warehouse ({parts.length})
              </button>
              {distinctWarehouses.map((wh) => (
                <button
                  key={wh}
                  type="button"
                  onClick={() => setWarehouseFilter(wh)}
                  className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    warehouseFilter === wh
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {wh}
                </button>
              ))}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg shrink-0">
              <Lock className="w-3.5 h-3.5 text-amber-700" />
              Hanya Master Part Warehouse {userWarehouse} ({accessibleParts.length.toLocaleString('id-ID')} part)
            </div>
          )}
        </div>

        {/* Multi-select batch action button */}
        {selectedIds.size > 0 && (
          <button
            type="button"
            onClick={handleSendSelectedToQueue}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Cetak {selectedIds.size} Part Terpilih ke Label 70x50mm
          </button>
        )}
      </div>

      {/* Master Part Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-10 bg-slate-100 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : filteredParts.length === 0 ? (
          <div className="p-12 text-center">
            <h3 className="text-base font-semibold text-slate-900">
              {isAdmin
                ? 'Belum Ada Data Master Part'
                : `Belum Ada Data Master Part untuk Warehouse ${userWarehouse}`}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-5">
              {isAdmin
                ? 'Tambahkan data part secara manual, upload dari file Excel/CSV Anda, atau muat 6 contoh part standar PT Antang Gunung Meratus untuk langsung mencoba cetak label.'
                : `Akun Anda hanya dapat mengakses Master Part milik Warehouse ${userWarehouse}. Hubungi Admin apabila Master Part untuk warehouse ini belum diunggah.`}
            </p>
            {permissions.canCreateMasterPart && (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleLoadDemoParts}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  Muat 6 Contoh Data Part AGM
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  Upload File Excel / CSV
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4 w-10">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="text-slate-500 hover:text-slate-900 flex items-center"
                      title="Pilih Semua di Halaman Ini"
                    >
                      {paginatedParts.length > 0 &&
                      paginatedParts.every((p) => selectedIds.has(p.id)) ? (
                        <CheckSquare className="w-4 h-4 text-blue-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="py-3 px-4">Stock Code & Part Number</th>
                  <th className="py-3 px-4">Stock Class</th>
                  <th className="py-3 px-4">Nama Barang / Deskripsi</th>
                  <th className="py-3 px-4">Lokasi Rak</th>
                  <th className="py-3 px-4">Warehouse · Barcode</th>
                  <th className="py-3 px-4 text-right">Standar Pack</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {paginatedParts.map((part) => {
                  const isSelected = selectedIds.has(part.id);
                  const wh = isAdmin
                    ? normalizeWarehouseCode(part.warehouse || part.supplier)
                    : userWarehouse;
                  const sc = part.stockCode || part.partNumber;
                  const bc = buildCombinedBarcode(sc, wh);

                  return (
                    <tr
                      key={part.id}
                      className={`hover:bg-slate-50/90 transition-colors ${
                        isSelected ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => toggleSelectId(part.id)}
                          className="text-slate-400 hover:text-slate-900 flex items-center"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-slate-900 tabular-nums">
                          SC: {sc}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          PN: {part.partNumber}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-block font-mono font-bold text-slate-800 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                          {part.stockClass || '-'}
                        </span>
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <div className="font-medium text-slate-900 line-clamp-2 break-words">
                          {part.partName}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold text-slate-900">
                          {part.rackLocation}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {isAdmin ? (
                          <select
                            value={wh}
                            onChange={(e) =>
                              onUpdatePart(part.id, {
                                stockCode: sc,
                                stockClass: part.stockClass || '-',
                                partNumber: part.partNumber,
                                partName: part.partName,
                                category: part.category,
                                unit: part.unit,
                                standardPack: part.standardPack,
                                rackLocation: part.rackLocation,
                                warehouse: e.target.value,
                              })
                            }
                            className="font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded px-2 py-0.5 text-xs cursor-pointer"
                            title="Admin dapat memilih warehouse untuk part ini"
                          >
                            {Array.from(
                              new Set([...warehouseOptions, wh])
                            ).map((optWh) => (
                              <option key={optWh} value={optWh}>
                                {optWh}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="inline-flex items-center gap-1 font-mono font-bold text-amber-950 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                            <span>{wh}</span>
                            <Lock className="w-3 h-3 text-amber-700" />
                          </div>
                        )}
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-0.5">
                          BC: {bc}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {part.standardPack.toLocaleString('id-ID')} {part.unit}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {permissions.canPrintLabels && (
                            <button
                              type="button"
                              onClick={() => onAddPartsToPrintQueue([part])}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                              title="Masukkan ke Antrean Cetak Label 70x50mm"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              + Cetak
                            </button>
                          )}
                          {permissions.canEditMasterPart && (
                            <button
                              type="button"
                              onClick={() => openEditModal(part)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                              title="Edit Part"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {permissions.canDeleteMasterPart && (
                            <button
                              type="button"
                              onClick={() => onDeletePart(part.id)}
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                              title="Hapus Part"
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

            {/* High-Volume Pagination Footer for Thousands of Master Parts */}
            <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  Menampilkan{' '}
                  <strong className="font-mono text-slate-900">
                    {filteredParts.length === 0
                      ? 0
                      : pageSize > 0
                      ? (safePage - 1) * pageSize + 1
                      : 1}
                  </strong>
                  –
                  <strong className="font-mono text-slate-900">
                    {pageSize > 0
                      ? Math.min(safePage * pageSize, filteredParts.length)
                      : filteredParts.length}
                  </strong>{' '}
                  dari total{' '}
                  <strong className="font-mono text-slate-900">
                    {filteredParts.length.toLocaleString('id-ID')}
                  </strong>{' '}
                  item Master Part
                </span>

                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="ml-2 px-2 py-1 font-mono bg-white border border-slate-300 rounded text-xs text-slate-900"
                >
                  <option value={100}>100 baris / halaman</option>
                  <option value={250}>250 baris / halaman</option>
                  <option value={500}>500 baris / halaman</option>
                  <option value={1000}>1.000 baris / halaman</option>
                  <option value={0}>Tampilkan Semua ({filteredParts.length.toLocaleString('id-ID')})</option>
                </select>
              </div>

              {pageSize > 0 && totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 font-semibold bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    ← Sebelumnya
                  </button>
                  <span className="px-2 font-mono font-bold text-slate-900">
                    Hal {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="px-3 py-1 font-semibold bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    Berikutnya →
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Master Part Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 mb-4">
              <h2 className="text-base font-bold text-slate-900">
                {editingPart
                  ? 'Edit Data Master Part AGM'
                  : 'Tambah Master Part Baru AGM'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
                {formError}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Stock Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.PART.STOCK_CODE_MAX}
                    value={formData.stockCode}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        stockCode: e.target.value,
                        partNumber: formData.partNumber || e.target.value,
                      })
                    }
                    placeholder="Misal: SC-1002458"
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Stock Class *
                  </label>
                  <input
                    type="text"
                    maxLength={BLUEPRINT_CONSTRAINTS.PART.STOCK_CLASS_MAX}
                    value={formData.stockClass || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        stockClass: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="Misal: A / B / C / S"
                    className="w-full px-3 py-2 font-mono font-bold border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Part Number (PN) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.PART.PART_NUMBER_MAX}
                    value={formData.partNumber}
                    onChange={(e) =>
                      setFormData({ ...formData, partNumber: e.target.value })
                    }
                    placeholder="Misal: BRG-SKF-6204-2Z"
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Barang / Deskripsi Lengkap (Mendukung Nama Panjang) *
                </label>
                <textarea
                  rows={2}
                  required
                  maxLength={BLUEPRINT_CONSTRAINTS.PART.PART_NAME_MAX}
                  value={formData.partName}
                  onChange={(e) =>
                    setFormData({ ...formData, partName: e.target.value })
                  }
                  placeholder="Misal: Deep Groove Ball Bearing SKF 6204-2Z/C3 High Temp Heavy Duty Conveyor Idler"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 resize-none"
                />
                <div className="text-[11px] text-slate-500 mt-0.5 text-right tabular-nums">
                  {formData.partName.length} / {BLUEPRINT_CONSTRAINTS.PART.PART_NAME_MAX} karakter
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Lokasi Rak / Bin *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_CONSTRAINTS.PART.RACK_MAX}
                    value={formData.rackLocation}
                    onChange={(e) =>
                      setFormData({ ...formData, rackLocation: e.target.value })
                    }
                    placeholder="Misal: RAK-A01-02"
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {isAdmin
                      ? 'Pilih Warehouse (Gudang) *'
                      : 'Warehouse (Otomatis Sesuai Login) *'}
                  </label>
                  {isAdmin ? (
                    <select
                      value={formData.warehouse}
                      onChange={(e) =>
                        setFormData({ ...formData, warehouse: e.target.value })
                      }
                      className="w-full px-3 py-2 font-mono font-bold border border-blue-400 rounded-lg bg-white text-slate-900 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {Array.from(
                        new Set([...warehouseOptions, formData.warehouse])
                      ).map((wh) => (
                        <option key={wh} value={wh}>
                          {wh}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="w-full px-3 py-2 font-mono font-bold bg-amber-50 border border-amber-300 text-amber-950 rounded-lg flex items-center justify-between">
                      <span>{userWarehouse}</span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-sans font-semibold text-amber-800">
                        <Lock className="w-3 h-3" />
                        Sesuai Login
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Standar Isi / Pack *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={BLUEPRINT_CONSTRAINTS.PART.STANDARD_PACK_MAX}
                    value={formData.standardPack}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        standardPack: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Satuan (UOM)
                  </label>
                  <select
                    value={formData.unit}
                    onChange={(e) =>
                      setFormData({ ...formData, unit: e.target.value })
                    }
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Automatic Combined Barcode Preview */}
              <div className="bg-slate-100 border border-slate-200 rounded-lg p-3 flex items-center justify-between">
                <span className="text-slate-600">
                  Nilai Barcode Otomatis (StockCode + Warehouse tanpa spasi):
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {previewCombinedBarcode}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  {isSubmitting
                    ? 'Menyimpan...'
                    : editingPart
                    ? 'Simpan Perubahan'
                    : 'Simpan Master Part'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
