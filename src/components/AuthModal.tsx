import { useState, type FormEvent } from 'react';
import { X, Lock, ShieldCheck, AlertCircle } from 'lucide-react';
import { api, setAuthToken, type AuthUser } from '../lib/api';

interface AuthModalProps {
  open: boolean;
  needsSetup: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
}

export function AuthModal({ open, needsSetup, onClose, onSuccess }: AuthModalProps) {
  const [name, setName] = useState('Koordinator Admin Puskesmas');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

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
        : await api.login({ email: email.trim(), password });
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
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D2B28]/90 via-[#0D2B28]/45 to-transparent" />
          <div className="relative p-6 text-white">
            <p className="text-xs font-medium text-[#CCFBF1] mb-1">
              UPT Puskesmas Kebonagung · Pacitan
            </p>
            <h3 className="font-display text-lg font-semibold leading-snug text-white">
              Sistem Pelaporan Kunjungan Rumah
            </h3>
            <p className="mt-2 text-xs text-white/85 leading-relaxed">
              Akses aman untuk input data lapangan, verifikasi kunjungan, pengaturan target bulanan, dan konfigurasi Cloudflare D1.
            </p>
          </div>
        </div>

        {/* Form column */}
        <div className="md:col-span-7 p-6 sm:p-8 flex flex-col">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#0F766E] mb-1">
                {needsSetup ? <ShieldCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                <span>{needsSetup ? 'Aktivasi Pertama Kali' : 'Akses Administrator'}</span>
              </div>
              <h2 id="auth-modal-title" className="font-display text-xl font-semibold text-[#13201E]">
                {needsSetup ? 'Buat Akun Admin Puskesmas' : 'Masuk Admin / Pemegang Program'}
              </h2>
              <p className="text-sm text-[#657570] mt-1">
                {needsSetup
                  ? 'Password admin disimpan ter-hash secara aman di server. Setelah diaktifkan, pendaftaran awal akan dikunci otomatis.'
                  : 'Gunakan email Admin untuk akses penuh atau username Pemegang Program untuk pencatatan laporan.'}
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
                {needsSetup ? 'Email Admin' : 'Email atau Username'}
              </label>
              <input
                type={needsSetup ? 'email' : 'text'}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                placeholder={needsSetup ? 'nama@puskesmas.go.id' : 'Email admin atau username pemegang program'}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#43534F] mb-1.5">
                Password {needsSetup ? '(minimal 8 karakter)' : ''}
              </label>
              <input
                type="password"
                required
                minLength={needsSetup ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                className="w-full px-3 py-2 text-sm bg-white border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                placeholder="Masukkan password"
              />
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
                    : 'Masuk'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
