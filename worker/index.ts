/**
 * Template Cloudflare Worker API untuk Kunjungan Rumah Puskesmas Kebonagung Pacitan
 * Gunakan bersama wrangler.toml dan schema.sql saat deploy langsung ke Cloudflare D1.
 *
 * Langkah deploy:
 *   1. npx wrangler d1 create pkm-kebonagung-kunjungan
 *   2. Salin database_id ke wrangler.toml
 *   3. npx wrangler d1 execute pkm-kebonagung-kunjungan --file=./schema.sql
 *   4. npx wrangler deploy
 */

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean; meta: { changes: number; last_row_id: number } }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1Database;
  ALLOWED_ORIGIN?: string;
}

function json(data: unknown, status = 200, origin = ''): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET,POST,PUT,DELETE,OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type,Authorization';
  }
  return new Response(JSON.stringify(data), { status, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = env.ALLOWED_ORIGIN || '';

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin || '*',
          'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        },
      });
    }

    if (url.pathname === '/api/health') {
      return json({ ok: true, engine: 'cloudflare-d1' }, 200, origin);
    }

    if (url.pathname === '/api/visits' && request.method === 'GET') {
      const month = url.searchParams.get('month');
      const program = url.searchParams.get('program');
      const clauses: string[] = [];
      const params: unknown[] = [];

      if (month && /^\d{4}-\d{2}$/.test(month)) {
        clauses.push('visit_date LIKE ?');
        params.push(`${month}-%`);
      }
      if (program && program !== 'semua') {
        clauses.push('program_code = ?');
        params.push(program);
      }

      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      const stmt = env.DB.prepare(
        `SELECT * FROM visits ${where} ORDER BY visit_date DESC, id DESC LIMIT 500`
      );
      const res = await stmt.bind(...params).all();
      return json({ items: res.results }, 200, origin);
    }

    return json({ error: 'Endpoint tidak ditemukan pada template worker.' }, 404, origin);
  },
};
