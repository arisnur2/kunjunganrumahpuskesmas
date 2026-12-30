import * as XLSX from 'xlsx';
import {
  PROGRAMS,
  STATUS_META,
  STBM_PILLARS,
  TB_SCREENING_FIELDS,
  TTV_FIELDS,
  buildProgramMap,
  formatYearMonthLabel,
  parseStbmPillars,
  safeParseExtra,
  sanitizeExcelCell,
  type CustomCriteriaGroup,
  type MonthlySummaryResponse,
  type ProgramDef,
  type VisitRecord,
} from '../shared/constants';

export function exportMonthlyWorkbook(params: {
  yearMonth: string;
  summary: MonthlySummaryResponse;
  visits: VisitRecord[];
  puskesmasName?: string;
  programLabel?: string;
  programs?: ProgramDef[];
  customCriteria?: CustomCriteriaGroup[];
}): void {
  const {
    yearMonth,
    summary,
    visits,
    puskesmasName = 'UPT Puskesmas Kebonagung',
    programLabel = 'Semua Program',
    programs = PROGRAMS,
    customCriteria = [],
  } = params;
  const programMap = buildProgramMap(programs);

  const wb = XLSX.utils.book_new();
  const periodText = formatYearMonthLabel(yearMonth);

  // Sheet 1: Rekap Bulanan
  const recapRows: Array<Array<string | number>> = [
    [sanitizeExcelCell(`${puskesmasName} - Kabupaten Pacitan`)],
    [sanitizeExcelCell(`Rekap Laporan Kunjungan Rumah (${periodText})`)],
    [sanitizeExcelCell(`Filter Program: ${programLabel}`)],
    [],
    [
      'No',
      'Program Kunjungan',
      'Klaster',
      'Target Bulanan',
      'Realisasi',
      'Capaian (%)',
      'Selesai',
      'Perlu Tindak Lanjut',
      'Rujukan Puskesmas',
      'Terverifikasi Admin',
    ],
  ];

  summary.programSummary.forEach((p, idx) => {
    const def = programMap[p.code];
    recapRows.push([
      idx + 1,
      sanitizeExcelCell(p.name),
      sanitizeExcelCell(def?.cluster ?? 'Program Tambahan'),
      p.target,
      p.count,
      p.achievementPct,
      p.selesai,
      p.tindak_lanjut,
      p.rujukan,
      p.verified,
    ]);
  });

  recapRows.push([
    '',
    'TOTAL KESELURUHAN',
    '',
    summary.totalTarget,
    summary.totalVisits,
    summary.achievementPct,
    summary.statusCounts.selesai,
    summary.statusCounts.tindak_lanjut,
    summary.statusCounts.rujukan,
    summary.verifiedCount,
  ]);

  const wsRecap = XLSX.utils.aoa_to_sheet(recapRows);
  wsRecap['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 28 },
    { wch: 14 },
    { wch: 12 },
    { wch: 13 },
    { wch: 10 },
    { wch: 20 },
    { wch: 18 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRecap, 'Rekap Bulanan');

  // Sheet 2: Matriks Program x Desa
  const matrixHeader = [
    'No',
    'Desa / Wilayah',
    ...programs.map((p) => p.shortName),
    'Total',
    'Selesai',
    'Tindak Lanjut',
    'Rujukan',
  ];
  const matrixRows: Array<Array<string | number>> = [
    [sanitizeExcelCell(`Matriks Kunjungan Rumah per Desa - ${periodText}`)],
    [],
    matrixHeader,
  ];

  const sortedVillages = [...summary.villageSummary].sort((a, b) =>
    a.village.localeCompare(b.village, 'id')
  );
  sortedVillages.forEach((v, idx) => {
    matrixRows.push([
      idx + 1,
      sanitizeExcelCell(v.village),
      ...programs.map((p) => v.byProgram[p.code] ?? 0),
      v.total,
      v.selesai,
      v.tindak_lanjut,
      v.rujukan,
    ]);
  });

  const wsMatrix = XLSX.utils.aoa_to_sheet(matrixRows);
  wsMatrix['!cols'] = [
    { wch: 5 },
    { wch: 18 },
    ...programs.map(() => ({ wch: 11 })),
    { wch: 9 },
    { wch: 9 },
    { wch: 13 },
    { wch: 9 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMatrix, 'Program x Desa');

  // Sheet 3: Tren Harian
  const dailyHeader = ['Tanggal', 'Hari', ...programs.map((p) => p.shortName), 'Total Harian'];
  const dailyRows: Array<Array<string | number>> = [
    [sanitizeExcelCell(`Tren Kunjungan Harian - ${periodText}`)],
    [],
    dailyHeader,
  ];

  for (const d of summary.dailyTrend) {
    dailyRows.push([
      d.date,
      d.day,
      ...programs.map((p) => Number(d[p.code] ?? 0)),
      d.total,
    ]);
  }
  const wsDaily = XLSX.utils.aoa_to_sheet(dailyRows);
  wsDaily['!cols'] = [{ wch: 13 }, { wch: 6 }, ...programs.map(() => ({ wch: 11 })), { wch: 13 }];
  XLSX.utils.book_append_sheet(wb, wsDaily, 'Tren Harian');

  // Sheet 4: Data Lengkap Kunjungan
  const detailRows: Array<Array<string | number>> = [
    [
      'No',
      'Tanggal',
      'Program',
      'Desa',
      'Dusun',
      'RT / RW',
      'Nama Pasien / KK',
      'NIK',
      'No. ERM',
      'L/P',
      'Usia',
      'No. Telepon',
      'Petugas / Kader',
      'Kategori',
      'Temuan Lapangan',
      'Tindakan / Intervensi',
      'Status Tindak Lanjut',
      'Verifikasi Admin',
      'Detail Khusus Program',
    ],
  ];

  visits.forEach((v, idx) => {
    const prog = programMap[v.program_code];
    const extraObj = safeParseExtra(v.extra_json);
    const progExtra = prog
      ? prog.extraFields
          .map((f) => (extraObj[f.key] ? `${f.label}: ${extraObj[f.key]}` : ''))
          .filter(Boolean)
      : [];
    const stbmKeys = parseStbmPillars(extraObj);
    const stbmExtra =
      stbmKeys.length > 0
        ? [
            `STBM 5 Pilar (${stbmKeys.length}/${STBM_PILLARS.length}): ${STBM_PILLARS.filter((p) =>
              stbmKeys.includes(p.key)
            )
              .map((p) => p.label)
              .join('; ')}`,
          ]
        : extraObj.stbm_kriteria
          ? [`STBM 5 Pilar: ${extraObj.stbm_kriteria}`]
          : [];
    const tbExtra = TB_SCREENING_FIELDS.filter(
      (tf) => !(prog?.extraFields ?? []).some((f) => f.key === tf.key) && extraObj[tf.key]
    ).map((tf) => `${tf.label}: ${extraObj[tf.key]}`);
    const ttvExtra = TTV_FIELDS.filter((f) => extraObj[f.key]).map(
      (f) => `${f.label}: ${extraObj[f.key]} ${f.unit}`
    );
    const critExtra = customCriteria
      .filter((c) => (c.scope === 'semua' || !c.scope || c.scope === v.program_code) && extraObj[c.key])
      .map((c) => `${c.label}: ${extraObj[c.key]}`);
    const extraSummary = [...ttvExtra, ...progExtra, ...tbExtra, ...stbmExtra, ...critExtra].join(' | ');

    detailRows.push([
      idx + 1,
      v.visit_date,
      sanitizeExcelCell(prog?.name ?? v.program_code),
      sanitizeExcelCell(v.village),
      sanitizeExcelCell(v.dusun || ''),
      sanitizeExcelCell(v.rt_rw || ''),
      sanitizeExcelCell(v.patient_name),
      sanitizeExcelCell(v.nik || '-'),
      sanitizeExcelCell(extraObj.no_erm || '-'),
      v.gender,
      v.age ?? '',
      sanitizeExcelCell(v.phone || '-'),
      sanitizeExcelCell(v.officer_name),
      sanitizeExcelCell(v.category),
      sanitizeExcelCell(v.findings),
      sanitizeExcelCell(v.action_taken),
      sanitizeExcelCell(STATUS_META[v.status]?.label ?? v.status),
      v.verified ? 'Terverifikasi' : 'Belum Diverifikasi',
      sanitizeExcelCell(extraSummary),
    ]);
  });

  const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
  wsDetail['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 22 },
    { wch: 16 },
    { wch: 18 },
    { wch: 13 },
    { wch: 22 },
    { wch: 20 },
    { wch: 16 },
    { wch: 5 },
    { wch: 6 },
    { wch: 15 },
    { wch: 26 },
    { wch: 22 },
    { wch: 38 },
    { wch: 32 },
    { wch: 20 },
    { wch: 18 },
    { wch: 42 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Data Kunjungan');

  const safeSlug = programLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const filename = `Kunjungan-Rumah-PKM-Kebonagung-${yearMonth}-${safeSlug || 'semua'}.xlsx`;
  XLSX.writeFile(wb, filename);
}
