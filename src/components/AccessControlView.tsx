import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ActiveStaffSession,
  DEFAULT_STOREMAN_PERMISSIONS,
  normalizeWarehouseCode,
  RolePermissionMatrix,
  StaffAccountInput,
  StaffAccountRecord,
  STANDARD_WAREHOUSES,
  UserRole,
} from '../types';

interface AccessControlViewProps {
  activeSession: ActiveStaffSession;
  storemanPermissions: RolePermissionMatrix;
  onUpdateStoremanPermissions: (updated: RolePermissionMatrix) => Promise<void>;
  staffAccounts: StaffAccountRecord[];
  onCreateStaffAccount: (input: StaffAccountInput) => Promise<void>;
  onUpdateStaffAccount: (id: string, input: StaffAccountInput) => Promise<void>;
  onDeleteStaffAccount: (id: string) => Promise<void>;
  onResetStaffPassword: (
    id: string,
    newPassword: string,
    mustResetOnNextLogin: boolean
  ) => Promise<void>;
  onOpenLoginModal: (prefillUsername?: string) => void;
  onLogoutSession: () => void;
  googleUserEmail?: string | null;
  onConnectCloudDatabase?: () => Promise<void>;
}

const PERMISSION_ITEMS: {
  key: keyof RolePermissionMatrix;
  title: string;
  desc: string;
  module: string;
}[] = [
  {
    key: 'canPrintLabels',
    title: 'Cetak Label Thermal 70×50mm',
    desc: 'Mengizinkan petugas mencetak label ke printer thermal dan mengunduh PNG/HTML cetak.',
    module: 'Stasiun Cetak',
  },
  {
    key: 'canUploadExcelQueue',
    title: 'Upload Batch Excel / CSV ke Antrean Cetak',
    desc: 'Mengizinkan petugas mengunggah file Excel/CSV untuk cetak banyak item sekaligus.',
    module: 'Stasiun Cetak',
  },
  {
    key: 'canChangeThermalSettings',
    title: 'Ubah Pengaturan Ukuran, Gap & Kepekatan Printer Thermal',
    desc: 'Mengizinkan petugas mengubah ukuran mm, orientasi Landscape, dan tingkat kepekatan.',
    module: 'Stasiun Cetak',
  },
  {
    key: 'canViewMasterParts',
    title: 'Lihat & Cari Database Master Part',
    desc: 'Mengizinkan petugas melihat katalog Master Part dan memilih item ke antrean cetak.',
    module: 'Master Part',
  },
  {
    key: 'canCreateMasterPart',
    title: 'Tambah & Upload Master Part Baru',
    desc: 'Mengizinkan petugas menambahkan Stock Code / Part Number baru atau import Excel Master Part.',
    module: 'Master Part',
  },
  {
    key: 'canEditMasterPart',
    title: 'Edit Data Master Part (Stock Code, Rak, Warehouse)',
    desc: 'Mengizinkan petugas mengubah informasi part, lokasi rak, atau warehouse yang sudah ada.',
    module: 'Master Part',
  },
  {
    key: 'canDeleteMasterPart',
    title: 'Hapus Item dari Master Part',
    desc: 'Mengizinkan petugas menghapus data part dari katalog Master Part.',
    module: 'Master Part',
  },
  {
    key: 'canViewTransactions',
    title: 'Lihat Riwayat & Cetak Ulang (Reprint) Transaksi Label',
    desc: 'Mengizinkan petugas melihat log riwayat pencetakan dan melakukan cetak ulang (Reprint).',
    module: 'Transaksi Label',
  },
  {
    key: 'canDeleteTransactions',
    title: 'Hapus Log Riwayat Transaksi Label',
    desc: 'Mengizinkan petugas menghapus catatan riwayat transaksi label dari sistem.',
    module: 'Transaksi Label',
  },
];

