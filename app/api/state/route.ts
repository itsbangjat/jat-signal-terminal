import { NextResponse } from 'next/server';
import { neon } from '@neondatabase/serverless';

// Helper to get SQL client using Vercel's injected DATABASE_URL or POSTGRES_URL
function getSql() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) return null;
  return neon(url);
}

// Ensure table exists (safe to run repeatedly)
async function ensureTable(sql: any) {
  await sql`
    CREATE TABLE IF NOT EXISTS terminal_state (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `;
}

export async function GET() {
  try {
    const sql = getSql();
    if (!sql) {
      return NextResponse.json({ data: null, error: 'Database URL not configured' }, { status: 200 });
    }
    await ensureTable(sql);
    const rows = await sql`SELECT data FROM terminal_state WHERE id = 'default' LIMIT 1;`;
    return NextResponse.json({ data: rows[0]?.data ?? null });
  } catch (err: any) {
    return NextResponse.json({ data: null, error: err?.message || 'DB read error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const sql = getSql();
    if (!sql) {
      return NextResponse.json({ ok: false, error: 'Database URL not configured' }, { status: 200 });
    }
    const body = await req.json();
    await ensureTable(sql);
    await sql`
      INSERT INTO terminal_state (id, data, updated_at)
      VALUES ('default', ${JSON.stringify(body)}::jsonb, NOW())
      ON CONFLICT (id)
      DO UPDATE SET data = EXCLUDED.data, updated_at = NOW();
    `;
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || 'DB write error' }, { status: 500 });
  }
}
