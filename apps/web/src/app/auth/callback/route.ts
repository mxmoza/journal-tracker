import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';

/** Échange le code du lien de connexion contre une session (flux PKCE). */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Reprendre le thème choisi sur un autre appareil
      const { data: profile } = await supabase.from('profiles').select('theme').single();
      const res = NextResponse.redirect(`${origin}/`);
      res.cookies.set(THEME_COOKIE, parseTheme(profile?.theme), { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: true, secure: process.env.NODE_ENV === 'production' });
      return res;
    }
  }
  return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent('Lien expiré ou invalide')}`);
}
