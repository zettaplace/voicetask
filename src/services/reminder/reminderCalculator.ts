import { Task, TaskReminderConfig } from '../../types/task';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;

/**
 * YYYY-MM-DD をローカルタイムゾーンの Date に変換します（UTCズレを防止）。
 */
export function parseDueDateLocal(
  dueDate: string,
  hour = 9,
  minute = 0
): Date {
  const [yStr, mStr, dStr] = dueDate.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  return new Date(y, m - 1, d, hour, minute, 0, 0);
}

/**
 * 初回リマインド日時を算出します。
 * デフォルト: 期限日の前日（daysBeforeDue = 1）の 09:00。
 */
export function getFirstReminderDate(
  dueDate: string,
  config: TaskReminderConfig
): Date {
  const base = parseDueDateLocal(dueDate, config.notifyHour, config.notifyMinute);
  base.setDate(base.getDate() - Math.max(0, config.daysBeforeDue));
  return base;
}

/**
 * タスクの今後予定されているリマインド日時一覧を算出します。
 * - タスクが完了済み（status === 'completed'）の場合は空配列（リマインダー停止）。
 * - プッシュ通知・メール通知が両方 OFF の場合も空配列。
 * - 未完了の間は初回リマインド日（デフォルト: 前日）から repeatIntervalDays 日置き（デフォルト: 2日置き）で無限継続します。
 */
export function getUpcomingReminderDates(
  task: Pick<Task, 'dueDate' | 'status' | 'reminder'>,
  now: Date = new Date(),
  maxCount = 8
): Date[] {
  if (task.status === 'completed') {
    return [];
  }
  if (!task.reminder.pushEnabled && !task.reminder.emailEnabled) {
    return [];
  }
  if (maxCount <= 0) {
    return [];
  }

  const first = getFirstReminderDate(task.dueDate, task.reminder);
  const intervalDays = Math.max(0, Math.floor(task.reminder.repeatIntervalDays));

  // 繰り返しなしの場合
  if (intervalDays === 0) {
    return first.getTime() > now.getTime() ? [first] : [];
  }

  // 最初の未来リマインド日時を O(1) で算出
  let nextDate = new Date(first.getTime());
  if (nextDate.getTime() <= now.getTime()) {
    const diffMs = now.getTime() - nextDate.getTime();
    const intervalMs = intervalDays * MS_PER_DAY;
    const steps = Math.floor(diffMs / intervalMs) + 1;
    nextDate = new Date(first.getTime());
    nextDate.setDate(nextDate.getDate() + steps * intervalDays);
    // サマータイム等の境界ズレ補正
    while (nextDate.getTime() <= now.getTime()) {
      nextDate.setDate(nextDate.getDate() + intervalDays);
    }
  }

  const results: Date[] = [];
  for (let i = 0; i < maxCount; i++) {
    const scheduled = new Date(nextDate.getTime());
    scheduled.setDate(nextDate.getDate() + i * intervalDays);
    results.push(scheduled);
  }
  return results;
}

/**
 * 次回リマインド予定日時を1件返します。完了済みまたは通知OFFなら null。
 */
export function getNextReminderDate(
  task: Pick<Task, 'dueDate' | 'status' | 'reminder'>,
  now: Date = new Date()
): Date | null {
  const upcoming = getUpcomingReminderDates(task, now, 1);
  return upcoming.length > 0 ? upcoming[0] : null;
}

/**
 * バックグラウンドジョブ／サーバー側で「現在時刻にリマインドを発火すべきか」を判定します。
 * 予定時刻から windowMinutes 以内であり、かつ同サイクル内で未送信なら true。
 */
