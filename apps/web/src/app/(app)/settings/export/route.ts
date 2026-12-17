import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Télécharge toutes tes données en JSON (export_my_data ne lit que tes lignes). */
export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('export_my_data');
  if (error || !data) return NextResponse.json({ error: 'Export impossible pour le moment.' }, { status: 500 });
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="lifeos-export-${day}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
