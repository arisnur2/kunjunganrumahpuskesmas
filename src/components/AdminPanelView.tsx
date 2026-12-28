import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  Lock,
  Plus,
  Trash2,
  UserCheck,
  AlertCircle,
} from 'lucide-react';
import {
  PROGRAMS,
  formatYearMonthLabel,
  type AuditLogEntry,
  type ProgramCode,
  type StaffMember,
} from '../shared/constants';
import { api, type AuthUser, type D1TemplatesResponse } from '../lib/api';

interface AdminPanelViewProps {
  yearMonth: string;
  currentUser: AuthUser | null;
  storageMode: 'cloudflare-d1' | 'local-sqlite';
  staff: StaffMember[];
  settings: Record<string, string>;
  onRequestAuth: () => void;
  onLogout: () => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type AdminSubTab = 'targets' | 'staff' | 'settings' | 'audit' | 'd1';

export function AdminPanelView({
  yearMonth,
  currentUser,
  storageMode,
  staff,
  settings,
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
          { id: 'staff' as const, label: 'Petugas & Kader' },
          { id: 'settings' as const, label: 'Kop Laporan' },
          { id: 'audit' as const, label: 'Log Aktivitas' },
          { id: 'd1' as const, label: 'Integrasi Cloudflare D1' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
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
                {PROGRAMS.map((p) => (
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
          <section className="bg-white border border-[#DDE4E0] rounded-xl p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" />
              <div className="flex-1">
                <h3 className="font-display text-base font-semibold text-[#13201E]">
                  Koneksi & Migrasi ke Cloudflare D1
                </h3>
                <p className="text-xs text-[#43534F] mt-1 leading-relaxed">
                  Saat ini aplikasi berjalan menggunakan query SQLite yang 100% kompatibel dengan Cloudflare D1.
                  Begitu ketiga variabel server di bawah diisi di environment deployment (rahasia server, bukan di browser), backend otomatis beralih menulis dan membaca langsung ke database Cloudflare D1 Anda.
                </p>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {[
                    { key: 'CLOUDFLARE_ACCOUNT_ID', active: d1Data?.envConfigured.accountId },
                    { key: 'CLOUDFLARE_D1_DATABASE_ID', active: d1Data?.envConfigured.databaseId },
                    { key: 'CLOUDFLARE_API_TOKEN', active: d1Data?.envConfigured.apiToken },
                  ].map((env) => (
                    <div
                      key={env.key}
                      className="px-3.5 py-2.5 rounded-lg bg-[#F6F8F7] border border-[#EFF3F1]"
                    >
                      <p className="font-mono text-[11px] font-medium text-[#13201E] truncate">
                        {env.key}
                      </p>
                      <p className={`mt-1 text-[11px] font-medium ${env.active ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                        {env.active ? 'Terdeteksi di server' : 'Belum diatur (mode SQLite lokal)'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {d1Data && (
            <div className="grid grid-cols-1 gap-4">
              {[
                { key: 'schema', title: 'schema.sql (Skema Tabel & Index D1)', filename: 'schema.sql', content: d1Data.schemaSql },
                { key: 'wrangler', title: 'wrangler.toml (Konfigurasi Binding D1)', filename: 'wrangler.toml', content: d1Data.wranglerToml },
                { key: 'worker', title: 'worker/index.ts (Template Cloudflare Worker)', filename: 'worker-index.ts', content: d1Data.workerTs },
              ].map((item) => (
                <section key={item.key} className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-[#EFF3F1] flex items-center justify-between gap-3">
                    <h4 className="text-xs font-semibold text-[#13201E]">{item.title}</h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(item.key, item.content)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#43534F] bg-[#F6F8F7] hover:bg-[#EFF3F1] border border-[#DDE4E0] rounded-md cursor-pointer"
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
