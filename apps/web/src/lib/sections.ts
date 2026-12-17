/** Sections de l'app, avec la phase où chacune est construite. */
export const SECTIONS = [
  { slug: '', label: 'Aperçu', short: 'Aperçu', phase: 1, icon: 'home' },
  { slug: 'daily', label: 'Suivi quotidien', short: 'Suivi', phase: 2, icon: 'check' },
  { slug: 'finance', label: 'Finances', short: 'Finances', phase: 3, icon: 'wallet' },
  { slug: 'health', label: 'Santé', short: 'Santé', phase: 4, icon: 'heart' },
  { slug: 'productivity', label: 'Productivité', short: 'Tâches', phase: 4, icon: 'list' },
  { slug: 'goals', label: 'Objectifs', short: 'Objectifs', phase: 4, icon: 'target' },
  { slug: 'analytics', label: 'Analytique', short: 'Stats', phase: 5, icon: 'chart' },
  { slug: 'calendar', label: 'Calendrier', short: 'Agenda', phase: 4, icon: 'calendar' },
  { slug: 'settings', label: 'Paramètres', short: 'Réglages', phase: 1, icon: 'gear' },
] as const;

export type Section = (typeof SECTIONS)[number];
export const CURRENT_PHASE = 1;
/** Les 4 raccourcis de la barre du bas sur mobile ; le reste est sous « Plus ». */
export const MOBILE_PRIMARY = ['', 'daily', 'finance', 'productivity'] as const;
