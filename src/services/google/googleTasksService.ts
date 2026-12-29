import { Task, TaskSyncInfo } from '../../types/task';

const GOOGLE_TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1';

export interface GoogleTasksClientOptions {
  accessToken: string | null;
  taskListId?: string;
  mockMode: boolean;
}

interface GoogleTaskPayload {
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
  completed?: string | null;
}

interface GoogleTaskApiResponse {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
  completed?: string;
  updated?: string;
  deleted?: boolean;
}

export interface RemoteGoogleTaskItem {
  googleTaskId: string;
  title: string;
  notes: string;
  dueDate: string | null;
  status: 'pending' | 'completed';
  completedAt: string | null;
  updatedAt: string | null;
}

/**
 * YYYY-MM-DD を Google Tasks API が要求する RFC 3339 形式（UTC 00:00:00.000Z）へ変換します。
 */
export function toGoogleTasksDueRFC3339(dueDate: string): string {
  return `${dueDate}T00:00:00.000Z`;
}

function buildGoogleTaskPayload(task: Task): GoogleTaskPayload {
  const notesLines = [
    task.notes?.trim() ? task.notes.trim() : null,
    task.dueTime ? `目標時刻: ${task.dueTime}` : null,
    `[VoiceTask] 期限${task.reminder.daysBeforeDue === 0 ? '当日' : `${task.reminder.daysBeforeDue}日前`}から${task.reminder.repeatIntervalDays === 0 ? '1回' : `${task.reminder.repeatIntervalDays}日置き`}リマインド`,
  ].filter(Boolean);

  return {
    title: task.title,
    notes: notesLines.join('\n'),
    due: toGoogleTasksDueRFC3339(task.dueDate),
    status: task.status === 'completed' ? 'completed' : 'needsAction',
    completed: task.status === 'completed' ? task.completedAt ?? new Date().toISOString() : null,
  };
}

