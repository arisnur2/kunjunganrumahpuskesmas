import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  RotateCcw,
  ShieldAlert,
  Building2,
} from 'lucide-react';
import {
  PROGRAMS,
  PUSKESMAS_CENTER,
  STATUS_META,
  VILLAGES,
  VILLAGE_COORDS,
  buildProgramMap,
  formatDateId,
  formatYearMonthLabel,
  safeParseExtra,
  splitLegacyDusunRtRw,
  type ProgramDef,
  type VisitRecord,
} from '../shared/constants';

interface MappingViewProps {
  yearMonth: string;
  visits: VisitRecord[];
  loading: boolean;
  programs?: ProgramDef[];
  onOpenVisitDetail: (visit: VisitRecord) => void;
  onFilterTableByVillage: (village: string) => void;
}

type BaseMapMode = 'light' | 'osm' | 'topo' | 'satelit';
type ColorByMode = 'penyakit' | 'program' | 'jentik' | 'status';

type JentikKey = 'bebas_jentik' | 'ada_jentik' | 'tidak_diperiksa' | 'belum_tercatat';

interface JentikGroup {
  key: JentikKey;
  label: string;
  color: string;
}

const JENTIK_GROUPS: JentikGroup[] = [
  { key: 'bebas_jentik', label: 'Bebas Jentik', color: '#059669' },
  { key: 'ada_jentik', label: 'Ada Jentik (ABJ <95%)', color: '#DC2626' },
  { key: 'tidak_diperiksa', label: 'Tidak Diperiksa', color: '#64748B' },
  { key: 'belum_tercatat', label: 'Belum Tercatat', color: '#94A3B8' },
];

const JENTIK_MAP: Record<JentikKey, JentikGroup> = JENTIK_GROUPS.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<JentikKey, JentikGroup>
);

function classifyJentik(v: VisitRecord): { key: JentikKey; raw: string } {
  const extra = safeParseExtra(v.extra_json);
  const raw = String(extra.status_jentik ?? '').trim();
  const rawLower = raw.toLowerCase();

  if (rawLower) {
    if (rawLower.includes('bebas') || rawLower.includes('negatif') || rawLower === 'tidak ada') {
      return { key: 'bebas_jentik', raw };
    }
    if (rawLower.includes('ada') || rawLower.includes('positif') || rawLower.includes('ditemukan')) {
      return { key: 'ada_jentik', raw };
    }
    if (rawLower.includes('tidak diperiksa') || rawLower.includes('belum diperiksa')) {
      return { key: 'tidak_diperiksa', raw };
    }
  }

  // Fallback untuk catatan temuan pada data lama / ringkasan teks
  const hay = `${v.findings} ${v.action_taken}`.toLowerCase();
  if (/bebas\s+jentik|tidak\s+ditemukan\s+jentik|tidak\s+ada\s+jentik|jentik\s+negatif/.test(hay)) {
    return { key: 'bebas_jentik', raw: raw || 'Bebas Jentik' };
  }
  if (/ditemukan\s+jentik|ada\s+jentik|jentik\s+positif|terdapat\s+jentik/.test(hay)) {
    return { key: 'ada_jentik', raw: raw || 'Ada Jentik (ABJ <95%)' };
  }
  if (/jentik\s+tidak\s+diperiksa/.test(hay)) {
    return { key: 'tidak_diperiksa', raw: raw || 'Tidak Diperiksa' };
  }

  return { key: 'belum_tercatat', raw };
}

interface DiseaseGroup {
  key: string;
  label: string;
  color: string;
}

const DISEASE_GROUPS: DiseaseGroup[] = [
  { key: 'tb', label: 'TB / Gangguan Paru', color: '#DC2626' },
  { key: 'dbd_p2', label: 'DBD / Penyakit Menular', color: '#EA580C' },
  { key: 'leptospirosis', label: 'Leptospirosis', color: '#B45309' },
  { key: 'pneumonia', label: 'Pneumonia / Pneumonia Balita', color: '#0369A1' },
  { key: 'campak', label: 'Campak', color: '#BE185D' },
  { key: 'diare', label: 'Diare / Saluran Cerna', color: '#D97706' },
  { key: 'hipertensi', label: 'Hipertensi / Jantung', color: '#E11D48' },
  { key: 'diabetes', label: 'Diabetes / Gula Darah', color: '#9333EA' },
  { key: 'jiwa', label: 'Kesehatan Jiwa / ODGJ', color: '#7C3AED' },
  { key: 'kia', label: 'KIA / Ibu & Anak', color: '#0F766E' },
  { key: 'imunisasi', label: 'Imunisasi / KIPI', color: '#0284C7' },
  { key: 'lansia', label: 'Lansia / Kronis', color: '#4F46E5' },
  { key: 'kesling', label: 'Sanitasi / Lingkungan', color: '#059669' },
  { key: 'lainnya', label: 'ILP / Skrining Umum', color: '#0D9488' },
];

const DISEASE_MAP: Record<string, DiseaseGroup> = DISEASE_GROUPS.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<string, DiseaseGroup>
);

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOsmPlaceUrl(lat: number, lng: number): string {
  const safeLat = Number(lat).toFixed(6);
  const safeLng = Number(lng).toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${safeLat}&mlon=${safeLng}#map=16/${safeLat}/${safeLng}`;
}

