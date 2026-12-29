import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, AlertCircle, Lock } from 'lucide-react';
import {
  PROGRAMS,
  PROGRAM_MAP,
  VILLAGES,
  getTodayIso,
  safeParseExtra,
  type Gender,
  type ProgramCode,
  type StaffMember,
  type VisitRecord,
  type VisitStatus,
} from '../shared/constants';
import { api, type AuthUser, type VisitPayload } from '../lib/api';

interface VisitFormViewProps {
  initialProgram?: ProgramCode;
  editingVisit?: VisitRecord | null;
  staff: StaffMember[];
  currentUser: AuthUser | null;
  onRequestAuth: (mode?: 'karyawan' | 'admin') => void;
  onSaved: (message: string) => void;
  onCancelEdit?: () => void;
}

export function VisitFormView({
  initialProgram = 'kia',
  editingVisit,
  staff,
  currentUser,
  onRequestAuth,
  onSaved,
  onCancelEdit,
}: VisitFormViewProps) {
  const [programCode, setProgramCode] = useState<ProgramCode>(
    editingVisit?.program_code ?? initialProgram
  );
  const [visitDate, setVisitDate] = useState(editingVisit?.visit_date ?? getTodayIso());
  const [village, setVillage] = useState(editingVisit?.village ?? VILLAGES[0]);
  const [dusunRtRw, setDusunRtRw] = useState(editingVisit?.dusun_rt_rw ?? '');
  const [patientName, setPatientName] = useState(editingVisit?.patient_name ?? '');
  const [nik, setNik] = useState(editingVisit?.nik ?? '');
  const [gender, setGender] = useState<Gender>(editingVisit?.gender ?? 'P');
  const [age, setAge] = useState(editingVisit?.age != null ? String(editingVisit.age) : '');
  const [phone, setPhone] = useState(editingVisit?.phone ?? '');
  const [officerName, setOfficerName] = useState(
    editingVisit?.officer_name ?? staff[0]?.name ?? ''
  );
  const [category, setCategory] = useState(
    editingVisit?.category ?? PROGRAM_MAP[initialProgram].categories[0]
  );
  const [findings, setFindings] = useState(editingVisit?.findings ?? '');
  const [actionTaken, setActionTaken] = useState(editingVisit?.action_taken ?? '');
  const [status, setStatus] = useState<VisitStatus>(editingVisit?.status ?? 'selesai');
  const [extra, setExtra] = useState<Record<string, string>>(
    editingVisit ? safeParseExtra(editingVisit.extra_json) : {}
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (editingVisit) {
      setProgramCode(editingVisit.program_code);
      setVisitDate(editingVisit.visit_date);
      setVillage(editingVisit.village);
      setDusunRtRw(editingVisit.dusun_rt_rw || '');
      setPatientName(editingVisit.patient_name);
      setNik(editingVisit.nik || '');
      setGender(editingVisit.gender);
      setAge(editingVisit.age != null ? String(editingVisit.age) : '');
      setPhone(editingVisit.phone || '');
      setOfficerName(editingVisit.officer_name);
      setCategory(editingVisit.category);
      setFindings(editingVisit.findings || '');
      setActionTaken(editingVisit.action_taken || '');
      setStatus(editingVisit.status);
      setExtra(safeParseExtra(editingVisit.extra_json));
    } else {
      setProgramCode(initialProgram);
      setCategory(PROGRAM_MAP[initialProgram].categories[0]);
      setExtra({});
    }
  }, [editingVisit, initialProgram]);

  const activeDef = PROGRAM_MAP[programCode];

  const handleProgramSwitch = (code: ProgramCode) => {
    setProgramCode(code);
    setCategory(PROGRAM_MAP[code].categories[0]);
    setExtra({});
    setSuccessMsg('');
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!currentUser) {
      onRequestAuth('karyawan');
      return;
    }

    const payload: VisitPayload = {
      visit_date: visitDate,
      program_code: programCode,
      village,
      dusun_rt_rw: dusunRtRw.trim(),
      patient_name: patientName.trim(),
      nik: nik.trim(),
      gender,
      age: age.trim() === '' ? null : Number(age),
      phone: phone.trim(),
      officer_name: officerName.trim(),
      category,
      findings: findings.trim(),
      action_taken: actionTaken.trim(),
      status,
      extra,
    };

    setSubmitting(true);
    try {
      if (editingVisit) {
        await api.updateVisit(editingVisit.id, payload);
        onSaved(`Laporan ${activeDef.name} untuk ${payload.patient_name} berhasil diperbarui.`);
      } else {
        await api.createVisit(payload);
        setPatientName('');
        setNik('');
        setAge('');
        setPhone('');
        setDusunRtRw('');
        setFindings('');
        setActionTaken('');
        setExtra({});
        setSuccessMsg(`Laporan ${activeDef.name} untuk ${payload.patient_name} telah tersimpan.`);
        onSaved(`Laporan ${activeDef.name} untuk ${payload.patient_name} berhasil disimpan.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan laporan kunjungan.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="max-w-2xl bg-white border border-[#DDE4E0] rounded-2xl p-8 sm:p-10 text-center mx-auto my-6">
        <div className="w-12 h-12 rounded-2xl bg-[#E8F3F1] text-[#0F766E] flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="mt-4 font-display text-xl font-semibold text-[#13201E]">
          Login Diperlukan untuk Entri Kunjungan
        </h2>
        <p className="mt-2 text-sm text-[#657570] max-w-md mx-auto leading-relaxed">
          Untuk menjaga akurasi dan keamanan data pasien, formulir entri kunjungan hanya dapat
          diakses setelah Anda login sebagai Karyawan/Pemegang Program atau Admin.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onRequestAuth('karyawan')}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Login Karyawan
          </button>
          <button
            type="button"
            onClick={() => onRequestAuth('admin')}
            className="px-5 py-2.5 text-xs font-medium text-[#0F766E] bg-white border border-[#0F766E]/35 hover:bg-[#E8F3F1] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Login Admin
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">

      {/* Program selector */}
      <section className="bg-white border border-[#DDE4E0] rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#13201E]">
              {editingVisit ? `Edit Laporan #${editingVisit.id}` : '1. Pilih Program Kunjungan Rumah'}
            </h2>
            <p className="text-xs text-[#657570] mt-0.5">
              Kolom khusus di bagian bawah akan menyesuaikan program yang dipilih
            </p>
          </div>
          {editingVisit && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-3 py-1.5 text-xs font-medium text-[#43534F] hover:bg-[#EFF3F1] rounded-lg transition-colors cursor-pointer"
            >
              Batalkan Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {PROGRAMS.map((prog) => {
            const active = prog.code === programCode;
            return (
              <button
                key={prog.code}
                type="button"
                onClick={() => handleProgramSwitch(prog.code)}
                className={`px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#E8F3F1] border-[#0F766E] text-[#0F766E]'
                    : 'bg-white border-[#DDE4E0] text-[#43534F] hover:bg-[#F6F8F7] hover:text-[#13201E]'
                }`}
              >
                <p className="text-xs font-semibold truncate">{prog.shortName}</p>
                <p className="text-[11px] opacity-75 truncate mt-0.5">{prog.name.replace('Kunjungan ', '')}</p>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-[#657570]">
          <span className="font-medium text-[#13201E]">{activeDef.name}</span> · {activeDef.cluster} —{' '}
          {activeDef.description}
        </p>
      </section>

      {/* Main form */}
      <form onSubmit={handleSubmit} className="bg-white border border-[#DDE4E0] rounded-xl p-5 sm:p-6 space-y-6">
        {error && (
          <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-[#FDEEEF] border border-[#F5C2C7] text-[#BE123C] text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-[#ECF7F0] border border-[#BBE5C8] text-[#15803D] text-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <div>
          <h3 className="font-display text-sm font-semibold text-[#13201E] mb-4">
            2. Waktu, Wilayah & Identitas Sasaran
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Tanggal Kunjungan *
              </label>
              <input
                type="date"
                required
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Desa / Wilayah Kerja *
              </label>
              <select
                required
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              >
                {VILLAGES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Dusun / RT / RW
              </label>
              <input
                type="text"
                value={dusunRtRw}
                onChange={(e) => setDusunRtRw(e.target.value)}
                placeholder="Contoh: Dusun Krajan · RT 02/RW 01"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Nama Pasien / Kepala Keluarga *
              </label>
              <input
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Nama lengkap sesuai KTP/KK"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                NIK (opsional)
              </label>
              <input
                type="text"
                value={nik}
                onChange={(e) => setNik(e.target.value)}
                maxLength={20}
                placeholder="350105xxxxxxxxxx"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  L / P *
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as Gender)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                >
                  <option value="P">Perempuan</option>
                  <option value="L">Laki-laki</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Usia (th)
                </label>
                <input
                  type="number"
                  min={0}
                  max={130}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="0–120"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                No. Telepon / WA (opsional)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Petugas / Kader Pelaksana *
              </label>
              <input
                type="text"
                required
                list="staff-options"
                value={officerName}
                onChange={(e) => setOfficerName(e.target.value)}
                placeholder="Pilih atau ketik nama petugas"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
              <datalist id="staff-options">
                {staff.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Kategori Kunjungan *
              </label>
              <select
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              >
                {activeDef.categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Dynamic Program-Specific Fields */}
        <div className="pt-5 border-t border-[#EFF3F1]">
          <h3 className="font-display text-sm font-semibold text-[#13201E] mb-4">
            3. Indikator Khusus {activeDef.name}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {activeDef.extraFields.map((field) => (
              <div key={field.key}>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  {field.label}
                </label>
                {field.type === 'select' && field.options ? (
                  <select
                    value={extra[field.key] ?? ''}
                    onChange={(e) => setExtra((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  >
                    <option value="">-- Pilih --</option>
                    {field.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={field.type === 'number' ? 'number' : 'text'}
                    value={extra[field.key] ?? ''}
                    onChange={(e) => setExtra((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    placeholder={field.placeholder ?? ''}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Findings & Actions */}
        <div className="pt-5 border-t border-[#EFF3F1] space-y-4">
          <h3 className="font-display text-sm font-semibold text-[#13201E]">
            4. Temuan Lapangan & Tindak Lanjut
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Hasil Pemeriksaan / Temuan
              </label>
              <textarea
                rows={3}
                value={findings}
                onChange={(e) => setFindings(e.target.value)}
                placeholder="Ringkas kondisi kesehatan, hasil skrining, atau temuan lingkungan..."
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Tindakan / Edukasi / Intervensi
              </label>
              <textarea
                rows={3}
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                placeholder="Edukasi yang diberikan, terapi, konseling, atau rencana rujukan..."
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#43534F] mb-2">
              Status Tindak Lanjut *
            </label>
            <div className="flex flex-wrap gap-2">
              {[
                { val: 'selesai' as const, label: 'Selesai', desc: 'Penanganan tuntas' },
                { val: 'tindak_lanjut' as const, label: 'Perlu Tindak Lanjut', desc: 'Jadwal kunjungan ulang' },
                { val: 'rujukan' as const, label: 'Rujukan Puskesmas', desc: 'Perlu penanganan medis lanjut' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => setStatus(opt.val)}
                  className={`px-4 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                    status === opt.val
                      ? opt.val === 'selesai'
                        ? 'bg-[#ECF7F0] border-[#15803D] text-[#15803D]'
                        : opt.val === 'tindak_lanjut'
                          ? 'bg-[#FEF6E7] border-[#B45309] text-[#B45309]'
                          : 'bg-[#FDEEEF] border-[#BE123C] text-[#BE123C]'
                      : 'bg-white border-[#DDE4E0] text-[#43534F] hover:bg-[#F6F8F7]'
                  }`}
                >
                  <p className="text-xs font-semibold whitespace-nowrap">{opt.label}</p>
                  <p className="text-[11px] opacity-80">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[#EFF3F1] flex items-center justify-end gap-3">
          {editingVisit && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-4 py-2.5 text-xs font-medium text-[#43534F] hover:bg-[#EFF3F1] rounded-lg transition-colors cursor-pointer"
            >
              Batal
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D615B] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {submitting
              ? 'Menyimpan...'
              : editingVisit
                ? 'Simpan Perubahan'
                : 'Simpan Laporan Kunjungan'}
          </button>
        </div>
      </form>
    </div>
  );
}
