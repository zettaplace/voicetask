import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, useColorScheme } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  AppSettings,
  ParsedTaskResult,
  ReminderDeliveryLog,
  Task,
  TaskInputSource,
  TaskReminderConfig,
} from '../types/task';
import { DARK_THEME, LIGHT_THEME, ThemePalette } from '../theme/colors';
import {
  appendDeliveryLog,
  createDefaultSettings,
  loadDeliveryLogs,
  loadSettings,
  loadTasks,
  saveSettings,
  saveTasks,
} from '../services/storage/storageService';
import {
  createGoogleTask,
  deleteGoogleTask,
  updateGoogleTask,
} from '../services/google/googleTasksService';
import {
  cancelTaskNotifications,
  initializeNotifications,
  sendTestPushNotification,
  syncTaskNotifications,
} from '../services/reminder/notificationService';
import { sendEmailReminder } from '../services/reminder/emailReminderService';
import {
  registerBackgroundReminderTask,
  runReminderCheckCycle,
  unregisterBackgroundReminderTask,
} from '../services/reminder/backgroundTaskService';

export type TaskFilter = 'pending' | 'all' | 'completed';

interface TaskContextValue {
  tasks: Task[];
  filteredTasks: Task[];
  filter: TaskFilter;
  setFilter: (filter: TaskFilter) => void;
  settings: AppSettings;
  deliveryLogs: ReminderDeliveryLog[];
  theme: ThemePalette;
  isLoading: boolean;
  toastMessage: string | null;
  showToast: (message: string) => void;
  addTaskFromParsed: (
    parsed: ParsedTaskResult,
    source: TaskInputSource,
    rawInput: string,
    reminderOverride?: Partial<TaskReminderConfig>
  ) => Promise<Task>;
  toggleTaskCompletion: (taskId: string) => Promise<void>;
  updateTask: (
    taskId: string,
    patch: Partial<Pick<Task, 'title' | 'notes' | 'dueDate' | 'dueTime' | 'reminder'>>
  ) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  sendTestReminder: (taskId: string, channel: 'push' | 'email') => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  triggerManualReminderCheck: () => Promise<void>;
  resyncTasksToGoogle: () => Promise<void>;
  syncTaskToBackend: (task: Task) => Promise<void>;
}

const TaskContext = createContext<TaskContextValue | null>(null);

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  }
}

function triggerSuccessHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  }
}

