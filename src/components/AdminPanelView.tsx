import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  formatYearMonthLabel,
  type AuditLogEntry,
  type CustomCriteriaGroup,
  type CustomMenuItem,
  type ProgramCode,
  type ProgramDef,
  type StaffMember,
} from '../shared/constants';
import { api, type AuthUser, type D1TemplatesResponse } from '../lib/api';
import {
  CriteriaManagerPanel,
  MenuManagerPanel,
  ProgramManagerPanel,
} from './AdminConfigPanels';
import { AdminAttachmentsPanel } from './AdminAttachmentsPanel';

interface AdminPanelViewProps {
  yearMonth: string;
  currentUser: AuthUser | null;
  storageMode: 'cloudflare-d1' | 'local-sqlite';
  staff: StaffMember[];
  settings: Record<string, string>;
  programs: ProgramDef[];
  customMenus: CustomMenuItem[];
  customCriteria: CustomCriteriaGroup[];
  onProgramsChanged: (programs: ProgramDef[]) => void;
  onMenusChanged: (menus: CustomMenuItem[]) => void;
  onCriteriaChanged: (items: CustomCriteriaGroup[]) => void;
  onRequestAuth: () => void;
  onLogout: () => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type AdminSubTab = 'targets' | 'attachments' | 'programs' | 'menus' | 'criteria' | 'staff' | 'settings' | 'audit' | 'd1';

export function AdminPanelView({
  yearMonth,
  currentUser,
  storageMode,
  staff,
  settings,
  programs,
  customMenus,
  customCriteria,
  onProgramsChanged,
  onMenusChanged,
  onCriteriaChanged,
  onRequestAuth,
  onLogout,
  onRefreshAll,
  onNotify,
}: AdminPanelViewProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>('targets');
  const [targets, setTargets] = useState<Array<{ program_code: ProgramCode; name: string; target_count: number }>>([]);
  const [settingsDraft, setSettingsDraft] = useState<Record<string, string>>(settings);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [d1Data, setD1Data] = useState<D1TemplatesResponse | null>(null);
  const [d1TestResult, setD1TestResult] = useState<{
    configured: boolean;
    ok: boolean;
    latencyMs?: number;
    visitsCount?: number;
    error?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Form tambah petugas
  const [newStaff, setNewStaff] = useState({
    name: '',
    nip: '',
    role_title: '',
    program_focus: 'semua',
    village_area: 'Semua Desa',
    phone: '',
  });

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (!currentUser || currentUser.role !== 'admin') return;
    setError('');
    if (subTab === 'targets') {
      api
        .getTargets(yearMonth)
        .then((res) => setTargets(res.targets))
        .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat target.'));
    } else if (subTab === 'audit') {
      api
        .getAuditLogs()
        .then((res) => setAuditLogs(res.items))
        .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat log.'));
    } else if (subTab === 'd1') {
      api
        .getD1Templates()
        .then((res) => setD1Data(res))
        .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat template D1.'));
    }
  }, [currentUser, subTab, yearMonth]);

