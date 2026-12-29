import type {
  AttachmentKind,
  AuditLogEntry,
  CustomCriteriaGroup,
  CustomMenuItem,
  MonthlySummaryResponse,
  ProgramCode,
  ProgramDef,
  StaffMember,
  VisitAttachmentMeta,
  VisitRecord,
  VisitStatus,
} from '../shared/constants';

export type UserRole = 'admin' | 'petugas' | 'kader';

export interface AuthUser {
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  envAdminActive: boolean;
  storageMode: 'cloudflare-d1' | 'local-sqlite';
  user: AuthUser | null;
}

export interface VisitPayload {
  visit_date: string;
  program_code: ProgramCode;
  village: string;
  dusun: string;
  rt_rw: string;
  dusun_rt_rw?: string;
  patient_name: string;
  nik: string;
  gender: 'L' | 'P';
  age: number | null;
  phone: string;
  officer_name: string;
  category: string;
  findings: string;
  action_taken: string;
  status: VisitStatus;
  extra: Record<string, string>;
}

export interface D1TemplatesResponse {
  storageMode: 'cloudflare-d1' | 'local-sqlite';
  envConfigured: {
    accountId: boolean;
    databaseId: boolean;
    apiToken: boolean;
  };
  schemaSql: string;
  wranglerToml: string;
  workerTs: string;
}

