import { useEffect, useState, type FormEvent } from 'react';
import { X, ShieldCheck, UserRound, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { api, setAuthToken, type AuthUser } from '../lib/api';

export type LoginPortalMode = 'karyawan' | 'admin';

interface AuthModalProps {
  open: boolean;
  needsSetup: boolean;
  initialMode?: LoginPortalMode;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
}

export function AuthModal({
  open,
  needsSetup,
  initialMode = 'karyawan',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<LoginPortalMode>(initialMode);
  const [name, setName] = useState('Koordinator Admin Puskesmas');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
    }
  }, [open, initialMode]);

  if (!open) return null;

  const isAdminPortal = needsSetup || mode === 'admin';

  const handleModeChange = (nextMode: LoginPortalMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setError('');
    setEmail('');
    setPassword('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (needsSetup && password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const res = needsSetup
        ? await api.setupAdmin({ name: name.trim(), email: email.trim(), password })
        : await api.login({
            email: email.trim(),
            password,
            expectedRole: mode === 'admin' ? 'admin' : 'petugas',
          });
      setAuthToken(res.token);
      setPassword('');
      setConfirmPassword('');
      onSuccess(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal melakukan autentikasi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#13201E]/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-3xl bg-white border border-[#DDE4E0] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Visual column */}
        <div className="hidden md:flex md:col-span-5 relative flex-col justify-end overflow-hidden bg-[#0F766E]">
          <img
            src="/src/assets/images/puskesmas_kebonagung_exterior_1798466516675.jpg"
            alt="Gedung UPT Puskesmas Kebonagung Pacitan"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D2B28]/92 via-[#0D2B28]/48 to-transparent" />
          <div className="relative p-6 text-white">
            <p className="text-xs font-medium text-[#CCFBF1] mb-1">
              UPT Puskesmas Kebonagung · Pacitan
            </p>
            <h3 className="font-display text-lg font-semibold leading-snug text-white">
              {isAdminPortal ? 'Portal Administrator' : 'Portal Karyawan Lapangan'}
            </h3>
            <p className="mt-2 text-xs text-white/85 leading-relaxed">
              {isAdminPortal
                ? 'Kelola data petugas, target bulanan, verifikasi laporan kunjungan, audit log, dan koneksi Cloudflare D1.'
                : 'Catat laporan kunjungan rumah 10 program, pantau status tindak lanjut, dan perbarui data sasaran desa.'}
            </p>
          </div>
        </div>

        {/* Form column */}
        <div className="md:col-span-7 p-6 sm:p-8 flex flex-col">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#0F766E] mb-1">
                {isAdminPortal ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : (
                  <UserRound className="w-4 h-4" />
                )}
                <span>
                  {needsSetup
                    ? 'Aktivasi Pertama Kali'
                    : isAdminPortal
                      ? 'Akses Administrator'
                      : 'Akses Karyawan / Pemegang Program'}
                </span>
              </div>
              <h2 id="auth-modal-title" className="font-display text-xl font-semibold text-[#13201E]">
                {needsSetup
                  ? 'Buat Akun Admin Puskesmas'
                  : isAdminPortal
                    ? 'Login Admin'
                    : 'Login Karyawan'}
              </h2>
              <p className="text-sm text-[#657570] mt-1">
                {needsSetup
                  ? 'Password admin disimpan ter-hash secara aman di server. Setelah diaktifkan, pendaftaran awal akan dikunci otomatis.'
                  : isAdminPortal
                    ? 'Masuk menggunakan email Administrator untuk akses penuh pengelolaan dan konfigurasi.'
                    : 'Masuk menggunakan username Pemegang Program atau petugas untuk pencatatan kunjungan.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 -mr-2 -mt-2 text-[#657570] hover:text-[#13201E] hover:bg-[#EFF3F1] rounded-lg transition-colors cursor-pointer"
              aria-label="Tutup dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!needsSetup && (
            <div
              className="mt-5 grid grid-cols-2 p-1 rounded-lg bg-[#EFF3F1] border border-[#DDE4E0]"
              role="tablist"
              aria-label="Pilih jenis login"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'karyawan'}
                onClick={() => handleModeChange('karyawan')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'karyawan'
                    ? 'bg-white text-[#0F766E] border border-[#DDE4E0]'
                    : 'text-[#657570] hover:text-[#13201E] border border-transparent'
                }`}
              >
                <UserRound className="w-3.5 h-3.5" />
                Login Karyawan
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'admin'}
                onClick={() => handleModeChange('admin')}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'admin'
                    ? 'bg-white text-[#0F766E] border border-[#DDE4E0]'
                    : 'text-[#657570] hover:text-[#13201E] border border-transparent'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Login Admin
              </button>
            </div>
          )}

          {error && (
            <div className="mt-4 flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#FDEEEF] border border-[#F5C2C7] text-[#BE123C] text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {needsSetup && (
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Nama Lengkap Admin
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  placeholder="Contoh: dr. Siti Aminah"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                {isAdminPortal ? 'Email Admin' : 'Username Karyawan / Pemegang Program'}
              </label>
              <input
                type={isAdminPortal ? 'email' : 'text'}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                placeholder={
                  isAdminPortal ? 'Contoh: kebonagung.tu@gmail.com' : 'Contoh: pjprogram'
                }
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Password {needsSetup ? '(minimal 8 karakter)' : ''}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={needsSetup ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  placeholder="Masukkan password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#657570] hover:text-[#13201E] cursor-pointer"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div>
                <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                  Konfirmasi Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  placeholder="Ulangi password"
                />
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#43534F] hover:bg-[#EFF3F1] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D615B] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {loading
                  ? 'Memproses...'
                  : needsSetup
                    ? 'Aktifkan & Masuk'
                    : isAdminPortal
                      ? 'Masuk sebagai Admin'
                      : 'Masuk sebagai Karyawan'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