  if (!currentUser || currentUser.role !== 'admin') {
    return (
      <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 max-w-4xl">
        <div className="md:col-span-5 relative min-h-[220px] bg-[#0F766E]">
          <img
            src="/src/assets/images/puskesmas_kebonagung_exterior_1798466516675.jpg"
            alt="UPT Puskesmas Kebonagung Pacitan"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D2B28]/85 via-[#0D2B28]/35 to-transparent" />
          <div className="relative h-full p-6 flex flex-col justify-end text-white">
            <p className="text-xs text-[#CCFBF1]">Panel Administrator</p>
            <p className="font-display text-lg font-semibold mt-0.5">UPT Puskesmas Kebonagung</p>
          </div>
        </div>
        <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
          <div className="flex items-center gap-2 text-xs font-medium text-[#0F766E] mb-2">
            <Lock className="w-4 h-4" />
            <span>Area Terproteksi Admin</span>
          </div>
          <h2 className="font-display text-xl font-semibold text-[#13201E]">
            Kelola Target, Petugas & Cloudflare D1
          </h2>
          <p className="text-sm text-[#657570] mt-2 leading-relaxed">
            Masuk sebagai Administrator untuk mengatur target kunjungan bulanan, mengelola daftar petugas/kader, melihat riwayat aktivitas, dan mengunduh skema integrasi Cloudflare D1 (`schema.sql`, `wrangler.toml`, dan template Worker).
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={onRequestAuth}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg transition-colors cursor-pointer"
            >
              Masuk Dashboard Admin
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveTargets = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.saveTargets(
        yearMonth,
        targets.map((t) => ({ program_code: t.program_code, target_count: Math.max(0, Number(t.target_count) || 0) }))
      );
      await onRefreshAll();
      onNotify(`Target bulanan periode ${formatYearMonthLabel(yearMonth)} berhasil disimpan.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan target.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!newStaff.name.trim() || !newStaff.role_title.trim()) return;
    setBusy(true);
    setError('');
    try {
      await api.createStaff(newStaff);
      setNewStaff({
        name: '',
        nip: '',
        role_title: '',
        program_focus: 'semua',
        village_area: 'Semua Desa',
        phone: '',
      });
      await onRefreshAll();
      onNotify('Petugas baru berhasil ditambahkan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah petugas.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStaff = async (id: number) => {
    setBusy(true);
    setError('');
    try {
      await api.deleteStaff(id);
      await onRefreshAll();
      onNotify('Data petugas dihapus.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus petugas.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.saveSettings(settingsDraft);
      await onRefreshAll();
      onNotify('Identitas kop laporan Puskesmas berhasil diperbarui.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      setError('Gagal menyalin teks.');
    }
  };

  const handleDownloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Admin header card */}
      <section className="bg-white border border-[#DDE4E0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src="/src/assets/images/avatar_admin_puskesmas_1798466516538.jpg"
            alt={currentUser.name}
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-full object-cover border border-[#DDE4E0] shrink-0"
          />
          <div>
            <p className="font-display text-base font-semibold text-[#13201E]">
              {currentUser.name}
            </p>
            <p className="text-xs text-[#657570]">
              {currentUser.email} · Administrator · Database:{' '}
              <span className="font-medium text-[#0F766E]">
                {storageMode === 'cloudflare-d1' ? 'Cloudflare D1' : 'SQLite Lokal (Siap D1)'}
              </span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="px-3.5 py-2 text-xs font-medium text-[#43534F] bg-[#F6F8F7] border border-[#DDE4E0] hover:bg-[#EFF3F1] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          Keluar Sesi
        </button>
      </section>

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#EFF3F1] rounded-lg overflow-x-auto w-fit max-w-full">
        {[
          { id: 'targets' as const, label: 'Target Bulanan' },
          { id: 'attachments' as const, label: 'Foto & Dokumen' },
          { id: 'programs' as const, label: 'Jenis Program' },
          { id: 'menus' as const, label: 'Menu Lain' },
          { id: 'criteria' as const, label: 'Kriteria Pilihan' },
          { id: 'staff' as const, label: 'Petugas & Kader' },
          { id: 'settings' as const, label: 'Kop Laporan' },
          { id: 'audit' as const, label: 'Log Aktivitas' },
          { id: 'd1' as const, label: 'Integrasi Cloudflare D1' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setError('');
              setSubTab(t.id);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === t.id
                ? 'bg-white text-[#13201E] border border-[#DDE4E0]'
                : 'text-[#657570] hover:text-[#13201E]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-[#FDEEEF] border border-[#F5C2C7] text-[#BE123C] text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {subTab === 'attachments' && (
        <AdminAttachmentsPanel
          programs={programs}
          onNotify={onNotify}
          onError={setError}
        />
      )}

      {subTab === 'programs' && (
        <ProgramManagerPanel
          programs={programs}
          onProgramsChanged={(next) => {
            onProgramsChanged(next);
            onRefreshAll();
          }}
          onNotify={onNotify}
          onError={setError}
        />
      )}

      {subTab === 'menus' && (
        <MenuManagerPanel
          programs={programs}
          customMenus={customMenus}
          onMenusChanged={onMenusChanged}
          onNotify={onNotify}
          onError={setError}
        />
      )}

      {subTab === 'criteria' && (
        <CriteriaManagerPanel
          programs={programs}
          customCriteria={customCriteria}
          onCriteriaChanged={onCriteriaChanged}
          onNotify={onNotify}
          onError={setError}
        />
      )}

      {/* Target Bulanan */}
      {subTab === 'targets' && (
        <form onSubmit={handleSaveTargets} className="bg-white border border-[#DDE4E0] rounded-xl p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#EFF3F1]">
            <div>
              <h3 className="font-display text-base font-semibold text-[#13201E]">
                Target Kunjungan · {formatYearMonthLabel(yearMonth)}
              </h3>
              <p className="text-xs text-[#657570] mt-0.5">
                Dipakai sebagai acuan persentase capaian pada dashboard, grafik, dan ekspor Excel
              </p>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              {busy ? 'Menyimpan...' : 'Simpan Target'}
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {targets.map((t, idx) => (
              <div key={t.program_code}>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  {t.name}
                </label>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={t.target_count}
                  onChange={(e) => {
                    const next = [...targets];
                    next[idx] = { ...t, target_count: Number(e.target.value) };
                    setTargets(next);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25"
                />
              </div>
            ))}
          </div>
        </form>
      )}

      {/* Kelola Petugas */}
      {subTab === 'staff' && (
        <div className="space-y-4">
          <form onSubmit={handleAddStaff} className="bg-white border border-[#DDE4E0] rounded-xl p-5 sm:p-6">
            <h3 className="font-display text-base font-semibold text-[#13201E] mb-4">
              Tambah Petugas / Kader
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Nama lengkap & gelar *"
                value={newStaff.name}
                onChange={(e) => setNewStaff((s) => ({ ...s, name: e.target.value }))}
                className="px-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Jabatan (mis. Bidan Desa) *"
                value={newStaff.role_title}
                onChange={(e) => setNewStaff((s) => ({ ...s, role_title: e.target.value }))}
                className="px-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg"
              />
              <input
                type="text"
                placeholder="NIP (opsional)"
                value={newStaff.nip}
                onChange={(e) => setNewStaff((s) => ({ ...s, nip: e.target.value }))}
                className="px-3 py-2 text-xs font-mono bg-white border border-[#DDE4E0] rounded-lg"
              />
              <select
                value={newStaff.program_focus}
                onChange={(e) => setNewStaff((s) => ({ ...s, program_focus: e.target.value }))}
                className="px-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg"
              >
                <option value="semua">Semua Program</option>
                {programs.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Wilayah desa binaan"
                value={newStaff.village_area}
                onChange={(e) => setNewStaff((s) => ({ ...s, village_area: e.target.value }))}
                className="px-3 py-2 text-xs bg-white border border-[#DDE4E0] rounded-lg"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="No. Telepon"
                  value={newStaff.phone}
                  onChange={(e) => setNewStaff((s) => ({ ...s, phone: e.target.value }))}
                  className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-white border border-[#DDE4E0] rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </div>
            </div>
          </form>

          <section className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F6F8F7] border-b border-[#DDE4E0] text-[11px] font-medium text-[#657570]">
                    <th className="py-2.5 px-4">Nama Petugas</th>
                    <th className="py-2.5 px-4">Jabatan</th>
                    <th className="py-2.5 px-4">NIP</th>
                    <th className="py-2.5 px-4">Wilayah Binaan</th>
                    <th className="py-2.5 px-4">Telepon</th>
                    <th className="py-2.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF3F1] text-xs">
                  {staff.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F6F8F7]">
                      <td className="py-3 px-4 font-medium text-[#13201E] whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <UserCheck className="w-3.5 h-3.5 text-[#0F766E]" />
                          {s.name}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#43534F] whitespace-nowrap">{s.role_title}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#657570] whitespace-nowrap tabular-nums">
                        {s.nip || '-'}
                      </td>
                      <td className="py-3 px-4 text-[#43534F]">{s.village_area}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#43534F] whitespace-nowrap tabular-nums">
                        {s.phone || '-'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteStaff(s.id)}
                          className="p-1.5 text-[#BE123C] hover:bg-[#FDEEEF] rounded-md cursor-pointer"
                          aria-label={`Hapus ${s.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Identitas Kop Laporan */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="bg-white border border-[#DDE4E0] rounded-xl p-5 sm:p-6 space-y-4 max-w-3xl">
          <div>
            <h3 className="font-display text-base font-semibold text-[#13201E]">
              Identitas Kop Laporan & Tanda Tangan
            </h3>
            <p className="text-xs text-[#657570] mt-0.5">
              Tampil otomatis pada cetak laporan bulanan A4 dan lembar rekap Excel
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Nama Instansi / Puskesmas
              </label>
              <input
                type="text"
                value={settingsDraft.puskesmas_name || ''}
                onChange={(e) => setSettingsDraft((s) => ({ ...s, puskesmas_name: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#DDE4E0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Nama Kepala Puskesmas
              </label>
              <input
                type="text"
                value={settingsDraft.kepala_puskesmas || ''}
                onChange={(e) => setSettingsDraft((s) => ({ ...s, kepala_puskesmas: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#DDE4E0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                NIP Kepala Puskesmas
              </label>
              <input
                type="text"
                value={settingsDraft.nip_kepala || ''}
                onChange={(e) => setSettingsDraft((s) => ({ ...s, nip_kepala: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono border border-[#DDE4E0] rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Alamat Lengkap
              </label>
              <input
                type="text"
                value={settingsDraft.alamat || ''}
                onChange={(e) => setSettingsDraft((s) => ({ ...s, alamat: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-[#DDE4E0] rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg cursor-pointer"
            >
              {busy ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      )}

      {/* Audit Log */}
      {subTab === 'audit' && (
        <section className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFF3F1]">
            <h3 className="font-display text-base font-semibold text-[#13201E]">
              Riwayat Aktivitas Admin & Pelaporan
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-b border-[#DDE4E0] text-[11px] font-medium text-[#657570]">
                  <th className="py-2.5 px-4">Waktu (UTC)</th>
                  <th className="py-2.5 px-4">Aktor</th>
                  <th className="py-2.5 px-4">Aksi</th>
                  <th className="py-2.5 px-4">Ringkasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF3F1] text-xs">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-[#657570]">
                      Belum ada catatan aktivitas tercatat.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#F6F8F7]">
                      <td className="py-2.5 px-4 font-mono text-[11px] text-[#657570] whitespace-nowrap tabular-nums">
                        {log.created_at}
                      </td>
                      <td className="py-2.5 px-4 text-[#13201E] whitespace-nowrap">
                        {log.actor_email}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-[#0F766E] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4 text-[#43534F]">{log.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Integrasi Cloudflare D1 */}
      {subTab === 'd1' && (
        <div className="space-y-4">
          <section className="bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="flex items-start gap-3 flex-1">
                <div className="w-10 h-10 rounded-xl bg-[#E8F3F1] text-[#0F766E] flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-display text-base font-semibold text-[#13201E]">
                    Penyimpanan Cloudflare D1 SQL
                  </h3>
                  <p className="text-xs text-[#43534F] mt-1 leading-relaxed">
                    Seluruh kueri aplikasi sudah memakai sintaks SQLite yang kompatibel penuh dengan Cloudflare D1.
                    Setelah ketiga variabel rahasia server diisi di menu <strong>Settings → Secrets</strong>, server otomatis menyimpan dan membaca data langsung dari database Cloudflare D1 Anda.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError('');
                    try {
                      const res = await api.testD1();
                      setD1TestResult(res);
                      if (res.ok) {
                        onNotify(`Cloudflare D1 terhubung (${res.latencyMs ?? 0} ms).`);
                      }
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Gagal menguji koneksi D1.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#43534F] bg-white border border-[#DDE4E0] hover:bg-[#F3F6F5] disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Uji Koneksi D1
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError('');
                    try {
                      const dump = await api.exportD1Sql();
                      handleDownloadFile(dump.filename, dump.sql);
                      onNotify(
                        `Dump SQL (${dump.rowCounts.visits} kunjungan, ${dump.rowCounts.staff} petugas, ${dump.rowCounts.users} akun) berhasil diunduh.`
                      );
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Gagal mengunduh dump SQL.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0B5D57] disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Dump SQL Lengkap
                </button>
              </div>
            </div>

            {d1TestResult && (
              <div
                className={`mt-4 flex items-start gap-2.5 px-4 py-3 rounded-xl border text-xs ${
                  d1TestResult.ok
                    ? 'bg-[#ECF7F0] border-[#BBE5C8] text-[#15803D]'
                    : 'bg-[#FEF6E7] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                {d1TestResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-semibold">
                    {d1TestResult.ok
                      ? `Terhubung ke Cloudflare D1 (${d1TestResult.latencyMs ?? 0} ms)`
                      : 'Belum terhubung ke Cloudflare D1'}
                  </p>
                  <p className="mt-0.5">
                    {d1TestResult.ok
                      ? `Tabel visits di D1 saat ini berisi ${d1TestResult.visitsCount ?? 0} data kunjungan.`
                      : d1TestResult.error}
                  </p>
                </div>
              </div>
            )}

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              {[
                { key: 'CLOUDFLARE_ACCOUNT_ID', active: d1Data?.envConfigured.accountId },
                { key: 'CLOUDFLARE_D1_DATABASE_ID', active: d1Data?.envConfigured.databaseId },
                { key: 'CLOUDFLARE_API_TOKEN', active: d1Data?.envConfigured.apiToken },
              ].map((env) => (
                <div
                  key={env.key}
                  className="px-3.5 py-3 rounded-xl bg-[#F3F6F5] border border-[#EFF3F1]"
                >
                  <p className="font-mono text-[11px] font-medium text-[#13201E] truncate">
                    {env.key}
                  </p>
                  <p className={`mt-1 text-[11px] font-medium ${env.active ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                    {env.active ? 'Sudah diatur di server' : 'Belum diatur di Secrets'}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Panduan Migrasi Wrangler */}
          <section className="bg-white border border-[#DDE4E0] rounded-2xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h4 className="font-display text-sm font-semibold text-[#13201E]">
                Langkah Aktivasi Cloudflare D1
              </h4>
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    'wrangler-cmd',
                    [
                      'npx wrangler d1 execute kunjuganrumahpkm --remote --file=./dump-d1-pkm-kebonagung.sql',
                    ].join('\n')
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#43534F] bg-[#F3F6F5] hover:bg-[#EFF3F1] border border-[#DDE4E0] rounded-md cursor-pointer"
              >
                {copiedKey === 'wrangler-cmd' ? (
                  <Check className="w-3 h-3 text-[#15803D]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedKey === 'wrangler-cmd' ? 'Tersalin' : 'Salin perintah'}
              </button>
            </div>
            <ol className="text-xs text-[#43534F] space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>Database D1 <strong>kunjuganrumahpkm</strong> sudah terpasang otomatis di <code>wrangler.toml</code> (binding <code>DB</code>).</li>
              <li>Klik <strong>Unduh Dump SQL Lengkap</strong> lalu impor ke database D1 <strong>kunjuganrumahpkm</strong> agar skema tabel, akun login ter-hash, dan data awal langsung tersimpan di D1.</li>
              <li>(Untuk preview lokal di AI Studio) Tambahkan <strong>CLOUDFLARE_ACCOUNT_ID</strong>, <strong>CLOUDFLARE_D1_DATABASE_ID</strong>, dan <strong>CLOUDFLARE_API_TOKEN</strong> di pengaturan Secrets.</li>
              <li>Klik <strong>Uji Koneksi D1</strong> untuk memastikan server terhubung langsung ke Cloudflare D1.</li>
            </ol>
            <pre className="p-3.5 text-[11px] font-mono leading-relaxed text-[#0F2C29] bg-[#F3F6F5] border border-[#DDE4E0] rounded-xl overflow-x-auto">
              <code>{`# Impor skema & seluruh data ke database D1 kunjuganrumahpkm
npx wrangler d1 execute kunjuganrumahpkm --remote --file=./dump-d1-pkm-kebonagung.sql`}</code>
            </pre>
          </section>

          {d1Data && (
            <div className="grid grid-cols-1 gap-4">
              {[
                { key: 'schema', title: 'schema.sql (Skema Tabel & Index D1)', filename: 'schema.sql', content: d1Data.schemaSql },
                { key: 'wrangler', title: 'wrangler.toml (Konfigurasi Binding D1)', filename: 'wrangler.toml', content: d1Data.wranglerToml },
                { key: 'worker', title: 'worker/index.ts (Template Cloudflare Worker)', filename: 'worker-index.ts', content: d1Data.workerTs },
              ].map((item) => (
                <section key={item.key} className="bg-white border border-[#DDE4E0] rounded-2xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-[#EFF3F1] flex items-center justify-between gap-3">
                    <h4 className="text-xs font-semibold text-[#13201E]">{item.title}</h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(item.key, item.content)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#43534F] bg-[#F3F6F5] hover:bg-[#EFF3F1] border border-[#DDE4E0] rounded-md cursor-pointer"
                      >
                        {copiedKey === item.key ? <Check className="w-3 h-3 text-[#15803D]" /> : <Copy className="w-3 h-3" />}
                        {copiedKey === item.key ? 'Tersalin' : 'Salin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadFile(item.filename, item.content)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] rounded-md cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        Unduh
                      </button>
                    </div>
                  </div>
                  <pre className="p-4 text-[11px] font-mono leading-relaxed text-[#1E293B] bg-[#F9FBFA] overflow-x-auto max-h-64">
                    <code>{item.content}</code>
                  </pre>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
