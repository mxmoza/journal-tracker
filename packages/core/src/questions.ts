/** Questions dynamiques : une question s'affiche si sa condition show_if est remplie. */
export type Answer = boolean | number | string | null | undefined;

export type ShowIf =
  | { question: string; equals: Answer }
  | { question: string; gte: number }
  | { question: string; lte: number }
  | { all: ShowIf[] }
  | { any: ShowIf[] };

export function isVisible(showIf: ShowIf | null | undefined, answers: Record<string, Answer>): boolean {
  if (!showIf) return true;
  if ('all' in showIf) return showIf.all.every((c) => isVisible(c, answers));
  if ('any' in showIf) return showIf.any.some((c) => isVisible(c, answers));
  const v = answers[showIf.question];
  if ('equals' in showIf) return v === showIf.equals;
  if (typeof v !== 'number') return false;
  if ('gte' in showIf) return v >= showIf.gte;
  return v <= showIf.lte;
}

export function visibleQuestions<Q extends { key: string; show_if?: ShowIf | null }>(qs: Q[], answers: Record<string, Answer>): Q[] {
  return qs.filter((q) => isVisible(q.show_if, answers));
}