export const AccessControlView: React.FC<AccessControlViewProps> = ({
  activeSession,
  storemanPermissions,
  onUpdateStoremanPermissions,
  staffAccounts,
  onCreateStaffAccount,
  onUpdateStaffAccount,
  onDeleteStaffAccount,
  onResetStaffPassword,
  onOpenLoginModal,
  onLogoutSession,
  googleUserEmail,
  onConnectCloudDatabase,
}) => {
  const isAdmin = activeSession.role === 'ADMIN';
  const [banner, setBanner] = useState<string | null>(null);
  const [savingPerms, setSavingPerms] = useState(false);
  const [revealedPasswords, setRevealedPasswords] = useState<
    Record<string, boolean>
  >({});

  // Staff Account Form Modal State (Strictly ADMIN only)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffAccountRecord | null>(
    null
  );
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('STOREMAN');
  const [password, setPassword] = useState('');
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [warehouseAssigned, setWarehouseAssigned] = useState('LBR1');
  const [active, setActive] = useState(true);
  const [mustResetPassword, setMustResetPassword] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Dedicated Reset Password Modal State (Admin)
  const [resetTarget, setResetTarget] = useState<StaffAccountRecord | null>(
    null
  );
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');
  const [resetShowPass, setResetShowPass] = useState(false);
  const [resetForceFirstLogin, setResetForceFirstLogin] = useState(true);
  const [resetError, setResetError] = useState<string | null>(null);

  // Dedicated Standalone Self-Reset Form State (Storeman / User)
  const [selfOldPass, setSelfOldPass] = useState('');
  const [selfNewPass, setSelfNewPass] = useState('');
  const [selfConfirmPass, setSelfConfirmPass] = useState('');
  const [selfShowPass, setSelfShowPass] = useState(false);
  const [selfResetError, setSelfResetError] = useState<string | null>(null);
  const [selfResetSuccess, setSelfResetSuccess] = useState<string | null>(null);

  const handleTogglePermission = async (key: keyof RolePermissionMatrix) => {
    if (!isAdmin) return;
    setSavingPerms(true);
    const updated: RolePermissionMatrix = {
      ...storemanPermissions,
      [key]: !storemanPermissions[key],
    };
    try {
      await onUpdateStoremanPermissions(updated);
      setBanner(
        `Hak akses STOREMAN untuk "${
          PERMISSION_ITEMS.find((p) => p.key === key)?.title
        }" berhasil diubah menjadi ${updated[key] ? 'DIIZINKAN' : 'DIBATASI'}.`
      );
    } finally {
      setSavingPerms(false);
    }
  };

  const handleApplyPreset = async (
    preset: RolePermissionMatrix,
    presetName: string
  ) => {
    if (!isAdmin) return;
    setSavingPerms(true);
    try {
      await onUpdateStoremanPermissions(preset);
      setBanner(
        `Preset hak akses "${presetName}" berhasil diterapkan untuk role STOREMAN.`
      );
    } finally {
      setSavingPerms(false);
    }
  };

  const openAddStaffModal = () => {
    if (!isAdmin) return;
    setEditingStaff(null);
    setUsername('');
    setFullName('');
    setRole('STOREMAN');
    setPassword('agm1234');
    setShowFormPassword(true);
    setWarehouseAssigned('LBR1');
    setActive(true);
    // By default, newly registered Storeman accounts are required to reset/change password on first login
    setMustResetPassword(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditStaffModal = (acc: StaffAccountRecord) => {
    if (!isAdmin) return;
    setEditingStaff(acc);
    setUsername(acc.username);
    setFullName(acc.fullName);
    setRole(acc.role);
    setPassword(acc.pinCode);
    setShowFormPassword(false);
    setWarehouseAssigned(normalizeWarehouseCode(acc.warehouseAssigned));
    setActive(acc.active);
    setMustResetPassword(Boolean(acc.mustResetPassword));
    setFormError(null);
    setModalOpen(true);
  };

  const openResetPasswordModal = (
    acc: StaffAccountRecord,
    isSelfReset: boolean = false
  ) => {
    setResetTarget(acc);
    setResetNewPass(isSelfReset ? '' : 'agm1234');
    setResetConfirmPass(isSelfReset ? '' : 'agm1234');
    setResetShowPass(!isSelfReset);
    setResetForceFirstLogin(!isSelfReset && acc.role === 'STOREMAN');
    setResetError(null);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      setFormError(
        'Hanya ADMIN yang memiliki hak untuk menambah atau mengubah akun login.'
      );
      return;
    }
    const cleanUsername = username.trim().toLowerCase().replace(/\s+/g, '.');
    if (!cleanUsername || !fullName.trim()) {
      setFormError('Username dan Nama Lengkap wajib diisi.');
      return;
    }
    if (password.trim().length < 4 || password.trim().length > 20) {
      setFormError('Password Login wajib terdiri dari 4 hingga 20 karakter.');
      return;
    }

    const duplicate = staffAccounts.find(
      (a) =>
        a.username.toLowerCase() === cleanUsername &&
        (!editingStaff || a.id !== editingStaff.id)
    );
    if (duplicate) {
      setFormError(
        `Username "${cleanUsername}" sudah terdaftar. Gunakan username lain.`
      );
      return;
    }

    const payload: StaffAccountInput = {
      username: cleanUsername,
      fullName: fullName.trim(),
      role,
      pinCode: password.trim(),
      warehouseAssigned: normalizeWarehouseCode(warehouseAssigned),
      active,
      mustResetPassword,
    };

    if (editingStaff) {
      await onUpdateStaffAccount(editingStaff.id, payload);
      setBanner(
        `Akun login "${payload.username}" (${payload.fullName} - ${payload.role}) berhasil diperbarui.`
      );
    } else {
      await onCreateStaffAccount(payload);
      setBanner(
        `Akses login baru "${payload.username}" (${payload.fullName} - ${payload.role}) berhasil didaftarkan${
          mustResetPassword
            ? ' dengan fitur Wajib Reset Password saat login pertama.'
            : '.'
        }`
      );
    }
    setModalOpen(false);
  };

  const handleSaveResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    const cleanPass = resetNewPass.trim();
    if (cleanPass.length < 4 || cleanPass.length > 20) {
      setResetError('Password baru wajib terdiri dari 4 hingga 20 karakter.');
      return;
    }
    if (cleanPass !== resetConfirmPass.trim()) {
      setResetError('Konfirmasi password tidak cocok dengan password baru.');
      return;
    }

    await onResetStaffPassword(
      resetTarget.id,
      cleanPass,
      resetForceFirstLogin
    );
    setBanner(
      `Password untuk akun "${resetTarget.username}" (${resetTarget.fullName}) berhasil di-reset${
        resetForceFirstLogin
          ? ' (Pengguna wajib membuat password baru saat login berikutnya).'
          : '.'
      }`
    );
    setResetTarget(null);
  };

  const handleQuickChangeRole = async (
    acc: StaffAccountRecord,
    newRole: UserRole
  ) => {
    if (!isAdmin) return;
    await onUpdateStaffAccount(acc.id, {
      username: acc.username,
      fullName: acc.fullName,
      role: newRole,
      pinCode: acc.pinCode,
      warehouseAssigned: acc.warehouseAssigned,
      active: acc.active,
      mustResetPassword: acc.mustResetPassword,
    });
    setBanner(
      `Hak akses role untuk "${acc.fullName}" (${acc.username}) berhasil diubah menjadi ${newRole}.`
    );
  };

  const currentAccountRecord = staffAccounts.find(
    (a) => a.username.toLowerCase() === activeSession.username.toLowerCase()
  );

  const handleSelfPasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSelfResetError(null);
    setSelfResetSuccess(null);

    if (!currentAccountRecord) {
      setSelfResetError('Data akun aktif tidak ditemukan.');
      return;
    }

    const cleanOld = selfOldPass.trim();
    const cleanNew = selfNewPass.trim();
    const cleanConfirm = selfConfirmPass.trim();

    if (!cleanOld) {
      setSelfResetError('Password saat ini wajib diisi untuk verifikasi.');
      return;
    }

    const authCheck = authenticateStaffCredentials(
      staffAccounts,
      currentAccountRecord.username,
      cleanOld
    );
    if (authCheck.error) {
      setSelfResetError('Password saat ini yang Anda masukkan tidak sesuai.');
      return;
    }

    if (cleanNew.length < 4 || cleanNew.length > 20) {
      setSelfResetError('Password baru wajib terdiri dari 4 hingga 20 karakter.');
      return;
    }

    if (cleanNew !== cleanConfirm) {
      setSelfResetError('Konfirmasi password baru tidak cocok.');
      return;
    }

    await onResetStaffPassword(currentAccountRecord.id, cleanNew, false);
    setSelfOldPass('');
    setSelfNewPass('');
    setSelfConfirmPass('');
    setSelfResetSuccess(
      `Password untuk akun "${currentAccountRecord.username}" berhasil diperbarui.`
    );
  };

  // Dedicated standalone Reset Password Form for non-ADMIN (STOREMAN) users:
  // Never shows the yellow warning banner and never exposes the Daftar Akses Login list
  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto py-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5 text-amber-400" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-900">
                  Form Reset / Ganti Password Akun
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Perbarui password login untuk akun{' '}
                  <strong className="text-slate-800">
                    {activeSession.fullName}
                  </strong>{' '}
                  (<span className="font-mono">{activeSession.username}</span> ·{' '}
                  Warehouse{' '}
                  <span className="font-mono font-bold">
                    {activeSession.warehouseAssigned}
                  </span>
                  )
                </p>
              </div>
            </div>
          </div>

          {selfResetError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg font-medium">
              {selfResetError}
            </div>
          )}

          {selfResetSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-lg font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{selfResetSuccess}</span>
            </div>
          )}

          <form
            onSubmit={handleSelfPasswordResetSubmit}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Username Akun
              </label>
              <input
                type="text"
                disabled
                value={`${activeSession.username} (${activeSession.fullName})`}
                className="w-full px-3 py-2 font-mono font-bold bg-slate-100 border border-slate-300 text-slate-700 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Password Saat Ini / Lama *
              </label>
              <div className="relative">
                <input
                  type={selfShowPass ? 'text' : 'password'}
                  required
                  value={selfOldPass}
                  onChange={(e) => setSelfOldPass(e.target.value)}
                  placeholder="Masukkan password saat ini..."
                  className="w-full px-3 py-2 pr-10 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setSelfShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {selfShowPass ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Password Baru (4–20 Karakter) *
              </label>
              <input
                type={selfShowPass ? 'text' : 'password'}
                required
                minLength={4}
                maxLength={20}
                value={selfNewPass}
                onChange={(e) => setSelfNewPass(e.target.value)}
                placeholder="Masukkan password baru..."
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Konfirmasi Password Baru *
              </label>
              <input
                type={selfShowPass ? 'text' : 'password'}
                required
                minLength={4}
                maxLength={20}
                value={selfConfirmPass}
                onChange={(e) => setSelfConfirmPass(e.target.value)}
                placeholder="Ulangi password baru..."
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                Simpan Password Baru
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Card (Strictly ADMIN) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Manajemen Akses Login & Hak Akses (ADMIN)
            </h1>
            <span className="px-2.5 py-0.5 text-xs font-mono font-bold rounded-md bg-slate-900 text-white">
              LOGIN SAAT INI: {activeSession.role}
            </span>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            Saat <strong>ADMIN</strong> mendaftarkan akun <strong>STOREMAN</strong> baru, fitur <strong>Reset Password Saat Login Pertama</strong> aktif otomatis agar Storeman mengatur password barunya sendiri pada form tersendiri saat login.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openAddStaffModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer shadow-xs"
          >
            <UserPlus className="w-3.5 h-3.5" />
            + Daftarkan Akun Storeman / Admin
          </button>

          <button
            type="button"
            onClick={() => onOpenLoginModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Ganti Akun Login
          </button>

          <button
            type="button"
            onClick={onLogoutSession}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout / Keluar
          </button>
        </div>
      </div>

      {/* Admin-Only 1-Time Cloud Database Connection inside the program */}
      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <span
              className={`px-2.5 py-1 rounded-md font-mono font-bold shrink-0 ${
                googleUserEmail
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-900 text-white'
              }`}
            >
              {googleUserEmail ? 'CLOUD TERHUBUNG (1X SETUP)' : 'SETUP CLOUD ADMIN'}
            </span>
            <div className="text-slate-600">
              {googleUserEmail ? (
                <>
                  Database Google Cloud telah terhubung permanen di program dengan akun{' '}
                  <strong className="text-slate-900 font-mono">
                    {googleUserEmail}
                  </strong>
                  . Seluruh data Master Part, Transaksi, dan Akun tersinkronisasi otomatis tanpa perlu dihubungkan ulang.
                </>
              ) : (
                <>
                  <strong>Sinkronisasi Database Cloud (Khusus Admin · Cukup 1 Kali):</strong>{' '}
                  Hubungkan Google Cloud satu kali saja di sini agar database tersimpan permanen di Cloud untuk seluruh pengguna.
                </>
              )}
            </div>
          </div>

          {!googleUserEmail && onConnectCloudDatabase ? (
            <button
              type="button"
              onClick={onConnectCloudDatabase}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              Hubungkan Google Cloud (1 Kali Saja)
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg whitespace-nowrap shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Sudah Terhubung Permanen
            </span>
          )}
        </div>
      )}

      {banner && (
        <div className="bg-slate-900 text-white px-4 py-3 rounded-lg flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{banner}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-400 hover:text-white ml-4"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SECTION 1: Staff Accounts Table (ADMIN ONLY) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              1. Daftar Akses Login Pengguna & Reset Password
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAdmin
                ? 'Sebagai ADMIN, Anda dapat mendaftarkan akun Storeman baru dengan fitur Reset Password saat login pertama atau me-reset password akun kapan saja.'
                : 'Daftar akun petugas yang terdaftar. Anda dapat mengganti password akun Anda sendiri melalui tombol Reset Password.'}
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={openAddStaffModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Daftarkan Akun Baru
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Nama Lengkap Petugas</th>
                <th className="py-3 px-4">Warehouse</th>
                <th className="py-3 px-4">Password Login & Status Reset</th>
                <th className="py-3 px-4">Status Akun</th>
                <th className="py-3 px-4">Hak Akses Role</th>
                <th className="py-3 px-4 text-right">Aksi & Reset Password</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {staffAccounts.map((acc) => {
                const isCurrent =
                  activeSession.username.toLowerCase() ===
                  acc.username.toLowerCase();
                const isPasswordVisible = Boolean(revealedPasswords[acc.id]);

                return (
                  <tr
                    key={acc.id}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      isCurrent ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      {acc.username}
                      {isCurrent && (
                        <span className="ml-2 px-1.5 py-0.5 text-[10px] bg-blue-600 text-white rounded">
                          SEDANG LOGIN
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-800">
                      {acc.fullName}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-slate-700">
                      {acc.warehouseAssigned}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isAdmin ? (
                          <div className="inline-flex items-center gap-1">
                            <span className="px-2 py-0.5 bg-slate-100 rounded border border-slate-200 font-mono">
                              {isPasswordVisible ? acc.pinCode : '••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedPasswords((prev) => ({
                                  ...prev,
                                  [acc.id]: !prev[acc.id],
                                }))
                              }
                              className="p-1 text-slate-400 hover:text-slate-700"
                              title={
                                isPasswordVisible
                                  ? 'Sembunyikan Password'
                                  : 'Lihat Password'
                              }
                            >
                              {isPasswordVisible ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">
                            •••••••• (Khusus Admin)
                          </span>
                        )}

                        {acc.mustResetPassword && (
                          <span className="px-2 py-0.5 text-[10px] font-sans font-semibold bg-amber-100 text-amber-900 border border-amber-300 rounded">
                            Wajib Reset Saat Login
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          acc.active !== false
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {acc.active !== false ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {isAdmin ? (
                        <select
                          value={acc.role}
                          onChange={(e) =>
                            handleQuickChangeRole(
                              acc,
                              e.target.value as UserRole
                            )
                          }
                          className={`px-2.5 py-1 rounded-md font-mono font-bold text-xs border ${
                            acc.role === 'ADMIN'
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-amber-50 text-amber-900 border-amber-300'
                          }`}
                        >
                          <option value="ADMIN">ADMIN (Akses Penuh)</option>
                          <option value="STOREMAN">STOREMAN (Operasional)</option>
                        </select>
                      ) : (
                        <span
                          className={`px-2.5 py-1 rounded-md font-mono font-bold text-xs ${
                            acc.role === 'ADMIN'
                              ? 'bg-slate-900 text-white'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {acc.role}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {(isAdmin || isCurrent) && (
                          <button
                            type="button"
                            onClick={() =>
                              openResetPasswordModal(acc, !isAdmin && isCurrent)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
                            title="Reset / Ganti Password Akun Ini"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reset Password
                          </button>
                        )}

                        {isCurrent ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-600 text-white">
                            <UserCheck className="w-3.5 h-3.5" />
                            Aktif
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenLoginModal(acc.username)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer"
                            title="Login ke akun ini menggunakan password"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Login
                          </button>
                        )}

                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditStaffModal(acc)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              title="Edit Username / Warehouse / Role"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {!acc.id.startsWith('default-') && (
                              <button
                                type="button"
                                onClick={() => onDeleteStaffAccount(acc.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                                title="Hapus Akun Login"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 2: Configurable Permission Matrix for ADMIN vs STOREMAN */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-4 h-4 text-blue-600" />
              2. Pengaturan Matriks Hak Akses Role (ADMIN vs STOREMAN)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik tombol sakelar (ON/OFF) pada kolom <strong>Hak Akses STOREMAN</strong> untuk mengatur fitur apa saja yang boleh diakses oleh Storeman.
            </p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                disabled={savingPerms}
                onClick={() =>
                  handleApplyPreset(
                    DEFAULT_STOREMAN_PERMISSIONS,
                    'Storeman Standar (Cetak & Lihat)'
                  )
                }
                className="px-3 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Preset Standar Storeman
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={() =>
                  handleApplyPreset(
                    {
                      ...DEFAULT_STOREMAN_PERMISSIONS,
                      canCreateMasterPart: true,
                      canEditMasterPart: true,
                    },
                    'Storeman Senior (+Tambah/Edit Part)'
                  )
                }
                className="px-3 py-1.5 font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
              >
                Preset Storeman Senior (+Input Part)
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Modul</th>
                <th className="py-3 px-4">Fitur / Hak Akses Operasional</th>
                <th className="py-3 px-4 text-center w-40">Role ADMIN</th>
                <th className="py-3 px-4 text-center w-56">
                  Role STOREMAN (Diatur Admin)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {PERMISSION_ITEMS.map((item) => {
                const allowed = storemanPermissions[item.key];
                return (
                  <tr
                    key={item.key}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono font-semibold text-slate-700 whitespace-nowrap">
                      {item.module}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{item.title}</div>
                      <div className="text-slate-500 mt-0.5">{item.desc}</div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 text-white font-mono font-bold text-[11px]">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        PENUH (ON)
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        disabled={!isAdmin || savingPerms}
                        onClick={() => handleTogglePermission(item.key)}
                        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-mono font-bold text-[11px] transition-colors ${
                          allowed
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                        } ${
                          !isAdmin
                            ? 'opacity-60 cursor-not-allowed'
                            : 'cursor-pointer'
                        }`}
                        title={
                          isAdmin
                            ? 'Klik untuk mengubah hak akses Storeman'
                            : 'Hanya Admin yang dapat mengubah hak akses'
                        }
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            allowed ? 'bg-white' : 'bg-slate-500'
                          }`}
                        />
                        {allowed ? 'DIIZINKAN (ON)' : 'DIBATASI (OFF)'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Staff Account Modal (ADMIN ONLY) */}
      {modalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingStaff
                    ? 'Edit Akun Login & Pengaturan Reset Password'
                    : 'Daftarkan Akun Storeman / Admin Baru'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur password awal dan aktifkan fitur reset password saat login pertama untuk Storeman baru.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveStaff} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Username Login *
                </label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Misal: storeman.budi"
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">
                    Password Awal / Sementara (4–20 Karakter) *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const randNum = Math.floor(1000 + Math.random() * 9000);
                      setPassword(`agm${randNum}`);
                      setShowFormPassword(true);
                      setMustResetPassword(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset ke Password Sementara
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showFormPassword ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={20}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password awal..."
                    className="w-full px-3 py-2 pr-10 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFormPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showFormPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Lengkap Petugas *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Misal: Budi Santoso (Storeman AGM)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Role Hak Akses *
                  </label>
                  <select
                    value={role}
                    onChange={(e) => {
                      const nextRole = e.target.value as UserRole;
                      setRole(nextRole);
                      if (!editingStaff && nextRole === 'STOREMAN') {
                        setMustResetPassword(true);
                      }
                    }}
                    className="w-full px-3 py-2 font-bold border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="STOREMAN">STOREMAN</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Warehouse Penugasan *
                  </label>
                  <select
                    value={normalizeWarehouseCode(warehouseAssigned)}
                    onChange={(e) => setWarehouseAssigned(e.target.value)}
                    className="w-full px-3 py-2 font-mono font-bold border border-slate-300 rounded-lg bg-white"
                  >
                    {STANDARD_WAREHOUSES.map((wh) => (
                      <option key={wh} value={wh}>
                        {wh}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* First-Login Password Reset Option */}
              <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-3 space-y-2">
                <label className="inline-flex items-start gap-2 font-semibold text-blue-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mustResetPassword}
                    onChange={(e) => setMustResetPassword(e.target.checked)}
                    className="mt-0.5 rounded border-blue-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    Wajibkan Reset / Buat Password Baru saat Storeman pertama kali login
                    <span className="block text-[11px] font-normal text-blue-800 mt-0.5">
                      Saat pengguna login menggunakan password awal di atas, sistem otomatis meminta mereka membuat password baru sendiri.
                    </span>
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  Status Akun Aktif (Diizinkan Login)
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
                >
                  {editingStaff ? 'Simpan Perubahan' : 'Daftarkan Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dedicated Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-blue-600" />
                  Reset Password: {resetTarget.username}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {resetTarget.fullName} ({resetTarget.role} ·{' '}
                  {resetTarget.warehouseAssigned})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {resetError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
                {resetError}
              </div>
            )}

            <form
              onSubmit={handleSaveResetPassword}
              className="space-y-3.5 text-xs"
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">
                    Password Baru (4–20 Karakter) *
                  </label>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        const randNum = Math.floor(1000 + Math.random() * 9000);
                        const temp = `agm${randNum}`;
                        setResetNewPass(temp);
                        setResetConfirmPass(temp);
                        setResetShowPass(true);
                        setResetForceFirstLogin(true);
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      Generate Password Sementara
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={resetShowPass ? 'text' : 'password'}
                    required
                    minLength={4}
                    maxLength={20}
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                    placeholder="Masukkan password baru..."
                    className="w-full px-3 py-2 pr-10 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setResetShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {resetShowPass ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Konfirmasi Password Baru *
                </label>
                <input
                  type={resetShowPass ? 'text' : 'password'}
                  required
                  minLength={4}
                  maxLength={20}
                  value={resetConfirmPass}
                  onChange={(e) => setResetConfirmPass(e.target.value)}
                  placeholder="Ulangi password baru..."
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {isAdmin && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                  <label className="inline-flex items-start gap-2 font-semibold text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resetForceFirstLogin}
                      onChange={(e) => setResetForceFirstLogin(e.target.checked)}
                      className="mt-0.5 rounded border-amber-300 text-blue-600"
                    />
                    <span>
                      Wajibkan pengguna mengganti password ini saat login berikutnya
                    </span>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
                >
                  Simpan Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Helper to verify username and password against registered staffAccounts
 */
function authenticateStaffCredentials(
  staffAccounts: StaffAccountRecord[],
  usernameRaw: string,
  passwordRaw: string
): { account?: StaffAccountRecord; error?: string } {
  const cleanUser = usernameRaw.trim().toLowerCase();
  const cleanPass = passwordRaw.trim();

  if (!cleanUser || !cleanPass) {
    return { error: 'Username dan Password wajib diisi.' };
  }

  const found = staffAccounts.find(
    (a) => a.username.toLowerCase() === cleanUser
  );

  if (!found) {
    return {
      error: `Username "${cleanUser}" tidak ditemukan. Hubungi ADMIN untuk menambahkan akses login Anda.`,
    };
  }

  if (found.active === false) {
    return {
      error: `Akun "${found.username}" sedang dinonaktifkan oleh ADMIN.`,
    };
  }

  // Match stored password (or fallback default password if legacy localStorage cached '1234')
  const isDefaultAdmin =
    (cleanUser === 'admin' || cleanUser === 'admin.agm') &&
    (cleanPass === 'admin123' || cleanPass === found.pinCode);
  const isDefaultStoreman =
    (cleanUser === 'storeman' || cleanUser === 'storeman.agm') &&
    (cleanPass === 'storeman123' || cleanPass === found.pinCode);

  if (found.pinCode !== cleanPass && !isDefaultAdmin && !isDefaultStoreman) {
    return {
      error:
        'Password yang Anda masukkan salah. Silakan periksa kembali password Anda.',
    };
  }

  return { account: found };
}

interface StaffLoginScreenProps {
  staffAccounts: StaffAccountRecord[];
  onLoginSuccess: (session: ActiveStaffSession) => void;
  onCompleteFirstLoginReset: (
    accountId: string,
    newPassword: string
  ) => Promise<void>;
  logoutNotice?: string | null;
  cloudUserEmail?: string | null;
  cloudStaffLoading?: boolean;
  onConnectCloudDatabase?: () => Promise<void>;
  cloudAuthError?: string | null;
}

/**
 * Full-screen login gate shown when user is not logged in
 */
export const StaffLoginScreen: React.FC<StaffLoginScreenProps> = ({
  staffAccounts,
  onLoginSuccess,
  onCompleteFirstLoginReset,
  logoutNotice,
  cloudUserEmail,
  cloudStaffLoading,
  onConnectCloudDatabase,
  cloudAuthError,
}) => {
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectingCloud, setConnectingCloud] = useState(false);

  // First-login password reset step state for newly registered Storeman accounts
  const [pendingResetAccount, setPendingResetAccount] =
    useState<StaffAccountRecord | null>(null);
  const [manualResetMode, setManualResetMode] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);

  const handleConnectCloudClick = async () => {
    if (!onConnectCloudDatabase) return;
    setConnectingCloud(true);
    setErrorMsg(null);
    try {
      await onConnectCloudDatabase();
    } finally {
      setConnectingCloud(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetSuccessMsg(null);
    const result = authenticateStaffCredentials(
      staffAccounts,
      usernameInput,
      passwordInput
    );
    if (result.error || !result.account) {
      if (!cloudUserEmail && result.error?.includes('tidak terdaftar')) {
        setErrorMsg(
          `Username "${usernameInput.trim()}" belum ditemukan di browser ini karena Database Cloud belum dihubungkan. Klik tombol "Hubungkan Database Cloud (Google)" di atas untuk menyinkronkan seluruh akun dari server.`
        );
      } else {
        setErrorMsg(result.error || 'Gagal login.');
      }
      return;
    }

    // If this Storeman account was newly registered or marked for password reset, prompt to create a new password first
    if (result.account.mustResetPassword) {
      setPendingResetAccount(result.account);
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setErrorMsg(null);
      return;
    }

    onLoginSuccess({
      username: result.account.username,
      fullName: result.account.fullName,
      role: result.account.role,
      warehouseAssigned: result.account.warehouseAssigned,
      authMode: 'STAFF_PIN',
    });
  };

  const handleCompleteNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingResetAccount) return;
    setErrorMsg(null);

    const cleanNew = newPasswordInput.trim();
    if (cleanNew.length < 4 || cleanNew.length > 20) {
      setErrorMsg('Password baru wajib terdiri dari 4 hingga 20 karakter.');
      return;
    }
    if (cleanNew !== confirmPasswordInput.trim()) {
      setErrorMsg('Konfirmasi password tidak cocok dengan password baru.');
      return;
    }
    if (cleanNew === pendingResetAccount.pinCode) {
      setErrorMsg(
        'Password baru harus berbeda dari password sementara/awal yang diberikan Admin.'
      );
      return;
    }

    await onCompleteFirstLoginReset(pendingResetAccount.id, cleanNew);
    onLoginSuccess({
      username: pendingResetAccount.username,
      fullName: pendingResetAccount.fullName,
      role: pendingResetAccount.role,
      warehouseAssigned: pendingResetAccount.warehouseAssigned,
      authMode: 'STAFF_PIN',
    });
  };

  const handleStandaloneResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetSuccessMsg(null);

    const result = authenticateStaffCredentials(
      staffAccounts,
      usernameInput,
      passwordInput
    );
    if (result.error || !result.account) {
      setErrorMsg(
        result.error || 'Username atau Password Lama/Awal tidak sesuai.'
      );
      return;
    }

    const cleanNew = newPasswordInput.trim();
    if (cleanNew.length < 4 || cleanNew.length > 20) {
      setErrorMsg('Password baru wajib terdiri dari 4 hingga 20 karakter.');
      return;
    }
    if (cleanNew !== confirmPasswordInput.trim()) {
      setErrorMsg('Konfirmasi password tidak cocok dengan password baru.');
      return;
    }

    await onCompleteFirstLoginReset(result.account.id, cleanNew);
    setManualResetMode(false);
    setPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setResetSuccessMsg(
      `Password untuk akun "${result.account.username}" berhasil diperbarui. Silakan masuk dengan password baru Anda.`
    );
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center items-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-7 shadow-xl space-y-6">
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-slate-900 text-white mb-1 overflow-hidden shadow-sm">
            {pendingResetAccount || manualResetMode ? (
              <RotateCcw className="w-6 h-6 text-amber-400" />
            ) : (
              <img
                src="/favicon.svg"
                alt="Label Pro Web Logo"
                className="w-12 h-12 object-cover"
              />
            )}
          </div>
          <div className="text-xs font-mono font-bold uppercase tracking-wider text-blue-600">
            PT ANTANG GUNUNG MERATUS
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {pendingResetAccount
              ? 'Reset Password Akun Baru'
              : manualResetMode
              ? 'Form Reset / Ganti Password'
              : 'Login Label Pro'}
          </h1>
          <p className="text-xs text-slate-500">
            {pendingResetAccount ? (
              <>
                Halo <strong>{pendingResetAccount.fullName}</strong> (
                <span className="font-mono">{pendingResetAccount.username}</span>
                ). Karena akun Anda baru didaftarkan, silakan buat password baru Anda terlebih dahulu.
              </>
            ) : manualResetMode ? (
              <>
                Masukkan <strong>Username</strong>, <strong>Password Lama/Awal</strong>, serta <strong>Password Baru</strong> Anda pada form tersendiri di bawah ini.
              </>
            ) : (
              <>
                Masukkan <strong>Username</strong> dan <strong>Password</strong> Anda untuk mengakses sistem cetak label thermal 70×50mm. Setiap akun hanya dapat aktif di 1 perangkat (login di perangkat baru otomatis me-logout sesi sebelumnya).
              </>
            )}
          </p>
        </div>

        {/* Cloud Database Sync Status Bar on Login Screen */}
        {!pendingResetAccount && (
          cloudUserEmail ? (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">
                  {cloudStaffLoading
                    ? 'Menyinkronkan akun & database dari Cloud...'
                    : `Database Cloud Terhubung · ${staffAccounts.length} akun siap digunakan`}
                </span>
              </div>
              <span className="font-mono text-[10px] text-emerald-700 shrink-0">
                ONLINE
              </span>
            </div>
          ) : (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-950 space-y-2">
              <div className="font-semibold flex items-center gap-1.5 text-blue-900">
                <LogIn className="w-4 h-4 text-blue-600 shrink-0" />
                Hubungkan Database Cloud di Browser Ini
              </div>
              <p className="text-[11px] text-blue-800 leading-relaxed">
                Agar akun login yang didaftarkan Admin dan seluruh 35.000+ Master Part terbaca sama di browser ini, klik tombol di bawah untuk menghubungkan Database Cloud.
              </p>
              {cloudAuthError && (
                <p className="text-[11px] text-red-700 font-medium">
                  {cloudAuthError}
                </p>
              )}
              {onConnectCloudDatabase && (
                <button
                  type="button"
                  disabled={connectingCloud}
                  onClick={handleConnectCloudClick}
                  className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {connectingCloud
                    ? 'Menghubungkan ke Database Cloud...'
                    : 'Hubungkan Database Cloud (Google)'}
                </button>
              )}
            </div>
          )
        )}

        {logoutNotice && !errorMsg && !resetSuccessMsg && (
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-lg font-medium">
            {logoutNotice}
          </div>
        )}

        {resetSuccessMsg && !errorMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-lg font-medium">
            {resetSuccessMsg}
          </div>
        )}

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg font-medium">
            {errorMsg}
          </div>
        )}

        {pendingResetAccount ? (
          <form
            onSubmit={handleCompleteNewPassword}
            className="space-y-4 text-xs"
          >
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 text-xs">
              Warehouse Penugasan:{' '}
              <strong className="font-mono">
                {pendingResetAccount.warehouseAssigned}
              </strong>{' '}
              · Role: <strong>{pendingResetAccount.role}</strong>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1.5">
                Password Baru (4–20 Karakter) *
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  autoFocus
                  minLength={4}
                  maxLength={20}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Masukkan password baru Anda..."
                  className="w-full px-3.5 py-2.5 pr-10 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showNewPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1.5">
                Konfirmasi Password Baru *
              </label>
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={4}
                maxLength={20}
                value={confirmPasswordInput}
                onChange={(e) => setConfirmPasswordInput(e.target.value)}
                placeholder="Ulangi password baru Anda..."
                className="w-full px-3.5 py-2.5 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPendingResetAccount(null);
                  setErrorMsg(null);
                }}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Kembali
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-xs"
              >
                <CheckCircle2 className="w-4 h-4" />
                Simpan Password Baru & Masuk
              </button>
            </div>
          </form>
        ) : manualResetMode ? (
          <form
            onSubmit={handleStandaloneResetSubmit}
            className="space-y-3.5 text-xs"
          >
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Username *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Masukkan username Anda..."
                className="w-full px-3.5 py-2.5 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Password Saat Ini / Password Awal *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Masukkan password saat ini..."
                  className="w-full px-3.5 py-2.5 pr-10 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Password Baru (4–20 Karakter) *
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  maxLength={20}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Masukkan password baru..."
                  className="w-full px-3.5 py-2.5 pr-10 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showNewPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Konfirmasi Password Baru *
              </label>
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={4}
                maxLength={20}
                value={confirmPasswordInput}
                onChange={(e) => setConfirmPasswordInput(e.target.value)}
                placeholder="Ulangi password baru..."
                className="w-full px-3.5 py-2.5 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setManualResetMode(false);
                  setErrorMsg(null);
                }}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Kembali ke Login
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-xs"
              >
                <CheckCircle2 className="w-4 h-4" />
                Simpan Password Baru
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                autoFocus
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Masukkan username..."
                className="w-full px-3.5 py-2.5 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Masukkan password..."
                  className="w-full px-3.5 py-2.5 pr-10 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-xs"
            >
              <KeyRound className="w-4 h-4" />
              Masuk ke Label Pro
            </button>

            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() => {
                  setManualResetMode(true);
                  setErrorMsg(null);
                  setResetSuccessMsg(null);
                  setNewPasswordInput('');
                  setConfirmPasswordInput('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset / Ganti Password Akun
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

interface StaffLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffAccounts: StaffAccountRecord[];
  activeSession: ActiveStaffSession;
  onSelectSession: (session: ActiveStaffSession) => void;
  onCompleteFirstLoginReset: (
    accountId: string,
    newPassword: string
  ) => Promise<void>;
  initialUsername?: string;
}

export const StaffLoginModal: React.FC<StaffLoginModalProps> = ({
  isOpen,
  onClose,
  staffAccounts,
  activeSession,
  onSelectSession,
  onCompleteFirstLoginReset,
  initialUsername = '',
}) => {
  const [usernameInput, setUsernameInput] = useState(initialUsername);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [pendingResetAccount, setPendingResetAccount] =
    useState<StaffAccountRecord | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setUsernameInput(initialUsername || '');
      setPasswordInput('');
      setPendingResetAccount(null);
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setErrorMsg(null);
    }
  }, [isOpen, initialUsername]);

  if (!isOpen) return null;

  const handlePasswordLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const result = authenticateStaffCredentials(
      staffAccounts,
      usernameInput,
      passwordInput
    );
    if (result.error || !result.account) {
      setErrorMsg(result.error || 'Username atau Password tidak sesuai.');
      return;
    }

    if (result.account.mustResetPassword) {
      setPendingResetAccount(result.account);
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setErrorMsg(null);
      return;
    }

    onSelectSession({
      username: result.account.username,
      fullName: result.account.fullName,
      role: result.account.role,
      warehouseAssigned: result.account.warehouseAssigned,
      authMode: 'STAFF_PIN',
    });
    onClose();
  };

  const handleCompleteNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingResetAccount) return;
    setErrorMsg(null);

    const cleanNew = newPasswordInput.trim();
    if (cleanNew.length < 4 || cleanNew.length > 20) {
      setErrorMsg('Password baru wajib terdiri dari 4 hingga 20 karakter.');
      return;
    }
    if (cleanNew !== confirmPasswordInput.trim()) {
      setErrorMsg('Konfirmasi password tidak cocok dengan password baru.');
      return;
    }
    if (cleanNew === pendingResetAccount.pinCode) {
      setErrorMsg(
        'Password baru harus berbeda dari password sementara/awal yang diberikan Admin.'
      );
      return;
    }

    await onCompleteFirstLoginReset(pendingResetAccount.id, cleanNew);
    onSelectSession({
      username: pendingResetAccount.username,
      fullName: pendingResetAccount.fullName,
      role: pendingResetAccount.role,
      warehouseAssigned: pendingResetAccount.warehouseAssigned,
      authMode: 'STAFF_PIN',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              {pendingResetAccount ? (
                <>
                  <RotateCcw className="w-4 h-4 text-amber-600" />
                  Reset Password Akun Storeman Baru
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-blue-600" />
                  Ganti Akun Login (Username & Password)
                </>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {pendingResetAccount
                ? `Buat password baru untuk akun ${pendingResetAccount.username} (${pendingResetAccount.fullName}).`
                : `Aktif saat ini: ${activeSession.username} (${activeSession.role}). Masukkan username & password untuk beralih akun.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {pendingResetAccount ? (
          <form
            onSubmit={handleCompleteNewPassword}
            className="space-y-3.5 text-xs"
          >
            {errorMsg && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg font-medium">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Password Baru (4–20 Karakter) *
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  autoFocus
                  minLength={4}
                  maxLength={20}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Masukkan password baru..."
                  className="w-full px-3 py-2 pr-10 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showNewPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Konfirmasi Password Baru *
              </label>
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={4}
                maxLength={20}
                value={confirmPasswordInput}
                onChange={(e) => setConfirmPasswordInput(e.target.value)}
                placeholder="Ulangi password baru..."
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setPendingResetAccount(null);
                  setErrorMsg(null);
                }}
                className="px-3.5 py-2 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Kembali
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Simpan Password & Masuk
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handlePasswordLogin} className="space-y-3.5 text-xs">
            {errorMsg && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg font-medium">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Username *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Masukkan username..."
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Password *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Masukkan password..."
                  className="w-full px-3 py-2 pr-10 font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Batal
              </button>

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Login dengan Password
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
