'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

export async function sendMagicLink(form: FormData) {
  const email = z.email().safeParse(String(form.get('email') ?? '').trim());
  if (!email.success) redirect('/login?error=' + encodeURIComponent('Courriel invalide'));
  const origin = (await headers()).get('origin') ?? '';
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) redirect('/login?error=' + encodeURIComponent('Envoi impossible : ' + error.message));
  redirect('/login?sent=1');
}
