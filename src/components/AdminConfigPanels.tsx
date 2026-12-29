import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  PROGRAM_CODES,
  slugifyKey,
  type CustomCriteriaGroup,
  type CustomMenuIconKey,
  type CustomMenuItem,
  type CustomMenuType,
  type ProgramDef,
  type ProgramExtraField,
} from '../shared/constants';
import { api } from '../lib/api';

const COLOR_PRESETS = [
  '#0F766E',
  '#0284C7',
  '#0D9488',
  '#4F46E5',
  '#DC2626',
  '#EA580C',
  '#7C3AED',
  '#9333EA',
  '#15803D',
  '#B45309',
  '#BE185D',
  '#0369A1',
];

const MENU_ICON_OPTIONS: Array<{ value: CustomMenuIconKey; label: string }> = [
  { value: 'file', label: 'Dokumen' },
  { value: 'book', label: 'Buku / SOP' },
  { value: 'megaphone', label: 'Pengumuman' },
  { value: 'clipboard', label: 'Checklist / Formulir' },
  { value: 'folder', label: 'Folder / Arsip' },
  { value: 'activity', label: 'Aktivitas / Kesehatan' },
  { value: 'map', label: 'Wilayah / Peta' },
  { value: 'link', label: 'Tautan' },
];

function splitLinesToOptions(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

/* ===========================
 * 1. Kelola Jenis Program
 * =========================== */
interface ProgramManagerPanelProps {
  programs: ProgramDef[];
  onProgramsChanged: (programs: ProgramDef[]) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

export function ProgramManagerPanel({
  programs,
  onProgramsChanged,
  onNotify,
  onError,
}: ProgramManagerPanelProps) {
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [cluster, setCluster] = useState('Program Tambahan');
  const [description, setDescription] = useState('');
  const [chartColor, setChartColor] = useState('#0F766E');
  const [defaultTarget, setDefaultTarget] = useState('25');
  const [categoriesText, setCategoriesText] = useState('Kunjungan Rutin\nPemantauan Kasus\nEdukasi Keluarga');
  const [extraFields, setExtraFields] = useState<ProgramExtraField[]>([]);
  const [active, setActive] = useState(true);

  const openNewForm = () => {
    setEditingCode(null);
    setCode('');
    setName('');
    setShortName('');
    setCluster('Program Tambahan');
    setDescription('');
    setChartColor('#0F766E');
    setDefaultTarget('25');
    setCategoriesText('Kunjungan Rutin\nPemantauan Kasus\nEdukasi Keluarga');
    setExtraFields([]);
    setActive(true);
    setShowForm(true);
    onError('');
  };

  const openEditForm = (p: ProgramDef) => {
    setEditingCode(p.code);
    setCode(p.code);
    setName(p.name);
    setShortName(p.shortName);
    setCluster(p.cluster);
    setDescription(p.description);
    setChartColor(p.chartColor);
    setDefaultTarget(String(p.defaultTarget));
    setCategoriesText(p.categories.join('\n'));
    setExtraFields(p.extraFields ? p.extraFields.map((f) => ({ ...f })) : []);
    setActive(p.active !== false);
    setShowForm(true);
    onError('');
  };

  const addExtraField = () => {
    setExtraFields((prev) => [
      ...prev,
      {
        key: `field_${Date.now().toString().slice(-4)}`,
        label: '',
        type: 'select',
        options: ['Ya', 'Tidak'],
      },
    ]);
  };

  const updateExtraField = (idx: number, patch: Partial<ProgramExtraField>) => {
    setExtraFields((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  const removeExtraField = (idx: number) => {
    setExtraFields((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    onError('');
    const categories = splitLinesToOptions(categoriesText);
    if (categories.length === 0) {
      onError('Minimal harus ada 1 kategori kunjungan.');
      return;
    }

    const cleanedExtras: ProgramExtraField[] = extraFields
      .map((f) => {
        const lbl = f.label.trim();
        const k = slugifyKey(f.key || lbl) || `kolom_${Math.random().toString(36).slice(2, 6)}`;
        return {
          key: k,
          label: lbl,
          type: f.type,
          options:
            f.type === 'select'
              ? (f.options ?? []).map((o) => o.trim()).filter(Boolean)
              : undefined,
          placeholder: f.placeholder?.trim() || undefined,
        };
      })
      .filter((f) => f.label.length > 0 && (f.type !== 'select' || (f.options && f.options.length > 0)));

    setBusy(true);
    try {
      const payload = {
        code: editingCode || slugifyKey(code || shortName || name),
        name: name.trim(),
        shortName: shortName.trim() || name.trim().slice(0, 20),
        cluster: cluster.trim() || 'Program Tambahan',
        description: description.trim(),
        chartColor,
        defaultTarget: Math.max(0, Number(defaultTarget) || 0),
        categories,
        extraFields: cleanedExtras,
        active,
      };
      if (editingCode) {
        const res = await api.updateProgram(editingCode, payload);
        onProgramsChanged(res.programs);
        onNotify(`Program "${payload.name}" berhasil diperbarui.`);
      } else {
        const res = await api.createProgram(payload);
        onProgramsChanged(res.programs);
        onNotify(`Program baru "${payload.name}" berhasil ditambahkan.`);
      }
      setShowForm(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyimpan program.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteOrReset = async (p: ProgramDef) => {
    setBusy(true);
    onError('');
    try {
      const res = await api.deleteProgram(p.code);
      onProgramsChanged(res.programs);
      onNotify(
        p.isCustom
          ? `Program tambahan "${p.name}" dihapus.`
          : `Program bawaan "${p.name}" dikembalikan ke pengaturan awal.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal memproses program.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#DDE4E0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-[#13201E]">
            Kelola Jenis Program ({programs.length})
          </h3>
          <p className="text-xs text-[#657570] mt-0.5">
            Tambahkan program kunjungan rumah baru atau sesuaikan kategori kunjungan dan kolom isian pada program yang sudah ada.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Program Baru
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-[#0F766E]/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EFF3F1]">
            <h4 className="font-display text-sm font-semibold text-[#13201E]">
              {editingCode ? `Ubah Program: ${editingCode}` : 'Tambah Jenis Program Baru'}
            </h4>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1.5 text-[#657570] hover:text-[#13201E] hover:bg-[#F3F6F5] rounded-lg cursor-pointer"
              aria-label="Tutup form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Nama Lengkap Program *
              </label>
              <input
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!editingCode && !code) {
                    setShortName(e.target.value.replace(/^Kunjungan\s+/i, '').slice(0, 18));
                  }
                }}
                placeholder="Contoh: Kunjungan Gizi"
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Nama Singkat *
              </label>
              <input
                required
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="Contoh: Gizi"
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Kode Unik (huruf kecil/angka)
              </label>
              <input
                value={editingCode || code}
                disabled={Boolean(editingCode)}
                onChange={(e) => setCode(slugifyKey(e.target.value))}
                placeholder="Otomatis dari nama singkat"
                className="w-full px-3 py-2 text-xs font-mono bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Klaster / Kelompok
              </label>
              <input
                value={cluster}
                onChange={(e) => setCluster(e.target.value)}
                placeholder="Contoh: Klaster 2 · Gizi"
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Target Default Bulanan
              </label>
              <input
                type="number"
                min={0}
                max={5000}
                value={defaultTarget}
                onChange={(e) => setDefaultTarget(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Warna Grafik & Titik Peta
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setChartColor(hex)}
                    className={`w-6 h-6 rounded-md border cursor-pointer ${
                      chartColor === hex ? 'border-[#13201E] ring-2 ring-[#13201E]/25' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Pilih warna ${hex}`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Deskripsi Singkat
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Pemantauan balita stunting, PMT, dan edukasi gizi seimbang."
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Daftar Kategori Kunjungan * (satu baris per pilihan)
            </label>
            <textarea
              required
              rows={4}
              value={categoriesText}
              onChange={(e) => setCategoriesText(e.target.value)}
              placeholder={'Contoh:\nStunting\nGizi Kurang\nPMT Balita'}
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
            />
          </div>

          {/* Extra fields builder */}
          <div className="pt-2 border-t border-[#EFF3F1] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#13201E]">
                Kolom Tambahan Khusus Program (opsional)
              </p>
              <button
                type="button"
                onClick={addExtraField}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#0F766E] bg-[#E8F3F1] hover:bg-[#D5EBE7] rounded-md cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Tambah Kolom
              </button>
            </div>

            {extraFields.map((ef, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 bg-[#F8FAF9] border border-[#DDE4E0] rounded-lg items-end">
                <div className="sm:col-span-4">
                  <label className="block text-[10px] text-[#657570] mb-0.5">Label Kolom</label>
                  <input
                    value={ef.label}
                    onChange={(e) => updateExtraField(idx, { label: e.target.value })}
                    placeholder="Contoh: Status Gizi"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE4E0] rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] text-[#657570] mb-0.5">Tipe</label>
                  <select
                    value={ef.type}
                    onChange={(e) =>
                      updateExtraField(idx, {
                        type: e.target.value as ProgramExtraField['type'],
                        options: e.target.value === 'select' ? ef.options || ['Ya', 'Tidak'] : undefined,
                      })
                    }
                    className="w-full px-2 py-1.5 text-xs bg-white border border-[#DDE4E0] rounded-md"
                  >
                    <option value="select">Pilihan</option>
                    <option value="text">Teks</option>
                    <option value="number">Angka</option>
                  </select>
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[10px] text-[#657570] mb-0.5">
                    {ef.type === 'select' ? 'Opsi (pisahkan koma)' : 'Contoh Isian'}
                  </label>
                  {ef.type === 'select' ? (
                    <input
                      value={(ef.options ?? []).join(', ')}
                      onChange={(e) =>
                        updateExtraField(idx, {
                          options: e.target.value.split(',').map((s) => s.trim()),
                        })
                      }
                      placeholder="Normal, Kurang, Stunting"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE4E0] rounded-md"
                    />
                  ) : (
                    <input
                      value={ef.placeholder || ''}
                      onChange={(e) => updateExtraField(idx, { placeholder: e.target.value })}
                      placeholder="Contoh: 12.5 kg"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE4E0] rounded-md"
                    />
                  )}
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeExtraField(idx)}
                    className="p-1.5 text-[#657570] hover:text-[#BE123C] hover:bg-[#FDEEEF] rounded-md cursor-pointer"
                    aria-label="Hapus kolom"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFF3F1]">
            <label className="inline-flex items-center gap-2 text-xs text-[#43534F] cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="accent-[#0F766E]"
              />
              Aktifkan program di form entri & menu
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs font-medium text-[#43534F] bg-[#F3F6F5] hover:bg-[#E7EEEC] rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {busy ? 'Menyimpan...' : 'Simpan Program'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F8F7] border-b border-[#DDE4E0] text-[11px] font-semibold text-[#657570]">
                <th className="py-2.5 px-4 whitespace-nowrap">Program</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Kode</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Kategori</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">Target</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFF3F1] text-xs">
              {programs.map((p) => {
                const isBuiltin = PROGRAM_CODES.includes(p.code);
                return (
                  <tr key={p.code} className="hover:bg-[#F8FAF9]">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: p.chartColor }}
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#13201E] truncate">{p.name}</p>
                          <p className="text-[11px] text-[#657570] truncate">{p.cluster}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#43534F] whitespace-nowrap">
                      {p.code}
                    </td>
                    <td className="py-2.5 px-3 text-[#43534F]">
                      <span className="text-[11px]">{p.categories.length} pilihan</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {p.defaultTarget}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="text-[11px] font-medium text-[#43534F]">
                        {p.active === false ? 'Nonaktif' : isBuiltin ? 'Bawaan' : 'Tambahan'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(p)}
                          className="p-1.5 text-[#43534F] hover:text-[#0F766E] hover:bg-[#E8F3F1] rounded-md cursor-pointer"
                          title="Ubah program & kategori"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {p.isCustom ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteOrReset(p)}
                            className="p-1.5 text-[#657570] hover:text-[#BE123C] hover:bg-[#FDEEEF] rounded-md cursor-pointer"
                            title="Hapus program tambahan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteOrReset(p)}
                            className="p-1.5 text-[#657570] hover:text-[#B45309] hover:bg-[#FEF6E7] rounded-md cursor-pointer"
                            title="Reset ke bawaan"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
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
      </div>
    </div>
  );
}

/* ===========================
 * 2. Kelola Menu Lain
 * =========================== */
interface MenuManagerPanelProps {
  programs: ProgramDef[];
  customMenus: CustomMenuItem[];
  onMenusChanged: (menus: CustomMenuItem[]) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

export function MenuManagerPanel({
  programs,
  customMenus,
  onMenusChanged,
  onNotify,
  onError,
}: MenuManagerPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const [label, setLabel] = useState('');
  const [icon, setIcon] = useState<CustomMenuIconKey>('file');
  const [menuType, setMenuType] = useState<CustomMenuType>('halaman');
  const [target, setTarget] = useState('');
  const [content, setContent] = useState('');
  const [allowedRoles, setAllowedRoles] = useState('admin,petugas');
  const [sortOrder, setSortOrder] = useState('50');
  const [active, setActive] = useState(true);

  const openNew = () => {
    setEditingId(null);
    setLabel('');
    setIcon('file');
    setMenuType('halaman');
    setTarget('');
    setContent('');
    setAllowedRoles('admin,petugas');
    setSortOrder(String((customMenus.length + 1) * 10));
    setActive(true);
    setShowForm(true);
    onError('');
  };

  const openEdit = (m: CustomMenuItem) => {
    setEditingId(m.id);
    setLabel(m.label);
    setIcon(m.icon);
    setMenuType(m.menu_type);
    setTarget(m.target);
    setContent(m.content);
    setAllowedRoles(m.allowed_roles || 'admin,petugas');
    setSortOrder(String(m.sort_order ?? 50));
    setActive(m.active !== false);
    setShowForm(true);
    onError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    onError('');
    setBusy(true);
    try {
      const payload = {
        label: label.trim(),
        icon,
        menu_type: menuType,
        target: menuType === 'program_filter' ? target || programs[0]?.code || '' : target.trim(),
        content: content.trim(),
        allowed_roles: allowedRoles,
        sort_order: Math.max(0, Number(sortOrder) || 50),
        active,
      };
      if (editingId) {
        const res = await api.updateMenu(editingId, payload);
        onMenusChanged(res.customMenus);
        onNotify(`Menu "${payload.label}" berhasil diperbarui.`);
      } else {
        const res = await api.createMenu(payload);
        onMenusChanged(res.customMenus);
        onNotify(`Menu baru "${payload.label}" ditambahkan ke sidebar.`);
      }
      setShowForm(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyimpan menu.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (m: CustomMenuItem) => {
    setBusy(true);
    onError('');
    try {
      const res = await api.deleteMenu(m.id);
      onMenusChanged(res.customMenus);
      onNotify(`Menu "${m.label}" dihapus.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menghapus menu.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#DDE4E0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-[#13201E]">
            Kelola Menu Tambahan ({customMenus.length})
          </h3>
          <p className="text-xs text-[#657570] mt-0.5">
            Tambahkan menu baru di bilah navigasi samping berupa halaman informasi/SOP, tautan eksternal, atau pintasan filter program.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Menu
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-[#0F766E]/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EFF3F1]">
            <h4 className="font-display text-sm font-semibold text-[#13201E]">
              {editingId ? `Ubah Menu: ${label}` : 'Tambah Menu Samping Baru'}
            </h4>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1.5 text-[#657570] hover:text-[#13201E] hover:bg-[#F3F6F5] rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Nama Menu *
              </label>
              <input
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Contoh: SOP Kunjungan Rumah"
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Jenis Menu
              </label>
              <select
                value={menuType}
                onChange={(e) => setMenuType(e.target.value as CustomMenuType)}
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              >
                <option value="halaman">Halaman Informasi / SOP</option>
                <option value="tautan">Tautan Eksternal (URL)</option>
                <option value="program_filter">Pintasan Data Program</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Ikon Menu
              </label>
              <select
                value={icon}
                onChange={(e) => setIcon(e.target.value as CustomMenuIconKey)}
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              >
                {MENU_ICON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Hak Akses Pengguna
              </label>
              <select
                value={allowedRoles}
                onChange={(e) => setAllowedRoles(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              >
                <option value="admin,petugas">Admin & Karyawan</option>
                <option value="admin,petugas,kader">Semua (Admin, Karyawan, Kader)</option>
                <option value="admin">Khusus Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Urutan Tampil
              </label>
              <input
                type="number"
                min={0}
                max={999}
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              />
            </div>
            {menuType === 'program_filter' ? (
              <div>
                <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                  Pilih Program Tujuan
                </label>
                <select
                  value={target || programs[0]?.code || ''}
                  onChange={(e) => setTarget(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
                >
                  {programs.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.shortName} — {p.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                  {menuType === 'tautan' ? 'URL Tautan * (https://...)' : 'Tautan Pendukung (opsional)'}
                </label>
                <input
                  required={menuType === 'tautan'}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
                />
              </div>
            )}
          </div>

          {menuType === 'halaman' && (
            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Isi Halaman / Panduan
              </label>
              <textarea
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={'Tulis panduan, SOP, atau pengumuman untuk petugas...\nGunakan baris diawali "- " untuk daftar poin.'}
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFF3F1]">
            <label className="inline-flex items-center gap-2 text-xs text-[#43534F] cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="accent-[#0F766E]"
              />
              Tampilkan menu di sidebar
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs font-medium text-[#43534F] bg-[#F3F6F5] hover:bg-[#E7EEEC] rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {busy ? 'Menyimpan...' : 'Simpan Menu'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
        {customMenus.length === 0 ? (
          <p className="py-10 px-6 text-center text-xs text-[#657570]">
            Belum ada menu tambahan. Klik tombol <strong>Tambah Menu</strong> untuk menambahkan halaman informasi, SOP, tautan, atau pintasan program di sidebar.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-b border-[#DDE4E0] text-[11px] font-semibold text-[#657570]">
                  <th className="py-2.5 px-4">Urut</th>
                  <th className="py-2.5 px-3">Nama Menu</th>
                  <th className="py-2.5 px-3">Tipe</th>
                  <th className="py-2.5 px-3">Akses</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF3F1] text-xs">
                {customMenus.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F8FAF9]">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#657570]">{m.sort_order}</td>
                    <td className="py-2.5 px-3 font-semibold text-[#13201E]">{m.label}</td>
                    <td className="py-2.5 px-3 text-[#43534F]">
                      {m.menu_type === 'halaman'
                        ? 'Halaman'
                        : m.menu_type === 'tautan'
                          ? 'Tautan'
                          : 'Pintasan Program'}
                    </td>
                    <td className="py-2.5 px-3 text-[#43534F]">
                      {m.allowed_roles === 'admin'
                        ? 'Khusus Admin'
                        : m.allowed_roles.includes('kader')
                          ? 'Semua + Kader'
                          : 'Admin & Karyawan'}
                    </td>
                    <td className="py-2.5 px-3 text-[#43534F]">{m.active ? 'Aktif' : 'Nonaktif'}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="p-1.5 text-[#43534F] hover:text-[#0F766E] hover:bg-[#E8F3F1] rounded-md cursor-pointer"
                          title="Ubah menu"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDelete(m)}
                          className="p-1.5 text-[#657570] hover:text-[#BE123C] hover:bg-[#FDEEEF] rounded-md cursor-pointer"
                          title="Hapus menu"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ===========================
 * 3. Kelola Kriteria Pilihan
 * =========================== */
interface CriteriaManagerPanelProps {
  programs: ProgramDef[];
  customCriteria: CustomCriteriaGroup[];
  onCriteriaChanged: (items: CustomCriteriaGroup[]) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

export function CriteriaManagerPanel({
  programs,
  customCriteria,
  onCriteriaChanged,
  onNotify,
  onError,
}: CriteriaManagerPanelProps) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const [label, setLabel] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [scope, setScope] = useState('semua');
  const [optionsText, setOptionsText] = useState('');
  const [active, setActive] = useState(true);

  const openNew = () => {
    setEditingKey(null);
    setLabel('');
    setKeyInput('');
    setScope('semua');
    setOptionsText('');
    setActive(true);
    setShowForm(true);
    onError('');
  };

  const openEdit = (c: CustomCriteriaGroup) => {
    setEditingKey(c.key);
    setLabel(c.label);
    setKeyInput(c.key);
    setScope(c.scope || 'semua');
    setOptionsText(c.options.join('\n'));
    setActive(c.active !== false);
    setShowForm(true);
    onError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    onError('');
    const options = splitLinesToOptions(optionsText);
    if (options.length === 0) {
      onError('Minimal masukkan 1 opsi pilihan kriteria.');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        key: editingKey || slugifyKey(keyInput || label),
        label: label.trim(),
        scope,
        options,
        required: false,
        active,
      };
      if (editingKey) {
        const res = await api.updateCriteria(editingKey, payload);
        onCriteriaChanged(res.customCriteria);
        onNotify(`Kriteria "${payload.label}" berhasil diperbarui.`);
      } else {
        const res = await api.createCriteria(payload);
        onCriteriaChanged(res.customCriteria);
        onNotify(`Kriteria pilihan "${payload.label}" ditambahkan ke form entri.`);
      }
      setShowForm(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menyimpan kriteria.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (c: CustomCriteriaGroup) => {
    setBusy(true);
    onError('');
    try {
      const res = await api.deleteCriteria(c.key);
      onCriteriaChanged(res.customCriteria);
      onNotify(`Kriteria "${c.label}" dihapus.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Gagal menghapus kriteria.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#DDE4E0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-[#13201E]">
            Kelola Kriteria Pilihan Form ({customCriteria.length})
          </h3>
          <p className="text-xs text-[#657570] mt-0.5">
            Tambahkan dropdown pilihan baru (misal: Prioritas Kasus, Sumber Rujukan, Media Edukasi) yang otomatis muncul di form entri Karyawan dan Kader.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Kriteria Pilihan
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-[#0F766E]/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EFF3F1]">
            <h4 className="font-display text-sm font-semibold text-[#13201E]">
              {editingKey ? `Ubah Kriteria: ${label}` : 'Tambah Kriteria Pilihan Baru'}
            </h4>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1.5 text-[#657570] hover:text-[#13201E] hover:bg-[#F3F6F5] rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Nama Kriteria / Label Dropdown *
              </label>
              <input
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Contoh: Sumber Informasi"
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Kode Kunci (otomatis bila kosong)
              </label>
              <input
                value={editingKey || keyInput}
                disabled={Boolean(editingKey)}
                onChange={(e) => setKeyInput(slugifyKey(e.target.value))}
                placeholder="sumber_informasi"
                className="w-full px-3 py-2 text-xs font-mono bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#43534F] mb-1">
                Berlaku Untuk Program
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
              >
                <option value="semua">Semua Program</option>
                {programs.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.shortName} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Opsi Pilihan * (satu baris per opsi, atau pisahkan dengan koma)
            </label>
            <textarea
              required
              rows={4}
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              placeholder={'Contoh:\nLaporan Kader\nPosyandu\nKeluarga\nRujukan RS'}
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFF3F1]">
            <label className="inline-flex items-center gap-2 text-xs text-[#43534F] cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="accent-[#0F766E]"
              />
              Tampilkan di form entri
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs font-medium text-[#43534F] bg-[#F3F6F5] hover:bg-[#E7EEEC] rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {busy ? 'Menyimpan...' : 'Simpan Kriteria'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#DDE4E0] rounded-xl overflow-hidden">
        {customCriteria.length === 0 ? (
          <p className="py-10 px-6 text-center text-xs text-[#657570]">
            Belum ada kriteria pilihan tambahan. Untuk menambah/mengubah kategori kunjungan tiap program, gunakan tab <strong>Jenis Program</strong> → tombol ubah.
          </p>
        ) : (
          <div className="divide-y divide-[#EFF3F1]">
            {customCriteria.map((c) => {
              const scopeName =
                c.scope === 'semua'
                  ? 'Semua Program'
                  : programs.find((p) => p.code === c.scope)?.shortName || c.scope;
              return (
                <div key={c.key} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-[#F8FAF9]">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-semibold text-[#13201E]">{c.label}</p>
                      <span className="text-[10px] font-mono text-[#657570]">({scopeName})</span>
                      {!c.active && (
                        <span className="text-[10px] text-[#B45309]">Nonaktif</span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#43534F] leading-relaxed">
                      Pilihan: {c.options.join(' · ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="p-1.5 text-[#43534F] hover:text-[#0F766E] hover:bg-[#E8F3F1] rounded-md cursor-pointer"
                      title="Ubah kriteria"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(c)}
                      className="p-1.5 text-[#657570] hover:text-[#BE123C] hover:bg-[#FDEEEF] rounded-md cursor-pointer"
                      title="Hapus kriteria"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