export function isReminderDueNow(
  task: Pick<Task, 'dueDate' | 'status' | 'reminder' | 'lastRemindedAt'>,
  now: Date = new Date(),
  windowMinutes = 30
): boolean {
  if (task.status === 'completed') return false;
  if (!task.reminder.pushEnabled && !task.reminder.emailEnabled) return false;

  const first = getFirstReminderDate(task.dueDate, task.reminder);
  if (now.getTime() < first.getTime()) return false;

  const intervalDays = Math.max(0, Math.floor(task.reminder.repeatIntervalDays));
  const windowMs = windowMinutes * 60 * 1000;

  let latestScheduled: Date;
  if (intervalDays === 0) {
    latestScheduled = first;
  } else {
    const diffDays = Math.floor((now.getTime() - first.getTime()) / MS_PER_DAY);
    const cycles = Math.floor(diffDays / intervalDays);
    latestScheduled = new Date(first.getTime());
    latestScheduled.setDate(first.getDate() + cycles * intervalDays);
  }

  const elapsedSinceScheduled = now.getTime() - latestScheduled.getTime();
  if (elapsedSinceScheduled < 0 || elapsedSinceScheduled > windowMs) {
    return false;
  }

  if (task.lastRemindedAt) {
    const lastSent = new Date(task.lastRemindedAt).getTime();
    // すでにこの予定時刻以降に送信済みなら重複送信しない
    if (lastSent >= latestScheduled.getTime()) {
      return false;
    }
  }

  return true;
}

export interface DueBadgeInfo {
  label: string;
  formattedDate: string;
  urgency: 'overdue' | 'today' | 'tomorrow' | 'soon' | 'normal';
  daysRemaining: number;
}

/**
 * 期限日の相対ラベル（「今日」「明日」「あと3日」「2日超過」など）を生成します。
 */
export function getDueBadgeInfo(dueDate: string, now: Date = new Date()): DueBadgeInfo {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueStart = parseDueDateLocal(dueDate, 0, 0);
  const diffDays = Math.round((dueStart.getTime() - todayStart.getTime()) / MS_PER_DAY);

  const m = dueStart.getMonth() + 1;
  const d = dueStart.getDate();
  const dow = WEEKDAYS_JA[dueStart.getDay()];
  const formattedDate = `${m}月${d}日(${dow})`;

  if (diffDays < 0) {
    return {
      label: `${Math.abs(diffDays)}日超過`,
      formattedDate,
      urgency: 'overdue',
      daysRemaining: diffDays,
    };
  }
  if (diffDays === 0) {
    return {
      label: '今日まで',
      formattedDate,
      urgency: 'today',
      daysRemaining: 0,
    };
  }
  if (diffDays === 1) {
    return {
      label: '明日まで',
      formattedDate,
      urgency: 'tomorrow',
      daysRemaining: 1,
    };
  }
  if (diffDays <= 3) {
    return {
      label: `あと${diffDays}日`,
      formattedDate,
      urgency: 'soon',
      daysRemaining: diffDays,
    };
  }
  return {
    label: `あと${diffDays}日`,
    formattedDate,
    urgency: 'normal',
    daysRemaining: diffDays,
  };
}

export function formatReminderDateTime(date: Date | null): string {
  if (!date) return '予定なし';
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const dow = WEEKDAYS_JA[date.getDay()];
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${m}/${d}(${dow}) ${hh}:${mm}`;
}

export function formatReminderRuleSummary(config: TaskReminderConfig): string {
  const startLabel =
    config.daysBeforeDue === 0
      ? '期限当日'
      : config.daysBeforeDue === 1
        ? '期限の前日'
        : `期限の${config.daysBeforeDue}日前`;

  const repeatLabel =
    config.repeatIntervalDays === 0
      ? '1回のみ'
      : config.repeatIntervalDays === 1
        ? '完了まで毎日'
        : `完了まで${config.repeatIntervalDays}日置き`;

  const hh = String(config.notifyHour).padStart(2, '0');
  const mm = String(config.notifyMinute).padStart(2, '0');

  return `${startLabel} ${hh}:${mm}〜 ・ ${repeatLabel}`;
}
