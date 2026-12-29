import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FilePlus2,
  Table2,
  Map as MapIcon,
  Droplets,
  CalendarRange,
  FolderKanban,
  ShieldCheck,
  Menu,
  X,
  Download,
  Plus,
  UserRound,
  LogOut,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  PROGRAMS,
  buildProgramMap,
  formatYearMonthLabel,
  getCurrentYearMonth,
  isSafeExternalUrl,
  menuAllowedForRole,
  type CustomCriteriaGroup,
  type CustomMenuItem,
  type MonthlySummaryResponse,
  type ProgramCode,
  type ProgramDef,
  type StaffMember,
  type VisitRecord,
} from './shared/constants';
import { api, setAuthToken, type AuthUser } from './lib/api';
import { exportMonthlyWorkbook } from './lib/excelExport';
import { PuskesmasMark } from './components/PuskesmasMark';
import { AuthModal, type LoginPortalMode } from './components/AuthModal';
import { LandingView } from './components/LandingView';
import { KaderVisitView } from './components/KaderVisitView';
import { OverviewView } from './components/OverviewView';
import { MappingView } from './components/MappingView';
import { StbmView } from './components/StbmView';
import { VisitFormView } from './components/VisitFormView';
import { VisitTableView } from './components/VisitTableView';
import { VisitDetailDrawer } from './components/VisitDetailDrawer';
import { MonthlyRecapView } from './components/MonthlyRecapView';
import { ProgramsView } from './components/ProgramsView';
import { AdminPanelView } from './components/AdminPanelView';
import { CustomMenuPageView, renderCustomMenuIcon } from './components/CustomMenuPageView';

