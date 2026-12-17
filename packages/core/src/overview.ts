import { type ISODate, lastNDays } from './dates';
import { type EveningCheckin, PRAYERS, allPrayersStreak, prayerRate, prayersDone, workoutStreak } from './daily';

/** Ce que renvoie la fonction SQL public.overview(date). */
export interface OverviewRaw {
  today: ISODate;
  checkins_today: ('morning' | 'evening')[];
  evening_checkins: EveningCheckin[];
  tasks_open: { id: string; title: string; priority: number; due_date: ISODate | null }[];
  tasks_overdue: number;
  tasks_due_today: number;
  tasks_done_today: number;
  month_income_cents: number;
  month_expense_cents: number;
  accounts_count: number;
  net_worth_cents: number | null;
  weight: { date: ISODate; kg: number } | null;
  weight_30d_ago: { date: ISODate; kg: number } | null;
  goals_active: number;
  next_goal: { title: string; deadline: ISODate; current: number; target: number | null } | null;
}

export type DayDot = { date: ISODate; state: 'none' | 'partial' | 'full'; done: number };

/**
 * Prépare l'aperçu. Chaque chiffre est soit calculé à partir des lignes reçues,
 * soit null quand il n'y a pas de données : l'écran affiche alors un état vide.
 */
export function overviewModel(raw: OverviewRaw) {
  const today = raw.today;
  const ev = raw.evening_checkins;
  const byDate = new Map(ev.map((c) => [c.date, c]));
  const week: DayDot[] = lastNDays(today, 7).map((date) => {
    const c = byDate.get(date);
    const done = c ? prayersDone(c) : 0;
    return { date, done, state: !c ? 'none' : done === PRAYERS.length ? 'full' : done > 0 ? 'partial' : 'none' };
  });
  const p7 = prayerRate(ev, today, 7);
  const p30 = prayerRate(ev, today, 30);
  const workoutDays7 = ev.filter((c) => lastNDays(today, 7).includes(c.date) && c.workout_done === true).length;

  const weightDelta =
    raw.weight && raw.weight_30d_ago ? Math.round((Number(raw.weight.kg) - Number(raw.weight_30d_ago.kg)) * 10) / 10 : null;

  const hasMonthMoney = raw.month_income_cents !== 0 || raw.month_expense_cents !== 0;

  return {
    today,
    checkins: { morning: raw.checkins_today.includes('morning'), evening: raw.checkins_today.includes('evening') },
    prayers: {
      week,
      rate7: p7.rate,
      rate30: p30.rate,
      daysWithData30: p30.daysWithData,
      streak: ev.length ? allPrayersStreak(ev, today) : null,
    },
    workout: { days7: ev.length ? workoutDays7 : null, streak: ev.length ? workoutStreak(ev, today) : null },
    tasks: { list: raw.tasks_open, overdue: raw.tasks_overdue, dueToday: raw.tasks_due_today, doneToday: raw.tasks_done_today },
    money: {
      netWorth: raw.accounts_count > 0 ? raw.net_worth_cents ?? 0 : null,
      monthIncome: hasMonthMoney ? raw.month_income_cents : null,
      monthExpense: hasMonthMoney ? raw.month_expense_cents : null,
      monthNet: hasMonthMoney ? raw.month_income_cents - raw.month_expense_cents : null,
    },
    weight: raw.weight ? { kg: Number(raw.weight.kg), date: raw.weight.date, delta30: weightDelta } : null,
    goals: {
      active: raw.goals_active,
      next: raw.next_goal
        ? {
            ...raw.next_goal,
            progress: raw.next_goal.target ? Math.min(1, Number(raw.next_goal.current) / Number(raw.next_goal.target)) : null,
          }
        : null,
    },
  };
}

export type OverviewModel = ReturnType<typeof overviewModel>;