// Token sesi disimpan eksklusif di memori JS (tidak pernah di localStorage / sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { error: 'Respons server tidak dapat dibaca.' };
  }

  if (!res.ok) {
    const errMsg = typeof data.error === 'string' ? data.error : `Permintaan gagal (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {
  getAuthStatus: () => apiRequest<AuthStatusResponse>('/api/auth/status'),
  setupAdmin: (payload: { name: string; email: string; password: string }) =>
    apiRequest<{ token: string; user: AuthUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string; expectedRole?: UserRole }) =>
    apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSummary: (month: string, program = 'semua') =>
    apiRequest<MonthlySummaryResponse>(
      `/api/summary?month=${encodeURIComponent(month)}&program=${encodeURIComponent(program)}`
    ),

  getVisits: (params: {
    month?: string;
    program?: string;
    village?: string;
    status?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.month) sp.set('month', params.month);
    if (params.program) sp.set('program', params.program);
    if (params.village) sp.set('village', params.village);
    if (params.status) sp.set('status', params.status);
    if (params.search) sp.set('search', params.search);
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.offset) sp.set('offset', String(params.offset));
    return apiRequest<{ total: number; items: VisitRecord[]; redacted: boolean }>(
      `/api/visits?${sp.toString()}`
    );
  },

  createVisit: (payload: VisitPayload) =>
    apiRequest<{ item: VisitRecord }>('/api/visits', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateVisit: (id: number, payload: VisitPayload) =>
    apiRequest<{ item: VisitRecord }>(`/api/visits/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  verifyVisit: (id: number, verified: boolean) =>
    apiRequest<{ ok: boolean; id: number; verified: number }>(`/api/visits/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ verified }),
    }),

  deleteVisit: (id: number) =>
    apiRequest<{ ok: boolean }>(`/api/visits/${id}`, {
      method: 'DELETE',
    }),

  getTargets: (month: string) =>
    apiRequest<{
      yearMonth: string;
      targets: Array<{ program_code: ProgramCode; name: string; target_count: number }>;
    }>(`/api/targets?month=${encodeURIComponent(month)}`),

  saveTargets: (
    yearMonth: string,
    targets: Array<{ program_code: ProgramCode; target_count: number }>
  ) =>
    apiRequest<{ ok: boolean }>('/api/targets', {
      method: 'PUT',
      body: JSON.stringify({ yearMonth, targets }),
    }),

  getStaff: () => apiRequest<{ items: StaffMember[] }>('/api/staff'),

  createStaff: (payload: {
    name: string;
    nip: string;
    role_title: string;
    program_focus: string;
    village_area: string;
    phone: string;
  }) =>
    apiRequest<{ ok: boolean; id: number }>('/api/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteStaff: (id: number) =>
    apiRequest<{ ok: boolean }>(`/api/staff/${id}`, {
      method: 'DELETE',
    }),

  getSettings: () => apiRequest<{ settings: Record<string, string> }>('/api/settings'),

  saveSettings: (settings: Record<string, string>) =>
    apiRequest<{ ok: boolean }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  getAuditLogs: () => apiRequest<{ items: AuditLogEntry[] }>('/api/audit-logs'),

  getConfig: () =>
    apiRequest<{
      programs: ProgramDef[];
      customMenus: CustomMenuItem[];
      customCriteria: CustomCriteriaGroup[];
    }>('/api/config'),

  createProgram: (payload: Omit<ProgramDef, 'isCustom'>) =>
    apiRequest<{ item: ProgramDef; programs: ProgramDef[] }>('/api/programs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProgram: (code: string, payload: Omit<ProgramDef, 'isCustom'>) =>
    apiRequest<{ item: ProgramDef; programs: ProgramDef[] }>(
      `/api/programs/${encodeURIComponent(code)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  deleteProgram: (code: string) =>
    apiRequest<{ ok: boolean; programs: ProgramDef[] }>(
      `/api/programs/${encodeURIComponent(code)}`,
      { method: 'DELETE' }
    ),

  createMenu: (payload: Omit<CustomMenuItem, 'id'> & { id?: string }) =>
    apiRequest<{ item: CustomMenuItem; customMenus: CustomMenuItem[] }>('/api/menus', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMenu: (id: string, payload: Omit<CustomMenuItem, 'id'>) =>
    apiRequest<{ item: CustomMenuItem; customMenus: CustomMenuItem[] }>(
      `/api/menus/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  deleteMenu: (id: string) =>
    apiRequest<{ ok: boolean; customMenus: CustomMenuItem[] }>(
      `/api/menus/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  createCriteria: (payload: Omit<CustomCriteriaGroup, 'key'> & { key?: string }) =>
    apiRequest<{ item: CustomCriteriaGroup; customCriteria: CustomCriteriaGroup[] }>(
      '/api/criteria',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateCriteria: (key: string, payload: Omit<CustomCriteriaGroup, 'key'>) =>
    apiRequest<{ item: CustomCriteriaGroup; customCriteria: CustomCriteriaGroup[] }>(
      `/api/criteria/${encodeURIComponent(key)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  deleteCriteria: (key: string) =>
    apiRequest<{ ok: boolean; customCriteria: CustomCriteriaGroup[] }>(
      `/api/criteria/${encodeURIComponent(key)}`,
      { method: 'DELETE' }
    ),

  getD1Templates: () => apiRequest<D1TemplatesResponse>('/api/d1/templates'),

  testD1: () =>
    apiRequest<{
      configured: boolean;
      missing: string[];
      ok: boolean;
      latencyMs?: number;
      visitsCount?: number;
      error?: string;
    }>('/api/d1/test', { method: 'POST' }),

  exportD1Sql: () =>
    apiRequest<{
      filename: string;
      sql: string;
      rowCounts: {
        users: number;
        staff: number;
        targets: number;
        settings: number;
        visits: number;
      };
    }>('/api/d1/export-sql'),

  getVisitAttachments: (visitId: number) =>
    apiRequest<{ items: VisitAttachmentMeta[] }>(`/api/visits/${visitId}/attachments`),

  uploadAttachment: (
    visitId: number,
    payload: {
      kind: AttachmentKind;
      original_name: string;
      mime_type: string;
      data_base64: string;
    }
  ) =>
    apiRequest<{ item: VisitAttachmentMeta }>(`/api/visits/${visitId}/attachments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAllAttachments: (params?: { kind?: string; program?: string; village?: string; search?: string }) => {
    const sp = new URLSearchParams();
    if (params?.kind && params.kind !== 'semua') sp.set('kind', params.kind);
    if (params?.program && params.program !== 'semua') sp.set('program', params.program);
    if (params?.village && params.village !== 'semua') sp.set('village', params.village);
    if (params?.search) sp.set('search', params.search);
    const qs = sp.toString();
    return apiRequest<{ items: VisitAttachmentMeta[] }>(`/api/attachments${qs ? `?${qs}` : ''}`);
  },

  fetchAttachmentBlob: async (attachmentId: number, download = false): Promise<Blob> => {
    const headers: Record<string, string> = {};
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }
    const url = `/api/attachments/${attachmentId}/file${download ? '?download=1' : ''}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
      let errMsg = `Gagal mengambil file (${res.status})`;
      try {
        const json = (await res.json()) as { error?: string };
        if (json.error) errMsg = json.error;
      } catch {
        // biarkan fallback
      }
      throw new Error(errMsg);
    }
    return res.blob();
  },

  deleteAttachment: (attachmentId: number) =>
    apiRequest<{ ok: boolean }>(`/api/attachments/${attachmentId}`, {
      method: 'DELETE',
    }),
};