type TabId = 'overview' | 'input' | 'data' | 'mapping' | 'stbm' | 'recap' | 'programs' | 'admin' | 'custom_menu';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'input', label: 'Input Kunjungan', icon: FilePlus2 },
  { id: 'data', label: 'Data Kunjungan', icon: Table2 },
  { id: 'mapping', label: 'Pemetaan', icon: MapIcon },
  { id: 'stbm', label: '5 Pilar STBM', icon: Droplets },
  { id: 'recap', label: 'Rekap Bulanan', icon: CalendarRange },
  { id: 'programs', label: 'Program Layanan', icon: FolderKanban },
  { id: 'admin', label: 'Panel Admin', icon: ShieldCheck },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [yearMonth, setYearMonth] = useState<string>(getCurrentYearMonth());
  const [overviewProgram, setOverviewProgram] = useState<string>('semua');
  const [inputProgram, setInputProgram] = useState<ProgramCode>('kia');
  const [editingVisit, setEditingVisit] = useState<VisitRecord | null>(null);
  const [selectedVisit, setSelectedVisit] = useState<VisitRecord | null>(null);

  const [tableFilters, setTableFilters] = useState({
    program: 'semua',
    village: 'semua',
    status: 'semua',
    search: '',
  });

  const [summary, setSummary] = useState<MonthlySummaryResponse | null>(null);
  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [visitsTotal, setVisitsTotal] = useState(0);
  const [visitsRedacted, setVisitsRedacted] = useState(true);
  const [mapVisits, setMapVisits] = useState<VisitRecord[]>([]);
  const [loadingMapVisits, setLoadingMapVisits] = useState(false);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [programs, setPrograms] = useState<ProgramDef[]>(PROGRAMS);
  const [customMenus, setCustomMenus] = useState<CustomMenuItem[]>([]);
  const [customCriteria, setCustomCriteria] = useState<CustomCriteriaGroup[]>([]);
  const [activeCustomMenuId, setActiveCustomMenuId] = useState<string | null>(null);

  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingVisits, setLoadingVisits] = useState(true);
  const [storageMode, setStorageMode] = useState<'cloudflare-d1' | 'local-sqlite'>('local-sqlite');

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<LoginPortalMode>('karyawan');

  const openLogin = useCallback((mode: LoginPortalMode) => {
    setAuthModalMode(mode);
    setMobileMenuOpen(false);
    setAuthModalOpen(true);
  }, []);

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showToast = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const loadAuthStatus = useCallback(async () => {
    try {
      const st = await api.getAuthStatus();
      setNeedsSetup(st.needsSetup);
      setStorageMode(st.storageMode);
      setCurrentUser(st.user);
    } catch {
      // Abaikan jika server sedang boot
    }
  }, []);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    try {
      const data = await api.getSummary(yearMonth, overviewProgram);
      setSummary(data);
      setStorageMode(data.storageMode);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat ringkasan.', 'err');
    } finally {
      setLoadingSummary(false);
    }
  }, [yearMonth, overviewProgram, showToast]);

  const loadVisits = useCallback(async () => {
    setLoadingVisits(true);
    try {
      const data = await api.getVisits({
        month: yearMonth,
        program: tableFilters.program,
        village: tableFilters.village,
        status: tableFilters.status,
        search: tableFilters.search,
        limit: 1000,
      });
      setVisits(data.items);
      setVisitsTotal(data.total);
      setVisitsRedacted(data.redacted);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data kunjungan.', 'err');
    } finally {
      setLoadingVisits(false);
    }
  }, [yearMonth, tableFilters, showToast]);

  const loadPublicSettings = useCallback(async () => {
    try {
      const settingsRes = await api.getSettings();
      setSettings(settingsRes.settings);
    } catch {
      // biarkan state default
    }
  }, []);

  const loadDynamicConfig = useCallback(async () => {
    try {
      const cfg = await api.getConfig();
      if (Array.isArray(cfg.programs) && cfg.programs.length > 0) setPrograms(cfg.programs);
      if (Array.isArray(cfg.customMenus)) setCustomMenus(cfg.customMenus);
      if (Array.isArray(cfg.customCriteria)) setCustomCriteria(cfg.customCriteria);
    } catch {
      // biarkan fallback default
    }
  }, []);

  const loadReferenceData = useCallback(async () => {
    try {
      const [staffRes, settingsRes] = await Promise.all([api.getStaff(), api.getSettings()]);
      setStaff(staffRes.items);
      setSettings(settingsRes.settings);
    } catch {
      // biarkan state default
    }
  }, []);

  const loadMapVisits = useCallback(async () => {
    setLoadingMapVisits(true);
    try {
      const data = await api.getVisits({ month: yearMonth, limit: 1000 });
      setMapVisits(data.items);
    } catch {
      // tetap gunakan data sebelumnya jika gagal
    } finally {
      setLoadingMapVisits(false);
    }
  }, [yearMonth]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadSummary(), loadVisits(), loadMapVisits(), loadReferenceData(), loadDynamicConfig()]);
  }, [loadSummary, loadVisits, loadMapVisits, loadReferenceData, loadDynamicConfig]);

  useEffect(() => {
    loadAuthStatus();
    loadPublicSettings();
  }, [loadAuthStatus, loadPublicSettings]);

  useEffect(() => {
    if (!currentUser) return;
    loadDynamicConfig();
  }, [currentUser, loadDynamicConfig]);

  useEffect(() => {
    if (!currentUser || currentUser.role === 'kader') return;
    loadReferenceData();
  }, [currentUser, loadReferenceData]);

  useEffect(() => {
    if (!currentUser || currentUser.role === 'kader') return;
    loadSummary();
  }, [currentUser, loadSummary]);

  useEffect(() => {
    if (!currentUser || currentUser.role === 'kader') return;
    loadVisits();
  }, [currentUser, loadVisits]);

  useEffect(() => {
    if (!currentUser || currentUser.role === 'kader') return;
    loadMapVisits();
  }, [currentUser, loadMapVisits]);

  const handleExportExcel = async () => {
    try {
      const activeProg =
        activeTab === 'data' ? tableFilters.program : overviewProgram;
      const programMap = buildProgramMap(programs);
      const programLabel =
        activeProg !== 'semua'
          ? programMap[activeProg]?.name ?? activeProg
          : 'Semua Program';

      const [sumData, visitData] = await Promise.all([
        api.getSummary(yearMonth, activeProg),
        api.getVisits({
          month: yearMonth,
          program: activeTab === 'data' ? tableFilters.program : overviewProgram,
          village: activeTab === 'data' ? tableFilters.village : 'semua',
          status: activeTab === 'data' ? tableFilters.status : 'semua',
          search: activeTab === 'data' ? tableFilters.search : '',
          limit: 1000,
        }),
      ]);

      exportMonthlyWorkbook({
        yearMonth,
        summary: sumData,
        visits: visitData.items,
        puskesmasName: settings.puskesmas_name || 'UPT Puskesmas Kebonagung',
        programLabel,
        programs,
        customCriteria,
      });
      showToast('File Excel (.xlsx) berhasil diunduh.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengekspor Excel.', 'err');
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setCurrentUser(null);
    setSummary(null);
    setVisits([]);
    setVisitsTotal(0);
    setVisitsRedacted(true);
    setMapVisits([]);
    setStaff([]);
    setPrograms(PROGRAMS);
    setCustomMenus([]);
    setCustomCriteria([]);
    setActiveCustomMenuId(null);
    setEditingVisit(null);
    setSelectedVisit(null);
    setActiveTab('overview');
    loadPublicSettings();
    showToast('Anda telah keluar dari sesi.');
  };

  const handleAuthSuccess = async (user: AuthUser) => {
    setCurrentUser(user);
    setNeedsSetup(false);
    setActiveTab('overview');
    setActiveCustomMenuId(null);
    await loadDynamicConfig();
    if (user.role !== 'kader') {
      await refreshAll();
    }
    showToast(`Selamat datang, ${user.name}.`);
  };

  const handleVerifyToggle = async (visit: VisitRecord) => {
    try {
      const nextVerified = !visit.verified;
      await api.verifyVisit(visit.id, nextVerified);
      setSelectedVisit((prev) =>
        prev && prev.id === visit.id
          ? {
              ...prev,
              verified: nextVerified ? 1 : 0,
              verified_by: nextVerified ? currentUser?.name || 'Admin' : '',
            }
          : prev
      );
      await refreshAll();
      showToast(nextVerified ? 'Laporan berhasil diverifikasi.' : 'Verifikasi dibatalkan.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status verifikasi.', 'err');
    }
  };

  const handleDeleteVisit = async (visit: VisitRecord) => {
    try {
      await api.deleteVisit(visit.id);
      setSelectedVisit(null);
      await refreshAll();
      showToast('Laporan kunjungan berhasil dihapus.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus laporan.', 'err');
    }
  };

  const handleEditVisit = (visit: VisitRecord) => {
    setSelectedVisit(null);
    setEditingVisit(visit);
    setInputProgram(visit.program_code);
    setActiveTab('input');
  };

  const handleTabSelect = (tab: TabId) => {
    if (tab === 'input' && !currentUser) {
      openLogin('karyawan');
      showToast('Silakan login terlebih dahulu untuk melakukan entri kunjungan.', 'err');
      return;
    }
    if (tab !== 'input') setEditingVisit(null);
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const activeCustomMenu = activeCustomMenuId
    ? customMenus.find((m) => m.id === activeCustomMenuId) ?? null
    : null;
  const visibleCustomMenus = currentUser
    ? customMenus.filter((m) => menuAllowedForRole(m, currentUser.role))
    : [];

  const pageTitleMap: Record<TabId, string> = {
    overview: 'Ringkasan Kunjungan',
    input: editingVisit ? `Edit Kunjungan #${editingVisit.id}` : 'Input Kunjungan Rumah',
    data: 'Data Kunjungan',
    mapping: 'Pemetaan Wilayah & Penyakit',
    stbm: '5 Pilar STBM',
    recap: 'Rekap Bulanan',
    programs: `${programs.filter((p) => p.active !== false).length} Program Layanan`,
    admin: 'Panel Admin',
    custom_menu: activeCustomMenu?.label || 'Menu Tambahan',
  };

  if (!currentUser) {
    return (
      <>
        <LandingView
          needsSetup={needsSetup}
          puskesmasName={settings.puskesmas_name || 'UPT Puskesmas Kebonagung'}
          alamat={
            settings.alamat ||
            'Jl. Raya Pacitan–Lorok Km. 12, Kebonagung, Pacitan, Jawa Timur 63561'
          }
          onOpenLogin={openLogin}
        />

        <AuthModal
          open={authModalOpen}
          needsSetup={needsSetup}
          initialMode={authModalMode}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={handleAuthSuccess}
        />

        {toast && (
          <div
            className={`no-print fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-lg border text-xs font-medium ${
              toast.type === 'ok'
                ? 'bg-[#13201E] text-white border-[#13201E]'
                : 'bg-[#FDEEEF] text-[#BE123C] border-[#F5C2C7]'
            }`}
            role="status"
          >
            {toast.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#5EEAD4] shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        )}
      </>
    );
  }

  if (currentUser.role === 'kader') {
    return (
      <>
        <KaderVisitView
          currentUser={currentUser}
          puskesmasName={settings.puskesmas_name || 'UPT Puskesmas Kebonagung'}
          programs={programs}
          customCriteria={customCriteria}
          onLogout={handleLogout}
          onNotify={showToast}
        />

        {toast && (
          <div
            className={`no-print fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-lg border text-xs font-medium ${
              toast.type === 'ok'
                ? 'bg-[#13201E] text-white border-[#13201E]'
                : 'bg-[#FDEEEF] text-[#BE123C] border-[#F5C2C7]'
            }`}
            role="status"
          >
            {toast.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#5EEAD4] shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F3F6F5] text-[#13201E]">
      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#071A18]/50 backdrop-blur-[1px] lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar: Deep Botanical Pine-Teal */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-[260px] bg-[#0D2926] text-white flex flex-col transition-transform duration-200 lg:translate-x-0 lg:static lg:shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-[72px] px-5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <PuskesmasMark className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <p className="font-display text-[15px] font-semibold text-white leading-tight truncate">
                PKM Kebonagung
              </p>
              <p className="text-[11px] text-[#9BC4BC] leading-tight truncate mt-0.5">
                Kunjungan Rumah · Pacitan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-[#9BC4BC] hover:text-white hover:bg-white/10 rounded-md cursor-pointer"
            aria-label="Tutup menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Menu utama">
          <p className="px-3 pb-2 text-[11px] font-medium text-[#7AA89F]">
            Menu Layanan
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabSelect(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#17443F] text-white'
                    : 'text-[#B4D0CA] hover:bg-white/7 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#5EEAD4]' : 'text-[#84AEA6]'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}

          {visibleCustomMenus.length > 0 && (
            <div className="pt-4 mt-4 border-t border-white/10 space-y-1">
              <p className="px-3 pb-1.5 text-[11px] font-medium text-[#7AA89F]">
                Menu Tambahan
              </p>
              {visibleCustomMenus.map((cm) => {
                if (cm.menu_type === 'tautan' && isSafeExternalUrl(cm.target)) {
                  return (
                    <a
                      key={cm.id}
                      href={cm.target}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium text-[#B4D0CA] hover:bg-white/7 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      {renderCustomMenuIcon(cm.icon, 'w-4 h-4 shrink-0 text-[#84AEA6]')}
                      <span className="truncate">{cm.label}</span>
                    </a>
                  );
                }
                const active = activeTab === 'custom_menu' && activeCustomMenuId === cm.id;
                return (
                  <button
                    key={cm.id}
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (cm.menu_type === 'program_filter' && cm.target) {
                        setTableFilters((f) => ({ ...f, program: cm.target }));
                        setActiveTab('data');
                        return;
                      }
                      setActiveCustomMenuId(cm.id);
                      setActiveTab('custom_menu');
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#17443F] text-white'
                        : 'text-[#B4D0CA] hover:bg-white/7 hover:text-white'
                    }`}
                  >
                    {renderCustomMenuIcon(
                      cm.icon,
                      `w-4 h-4 shrink-0 ${active ? 'text-[#5EEAD4]' : 'text-[#84AEA6]'}`
                    )}
                    <span className="truncate">{cm.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          {currentUser ? (
            <div className="flex items-center justify-between gap-2.5 bg-white/5 rounded-xl p-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/src/assets/images/avatar_admin_puskesmas_1798466516538.jpg"
                  alt={currentUser.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-white/20 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">{currentUser.name}</p>
                  <p className="text-[11px] text-[#9BC4BC] truncate">
                    {currentUser.role === 'admin' ? 'Admin' : 'Pemegang Program'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                className="p-1.5 text-[#9BC4BC] hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                aria-label="Keluar"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : needsSetup ? (
            <button
              type="button"
              onClick={() => openLogin('admin')}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-[#0D2926] bg-[#99F6E4] hover:bg-[#5EEAD4] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Aktifkan Admin
            </button>
          ) : (
            <div className="space-y-2">
              <p className="px-1 text-[11px] font-medium text-[#7AA89F]">
                Akses Akun
              </p>
              <button
                type="button"
                onClick={() => openLogin('karyawan')}
                className="w-full inline-flex items-center justify-start gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-[#0D2926] bg-[#99F6E4] hover:bg-[#5EEAD4] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserRound className="w-3.5 h-3.5 shrink-0" />
                Login Karyawan
              </button>
              <button
                type="button"
                onClick={() => openLogin('admin')}
                className="w-full inline-flex items-center justify-start gap-2.5 px-3.5 py-2.5 text-xs font-medium text-white bg-white/10 hover:bg-white/15 border border-white/15 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#5EEAD4]" />
                Login Admin
              </button>
            </div>
          )}
          <p className="text-[11px] text-[#7AA89F] text-center">
            {storageMode === 'cloudflare-d1' ? 'Terhubung Cloudflare D1' : 'SQLite Lokal · Siap Cloudflare D1'}
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 h-[72px] bg-white/95 backdrop-blur-sm border-b border-[#DDE4E0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#43534F] hover:bg-[#EFF3F1] rounded-lg cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-[#657570]">
                <span className="hidden sm:inline">UPT Puskesmas Kebonagung</span>
                <span className="hidden sm:inline" aria-hidden="true">/</span>
                <span className="font-medium text-[#0F766E] truncate">
                  {formatYearMonthLabel(yearMonth)}
                </span>
              </div>
              <h1 className="font-display text-lg font-semibold text-[#13201E] leading-tight truncate">
                {pageTitleMap[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <input
              type="month"
              value={yearMonth}
              onChange={(e) => {
                if (e.target.value) setYearMonth(e.target.value);
              }}
              aria-label="Pilih bulan laporan"
              className="hidden sm:block px-3 py-2 text-xs font-mono bg-[#F3F6F5] border border-[#DDE4E0] rounded-lg text-[#13201E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 cursor-pointer"
            />
            <button
              type="button"
              onClick={handleExportExcel}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#43534F] bg-white border border-[#DDE4E0] hover:bg-[#F3F6F5] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor Excel
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingVisit(null);
                setActiveTab('input');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0B5D57] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Catat Kunjungan</span>
            </button>
          </div>
        </header>

        {/* Mobile month picker strip */}
        <div className="no-print sm:hidden px-4 py-2 bg-white border-b border-[#DDE4E0] flex items-center justify-between gap-2">
          <span className="text-xs text-[#657570]">Periode Bulan</span>
          <input
            type="month"
            value={yearMonth}
            onChange={(e) => {
              if (e.target.value) setYearMonth(e.target.value);
            }}
            aria-label="Pilih bulan laporan"
            className="px-2.5 py-1 text-xs font-mono bg-[#F6F8F7] border border-[#DDE4E0] rounded-md text-[#13201E]"
          />
        </div>

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              summary={summary}
              recentVisits={visits}
              loading={loadingSummary}
              programs={programs}
              selectedProgram={overviewProgram}
              onSelectProgram={setOverviewProgram}
              onOpenVisitDetail={setSelectedVisit}
              onNavigateTab={(tab) => handleTabSelect(tab)}
            />
          )}

          {activeTab === 'input' && (
            <VisitFormView
              initialProgram={inputProgram}
              editingVisit={editingVisit}
              staff={staff}
              currentUser={currentUser}
              programs={programs}
              customCriteria={customCriteria}
              onRequestAuth={(mode = 'karyawan') => openLogin(mode)}
              onCancelEdit={() => {
                setEditingVisit(null);
                setActiveTab('data');
              }}
              onSaved={async (msg) => {
                await refreshAll();
                showToast(msg);
                if (editingVisit) {
                  setEditingVisit(null);
                  setActiveTab('data');
                }
              }}
            />
          )}

          {activeTab === 'data' && (
            <VisitTableView
              visits={visits}
              total={visitsTotal}
              loading={loadingVisits}
              redacted={visitsRedacted}
              programs={programs}
              filters={tableFilters}
              onFiltersChange={setTableFilters}
              onOpenDetail={setSelectedVisit}
              onExportExcel={handleExportExcel}
              onRequestAuth={() => openLogin('karyawan')}
            />
          )}

          {activeTab === 'mapping' && (
            <MappingView
              yearMonth={yearMonth}
              visits={mapVisits}
              loading={loadingMapVisits}
              programs={programs}
              onOpenVisitDetail={setSelectedVisit}
              onFilterTableByVillage={(villageName) => {
                setTableFilters((f) => ({ ...f, village: villageName }));
                setActiveTab('data');
              }}
            />
          )}

          {activeTab === 'stbm' && (
            <StbmView
              yearMonth={yearMonth}
              visits={mapVisits}
              loading={loadingMapVisits}
              staff={staff}
              currentUser={currentUser}
              customCriteria={customCriteria}
              onOpenVisitDetail={setSelectedVisit}
              onSaved={async (msg) => {
                await refreshAll();
                showToast(msg);
              }}
            />
          )}

          {activeTab === 'recap' && (
            <MonthlyRecapView
              summary={summary}
              settings={settings}
              loading={loadingSummary}
              programs={programs}
              onExportExcel={handleExportExcel}
            />
          )}

          {activeTab === 'programs' && (
            <ProgramsView
              summary={summary}
              programs={programs}
              onStartInput={(code) => {
                setEditingVisit(null);
                setInputProgram(code);
                setActiveTab('input');
              }}
              onViewData={(code) => {
                setTableFilters((f) => ({ ...f, program: code }));
                setActiveTab('data');
              }}
            />
          )}

          {activeTab === 'admin' && (
            <AdminPanelView
              yearMonth={yearMonth}
              currentUser={currentUser}
              storageMode={storageMode}
              staff={staff}
              settings={settings}
              programs={programs}
              customMenus={customMenus}
              customCriteria={customCriteria}
              onProgramsChanged={setPrograms}
              onMenusChanged={setCustomMenus}
              onCriteriaChanged={setCustomCriteria}
              onRequestAuth={() => openLogin('admin')}
              onLogout={handleLogout}
              onRefreshAll={refreshAll}
              onNotify={(msg) => showToast(msg)}
            />
          )}

          {activeTab === 'custom_menu' && activeCustomMenu && (
            <CustomMenuPageView menu={activeCustomMenu} />
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      <AuthModal
        open={authModalOpen}
        needsSetup={needsSetup}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />

      <VisitDetailDrawer
        visit={selectedVisit}
        currentUser={currentUser}
        programs={programs}
        customCriteria={customCriteria}
        onClose={() => setSelectedVisit(null)}
        onVerifyToggle={handleVerifyToggle}
        onEdit={handleEditVisit}
        onDelete={handleDeleteVisit}
        onRequestAuth={() => openLogin('admin')}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`no-print fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-lg border text-xs font-medium ${
            toast.type === 'ok'
              ? 'bg-[#13201E] text-white border-[#13201E]'
              : 'bg-[#FDEEEF] text-[#BE123C] border-[#F5C2C7]'
          }`}
          role="status"
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-[#5EEAD4] shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
