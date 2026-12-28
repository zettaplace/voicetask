import { describe, expect, it } from 'vitest';
import { DEFAULT_REMINDER_CONFIG, Task } from '../../types/task';
import {
  formatReminderDateTime,
  getDueBadgeInfo,
  getFirstReminderDate,
  getNextReminderDate,
  getUpcomingReminderDates,
  isReminderDueNow,
} from './reminderCalculator';

function createTaskFixture(overrides: Partial<Task> = {}): Task {
  return {
    id: 'test-1',
    title: 'テストタスク',
    notes: '',
    dueDate: '2026-12-26',
    dueTime: null,
    status: 'pending',
    completedAt: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
    source: 'voice',
    rawInput: '12月26日までにテストタスク',
    reminder: { ...DEFAULT_REMINDER_CONFIG },
    scheduledNotificationIds: [],
    lastRemindedAt: null,
    sync: {
      provider: 'mock',
      googleTaskId: 'mock-1',
      googleTaskListId: '@default',
      status: 'mock_synced',
      lastSyncedAt: '2026-12-22T00:00:00.000Z',
    },
    ...overrides,
  };
}

describe('リマインダースケジュール計算 (reminderCalculator)', () => {
  it('デフォルト設定で「期限の前日」から「完了まで2日置き」の予定を算出する', () => {
    const task = createTaskFixture({ dueDate: '2026-12-26' });
    const now = new Date(2026, 11, 22, 10, 0, 0);

    const first = getFirstReminderDate(task.dueDate, task.reminder);
    expect(first.getFullYear()).toBe(2026);
    expect(first.getMonth()).toBe(11);
    expect(first.getDate()).toBe(25); // 前日
    expect(first.getHours()).toBe(9);

    const upcoming = getUpcomingReminderDates(task, now, 4);
    expect(upcoming.map((d) => `${d.getMonth() + 1}/${d.getDate()}`)).toEqual([
      '12/25',
      '12/27',
      '12/29',
      '12/31',
    ]);
  });

  it('初回通知日時を過ぎても未完了なら、次の2日置きサイクルを正しく返す', () => {
    const task = createTaskFixture({ dueDate: '2026-12-26' });
    // 初回(12/25 09:00)を過ぎた 12/25 12:00 時点
    const afterFirst = new Date(2026, 11, 25, 12, 0, 0);
    const next = getNextReminderDate(task, afterFirst);
    expect(next).not.toBeNull();
    expect(next!.getDate()).toBe(27);
    expect(next!.getHours()).toBe(9);
  });

  it('タスクが完了済みになるとリマインダー予定がすべて停止する', () => {
    const completedTask = createTaskFixture({
      status: 'completed',
      completedAt: '2026-12-24T10:00:00.000Z',
    });
    const now = new Date(2026, 11, 22, 10, 0, 0);

    expect(getUpcomingReminderDates(completedTask, now, 5)).toEqual([]);
    expect(getNextReminderDate(completedTask, now)).toBeNull();
    expect(isReminderDueNow(completedTask, new Date(2026, 11, 25, 9, 5, 0))).toBe(false);
  });

  it('通知タイミング（3日前）と繰り返し間隔（3日置き）のカスタマイズを反映する', () => {
    const task = createTaskFixture({
      dueDate: '2026-12-28',
      reminder: {
        ...DEFAULT_REMINDER_CONFIG,
        daysBeforeDue: 3,
        repeatIntervalDays: 3,
        notifyHour: 18,
      },
    });
    const now = new Date(2026, 11, 22, 10, 0, 0);
    const upcoming = getUpcomingReminderDates(task, now, 3);
    expect(upcoming.map((d) => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:00`)).toEqual([
      '12/25 18:00',
      '12/28 18:00',
      '12/31 18:00',
    ]);
  });

  it('繰り返しなし（repeatIntervalDays=0）は1回のみ通知する', () => {
    const task = createTaskFixture({
      dueDate: '2026-12-26',
      reminder: {
        ...DEFAULT_REMINDER_CONFIG,
        repeatIntervalDays: 0,
      },
    });
    const before = new Date(2026, 11, 22, 10, 0, 0);
    const after = new Date(2026, 11, 25, 10, 0, 0);
    expect(getUpcomingReminderDates(task, before, 5)).toHaveLength(1);
    expect(getUpcomingReminderDates(task, after, 5)).toHaveLength(0);
  });

  it('isReminderDueNow は予定時刻ウィンドウ内で未送信時のみ true を返し重複送信を防ぐ', () => {
    const task = createTaskFixture({ dueDate: '2026-12-26' }); // 初回: 12/25 09:00
    const before = new Date(2026, 11, 25, 8, 55, 0);
    const dueTime = new Date(2026, 11, 25, 9, 10, 0);

    expect(isReminderDueNow(task, before, 30)).toBe(false);
    expect(isReminderDueNow(task, dueTime, 30)).toBe(true);

    // 同サイクルで送信済みなら false
    const alreadySentTask = createTaskFixture({
      dueDate: '2026-12-26',
      lastRemindedAt: new Date(2026, 11, 25, 9, 2, 0).toISOString(),
    });
    expect(isReminderDueNow(alreadySentTask, dueTime, 30)).toBe(false);

    // 2日後の次のサイクル（12/27 09:05）には再び true
    const nextCycle = new Date(2026, 11, 27, 9, 5, 0);
    expect(isReminderDueNow(alreadySentTask, nextCycle, 30)).toBe(true);
  });

  it('期限バッジ情報とフォーマットが日本語で正しく出力される', () => {
    const now = new Date(2026, 11, 22, 10, 0, 0);
    expect(getDueBadgeInfo('2026-12-22', now).label).toBe('今日まで');
    expect(getDueBadgeInfo('2026-12-23', now).label).toBe('明日まで');
    expect(getDueBadgeInfo('2026-12-20', now).label).toBe('2日超過');
    expect(formatReminderDateTime(new Date(2026, 11, 25, 9, 0, 0))).toBe('12/25(金) 09:00');
  });
});
