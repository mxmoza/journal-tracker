import { SettingsForm } from '@/components/SettingsForm';
import { createClient } from '@/lib/supabase/server';
import { DataControls } from '@/components/DataControls';
import { deleteAccount, saveSettings } from './actions';
import { readFlash } from '@/lib/flash';

export const dynamic = 'force-dynamic';

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  const { saved, error } = await readFlash((await searchParams).n);
  const supabase = await createClient();
  const [{ data: claims }, { data: profile }, { data: prefs }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from('profiles').select('display_name, timezone, theme, height_cm').single(),
    supabase.from('notification_prefs').select('*').single(),
  ]);
  if (!profile || !prefs) return <div className="notice err" role="alert">Impossible de charger tes paramètres.</div>;

  return (
    <>
      <div className="page-head"><h1>Paramètres</h1></div>
      {saved && <p className="notice ok" role="status" style={{ maxWidth: 560 }}>{saved}</p>}
      {error && <p className="notice err" role="alert" style={{ maxWidth: 560 }}>{error}</p>}
      <SettingsForm
        action={saveSettings}
        timezones={Intl.supportedValuesOf('timeZone')}
        v={{ email: String(claims?.claims?.email ?? ''), ...profile, height_cm: profile.height_cm === null ? null : Number(profile.height_cm), ...prefs }}
      />
      <DataControls deleteAccount={deleteAccount} />
      <form action="/auth/signout" method="post" style={{ marginTop: 'var(--space-6)' }}>
        <button className="ghost" type="submit">Se déconnecter</button>
      </form>
    </>
  );
}
