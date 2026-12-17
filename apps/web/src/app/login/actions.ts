'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { siteOrigin } from '@/lib/security';

export async function sendMagicLink(form: FormData) {
  const email = z.email().safeParse(String(form.get('email') ?? '').trim());
  if (!email.success) redirect('/login?error=email');
  const origin = siteOrigin(process.env.NEXT_PUBLIC_SITE_URL, (await headers()).get('origin'));
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) redirect('/login?error=' + (error.status === 429 ? 'rate' : 'send'));
  redirect('/login?sent=1');
}
