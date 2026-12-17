export interface SettingsValues {
  email: string;
  display_name: string | null;
  timezone: string;
  theme: 'system' | 'light' | 'dark';
  height_cm: number | null;
  morning_time: string;
  evening_time: string;
  morning_enabled: boolean;
  evening_enabled: boolean;
  task_reminders: boolean;
  weekly_report: boolean;
  monthly_report: boolean;
  bill_reminders: boolean;
  budget_alerts: boolean;
  goal_reminders: boolean;
  email_enabled: boolean;
  push_enabled: boolean;
}

const THEMES = [['system', 'Appareil'], ['light', 'Clair'], ['dark', 'Sombre']] as const;

export function SettingsForm({ v, action, timezones }: { v: SettingsValues; action: (f: FormData) => Promise<void>; timezones: string[] }) {
  const tzList = timezones.includes(v.timezone) ? timezones : [v.timezone, ...timezones];
  return (
    <form action={action} className="stack">
      <div className="card">
        <h2>Profil</h2>
        <div className="field">
          <label htmlFor="display_name">Prénom affiché</label>
          <input id="display_name" name="display_name" type="text" maxLength={80} defaultValue={v.display_name ?? ''} autoComplete="given-name" />
        </div>
        <div className="field">
          <label>Courriel</label>
          <p style={{ margin: 0 }}>{v.email}</p>
        </div>
        <div className="row2">
          <div className="field">
            <label htmlFor="timezone">Fuseau horaire</label>
            <select id="timezone" name="timezone" defaultValue={v.timezone}>
              {tzList.map((tz) => <option key={tz} value={tz}>{tz.replace(/_/g, ' ')}</option>)}
            </select>
            <span className="hint">Fixe le début et la fin de chaque journée.</span>
          </div>
          <div className="field">
            <label htmlFor="height_cm">Taille (cm)</label>
            <input id="height_cm" name="height_cm" type="number" min={50} max={260} step={0.5} defaultValue={v.height_cm ?? ''} inputMode="decimal" />
          </div>
        </div>
        <div className="field">
          <span className="muted" style={{ fontSize: 'var(--font-sm)' }}>Devise</span>
          <p style={{ margin: 0 }}>Dollar canadien (CAD)</p>
        </div>
      </div>

      <div className="card">
        <h2>Apparence</h2>
        <fieldset className="field">
          <legend>Thème</legend>
          <div className="segmented">
            {THEMES.map(([val, label]) => (
              <label key={val}>
                <input type="radio" name="theme" value={val} defaultChecked={v.theme === val} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="card">
        <h2>Rappels</h2>
        <p className="faint" style={{ margin: 0, fontSize: 'var(--font-xs)' }}>Un rappel de bilan n’est envoyé que si le bilan n’est pas encore fait. Tous les rappels arrivent aussi dans <a href="/notifications">Rappels</a>.</p>
        <div className="row2">
          <div className="field">
            <label htmlFor="morning_time">Bilan du matin</label>
            <input id="morning_time" name="morning_time" type="time" step={900} defaultValue={v.morning_time.slice(0, 5)} required />
            <label className="check"><input type="checkbox" name="morning_enabled" defaultChecked={v.morning_enabled} />Me le rappeler</label>
          </div>
          <div className="field">
            <label htmlFor="evening_time">Bilan du soir</label>
            <input id="evening_time" name="evening_time" type="time" step={900} defaultValue={v.evening_time.slice(0, 5)} required />
            <label className="check"><input type="checkbox" name="evening_enabled" defaultChecked={v.evening_enabled} />Me le rappeler</label>
          </div>
        </div>
        <label className="check"><input type="checkbox" name="task_reminders" defaultChecked={v.task_reminders} />Rappels de tâches</label>
        <label className="check"><input type="checkbox" name="weekly_report" defaultChecked={v.weekly_report} />Rapport de la semaine</label>
        <label className="check"><input type="checkbox" name="monthly_report" defaultChecked={v.monthly_report} />Rapport du mois</label>
        <label className="check"><input type="checkbox" name="bill_reminders" defaultChecked={v.bill_reminders} />Paiements récurrents prévus demain</label>
        <label className="check"><input type="checkbox" name="budget_alerts" defaultChecked={v.budget_alerts} />Budget du mois dépassé</label>
        <label className="check"><input type="checkbox" name="goal_reminders" defaultChecked={v.goal_reminders} />Échéance d’objectif dans 7 jours</label>
        <fieldset className="field" style={{ marginTop: 'var(--space-2)' }}>
          <legend>Par où</legend>
          <label className="check"><input type="checkbox" name="push_enabled" defaultChecked={v.push_enabled} />Notifications sur le téléphone (app mobile)</label>
          <label className="check"><input type="checkbox" name="email_enabled" defaultChecked={v.email_enabled} />Courriel à {v.email || 'mon adresse'}</label>
        </fieldset>
      </div>

      <div><button className="primary" type="submit">Enregistrer</button></div>
    </form>
  );
}
