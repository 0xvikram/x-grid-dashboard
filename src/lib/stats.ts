import { addDays, todayIn } from './dates';
import { dayTotal, type Account, type DayCounts } from './store';

export interface HeatmapPoint {
  date: string;
  count: number;
  posts: number;
  replies: number;
  reposts: number;
}

export interface Stats {
  totalPosts: number;
  totalReplies: number;
  totalReposts: number;
  total: number;
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
}

/** Dense series over the rendered window, so gaps are real zeros, not holes. */
export function toSeries(account: Account, windowDays: number): HeatmapPoint[] {
  const today = todayIn(account.timeZone);
  const points: HeatmapPoint[] = [];
  for (let i = windowDays; i >= 0; i--) {
    const date = addDays(today, -i);
    const c: DayCounts = account.days[date] ?? { posts: 0, replies: 0, reposts: 0 };
    points.push({ date, count: dayTotal(c), posts: c.posts, replies: c.replies, reposts: c.reposts });
  }
  return points;
}

export function computeStats(account: Account, windowDays: number): Stats {
  const series = toSeries(account, windowDays);
  const totals = series.reduce(
    (acc, p) => {
      acc.totalPosts += p.posts;
      acc.totalReplies += p.replies;
      acc.totalReposts += p.reposts;
      return acc;
    },
    { totalPosts: 0, totalReplies: 0, totalReposts: 0 },
  );

  const today = todayIn(account.timeZone);
  const active = (day: string) => dayTotal(account.days[day]) > 0;

  // A day that hasn't finished yet shouldn't break the streak, so start
  // counting at yesterday when today is still empty.
  let cursor = active(today) ? today : addDays(today, -1);
  let currentStreak = 0;
  while (active(cursor)) {
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  let longestStreak = 0;
  let run = 0;
  for (const p of series) {
    if (p.count > 0) {
      run += 1;
      longestStreak = Math.max(longestStreak, run);
    } else {
      run = 0;
    }
  }

  return {
    ...totals,
    total: totals.totalPosts + totals.totalReplies + totals.totalReposts,
    currentStreak,
    longestStreak,
    activeDays: series.filter((p) => p.count > 0).length,
  };
}
