type FA = (form: FormData) => Promise<void>;

/** Tes données : export complet et suppression définitive du compte. */
export function DataControls({ deleteAccount }: { deleteAccount: FA }) {
  return (
    <section className="card" style={{ maxWidth: 560, marginTop: 'var(--space-6)', display: 'grid', gap: 'var(--space-3)' }} aria-labelledby="data-h">
      <h2 id="data-h">Tes données</h2>
      <p className="muted">Télécharge tout ce que LIFE OS garde sur toi : bilans, finances, santé, tâches, objectifs et rappels, en un fichier JSON.</p>
      <p><a className="button-link" href="/settings/export" download>Télécharger mes données</a></p>
      <details>
        <summary className="neg">Supprimer mon compte</summary>
        <form action={deleteAccount} style={{ display: 'grid', gap: 8, marginTop: 10 }}>
          <p className="muted">Tout est effacé pour de bon : compte, historique et réglages. Ce n’est pas réversible. Pense à télécharger tes données avant.</p>
          <label htmlFor="confirm" className="muted">Tape SUPPRIMER pour confirmer</label>
          <input id="confirm" name="confirm" autoComplete="off" required pattern="SUPPRIMER" />
          <button type="submit" className="ghost neg">Supprimer définitivement</button>
        </form>
      </details>
    </section>
  );
}
