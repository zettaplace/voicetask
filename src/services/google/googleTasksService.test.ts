import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_REMINDER_CONFIG, Task } from '../../types/task';
import {
  createGoogleTask,
  deleteGoogleTask,
  fetchGoogleTasks,
  toGoogleTasksDueRFC3339,
  updateGoogleTask,
} from './googleTasksService';

function sampleTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't-1',
    title: '見積書を提出する',
    notes: 'PDF添付',
    dueDate: '2026-12-28',
    dueTime: '17:00',
    status: 'pending',
    completedAt: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
    source: 'voice',
    rawInput: '来週の月曜までに、見積書を提出する',
    reminder: { ...DEFAULT_REMINDER_CONFIG },
    scheduledNotificationIds: [],
    lastRemindedAt: null,
    sync: {
      provider: 'google_tasks',
      googleTaskId: null,
      googleTaskListId: '@default',
      status: 'pending',
      lastSyncedAt: null,
    },
    ...overrides,
  };
}

describe('Google Tasks API クライアント (googleTasksService)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('日付を Google Tasks 互換の RFC 3339 形式へ変換する', () => {
    expect(toGoogleTasksDueRFC3339('2026-12-28')).toBe('2026-12-28T00:00:00.000Z');
  });

  it('モックモードでは外部通信せずモック同期情報を返す', async () => {
    const sync = await createGoogleTask(sampleTask(), {
      accessToken: null,
      mockMode: true,
    });
    expect(sync.provider).toBe('mock');
    expect(sync.status).toBe('mock_synced');
    expect(sync.googleTaskId).toMatch(/^mock-gtask-/);
  });

  it('実運用モードで未認証の場合はモックにせず明示的なエラーを返す', async () => {
    const sync = await createGoogleTask(sampleTask(), {
      accessToken: null,
      mockMode: false,
    });
    expect(sync.status).toBe('error');
    expect(sync.errorMessage).toContain('未ログイン');
  });

  it('実運用モードで Google Tasks API へ作成・完了同期・削除リクエストを送る', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const method = init?.method ?? 'GET';
      if (method === 'POST') {
        return new Response(
          JSON.stringify({ id: 'gtask-real-123', title: '見積書を提出する', status: 'needsAction' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (method === 'PATCH') {
        return new Response(
          JSON.stringify({ id: 'gtask-real-123', title: '見積書を提出する', status: 'completed' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(null, { status: 204 });
    });

    const created = await createGoogleTask(sampleTask(), {
      accessToken: 'fake-oauth-token',
      taskListId: '@default',
      mockMode: false,
    });
    expect(created.status).toBe('synced');
    expect(created.googleTaskId).toBe('gtask-real-123');

    const completedTask = sampleTask({
      status: 'completed',
      completedAt: '2026-12-24T09:00:00.000Z',
      sync: created,
    });
    const updated = await updateGoogleTask(completedTask, {
      accessToken: 'fake-oauth-token',
      mockMode: false,
    });
    expect(updated.status).toBe('synced');

    // PATCH ボディに status: "completed" が渡されていることを検証
    const patchCall = fetchMock.mock.calls[1];
    const patchBody = JSON.parse(String(patchCall[1]?.body));
    expect(patchBody.status).toBe('completed');

    const deleted = await deleteGoogleTask(completedTask, {
      accessToken: 'fake-oauth-token',
      mockMode: false,
    });
    expect(deleted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('fetchGoogleTasks で Google Tasks 一覧を取得し正規化できる', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'remote-1',
              title: 'Google側から追加したタスク',
              notes: 'メモ',
              due: '2026-12-30T00:00:00.000Z',
              status: 'needsAction',
              updated: '2026-12-29T01:00:00.000Z',
            },
            {
              id: 'remote-2',
              title: '削除済みタスク',
              status: 'needsAction',
              deleted: true,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await fetchGoogleTasks({
      accessToken: 'fake-token',
      taskListId: '@default',
      mockMode: false,
    });
    expect(res.ok).toBe(true);
    expect(res.items).toHaveLength(1);
    expect(res.items[0].googleTaskId).toBe('remote-1');
    expect(res.items[0].dueDate).toBe('2026-12-30');
    expect(res.items[0].status).toBe('pending');
  });
});
