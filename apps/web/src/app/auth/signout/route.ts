import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSameOrigin } from '@/lib/security';

export async function POST(request: NextRequest) {
  // Refuser une déconnexion déclenchée par un autre site.
  if (!isSameOrigin(request.url, request.headers.get('origin'))) return new NextResponse(null, { status: 403 });
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL('/login', request.url), { status: 303 });
}