function createMockSyncInfo(taskListId: string, existingGoogleTaskId?: string | null): TaskSyncInfo {
  return {
    provider: 'mock',
    googleTaskId: existingGoogleTaskId ?? `mock-gtask-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    googleTaskListId: taskListId,
    status: 'mock_synced',
    lastSyncedAt: new Date().toISOString(),
    errorMessage: null,
  };
}

function formatGoogleApiError(status: number, rawBody: string, actionLabel: string): string {
  if (status === 401) {
    return 'Google の認証期限が切れました。設定画面から再ログインしてください。';
  }
  if (status === 403) {
    return 'Google Tasks API への権限エラー(403)です。Google Cloud で Google Tasks API を有効化し、設定から再ログインしてください。';
  }
  return `Google Tasks ${actionLabel}失敗 (${status}): ${rawBody.slice(0, 140)}`;
}

/**
 * Google Tasks API にタスクを新規作成します。
 * モックモード時のみモック同期情報を返し、実運用モードで未ログイン時は明示的にエラーを返します。
 */
export async function createGoogleTask(
  task: Task,
  options: GoogleTasksClientOptions
): Promise<TaskSyncInfo> {
  const listId = options.taskListId || '@default';

  if (options.mockMode) {
    return createMockSyncInfo(listId, task.sync.googleTaskId);
  }

  if (!options.accessToken) {
    return {
      provider: 'google_tasks',
      googleTaskId: task.sync.googleTaskId,
      googleTaskListId: listId,
      status: 'error',
      lastSyncedAt: task.sync.lastSyncedAt,
      errorMessage: 'Google アカウントに未ログインのため未同期です。設定画面からログインしてください。',
    };
  }

  try {
    const url = `${GOOGLE_TASKS_API_BASE}/lists/${encodeURIComponent(listId)}/tasks`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildGoogleTaskPayload(task)),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(formatGoogleApiError(response.status, errorText, '作成'));
    }

    const created = (await response.json()) as GoogleTaskApiResponse;
    return {
      provider: 'google_tasks',
      googleTaskId: created.id,
      googleTaskListId: listId,
      status: 'synced',
      lastSyncedAt: new Date().toISOString(),
      errorMessage: null,
    };
  } catch (error) {
    return {
      provider: 'google_tasks',
      googleTaskId: task.sync.googleTaskId,
      googleTaskListId: listId,
      status: 'error',
      lastSyncedAt: task.sync.lastSyncedAt,
      errorMessage: error instanceof Error ? error.message : 'Google Tasks 同期エラー',
    };
  }
}

/**
 * Google Tasks API のタスク（内容・期限・完了状態）を更新同期します。
 */
export async function updateGoogleTask(
  task: Task,
  options: GoogleTasksClientOptions
): Promise<TaskSyncInfo> {
  const listId = task.sync.googleTaskListId || options.taskListId || '@default';

  if (options.mockMode) {
    return createMockSyncInfo(listId, task.sync.googleTaskId);
  }

  if (!options.accessToken) {
    return {
      provider: 'google_tasks',
      googleTaskId: task.sync.googleTaskId,
      googleTaskListId: listId,
      status: 'error',
      lastSyncedAt: task.sync.lastSyncedAt,
      errorMessage: 'Google アカウントに未ログインのため未同期です。設定画面からログインしてください。',
    };
  }

  if (!task.sync.googleTaskId || task.sync.googleTaskId.startsWith('mock-gtask-')) {
    return createGoogleTask(task, options);
  }

  try {
    const url = `${GOOGLE_TASKS_API_BASE}/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(task.sync.googleTaskId)}`;
    const response = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${options.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildGoogleTaskPayload(task)),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(formatGoogleApiError(response.status, errorText, '更新'));
    }

    const updated = (await response.json()) as GoogleTaskApiResponse;
    return {
      provider: 'google_tasks',
      googleTaskId: updated.id,
      googleTaskListId: listId,
      status: 'synced',
      lastSyncedAt: new Date().toISOString(),
      errorMessage: null,
    };
  } catch (error) {
    return {
      provider: 'google_tasks',
      googleTaskId: task.sync.googleTaskId,
      googleTaskListId: listId,
      status: 'error',
      lastSyncedAt: task.sync.lastSyncedAt,
      errorMessage: error instanceof Error ? error.message : 'Google Tasks 更新エラー',
    };
  }
}

/**
 * Google Tasks API からタスクを削除します。
 */
export async function deleteGoogleTask(
  task: Task,
  options: GoogleTasksClientOptions
): Promise<boolean> {
  if (
    options.mockMode ||
    !options.accessToken ||
    !task.sync.googleTaskId ||
    task.sync.googleTaskId.startsWith('mock-gtask-')
  ) {
    return true;
  }

  const listId = task.sync.googleTaskListId || options.taskListId || '@default';
  try {
    const url = `${GOOGLE_TASKS_API_BASE}/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(task.sync.googleTaskId)}`;
    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${options.accessToken}`,
      },
    });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}

/**
 * Google Tasks API から現在のタスク一覧を取得します（双方向自動同期用）。
 */
export async function fetchGoogleTasks(
  options: GoogleTasksClientOptions
): Promise<{
  ok: boolean;
  items: RemoteGoogleTaskItem[];
  unauthorized?: boolean;
  errorMessage?: string;
}> {
  if (options.mockMode || !options.accessToken) {
    return { ok: false, items: [] };
  }

  const listId = options.taskListId || '@default';
  try {
    const url = `${GOOGLE_TASKS_API_BASE}/lists/${encodeURIComponent(listId)}/tasks?showCompleted=true&showHidden=true&maxResults=100`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${options.accessToken}`,
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      return {
        ok: false,
        items: [],
        unauthorized: response.status === 401,
        errorMessage: formatGoogleApiError(response.status, errorText, '取得'),
      };
    }

    const data = (await response.json()) as { items?: GoogleTaskApiResponse[] };
    const items: RemoteGoogleTaskItem[] = (data.items ?? [])
      .filter((item) => !item.deleted && Boolean(item.title?.trim()))
      .map((item) => {
        const dueDate =
          typeof item.due === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.due)
            ? item.due.slice(0, 10)
            : null;
        return {
          googleTaskId: item.id,
          title: item.title.trim(),
          notes: item.notes ?? '',
          dueDate,
          status: item.status === 'completed' ? 'completed' : 'pending',
          completedAt: item.completed ?? null,
          updatedAt: item.updated ?? null,
        };
      });

    return { ok: true, items };
  } catch (error) {
    return {
      ok: false,
      items: [],
      errorMessage: error instanceof Error ? error.message : 'Google Tasks 取得エラー',
    };
  }
}
