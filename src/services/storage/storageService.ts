import AsyncStorage from '@react-native-async-storage/async-storage';
import { getEnvConfig } from '../../config/env';
import {
  AppSettings,
  DEFAULT_REMINDER_CONFIG,
  ReminderDeliveryLog,
  Task,
} from '../../types/task';
import { formatYYYYMMDD } from '../ai/localJapaneseParser';

const STORAGE_KEYS = {
  TASKS: '@voicetask/tasks_v1',
  SETTINGS: '@voicetask/settings_v1',
  LOGS: '@voicetask/delivery_logs_v1',
  INITIALIZED: '@voicetask/initialized_v1',
  AI_ENV_APPLIED: '@voicetask/ai_env_applied_v1',
} as const;

export function createDefaultSettings(): AppSettings {
  const env = getEnvConfig();
  return {
    themeMode: 'system',
    mockMode: env.mockMode,
    aiProvider: env.aiProvider,
    reminderEmail: env.defaultReminderEmail,
    defaultReminder: { ...DEFAULT_REMINDER_CONFIG },
    googleConnected: env.mockMode,
    googleAccountEmail: env.mockMode ? 'demo.user@gmail.com' : null,
    googleAccessToken: null,
    googleRefreshToken: null,
    googleTokenExpiresAt: null,
    lastGoogleSyncAt: null,
    googleWebClientId: env.googleWebClientId,
    googleAndroidClientId: env.googleAndroidClientId,
    googleTaskListId: env.googleTaskListId,
    backendUrl: env.reminderApiUrl,
    backgroundFetchEnabled: true,
  };
}

function addDaysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return formatYYYYMMDD(d);
}

export function createSeedTasks(): Task[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'seed-task-1',
      title: '経費精算の領収書をまとめて提出する',
      notes: '交通費と打ち合わせの飲食代をスキャンして添付',
      dueDate: addDaysFromNow(2),
      dueTime: '17:00',
      status: 'pending',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      source: 'voice',
      rawInput: '明後日の17時までに、経費精算の領収書をまとめて提出する',
      reminder: { ...DEFAULT_REMINDER_CONFIG },
      scheduledNotificationIds: [],
      lastRemindedAt: null,
      sync: {
        provider: 'mock',
        googleTaskId: 'mock-gtask-seed-1',
        googleTaskListId: '@default',
        status: 'mock_synced',
        lastSyncedAt: nowIso,
      },
    },
    {
      id: 'seed-task-2',
      title: 'クライアントへ次期プロジェクトの見積書を送付',
      notes: 'PDF化してGmailの下書きから送信',
      dueDate: addDaysFromNow(5),
      dueTime: null,
      status: 'pending',
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      source: 'text',
      rawInput: '5日後にクライアントへ次期プロジェクトの見積書を送付',
      reminder: {
        ...DEFAULT_REMINDER_CONFIG,
        daysBeforeDue: 2,
        repeatIntervalDays: 2,
      },
      scheduledNotificationIds: [],
      lastRemindedAt: null,
      sync: {
        provider: 'mock',
        googleTaskId: 'mock-gtask-seed-2',
        googleTaskListId: '@default',
        status: 'mock_synced',
        lastSyncedAt: nowIso,
      },
    },
    {
      id: 'seed-task-3',
      title: '歯医者の定期検診を予約する',
      notes: '午後の空き枠を確認',
      dueDate: addDaysFromNow(1),
      dueTime: null,
      status: 'completed',
      completedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      source: 'voice',
      rawInput: '明日までに歯医者の定期検診を予約する',
      reminder: { ...DEFAULT_REMINDER_CONFIG },
      scheduledNotificationIds: [],
      lastRemindedAt: null,
      sync: {
        provider: 'mock',
        googleTaskId: 'mock-gtask-seed-3',
        googleTaskListId: '@default',
        status: 'mock_synced',
        lastSyncedAt: nowIso,
      },
    },
  ];
}

export async function loadTasks(): Promise<Task[]> {
  try {
    const initialized = await AsyncStorage.getItem(STORAGE_KEYS.INITIALIZED);
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.TASKS);
    if (!initialized && !raw) {
      const seeds = createSeedTasks();
      await AsyncStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(seeds));
      await AsyncStorage.setItem(STORAGE_KEYS.INITIALIZED, '1');
      return seeds;
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Task[]) : [];
  } catch (error) {
    console.warn('[Storage] タスク読み込み失敗:', error);
    return [];
  }
}

export async function saveTasks(tasks: Task[]): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(tasks));
    await AsyncStorage.setItem(STORAGE_KEYS.INITIALIZED, '1');
  } catch (error) {
    console.warn('[Storage] タスク保存失敗:', error);
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const defaults = createDefaultSettings();
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    // .env で新しく外部 AI プロバイダーが設定された初回のみ自動反映する
    let resolvedAiProvider = parsed.aiProvider ?? defaults.aiProvider;
    if (defaults.aiProvider !== 'local') {
      const applied = await AsyncStorage.getItem(STORAGE_KEYS.AI_ENV_APPLIED);
      if (applied !== defaults.aiProvider) {
        resolvedAiProvider = defaults.aiProvider;
        await AsyncStorage.setItem(STORAGE_KEYS.AI_ENV_APPLIED, defaults.aiProvider);
      }
    }
    return {
      ...defaults,
      ...parsed,
      aiProvider: resolvedAiProvider,
      googleWebClientId: parsed.googleWebClientId || defaults.googleWebClientId,
      googleAndroidClientId: parsed.googleAndroidClientId || defaults.googleAndroidClientId,
      defaultReminder: {
        ...defaults.defaultReminder,
        ...(parsed.defaultReminder ?? {}),
      },
    };
  } catch (error) {
    console.warn('[Storage] 設定読み込み失敗:', error);
    return defaults;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  } catch (error) {
    console.warn('[Storage] 設定保存失敗:', error);
  }
}

export async function loadDeliveryLogs(): Promise<ReminderDeliveryLog[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.LOGS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReminderDeliveryLog[]) : [];
  } catch {
    return [];
  }
}

export async function appendDeliveryLog(log: ReminderDeliveryLog): Promise<ReminderDeliveryLog[]> {
  const existing = await loadDeliveryLogs();
  const next = [log, ...existing].slice(0, 50);
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(next));
  } catch (error) {
    console.warn('[Storage] 送信ログ保存失敗:', error);
  }
  return next;
}