export function TaskProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [settings, setSettings] = useState<AppSettings>(createDefaultSettings);
  const [deliveryLogs, setDeliveryLogs] = useState<ReminderDeliveryLog[]>([]);
  const [filter, setFilter] = useState<TaskFilter>('pending');
  const [isLoading, setIsLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  // 初期データ読み込みと通知・バックグラウンドタスクのセットアップ
  useEffect(() => {
    let active = true;
    (async () => {
      const [loadedTasks, loadedSettings, loadedLogs] = await Promise.all([
        loadTasks(),
        loadSettings(),
        loadDeliveryLogs(),
      ]);

      if (!active) return;
      setTasks(loadedTasks);
      setSettings(loadedSettings);
      setDeliveryLogs(loadedLogs);
      setIsLoading(false);

      await initializeNotifications();
      if (loadedSettings.backgroundFetchEnabled) {
        await registerBackgroundReminderTask();
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // フォアグラウンド復帰時にリマインダーチェックを実行
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        runReminderCheckCycle()
          .then(async (res) => {
            if (res.triggeredCount > 0) {
              const [refreshedTasks, refreshedLogs] = await Promise.all([
                loadTasks(),
                loadDeliveryLogs(),
              ]);
              setTasks(refreshedTasks);
              setDeliveryLogs(refreshedLogs);
            }
          })
          .catch(() => undefined);
      }
    });
    return () => subscription.remove();
  }, []);

  const syncTaskToBackend = useCallback(
    async (task: Task) => {
      if (settings.mockMode || !settings.backendUrl) return;
      try {
        await fetch(`${settings.backendUrl.replace(/\/+$/, '')}/api/tasks/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task,
            recipientEmail: settings.reminderEmail || settings.googleAccountEmail,
          }),
        });
      } catch {
        // バックエンド未起動時はアプリ単体モードで継続
      }
    },
    [settings.backendUrl, settings.googleAccountEmail, settings.mockMode, settings.reminderEmail]
  );

  const addTaskFromParsed = useCallback(
    async (
      parsed: ParsedTaskResult,
      source: TaskInputSource,
      rawInput: string,
      reminderOverride?: Partial<TaskReminderConfig>
    ): Promise<Task> => {
      const nowIso = new Date().toISOString();
      const reminderConfig: TaskReminderConfig = {
        ...settings.defaultReminder,
        ...(reminderOverride ?? {}),
      };

      const draftTask: Task = {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: parsed.title.trim() || rawInput.trim(),
        notes: parsed.notes ?? '',
        dueDate: parsed.dueDate,
        dueTime: parsed.dueTime,
        status: 'pending',
        completedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        source,
        rawInput,
        reminder: reminderConfig,
        scheduledNotificationIds: [],
        lastRemindedAt: null,
        sync: {
          provider: settings.mockMode ? 'mock' : 'google_tasks',
          googleTaskId: null,
          googleTaskListId: settings.googleTaskListId,
          status: 'pending',
          lastSyncedAt: null,
        },
      };

      // Google Tasks 同期 & ローカル通知予約
      const [syncInfo, scheduledIds] = await Promise.all([
        createGoogleTask(draftTask, {
          accessToken: settings.googleAccessToken,
          taskListId: settings.googleTaskListId,
          mockMode: settings.mockMode,
        }),
        syncTaskNotifications(draftTask),
      ]);

      const finalTask: Task = {
        ...draftTask,
        sync: syncInfo,
        scheduledNotificationIds: scheduledIds,
      };

      setTasks((prev) => {
        const next = [finalTask, ...prev];
        saveTasks(next);
        return next;
      });

      syncTaskToBackend(finalTask).catch(() => undefined);
      triggerSuccessHaptic();
      showToast(
        syncInfo.status === 'synced'
          ? 'タスクを登録し Google Tasks と同期しました'
          : syncInfo.status === 'error'
            ? `タスク登録済み（Google同期エラー: ${syncInfo.errorMessage ?? '設定を確認してください'}）`
            : 'タスクを登録しリマインダーを予約しました'
      );

      return finalTask;
    },
    [settings, showToast, syncTaskToBackend]
  );

  const toggleTaskCompletion = useCallback(
    async (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;

      const isNowCompleted = target.status !== 'completed';
      const nowIso = new Date().toISOString();

      const updatedBase: Task = {
        ...target,
        status: isNowCompleted ? 'completed' : 'pending',
        completedAt: isNowCompleted ? nowIso : null,
        updatedAt: nowIso,
      };

      // 完了時は通知を完全停止、未完了へ戻した場合は再予約
      let scheduledIds: string[] = [];
      if (isNowCompleted) {
        await cancelTaskNotifications(target.scheduledNotificationIds);
        scheduledIds = [];
      } else {
        scheduledIds = await syncTaskNotifications(updatedBase);
      }

      const syncInfo = await updateGoogleTask(updatedBase, {
        accessToken: settings.googleAccessToken,
        taskListId: settings.googleTaskListId,
        mockMode: settings.mockMode,
      });

      const finalTask: Task = {
        ...updatedBase,
        scheduledNotificationIds: scheduledIds,
        sync: syncInfo,
      };

      setTasks((prev) => {
        const next = prev.map((t) => (t.id === taskId ? finalTask : t));
        saveTasks(next);
        return next;
      });

      syncTaskToBackend(finalTask).catch(() => undefined);
      triggerLightHaptic();
      showToast(
        isNowCompleted
          ? '完了にしました（リマインダー停止・Google同期済み）'
          : '未完了に戻しました（リマインダーを再開）'
      );
    },
    [settings, showToast, syncTaskToBackend, tasks]
  );

  const updateTask = useCallback(
    async (
      taskId: string,
      patch: Partial<Pick<Task, 'title' | 'notes' | 'dueDate' | 'dueTime' | 'reminder'>>
    ) => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;

      const updatedBase: Task = {
        ...target,
        ...patch,
        reminder: patch.reminder ? { ...target.reminder, ...patch.reminder } : target.reminder,
        updatedAt: new Date().toISOString(),
      };

      const [scheduledIds, syncInfo] = await Promise.all([
        syncTaskNotifications(updatedBase),
        updateGoogleTask(updatedBase, {
          accessToken: settings.googleAccessToken,
          taskListId: settings.googleTaskListId,
          mockMode: settings.mockMode,
        }),
      ]);

      const finalTask: Task = {
        ...updatedBase,
        scheduledNotificationIds: scheduledIds,
        sync: syncInfo,
      };

      setTasks((prev) => {
        const next = prev.map((t) => (t.id === taskId ? finalTask : t));
        saveTasks(next);
        return next;
      });

      syncTaskToBackend(finalTask).catch(() => undefined);
      triggerSuccessHaptic();
      showToast('タスクとリマインダー設定を更新しました');
    },
    [settings, showToast, syncTaskToBackend, tasks]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;

      await Promise.all([
        cancelTaskNotifications(target.scheduledNotificationIds),
        deleteGoogleTask(target, {
          accessToken: settings.googleAccessToken,
          taskListId: settings.googleTaskListId,
          mockMode: settings.mockMode,
        }),
      ]);

      setTasks((prev) => {
        const next = prev.filter((t) => t.id !== taskId);
        saveTasks(next);
        return next;
      });

      triggerLightHaptic();
      showToast('タスクを削除しました');
    },
    [settings, showToast, tasks]
  );

  const sendTestReminder = useCallback(
    async (taskId: string, channel: 'push' | 'email') => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;

      const log =
        channel === 'push'
          ? await sendTestPushNotification(target)
          : await sendEmailReminder(target, settings);

      const nextLogs = await appendDeliveryLog(log);
      setDeliveryLogs(nextLogs);
      triggerLightHaptic();
      showToast(
        channel === 'push'
          ? 'テストプッシュ通知を発火しました'
          : log.status === 'failed'
            ? `メール送信失敗: ${log.message}`
            : 'テストメールリマインダーを送信しました'
      );
    },
    [settings, showToast, tasks]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next: AppSettings = {
        ...settings,
        ...patch,
        defaultReminder: patch.defaultReminder
          ? { ...settings.defaultReminder, ...patch.defaultReminder }
          : settings.defaultReminder,
      };
      setSettings(next);
      await saveSettings(next);

      if (patch.backgroundFetchEnabled !== undefined) {
        if (patch.backgroundFetchEnabled) {
          await registerBackgroundReminderTask();
        } else {
          await unregisterBackgroundReminderTask();
        }
      }
    },
    [settings]
  );

  const resyncTasksToGoogle = useCallback(async () => {
    if (settings.mockMode) {
      showToast('モックモードを OFF にして Google ログイン後に同期してください');
      return;
    }
    if (!settings.googleAccessToken) {
      showToast('先に設定画面から Google アカウントへログインしてください');
      return;
    }

    const targets = tasks.filter(
      (t) =>
        t.sync.status !== 'synced' ||
        !t.sync.googleTaskId ||
        t.sync.googleTaskId.startsWith('mock-gtask-')
    );
    if (targets.length === 0) {
      showToast('すべてのタスクはすでに Google Tasks と同期済みです');
      return;
    }

    let okCount = 0;
    let firstError: string | null = null;
    const updatedMap = new Map<string, Task>();

    for (const task of targets) {
      const syncInfo = await updateGoogleTask(task, {
        accessToken: settings.googleAccessToken,
        taskListId: settings.googleTaskListId,
        mockMode: false,
      });
      if (syncInfo.status === 'synced') {
        okCount += 1;
      } else if (!firstError && syncInfo.errorMessage) {
        firstError = syncInfo.errorMessage;
      }
      updatedMap.set(task.id, { ...task, sync: syncInfo });
    }

    setTasks((prev) => {
      const next = prev.map((t) => updatedMap.get(t.id) ?? t);
      saveTasks(next);
      return next;
    });

    if (firstError) {
      showToast(`同期結果: 成功${okCount}件 / エラー: ${firstError}`);
    } else {
      showToast(`${okCount}件のタスクを Google Tasks へ同期しました`);
    }
  }, [settings, showToast, tasks]);

  const triggerManualReminderCheck = useCallback(async () => {
    const res = await runReminderCheckCycle(new Date());
    const [refreshedTasks, refreshedLogs] = await Promise.all([
      loadTasks(),
      loadDeliveryLogs(),
    ]);
    setTasks(refreshedTasks);
    setDeliveryLogs(refreshedLogs);
    showToast(
      `バックグラウンド点検完了: 未完了${res.checkedCount}件確認 / 送信${res.triggeredCount}件`
    );
  }, [showToast]);

  const theme = useMemo<ThemePalette>(() => {
    if (settings.themeMode === 'dark') return DARK_THEME;
    if (settings.themeMode === 'light') return LIGHT_THEME;
    return systemScheme === 'dark' ? DARK_THEME : LIGHT_THEME;
  }, [settings.themeMode, systemScheme]);

  const filteredTasks = useMemo(() => {
    const list = tasks.filter((t) => {
      if (filter === 'pending') return t.status === 'pending';
      if (filter === 'completed') return t.status === 'completed';
      return true;
    });

    return [...list].sort((a, b) => {
      // 未完了を上に、その後は期限日昇順
      if (a.status !== b.status) {
        return a.status === 'pending' ? -1 : 1;
      }
      if (a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [filter, tasks]);

  const value: TaskContextValue = {
    tasks,
    filteredTasks,
    filter,
    setFilter,
    settings,
    deliveryLogs,
    theme,
    isLoading,
    toastMessage,
    showToast,
    addTaskFromParsed,
    toggleTaskCompletion,
    updateTask,
    deleteTask,
    sendTestReminder,
    updateSettings,
    triggerManualReminderCheck,
    resyncTasksToGoogle,
    syncTaskToBackend,
  };

  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}

export function useTasks(): TaskContextValue {
  const ctx = useContext(TaskContext);
  if (!ctx) {
    throw new Error('useTasks must be used within TaskProvider');
  }
  return ctx;
}
