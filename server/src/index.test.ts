import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AddressInfo } from 'node:net';
import { createReminderServer, ReminderServerInstance } from './index';
import { DEFAULT_REMINDER_CONFIG, Task } from '../../src/types/task';

describe('リマインダー配信バックエンドサーバー (server/src/index.ts)', () => {
  let instance: ReminderServerInstance;
  let baseUrl: string;

  beforeAll(async () => {
    instance = createReminderServer();
    await new Promise<void>((resolve) => {
      instance.server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = instance.server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => instance.server.close(() => resolve()));
  });

  it('ヘルスチェックとメールテスト送信・ログ取得が正常に動作する', async () => {
    const health = await fetch(`${baseUrl}/health`).then((r) => r.json());
    expect(health.status).toBe('ok');
    expect(health.service).toBe('voicetask-reminder-server');

    const sendRes = await fetch(`${baseUrl}/api/reminders/send-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId: 'srv-test-1',
        to: 'demo@example.com',
        subject: '[VoiceTask] テスト送信',
        text: 'リマインダー動作確認メール',
      }),
    }).then((r) => r.json());

    expect(sendRes.ok).toBe(true);
    expect(sendRes.log.status).toBe('mock_sent');

    const logsRes = await fetch(`${baseUrl}/api/reminders/logs`).then((r) => r.json());
    expect(logsRes.logs.length).toBeGreaterThanOrEqual(1);
    expect(logsRes.logs[0].to).toBe('demo@example.com');
  });

  it('同期された未完了タスクの期限前日リマインドを自動検知し、完了後は停止する', async () => {
    const task: Task = {
      id: 'srv-sync-1',
      title: 'サーバー定期配信テスト',
      notes: '',
      dueDate: '2026-12-26',
      dueTime: null,
      status: 'pending',
      completedAt: null,
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
      source: 'voice',
      rawInput: '12月26日までにサーバー定期配信テスト',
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
    };

    const syncRes = await fetch(`${baseUrl}/api/tasks/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task, recipientEmail: 'user@example.com' }),
    }).then((r) => r.json());
    expect(syncRes.ok).toBe(true);

    // 期限前日(12/25)の 09:05 にスキャン → 送信される
    const firstScan = await instance.runScheduledReminderScan(
      new Date(2026, 11, 25, 9, 5, 0)
    );
    expect(firstScan.sent).toBe(1);

    // 同じ時間帯に再スキャン → 重複送信されない
    const dupScan = await instance.runScheduledReminderScan(
      new Date(2026, 11, 25, 9, 10, 0)
    );
    expect(dupScan.sent).toBe(0);

    // 2日後(12/27)の 09:05 にスキャン → 未完了なので再送される
    const repeatScan = await instance.runScheduledReminderScan(
      new Date(2026, 11, 27, 9, 5, 0)
    );
    expect(repeatScan.sent).toBe(1);

    // タスクを完了に同期 → 以降の定期スキャンでは対象外（停止）
    await fetch(`${baseUrl}/api/tasks/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task: { ...task, status: 'completed', completedAt: '2026-12-27T12:00:00.000Z' },
        recipientEmail: 'user@example.com',
      }),
    });

    const afterComplete = await instance.runScheduledReminderScan(
      new Date(2026, 11, 29, 9, 5, 0)
    );
    expect(afterComplete.scanned).toBe(0);
    expect(afterComplete.sent).toBe(0);
  });
});
