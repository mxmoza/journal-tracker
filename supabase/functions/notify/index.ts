// Edge Function « notify » : calcule les rappels dus puis les envoie.
//
// ÉTAT : prête, PAS branchée. Elle doit être appelée toutes les 15 minutes par une tâche
// planifiée (voir docs/notifications.md) avec l'en-tête « x-cron-secret ».
//
// 1. public.generate_notifications() crée les rappels dus dans la boîte de chaque personne,
//    à partir de ses vraies données et dans son fuseau horaire. Cette étape marche sans aucune clé.
// 2. Courriel : envoyé par Resend seulement si RESEND_API_KEY et NOTIFY_FROM_EMAIL sont définies
//    et que la personne a activé les courriels. Sinon, rien n'est envoyé et la réponse dit ce qui manque.
// 3. Push : envoyé par le service push d'Expo aux appareils inscrits depuis l'app mobile.
//    EXPO_ACCESS_TOKEN est facultatif (seulement si la sécurité des push est activée sur le compte Expo).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { chunk, missingConfig, planDeliveries, readPushTickets, type PendingDelivery, type PushTicket } from '../_shared/notify-plan.ts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST seulement' });

  const secret = Deno.env.get('CRON_SECRET');
  if (!secret) return json(501, { configured: false, missing: ['CRON_SECRET'], message: 'Tâche planifiée pas encore branchée.' });
  if (req.headers.get('x-cron-secret') !== secret) return json(401, { error: 'Non autorisé' });

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json(500, { error: 'Fonction mal configurée' });
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  // 1. Rappels dus
  const gen = await db.rpc('generate_notifications');
  if (gen.error) return json(500, { error: gen.error.message });

  // 2. Envois en attente
  const pend = await db.rpc('pending_deliveries');
  if (pend.error) return json(500, { error: pend.error.message });
  const { emails, pushes } = planDeliveries((pend.data ?? []) as PendingDelivery[], Deno.env.get('SITE_URL') ?? null);
  const missing = missingConfig((k) => Deno.env.get(k));
  const result = { created: gen.data as number, email: { sent: 0, failed: 0, missing: missing.email }, push: { sent: 0, failed: 0 } };

  // Courriel (Resend)
  if (missing.email.length === 0) {
    const sent: string[] = [];
    for (const m of emails) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: Deno.env.get('NOTIFY_FROM_EMAIL'), to: [m.to], subject: m.subject, text: m.text }),
      });
      if (res.ok) sent.push(m.id); else result.email.failed++;
    }
    if (sent.length) await db.rpc('mark_delivered', { p_ids: sent, p_channel: 'email' });
    result.email.sent = sent.length;
  }

  // Push (Expo), par paquets de 100
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  for (const batch of chunk(pushes, 100)) {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...(expoToken ? { Authorization: `Bearer ${expoToken}` } : {}) },
      body: JSON.stringify(batch),
    });
    if (!res.ok) { result.push.failed += batch.length; continue; }
    const body = (await res.json().catch(() => ({}))) as { data?: PushTicket[] };
    const { sentIds, badTokens } = readPushTickets(batch, body.data ?? []);
    if (sentIds.length) await db.rpc('mark_delivered', { p_ids: sentIds, p_channel: 'push' });
    if (badTokens.length) await db.rpc('forget_push_tokens', { p_tokens: badTokens });
    result.push.sent += sentIds.length;
    result.push.failed += batch.length - (body.data ?? []).filter((t) => t.status === 'ok').length;
  }

  return json(200, result);
});