function buildOsmRouteUrl(destLat: number, destLng: number): string {
  const oLat = PUSKESMAS_CENTER.lat.toFixed(6);
  const oLng = PUSKESMAS_CENTER.lng.toFixed(6);
  const dLat = Number(destLat).toFixed(6);
  const dLng = Number(destLng).toFixed(6);
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${oLat}%2C${oLng}%3B${dLat}%2C${dLng}`;
}

function classifyDisease(v: VisitRecord): string {
  const hay = `${v.category} ${v.findings} ${v.action_taken}`.toLowerCase();
  if (v.program_code === 'tb' || /\b(tb|tbc|sputum|dahak|batuk|oat|pmo)\b/.test(hay)) return 'tb';
  if (/\b(leptospirosis|lepto)\b/.test(hay)) return 'leptospirosis';
  if (/\b(pneumonia)\b/.test(hay)) return 'pneumonia';
  if (/\b(campak|measles|rubella)\b/.test(hay)) return 'campak';
  if (/\b(dbd|chikungunya|malaria|jentik|kusta|rabies|ghpr|psn)\b/.test(hay)) return 'dbd_p2';
  if (/\b(diare|tifoid|oralit|muntaber|disentri)\b/.test(hay)) return 'diare';
  if (/\b(hipertensi|tensi|stroke|jantung|amlodipine|150\/|160\/|140\/)\b/.test(hay)) return 'hipertensi';
  if (/\b(diabetes|gula darah|dm|kencing manis|gds|insulin)\b/.test(hay)) return 'diabetes';
  if (v.program_code === 'jiwa' || /\b(odgj|jiwa|depresi|halusinasi|pasung|psikotropika)\b/.test(hay)) return 'jiwa';
  if (v.program_code === 'p2') return 'dbd_p2';
  if (v.program_code === 'kia') return 'kia';
  if (v.program_code === 'imunisasi') return 'imunisasi';
  if (v.program_code === 'lansia') return 'lansia';
  if (v.program_code === 'kesling') return 'kesling';
  if (v.program_code === 'ptm') return 'hipertensi';
  return 'lainnya';
}

function getNormalizedParts(v: VisitRecord): { dusun: string; rt_rw: string } {
  if (v.dusun || v.rt_rw) {
    return {
      dusun: (v.dusun || '').trim(),
      rt_rw: (v.rt_rw || '').trim(),
    };
  }
  return splitLegacyDusunRtRw(v.dusun_rt_rw);
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getVisitCoord(v: VisitRecord, dusun: string, rtRw: string): [number, number] | null {
  const base = VILLAGE_COORDS[v.village];
  if (!base) return null;

  // Klasterkan halus berdasarkan dusun terlebih dahulu, lalu sebar per ID kunjungan
  const dHash = hashString(`${v.village}|${dusun || 'umum'}`);
  const dAngle = ((dHash % 360) * Math.PI) / 180;
  const dDist = dusun ? 0.0018 + ((dHash % 100) / 100) * 0.0022 : 0;

  const pHash = hashString(`${v.id}|${rtRw}|${v.visit_date}`);
  const pAngle = ((pHash % 360) * Math.PI) / 180;
  const pDist = 0.0005 + (((pHash >> 8) % 100) / 100) * 0.0024;

  const lat = base.lat + Math.sin(dAngle) * dDist + Math.sin(pAngle) * pDist;
  const lng = base.lng + Math.cos(dAngle) * dDist + Math.cos(pAngle) * pDist;
  return [lat, lng];
}

const TILE_LAYERS: Record<
  BaseMapMode,
  { url: string; attribution: string; label: string; maxNativeZoom?: number }
> = {
  light: {
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    label: 'GIS Terang',
  },
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    label: 'Peta Jalan',
  },
  topo: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap &copy; OpenTopoMap',
    label: 'Topografi',
    maxNativeZoom: 17,
  },
  satelit: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    label: 'Satelit',
  },
};

export function MappingView({
  yearMonth,
  visits,
  loading,
  programs = PROGRAMS,
  onOpenVisitDetail,
  onFilterTableByVillage,
}: MappingViewProps) {
  const programMap = useMemo(() => buildProgramMap(programs), [programs]);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);

  const [baseMap, setBaseMap] = useState<BaseMapMode>('light');
  const [colorBy, setColorBy] = useState<ColorByMode>('penyakit');
  const [showPuskesmas, setShowPuskesmas] = useState(true);
  const [showVillages, setShowVillages] = useState(true);
  const [showPoints, setShowPoints] = useState(true);

  const [filterProgram, setFilterProgram] = useState('semua');
  const [filterCategory, setFilterCategory] = useState('semua');
  const [filterDisease, setFilterDisease] = useState('semua');
  const [filterVillage, setFilterVillage] = useState('semua');
  const [filterDusun, setFilterDusun] = useState('semua');
  const [filterRtRw, setFilterRtRw] = useState('semua');
  const [filterStatus, setFilterStatus] = useState('semua');
  const [filterJentik, setFilterJentik] = useState('semua');

  // Perkaya kunjungan hanya untuk 12 desa wilayah kerja (tetap tampilkan jika cocok)
  const enrichedVisits = useMemo(() => {
    return visits.map((v) => {
      const parts = getNormalizedParts(v);
      const diseaseKey = classifyDisease(v);
      const jentikInfo = classifyJentik(v);
      return {
        visit: v,
        dusun: parts.dusun,
        rt_rw: parts.rt_rw,
        diseaseKey,
        disease: DISEASE_MAP[diseaseKey] ?? DISEASE_MAP.lainnya,
        jentikKey: jentikInfo.key,
        jentik: JENTIK_MAP[jentikInfo.key],
        jentikRaw: jentikInfo.raw,
        inArea: Boolean(VILLAGE_COORDS[v.village]),
      };
    });
  }, [visits]);

  // Opsi dropdown dinamis
  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    enrichedVisits.forEach((e) => {
      if (filterProgram === 'semua' || e.visit.program_code === filterProgram) {
        if (e.visit.category) set.add(e.visit.category);
      }
    });
    if (filterProgram !== 'semua') {
      programMap[filterProgram]?.categories.forEach((c) => set.add(c));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [enrichedVisits, filterProgram, programMap]);

  const villageOptionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    VILLAGES.forEach((v) => { counts[v] = 0; });
    enrichedVisits.forEach((e) => {
      if (!e.inArea) return;
      if (filterProgram !== 'semua' && e.visit.program_code !== filterProgram) return;
      if (filterCategory !== 'semua' && e.visit.category !== filterCategory) return;
      if (filterDisease !== 'semua' && e.diseaseKey !== filterDisease) return;
      if (filterJentik !== 'semua' && e.jentikKey !== filterJentik) return;
      if (filterStatus !== 'semua' && e.visit.status !== filterStatus) return;
      counts[e.visit.village] = (counts[e.visit.village] || 0) + 1;
    });
    return counts;
  }, [enrichedVisits, filterProgram, filterCategory, filterDisease, filterJentik, filterStatus]);

  const dusunOptions = useMemo(() => {
    const set = new Set<string>();
    enrichedVisits.forEach((e) => {
      if ((filterVillage === 'semua' || e.visit.village === filterVillage) && e.dusun) {
        set.add(e.dusun);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [enrichedVisits, filterVillage]);

  const rtRwOptions = useMemo(() => {
    const set = new Set<string>();
    enrichedVisits.forEach((e) => {
      const matchVillage = filterVillage === 'semua' || e.visit.village === filterVillage;
      const matchDusun = filterDusun === 'semua' || e.dusun === filterDusun;
      if (matchVillage && matchDusun && e.rt_rw) {
        set.add(e.rt_rw);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [enrichedVisits, filterVillage, filterDusun]);

  // Data hasil filter
  const filtered = useMemo(() => {
    return enrichedVisits.filter((e) => {
      if (!e.inArea) return false;
      if (filterProgram !== 'semua' && e.visit.program_code !== filterProgram) return false;
      if (filterCategory !== 'semua' && e.visit.category !== filterCategory) return false;
      if (filterDisease !== 'semua' && e.diseaseKey !== filterDisease) return false;
      if (filterVillage !== 'semua' && e.visit.village !== filterVillage) return false;
      if (filterDusun !== 'semua' && e.dusun !== filterDusun) return false;
      if (filterRtRw !== 'semua' && e.rt_rw !== filterRtRw) return false;
      if (filterJentik !== 'semua' && e.jentikKey !== filterJentik) return false;
      if (filterStatus !== 'semua' && e.visit.status !== filterStatus) return false;
      return true;
    });
  }, [
    enrichedVisits,
    filterProgram,
    filterCategory,
    filterDisease,
    filterVillage,
    filterDusun,
    filterRtRw,
    filterJentik,
    filterStatus,
  ]);

  // Agregasi per desa (selalu tampilkan 12 desa)
  const villageStats = useMemo(() => {
    const map: Record<
      string,
      {
        village: string;
        total: number;
        selesai: number;
        tindak_lanjut: number;
        rujukan: number;
        bebasJentik: number;
        adaJentik: number;
        tidakDiperiksaJentik: number;
        dusunSet: Set<string>;
        rtRwSet: Set<string>;
        diseases: Record<string, number>;
        programs: Record<string, number>;
      }
    > = {};

    VILLAGES.forEach((v) => {
      map[v] = {
        village: v,
        total: 0,
        selesai: 0,
        tindak_lanjut: 0,
        rujukan: 0,
        bebasJentik: 0,
        adaJentik: 0,
        tidakDiperiksaJentik: 0,
        dusunSet: new Set(),
        rtRwSet: new Set(),
        diseases: {},
        programs: {},
      };
    });

    filtered.forEach((e) => {
      const slot = map[e.visit.village];
      if (!slot) return;
      slot.total += 1;
      slot[e.visit.status] += 1;
      if (e.jentikKey === 'bebas_jentik') slot.bebasJentik += 1;
      else if (e.jentikKey === 'ada_jentik') slot.adaJentik += 1;
      else if (e.jentikKey === 'tidak_diperiksa') slot.tidakDiperiksaJentik += 1;
      if (e.dusun) slot.dusunSet.add(e.dusun);
      if (e.rt_rw) slot.rtRwSet.add(e.rt_rw);
      slot.diseases[e.diseaseKey] = (slot.diseases[e.diseaseKey] ?? 0) + 1;
      slot.programs[e.visit.program_code] = (slot.programs[e.visit.program_code] ?? 0) + 1;
    });

    return VILLAGES.map((v) => map[v]);
  }, [filtered]);

  // Agregasi hasil pemeriksaan jentik
  const jentikStats = useMemo(() => {
    const counts: Record<JentikKey, number> = {
      bebas_jentik: 0,
      ada_jentik: 0,
      tidak_diperiksa: 0,
      belum_tercatat: 0,
    };
    filtered.forEach((e) => {
      counts[e.jentikKey] += 1;
    });
    const examined = counts.bebas_jentik + counts.ada_jentik;
    const abjPercent = examined > 0 ? Math.round((counts.bebas_jentik / examined) * 100) : null;
    return {
      groups: JENTIK_GROUPS.map((g) => ({ ...g, count: counts[g.key] })),
      examined,
      abjPercent,
      counts,
    };
  }, [filtered]);

  // Agregasi penyakit / temuan
  const diseaseStats = useMemo(() => {
    const counts: Record<string, number> = {};
    filtered.forEach((e) => {
      counts[e.diseaseKey] = (counts[e.diseaseKey] ?? 0) + 1;
    });
    return DISEASE_GROUPS.map((g) => ({
      ...g,
      count: counts[g.key] ?? 0,
    }))
      .filter((g) => g.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [filtered]);

  // Agregasi Dusun & RT/RW terpisah
  const areaBreakdown = useMemo(() => {
    const buckets: Record<
      string,
      { village: string; dusun: string; rt_rw: string; total: number; urgent: number; adaJentik: number }
    > = {};
    filtered.forEach((e) => {
      const d = e.dusun || 'Belum diisi';
      const r = e.rt_rw || 'Belum diisi';
      const key = `${e.visit.village}|${d}|${r}`;
      if (!buckets[key]) {
        buckets[key] = { village: e.visit.village, dusun: d, rt_rw: r, total: 0, urgent: 0, adaJentik: 0 };
      }
      buckets[key].total += 1;
      if (e.visit.status !== 'selesai') buckets[key].urgent += 1;
      if (e.jentikKey === 'ada_jentik') buckets[key].adaJentik += 1;
    });
    return Object.values(buckets).sort((a, b) => b.total - a.total || a.village.localeCompare(b.village));
  }, [filtered]);

  // Inisialisasi Leaflet map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [PUSKESMAS_CENTER.lat, PUSKESMAS_CENTER.lng],
      zoom: 13,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    const tile = L.tileLayer(TILE_LAYERS.light.url, {
      attribution: TILE_LAYERS.light.attribution,
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    tileLayerRef.current = tile;
    overlayGroupRef.current = group;

    const t = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
    };
  }, []);

  // Ganti base map layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_LAYERS[baseMap];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
      maxNativeZoom: cfg.maxNativeZoom ?? 19,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [baseMap]);

  // Gambar ulang overlay (Puskesmas + 12 Desa + Titik Penyakit/Kunjungan)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 1. Area / Ring 12 Desa
    if (showVillages) {
      const maxVillageTotal = Math.max(1, ...villageStats.map((s) => s.total));
      villageStats.forEach((vs) => {
        const coord = VILLAGE_COORDS[vs.village];
        if (!coord) return;

        const isSelected = filterVillage === vs.village;
        const radius = vs.total === 0 ? 10 : 12 + Math.round((vs.total / maxVillageTotal) * 20);
        const hasUrgent = colorBy === 'jentik' ? vs.adaJentik > 0 : vs.rujukan > 0;
        const ringColor = isSelected ? '#0D2926' : hasUrgent ? '#BE123C' : '#0F766E';
        const examinedJentik = vs.bebasJentik + vs.adaJentik;
        const abjVillage = examinedJentik > 0 ? Math.round((vs.bebasJentik / examinedJentik) * 100) : null;

        const circle = L.circleMarker([coord.lat, coord.lng], {
          radius,
          color: ringColor,
          weight: isSelected ? 3 : 2,
          fillColor: hasUrgent ? '#FDA4AF' : '#5EEAD4',
          fillOpacity: vs.total === 0 ? 0.14 : isSelected ? 0.34 : 0.22,
        });

        const topDiseaseEntry = Object.entries(vs.diseases).sort((a, b) => b[1] - a[1])[0];
        const topDiseaseLabel = topDiseaseEntry
          ? `${DISEASE_MAP[topDiseaseEntry[0]]?.label ?? topDiseaseEntry[0]} (${topDiseaseEntry[1]})`
          : 'Belum ada';

        const topProgEntry = Object.entries(vs.programs).sort((a, b) => b[1] - a[1])[0];
        const topProgLabel = topProgEntry
          ? `${programMap[topProgEntry[0]]?.shortName ?? topProgEntry[0]} (${topProgEntry[1]})`
          : '-';

        const dusunList = Array.from(vs.dusunSet).slice(0, 5).join(', ') || '-';
        const jentikSummaryHtml =
          examinedJentik > 0 || vs.tidakDiperiksaJentik > 0
            ? `<div style="margin-bottom:3px;"><strong>Jentik:</strong> <span style="color:#059669;font-weight:600;">${vs.bebasJentik} bebas</span> · <span style="color:#DC2626;font-weight:600;">${vs.adaJentik} ada</span>${abjVillage !== null ? ` (ABJ ${abjVillage}%)` : ''}</div>`
            : '';
        const popupHtml = `
          <div style="min-width:210px;font-family:Inter,system-ui,sans-serif;font-size:12px;color:#13201E;line-height:1.45;">
            <div style="font-weight:700;font-size:13px;color:#0D2926;">Desa ${escapeHtml(vs.village)}</div>
            <div style="font-size:11px;color:#657570;margin-bottom:8px;">Wilayah kerja Puskesmas Kebonagung</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:6px 8px;background:#F3F6F5;border-radius:8px;margin-bottom:8px;">
              <div><div style="font-size:10px;color:#657570;">Total Kunjungan</div><div style="font-weight:700;font-size:14px;">${vs.total}</div></div>
              <div><div style="font-size:10px;color:#657570;">Tindak Lanjut / Rujuk</div><div style="font-weight:700;font-size:14px;color:#BE123C;">${vs.tindak_lanjut + vs.rujukan}</div></div>
            </div>
            <div style="margin-bottom:3px;"><strong>Dominan:</strong> ${escapeHtml(topDiseaseLabel)}</div>
            <div style="margin-bottom:3px;"><strong>Program Utama:</strong> ${escapeHtml(topProgLabel)}</div>
            ${jentikSummaryHtml}
            <div style="margin-bottom:3px;"><strong>Dusun (${vs.dusunSet.size}):</strong> ${escapeHtml(dusunList)}</div>
            <div style="font-size:10px;color:#657570;margin-top:6px;">Koordinat: ${coord.lat.toFixed(5)}, ${coord.lng.toFixed(5)}</div>
            <div style="display:flex;gap:6px;margin-top:8px;">
              <a href="${escapeHtml(buildOsmPlaceUrl(coord.lat, coord.lng))}" target="_blank" rel="noopener noreferrer" style="flex:1;text-align:center;padding:5px 8px;border-radius:6px;background:#F3F6F5;border:1px solid #DDE4E0;color:#0D2926;font-size:11px;font-weight:600;text-decoration:none;">OpenStreetMap</a>
              <a href="${escapeHtml(buildOsmRouteUrl(coord.lat, coord.lng))}" target="_blank" rel="noopener noreferrer" style="flex:1;text-align:center;padding:5px 8px;border-radius:6px;background:#0F766E;color:#fff;font-size:11px;font-weight:600;text-decoration:none;">Rute PKM</a>
            </div>
          </div>
        `;
        circle.bindPopup(popupHtml);
        circle.bindTooltip(
          `<strong>${escapeHtml(vs.village)}</strong> (${vs.total})`,
          {
            permanent: true,
            direction: 'top',
            offset: [0, -Math.max(8, radius - 4)],
            className: 'pkm-village-label',
          }
        );
        circle.on('click', () => {
          setFilterVillage((prev) => (prev === vs.village ? 'semua' : vs.village));
          setFilterDusun('semua');
          setFilterRtRw('semua');
        });
        circle.addTo(group);
      });
    }

    // 2. Titik Penyakit / Kunjungan per pasien
    if (showPoints) {
      filtered.forEach((e) => {
        const coord = getVisitCoord(e.visit, e.dusun, e.rt_rw);
        if (!coord) return;

        const color =
          colorBy === 'penyakit'
            ? e.disease.color
            : colorBy === 'program'
              ? programMap[e.visit.program_code]?.chartColor ?? '#0F766E'
              : colorBy === 'jentik'
                ? e.jentik.color
                : STATUS_META[e.visit.status]?.color ?? '#0F766E';

        const dot = L.circleMarker(coord, {
          radius: e.visit.status === 'rujukan' || (colorBy === 'jentik' && e.jentikKey === 'ada_jentik') ? 6.5 : 5,
          color: '#FFFFFF',
          weight: 1.5,
          fillColor: color,
          fillOpacity: 0.92,
        });

        const prog = programMap[e.visit.program_code];
        const statusLabel = STATUS_META[e.visit.status]?.label ?? e.visit.status;
        const jentikLine =
          e.jentikKey !== 'belum_tercatat' || e.visit.program_code === 'p2'
            ? `<div><strong>Pemeriksaan Jentik:</strong> <span style="font-weight:600;color:${escapeHtml(e.jentik.color)};">${escapeHtml(e.jentikRaw || e.jentik.label)}</span></div>`
            : '';
        const popupEl = document.createElement('div');
        popupEl.style.cssText =
          'min-width:220px;font-family:Inter,system-ui,sans-serif;font-size:12px;color:#13201E;line-height:1.45;';
        popupEl.innerHTML = `
          <div style="font-size:11px;color:#657570;margin-bottom:2px;">${escapeHtml(formatDateId(e.visit.visit_date))} · ${escapeHtml(prog?.shortName ?? e.visit.program_code)}</div>
          <div style="font-weight:700;font-size:13px;color:#0D2926;">${escapeHtml(e.visit.patient_name)}</div>
          <div style="margin-top:4px;"><strong>Kelompok:</strong> ${escapeHtml(e.disease.label)}</div>
          <div><strong>Kategori:</strong> ${escapeHtml(e.visit.category)}</div>
          ${jentikLine}
          <div><strong>Desa:</strong> ${escapeHtml(e.visit.village)}</div>
          <div><strong>Dusun:</strong> ${escapeHtml(e.dusun || '-')}</div>
          <div><strong>RT/RW:</strong> ${escapeHtml(e.rt_rw || '-')}</div>
          <div><strong>Status:</strong> <span style="font-weight:600;color:${escapeHtml(STATUS_META[e.visit.status]?.color ?? '#13201E')};">${escapeHtml(statusLabel)}</span></div>
          ${e.visit.findings ? `<div style="margin-top:6px;padding:6px 8px;background:#F3F6F5;border-radius:6px;font-size:11px;color:#43534F;">${escapeHtml(e.visit.findings.slice(0, 120))}</div>` : ''}
          <button type="button" data-open-detail="1" style="margin-top:8px;width:100%;padding:6px 10px;border:none;border-radius:6px;background:#0F766E;color:#fff;font-size:11px;font-weight:600;cursor:pointer;">Buka Detail Kunjungan</button>
          <div style="display:flex;gap:6px;margin-top:6px;">
            <a href="${escapeHtml(buildOsmPlaceUrl(coord[0], coord[1]))}" target="_blank" rel="noopener noreferrer" style="flex:1;text-align:center;padding:5px 8px;border-radius:6px;background:#F3F6F5;border:1px solid #DDE4E0;color:#0D2926;font-size:11px;font-weight:600;text-decoration:none;">OpenStreetMap</a>
            <a href="${escapeHtml(buildOsmRouteUrl(coord[0], coord[1]))}" target="_blank" rel="noopener noreferrer" style="flex:1;text-align:center;padding:5px 8px;border-radius:6px;background:#E6F4F1;border:1px solid #99D5C9;color:#0F766E;font-size:11px;font-weight:600;text-decoration:none;">Rute PKM</a>
          </div>
        `;
        const btn = popupEl.querySelector('[data-open-detail="1"]');
        if (btn) {
          btn.addEventListener('click', () => {
            onOpenVisitDetail(e.visit);
          });
        }
        dot.bindPopup(popupEl);
        dot.addTo(group);
      });
    }

    // 3. Pin Puskesmas Kebonagung
    if (showPuskesmas) {
      const pkmIcon = L.divIcon({
        className: 'pkm-center-icon',
        html: `<div style="width:32px;height:32px;border-radius:10px;background:#0D2926;border:2.5px solid #5EEAD4;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(13,41,38,0.35);">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5EEAD4" stroke-width="3" stroke-linecap="round">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = L.marker([PUSKESMAS_CENTER.lat, PUSKESMAS_CENTER.lng], {
        icon: pkmIcon,
        zIndexOffset: 1000,
      });
      marker.bindPopup(`
        <div style="min-width:210px;font-family:Inter,system-ui,sans-serif;font-size:12px;color:#13201E;line-height:1.45;">
          <div style="font-weight:700;font-size:13px;color:#0D2926;">${escapeHtml(PUSKESMAS_CENTER.name)}</div>
          <div style="font-size:11px;color:#43534F;margin-top:3px;">${escapeHtml(PUSKESMAS_CENTER.address)}</div>
          <div style="margin-top:6px;font-size:11px;color:#0F766E;font-weight:600;">Pusat Koordinasi 12 Desa Binaan</div>
          <div style="font-size:10px;color:#657570;margin-top:4px;">Koordinat: ${PUSKESMAS_CENTER.lat.toFixed(6)}, ${PUSKESMAS_CENTER.lng.toFixed(6)}</div>
          <a href="${escapeHtml(buildOsmPlaceUrl(PUSKESMAS_CENTER.lat, PUSKESMAS_CENTER.lng))}" target="_blank" rel="noopener noreferrer" style="display:block;margin-top:8px;text-align:center;padding:6px 10px;border-radius:6px;background:#0F766E;color:#fff;font-size:11px;font-weight:600;text-decoration:none;">Buka di OpenStreetMap</a>
        </div>
      `);
      marker.addTo(group);
    }
  }, [
    villageStats,
    filtered,
    showPuskesmas,
    showVillages,
    showPoints,
    colorBy,
    filterVillage,
    onOpenVisitDetail,
  ]);

  const focusVillage = (villageName: string) => {
    setFilterVillage(villageName);
    setFilterDusun('semua');
    setFilterRtRw('semua');
    const coord = VILLAGE_COORDS[villageName];
    if (coord && mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([coord.lat, coord.lng], 15, { duration: 0.6 });
    }
  };

  const resetView = () => {
    setFilterProgram('semua');
    setFilterCategory('semua');
    setFilterDisease('semua');
    setFilterVillage('semua');
    setFilterDusun('semua');
    setFilterRtRw('semua');
    setFilterJentik('semua');
    setFilterStatus('semua');
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([PUSKESMAS_CENTER.lat, PUSKESMAS_CENTER.lng], 13, {
        duration: 0.6,
      });
    }
  };

  const activeLegend =
    colorBy === 'penyakit'
      ? DISEASE_GROUPS.map((g) => ({ label: g.label, color: g.color }))
      : colorBy === 'program'
        ? programs.map((p) => ({ label: p.shortName, color: p.chartColor }))
        : colorBy === 'jentik'
          ? JENTIK_GROUPS.map((g) => ({ label: g.label, color: g.color }))
          : [
              { label: STATUS_META.selesai.label, color: STATUS_META.selesai.color },
              { label: STATUS_META.tindak_lanjut.label, color: STATUS_META.tindak_lanjut.color },
              { label: STATUS_META.rujukan.label, color: STATUS_META.rujukan.color },
            ];

  const coveredVillagesCount = villageStats.filter((v) => v.total > 0).length;
  const urgentCount = filtered.filter((e) => e.visit.status !== 'selesai').length;
  const topDisease = diseaseStats[0];

  return (
    <div className="space-y-5">
      {/* Lightweight CSS override for clean village labels in Leaflet */}
      <style>{`
        .pkm-village-label {
          background: rgba(255, 255, 255, 0.92);
          border: 1px solid #CBD5D0;
          border-radius: 6px;
          padding: 1px 6px;
          font-family: Inter, system-ui, sans-serif;
          font-size: 10px;
          color: #0D2926;
          box-shadow: 0 1px 3px rgba(13, 41, 38, 0.08);
          white-space: nowrap;
        }
        .pkm-village-label::before {
          display: none;
        }
      `}</style>

      {/* Header KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#657570]">Titik Kunjungan Terpetakan</p>
          <p className="mt-2 font-display text-3xl font-bold text-[#13201E] tabular-nums">
            {filtered.length}
          </p>
          <p className="mt-1 text-[11px] text-[#657570]">Periode {formatYearMonthLabel(yearMonth)}</p>
        </div>

        <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#657570]">Desa Wilayah Kerja</p>
          <p className="mt-2 font-display text-3xl font-bold text-[#0F766E] tabular-nums">
            {coveredVillagesCount} / {VILLAGES.length}
          </p>
          <p className="mt-1 text-[11px] text-[#657570]">Desa memiliki laporan aktif</p>
        </div>

        <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#657570]">Tindak Lanjut & Rujukan</p>
          <p className="mt-2 font-display text-3xl font-bold text-[#BE123C] tabular-nums">
            {urgentCount}
          </p>
          <p className="mt-1 text-[11px] text-[#657570]">Memerlukan pemantauan lanjutan</p>
        </div>

        <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
          <p className="text-xs font-medium text-[#657570]">Kelompok Penyakit Terbanyak</p>
          <p className="mt-2 font-display text-lg font-bold text-[#13201E] leading-snug truncate">
            {topDisease ? topDisease.label : 'Belum ada data'}
          </p>
          <p className="mt-1 text-[11px] text-[#657570] tabular-nums">
            {topDisease ? `${topDisease.count} kunjungan pada filter aktif` : 'Sesuaikan filter wilayah'}
          </p>
        </div>
      </section>

      {/* Filter Panel */}
      <section className="bg-white border border-[#DDE4E0] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#13201E]">
            <MapPin className="w-4 h-4 text-[#0F766E]" />
            <span>Filter Peta Wilayah, Penyakit, Program, Jentik & Dusun/RT-RW</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const targetCoord =
                filterVillage !== 'semua' && VILLAGE_COORDS[filterVillage]
                  ? VILLAGE_COORDS[filterVillage]
                  : PUSKESMAS_CENTER;
              const isVillageSelected = filterVillage !== 'semua' && Boolean(VILLAGE_COORDS[filterVillage]);
              return (
                <a
                  href={buildOsmPlaceUrl(targetCoord.lat, targetCoord.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F766E] bg-[#E6F4F1] hover:bg-[#D5ECE7] border border-[#99D5C9] rounded-lg whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {isVillageSelected ? `Desa ${filterVillage} di OpenStreetMap` : 'Buka di OpenStreetMap'}
                </a>
              );
            })()}
            <button
              type="button"
              onClick={resetView}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#43534F] bg-[#F3F6F5] hover:bg-[#E7EEEC] border border-[#DDE4E0] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset & Pusatkan Peta
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Wilayah / Desa
            </label>
            <select
              value={filterVillage}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'semua') {
                  setFilterVillage('semua');
                  setFilterDusun('semua');
                  setFilterRtRw('semua');
                  if (mapInstanceRef.current) {
                    mapInstanceRef.current.flyTo([PUSKESMAS_CENTER.lat, PUSKESMAS_CENTER.lng], 13, {
                      duration: 0.6,
                    });
                  }
                } else {
                  focusVillage(v);
                }
              }}
              aria-label="Filter wilayah desa"
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#0F766E]/40 rounded-lg text-[#13201E] font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25"
            >
              <option value="semua">Semua Desa ({VILLAGES.length})</option>
              {VILLAGES.map((v) => (
                <option key={v} value={v}>
                  Desa {v} ({villageOptionCounts[v] ?? 0})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Dusun
            </label>
            <select
              value={filterDusun}
              onChange={(e) => {
                setFilterDusun(e.target.value);
                setFilterRtRw('semua');
              }}
              aria-label="Filter dusun"
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
            >
              <option value="semua">Semua Dusun</option>
              {dusunOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              RT / RW
            </label>
            <select
              value={filterRtRw}
              onChange={(e) => setFilterRtRw(e.target.value)}
              aria-label="Filter RT/RW"
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
            >
              <option value="semua">Semua RT/RW</option>
              {rtRwOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Jenis Program
            </label>
            <select
              value={filterProgram}
              onChange={(e) => {
                setFilterProgram(e.target.value);
                setFilterCategory('semua');
              }}
              aria-label="Filter program"
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
            >
              <option value="semua">Semua Program ({programs.length})</option>
              {programs.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.shortName} — {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Jenis Kunjungan
            </label>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              aria-label="Filter jenis kunjungan"
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
            >
              <option value="semua">Semua Jenis Kunjungan</option>
              {categoryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Penyakit / Temuan
            </label>
            <select
              value={filterDisease}
              onChange={(e) => setFilterDisease(e.target.value)}
              aria-label="Filter kelompok penyakit"
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
            >
              <option value="semua">Semua Penyakit / Temuan</option>
              {DISEASE_GROUPS.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Hasil Pemeriksaan Jentik
            </label>
            <select
              value={filterJentik}
              onChange={(e) => setFilterJentik(e.target.value)}
              aria-label="Filter hasil pemeriksaan jentik"
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
            >
              <option value="semua">Semua Hasil Jentik</option>
              {JENTIK_GROUPS.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#43534F] mb-1">
              Status Kunjungan
            </label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Filter status kunjungan"
              className="w-full px-3 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
            >
              <option value="semua">Semua Status</option>
              <option value="selesai">Selesai</option>
              <option value="tindak_lanjut">Perlu Tindak Lanjut</option>
              <option value="rujukan">Rujukan Puskesmas</option>
            </select>
          </div>
        </div>
        {(filterVillage !== 'semua' || filterJentik !== 'semua') && (
          <div className="pt-2 border-t border-[#EFF3F1] flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-[#43534F]">
              Filter aktif:
              {filterVillage !== 'semua' ? (
                <>
                  {' '}
                  <strong className="text-[#0F766E]">Desa {filterVillage}</strong>
                  {filterDusun !== 'semua' ? ` · Dusun ${filterDusun}` : ''}
                  {filterRtRw !== 'semua' ? ` · ${filterRtRw}` : ''}
                </>
              ) : (
                ' Semua 12 Desa'
              )}
              {filterJentik !== 'semua' && (
                <>
                  {' '}
                  · Jentik:{' '}
                  <strong
                    style={{ color: JENTIK_MAP[filterJentik as JentikKey]?.color ?? '#13201E' }}
                  >
                    {JENTIK_MAP[filterJentik as JentikKey]?.label ?? filterJentik}
                  </strong>
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                setFilterVillage('semua');
                setFilterDusun('semua');
                setFilterRtRw('semua');
                setFilterJentik('semua');
                if (mapInstanceRef.current) {
                  mapInstanceRef.current.flyTo([PUSKESMAS_CENTER.lat, PUSKESMAS_CENTER.lng], 13, {
                    duration: 0.6,
                  });
                }
              }}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              Reset Filter Wilayah & Jentik
            </button>
          </div>
        )}
      </section>

      {/* Main Map + Control Bar + Village Ranking */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 bg-white border border-[#DDE4E0] rounded-2xl overflow-hidden flex flex-col">
          {/* Map Top Bar */}
          <div className="px-4 py-3 border-b border-[#EFF3F1] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#13201E]">
                <Layers className="w-3.5 h-3.5 text-[#0F766E]" />
                Layer:
              </span>
              <label className="inline-flex items-center gap-1.5 text-[#43534F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPuskesmas}
                  onChange={(e) => setShowPuskesmas(e.target.checked)}
                  className="accent-[#0F766E]"
                />
                Puskesmas
              </label>
              <label className="inline-flex items-center gap-1.5 text-[#43534F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showVillages}
                  onChange={(e) => setShowVillages(e.target.checked)}
                  className="accent-[#0F766E]"
                />
                12 Desa
              </label>
              <label className="inline-flex items-center gap-1.5 text-[#43534F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPoints}
                  onChange={(e) => setShowPoints(e.target.checked)}
                  className="accent-[#0F766E]"
                />
                Titik Penyakit/Kunjungan
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={colorBy}
                onChange={(e) => setColorBy(e.target.value as ColorByMode)}
                aria-label="Warnai titik berdasarkan"
                className="px-2.5 py-1.5 text-xs bg-[#F3F6F5] border border-[#DDE4E0] rounded-lg text-[#13201E] cursor-pointer"
              >
                <option value="penyakit">Warna: Penyakit / Temuan</option>
                <option value="program">Warna: Jenis Program</option>
                <option value="jentik">Warna: Hasil Pemeriksaan Jentik</option>
                <option value="status">Warna: Status Kunjungan</option>
              </select>

              <div className="inline-flex p-0.5 rounded-lg bg-[#EFF3F1] border border-[#DDE4E0]">
                {(['light', 'osm', 'topo', 'satelit'] as BaseMapMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setBaseMap(m)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      baseMap === m
                        ? 'bg-white text-[#0F766E] border border-[#DDE4E0]'
                        : 'text-[#657570] hover:text-[#13201E] border border-transparent'
                    }`}
                  >
                    {TILE_LAYERS[m].label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Leaflet Map Canvas */}
          <div className="relative w-full h-[500px] lg:h-[560px]">
            <div ref={mapContainerRef} className="w-full h-full z-0" />
            {loading && (
              <div className="absolute inset-0 z-[500] bg-white/70 flex items-center justify-center text-xs font-medium text-[#0F766E]">
                Memuat data pemetaan wilayah...
              </div>
            )}
          </div>

          {/* Legend */}
          <div className="px-4 py-3 border-t border-[#EFF3F1] bg-[#F8FAF9] space-y-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#43534F]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#0D2926]">
                <Building2 className="w-3.5 h-3.5 text-[#0F766E]" />
                Puskesmas Kebonagung
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-[#5EEAD4]/60 border-2 border-[#0F766E]" />
                {colorBy === 'jentik' ? 'Desa aman / tanpa temuan jentik' : 'Desa binaan (aman)'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-[#FDA4AF]/70 border-2 border-[#BE123C]" />
                {colorBy === 'jentik' ? 'Desa ada jentik' : 'Desa ada rujukan'}
              </span>
              <span className="text-[#9AA8A3]">|</span>
              {activeLegend.map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-[#657570]">
              Catatan privasi & spasial: titik rumah diplot secara relatif di sekitar pusat desa dan
              dikelompokkan berdasarkan Dusun/RT-RW agar lokasi pasien tidak terekspos secara presisi.
            </p>
          </div>
        </div>

        {/* Right Side: Rekap 12 Desa */}
        <aside className="xl:col-span-4 bg-white border border-[#DDE4E0] rounded-2xl flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFF3F1] flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#13201E]">
                Peta Desa (12 Wilayah)
              </h2>
              <p className="text-xs text-[#657570]">
                Klik nama desa untuk mengarahkan peta ke wilayah tersebut.
              </p>
            </div>
            <Crosshair className="w-4 h-4 text-[#0F766E] shrink-0" />
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#EFF3F1] max-h-[560px]">
            {villageStats
              .slice()
              .sort((a, b) => b.total - a.total || a.village.localeCompare(b.village))
              .map((vs) => {
                const selected = filterVillage === vs.village;
                const urgent = vs.tindak_lanjut + vs.rujukan;
                return (
                  <div
                    key={vs.village}
                    onClick={() => focusVillage(vs.village)}
                    className={`px-5 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      selected ? 'bg-[#E6F4F1]' : 'hover:bg-[#F8FAF9]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#13201E] truncate">
                        Desa {vs.village}
                      </p>
                      <p className="text-[11px] text-[#657570] tabular-nums mt-0.5">
                        {vs.dusunSet.size} dusun · {vs.rtRwSet.size} RT/RW
                        {urgent > 0 ? ` · ${urgent} pantau/rujuk` : ''}
                        {vs.adaJentik > 0 ? ` · ${vs.adaJentik} ada jentik` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-display text-sm font-bold tabular-nums ${
                          vs.total > 0 ? 'text-[#0F766E]' : 'text-[#9AA8A3]'
                        }`}
                      >
                        {vs.total}
                      </span>
                      {VILLAGE_COORDS[vs.village] && (
                        <a
                          href={buildOsmRouteUrl(
                            VILLAGE_COORDS[vs.village].lat,
                            VILLAGE_COORDS[vs.village].lng
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={`Buka rute Puskesmas ke Desa ${vs.village} di OpenStreetMap`}
                          className="px-2 py-1 text-[10px] font-medium text-[#0F766E] bg-[#E6F4F1] border border-[#99D5C9] hover:bg-[#D5ECE7] rounded-md whitespace-nowrap"
                        >
                          Rute
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onFilterTableByVillage(vs.village);
                        }}
                        className="px-2 py-1 text-[10px] font-medium text-[#43534F] bg-white border border-[#DDE4E0] hover:border-[#0F766E] hover:text-[#0F766E] rounded-md cursor-pointer"
                      >
                        Data
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </aside>
      </section>

      {/* Bottom Analytical Grid: Sebaran Penyakit + Sebaran Dusun & RT/RW Terpisah */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Kelompok Penyakit / Temuan + Ringkasan Hasil Pemeriksaan Jentik */}
        <div className="lg:col-span-5 space-y-5">
          {/* Hasil Pemeriksaan Jentik & ABJ */}
          <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
            <div className="flex items-start justify-between gap-2 pb-4 border-b border-[#EFF3F1]">
              <div>
                <h2 className="font-display text-base font-semibold text-[#13201E]">
                  Hasil Pemeriksaan Jentik
                </h2>
                <p className="text-xs text-[#657570]">
                  Klik kriteria untuk memfilter titik di peta.
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[#657570]">
                  ABJ Terperiksa
                </p>
                <p
                  className={`font-display text-lg font-bold tabular-nums leading-tight ${
                    jentikStats.abjPercent === null
                      ? 'text-[#9AA8A3]'
                      : jentikStats.abjPercent >= 95
                        ? 'text-[#059669]'
                        : 'text-[#DC2626]'
                  }`}
                >
                  {jentikStats.abjPercent !== null ? `${jentikStats.abjPercent}%` : '-'}
                </p>
                <p className="text-[10px] text-[#657570] tabular-nums">
                  Target ≥95% ({jentikStats.examined} diperiksa)
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {jentikStats.groups.map((g) => {
                const maxC = Math.max(1, ...jentikStats.groups.map((x) => x.count));
                const pct = g.count > 0 ? Math.max(4, Math.round((g.count / maxC) * 100)) : 0;
                const active = filterJentik === g.key;
                return (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => setFilterJentik((prev) => (prev === g.key ? 'semua' : g.key))}
                    className={`w-full text-left p-2 rounded-lg transition-colors cursor-pointer ${
                      active ? 'bg-[#E6F4F1] ring-1 ring-[#0F766E]/30' : 'hover:bg-[#F8FAF9]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#13201E] truncate pr-2">{g.label}</span>
                      <span className="font-mono font-semibold text-[#13201E] tabular-nums shrink-0">
                        {g.count}
                      </span>
                    </div>
                    <div className="h-2 bg-[#EFF3F1] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: g.color }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kelompok Penyakit / Temuan */}
          <div className="bg-white border border-[#DDE4E0] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#EFF3F1]">
              <div>
                <h2 className="font-display text-base font-semibold text-[#13201E]">
                  Jumlah per Penyakit / Temuan
                </h2>
                <p className="text-xs text-[#657570]">
                  Klik baris untuk memfilter titik di peta.
                </p>
              </div>
              <ShieldAlert className="w-4 h-4 text-[#0F766E] shrink-0" />
            </div>

            {diseaseStats.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#657570]">
                Belum ada kunjungan sesuai filter saat ini.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {diseaseStats.map((g) => {
                  const maxC = diseaseStats[0]?.count || 1;
                  const pct = Math.max(4, Math.round((g.count / maxC) * 100));
                  const active = filterDisease === g.key;
                  return (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => setFilterDisease((prev) => (prev === g.key ? 'semua' : g.key))}
                      className={`w-full text-left p-2 rounded-lg transition-colors cursor-pointer ${
                        active ? 'bg-[#E6F4F1]' : 'hover:bg-[#F8FAF9]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-medium text-[#13201E] truncate pr-2">{g.label}</span>
                        <span className="font-mono font-semibold text-[#13201E] tabular-nums shrink-0">
                          {g.count}
                        </span>
                      </div>
                      <div className="h-2 bg-[#EFF3F1] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: g.color }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Sebaran Terpisah Dusun dan RT/RW */}
        <div className="lg:col-span-7 bg-white border border-[#DDE4E0] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#EFF3F1]">
            <h2 className="font-display text-base font-semibold text-[#13201E]">
              Sebaran per Desa, Dusun & RT/RW
            </h2>
            <p className="text-xs text-[#657570]">
              Kolom Dusun dan RT/RW dipisahkan agar mudah memetakan kantong kasus dan temuan jentik tiap lingkungan.
            </p>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAF9] border-b border-[#DDE4E0] text-[11px] font-semibold text-[#657570]">
                  <th className="py-2.5 px-4 whitespace-nowrap">Desa</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Dusun</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">RT / RW</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Kunjungan</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Ada Jentik</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Pantau / Rujuk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF3F1] text-xs">
                {areaBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#657570]">
                      Tidak ada data Dusun / RT-RW pada filter ini.
                    </td>
                  </tr>
                ) : (
                  areaBreakdown.slice(0, 20).map((row) => (
                    <tr
                      key={`${row.village}|${row.dusun}|${row.rt_rw}`}
                      onClick={() => {
                        focusVillage(row.village);
                        if (row.dusun !== 'Belum diisi') setFilterDusun(row.dusun);
                        if (row.rt_rw !== 'Belum diisi') setFilterRtRw(row.rt_rw);
                      }}
                      className="hover:bg-[#F8FAF9] cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-medium text-[#13201E] whitespace-nowrap">
                        {row.village}
                      </td>
                      <td className="py-2.5 px-4 text-[#43534F] whitespace-nowrap">{row.dusun}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-[#43534F] whitespace-nowrap">
                        {row.rt_rw}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-[#0F766E] tabular-nums whitespace-nowrap">
                        {row.total}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold tabular-nums whitespace-nowrap ${
                          row.adaJentik > 0 ? 'text-[#DC2626]' : 'text-[#9AA8A3]'
                        }`}
                      >
                        {row.adaJentik}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold tabular-nums whitespace-nowrap ${
                          row.urgent > 0 ? 'text-[#BE123C]' : 'text-[#9AA8A3]'
                        }`}
                      >
                        {row.urgent}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
