import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { resolveValidGoogleAccessToken } from '../services/google/googleAuthService';
import {
  createGoogleTask,
  deleteGoogleTask,
  fetchGoogleTasks,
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
import { getDueBadgeInfo } from '../services/reminder/reminderCalculator';

export type TaskFilter = 'pending' | 'urgent' | 'completed' | 'all';

interface TaskContextValue {
  tasks: Task[];
  filteredTasks: Task[];
  filter: TaskFilter;
  setFilter: (filter: TaskFilter) => void;
  settings: AppSettings;
  deliveryLogs: ReminderDeliveryLog[];
  theme: ThemePalette;
  isLoading: boolean;
  isSyncingGoogle: boolean;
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
  resyncTasksToGoogle: (options?: { silent?: boolean }) => Promise<void>;
  syncTaskToBackend: (task: Task) => Promise<void>;
}

const TaskContext = createContext<TaskContextValue | null>(null);

const AUTO_SYNC_INTERVAL_MS = 2 * 60 * 1000; // フォアグラウンド中 2 分おきに自動同期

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
  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const tasksRef = useRef<Task[]>([]);
  const settingsRef = useRef<AppSettings>(settings);
  const isSyncingRef = useRef(false);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  /**
   * 有効な Google アクセストークンを取得します。
   * 期限切れ間近または期限切れの場合、リフレッシュトークンがあればサイレント自動更新して保存します。
   */
  const getFreshAccessToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    const currentSettings = settingsRef.current;
    const resolved = await resolveValidGoogleAccessToken(currentSettings, forceRefresh);
    if (resolved.refreshed) {
      const updatedSettings: AppSettings = {
        ...settingsRef.current,
        googleAccessToken: resolved.refreshed.accessToken,
        googleTokenExpiresAt: resolved.refreshed.expiresAt,
        googleRefreshToken:
          resolved.refreshed.refreshToken ?? settingsRef.current.googleRefreshToken,
        googleConnected: true,
      };
      settingsRef.current = updatedSettings;
      setSettings(updatedSettings);
      await saveSettings(updatedSettings);
    }
    return resolved.accessToken;
  }, []);

  /**
   * Google Tasks との常時自動双方向同期：
   * 1) ローカルの未同期・エラータスクを Google Tasks へ自動プッシュ
   * 2) Google Tasks 側（Google カレンダー / Google ToDo）での完了・編集変更をアプリへ自動反映
   */
  const resyncTasksToGoogle = useCallback(
    async (options: { silent?: boolean } = {}) => {
      const silent = options.silent ?? false;
      const currentSettings = settingsRef.current;

      if (currentSettings.mockMode) {
        if (!silent) {
          showToast('モックモードを OFF にして Google ログイン後に同期してください');
        }
        return;
      }

      if (isSyncingRef.current) return;
      isSyncingRef.current = true;
      setIsSyncingGoogle(true);

      try {
        let accessToken = await getFreshAccessToken(false);
        if (!accessToken) {
          if (!silent) {
            showToast('先に設定画面から Google アカウントへログインしてください');
          }
          return;
        }

        const currentTasks = tasksRef.current;
        const pushTargets = currentTasks.filter(
          (t) =>
            t.sync.status !== 'synced' ||
            !t.sync.googleTaskId ||
            t.sync.googleTaskId.startsWith('mock-gtask-')
        );

        let pushedCount = 0;
        let pulledChangeCount = 0;
        let firstError: string | null = null;
        const updatedMap = new Map<string, Task>();

        // 1) 未同期タスクを Google Tasks へ自動プッシュ
        for (const task of pushTargets) {
          let syncInfo = await updateGoogleTask(task, {
            accessToken,
            taskListId: currentSettings.googleTaskListId,
            mockMode: false,
          });

          // 401 ならリフレッシュトークンで自動再試行
          if (
            syncInfo.status === 'error' &&
            syncInfo.errorMessage?.includes('認証期限') &&
            settingsRef.current.googleRefreshToken
          ) {
            const retriedToken = await getFreshAccessToken(true);
            if (retriedToken) {
              accessToken = retriedToken;
              syncInfo = await updateGoogleTask(task, {
                accessToken,
                taskListId: currentSettings.googleTaskListId,
                mockMode: false,
              });
            }
          }

          if (syncInfo.status === 'synced') {
            pushedCount += 1;
          } else if (!firstError && syncInfo.errorMessage) {
            firstError = syncInfo.errorMessage;
          }
          updatedMap.set(task.id, { ...task, sync: syncInfo });
        }

        // 2) Google Tasks 側の最新状態を取り込み（Google カレンダー上で完了・変更された内容を反映）
        let remoteRes = await fetchGoogleTasks({
          accessToken,
          taskListId: currentSettings.googleTaskListId,
          mockMode: false,
        });

        if (remoteRes.unauthorized && settingsRef.current.googleRefreshToken) {
          const retriedToken = await getFreshAccessToken(true);
          if (retriedToken) {
            accessToken = retriedToken;
            remoteRes = await fetchGoogleTasks({
              accessToken,
              taskListId: currentSettings.googleTaskListId,
              mockMode: false,
            });
          }
        }

        const mergedTasks = currentTasks.map((t) => updatedMap.get(t.id) ?? t);

        if (remoteRes.ok) {
          const remoteById = new Map(remoteRes.items.map((r) => [r.googleTaskId, r]));
          const knownGoogleIds = new Set<string>();

          for (let i = 0; i < mergedTasks.length; i++) {
            const localTask = mergedTasks[i];
            const gid = localTask.sync.googleTaskId;
            if (!gid || gid.startsWith('mock-gtask-')) continue;
            knownGoogleIds.add(gid);

            const remote = remoteById.get(gid);
            if (!remote) continue;

            const remoteUpdatedMs = remote.updatedAt ? Date.parse(remote.updatedAt) : 0;
            const localUpdatedMs = Date.parse(localTask.updatedAt || '0');

            // Google 側の方が新しい更新（完了切替やタイトル変更）があれば反映
            if (
              remoteUpdatedMs > localUpdatedMs + 2000 &&
              (remote.status !== localTask.status ||
                remote.title !== localTask.title ||
                (remote.dueDate && remote.dueDate !== localTask.dueDate))
            ) {
              let scheduledNotificationIds = localTask.scheduledNotificationIds;
              if (remote.status === 'completed' && localTask.status !== 'completed') {
                await cancelTaskNotifications(localTask.scheduledNotificationIds);
                scheduledNotificationIds = [];
              }
              mergedTasks[i] = {
                ...localTask,
                title: remote.title,
                dueDate: remote.dueDate ?? localTask.dueDate,
                status: remote.status,
                completedAt:
                  remote.status === 'completed'
                    ? remote.completedAt ?? new Date().toISOString()
                    : null,
                updatedAt: remote.updatedAt ?? new Date().toISOString(),
                scheduledNotificationIds,
                sync: {
                  ...localTask.sync,
                  status: 'synced',
                  lastSyncedAt: new Date().toISOString(),
                  errorMessage: null,
                },
              };
              pulledChangeCount += 1;
            }
          }

          // Google カレンダー / Google ToDo 側で新しく追加された未完了タスクを取り込む
          for (const remote of remoteRes.items) {
            if (knownGoogleIds.has(remote.googleTaskId)) continue;
            if (remote.status === 'completed' || !remote.dueDate) continue;

            const nowIso = new Date().toISOString();
            const importedTask: Task = {
              id: `gtask-${remote.googleTaskId}`,
              title: remote.title,
              notes: remote.notes,
              dueDate: remote.dueDate,
              dueTime: null,
              status: remote.status,
              completedAt: remote.completedAt,
              createdAt: remote.updatedAt ?? nowIso,
              updatedAt: remote.updatedAt ?? nowIso,
              source: 'text',
              rawInput: remote.title,
              reminder: { ...settingsRef.current.defaultReminder },
              scheduledNotificationIds: [],
              lastRemindedAt: null,
              sync: {
                provider: 'google_tasks',
                googleTaskId: remote.googleTaskId,
                googleTaskListId: currentSettings.googleTaskListId,
                status: 'synced',
                lastSyncedAt: nowIso,
                errorMessage: null,
              },
            };
            const notifIds = await syncTaskNotifications(importedTask);
            importedTask.scheduledNotificationIds = notifIds;
            mergedTasks.unshift(importedTask);
            pulledChangeCount += 1;
          }
        } else if (!firstError && remoteRes.errorMessage) {
          firstError = remoteRes.errorMessage;
        }

        if (pushedCount > 0 || pulledChangeCount > 0 || updatedMap.size > 0) {
          tasksRef.current = mergedTasks;
          setTasks(mergedTasks);
          await saveTasks(mergedTasks);
        }

        if (!firstError) {
          const syncedAt = new Date().toISOString();
          const nextSettings: AppSettings = {
            ...settingsRef.current,
            lastGoogleSyncAt: syncedAt,
          };
          settingsRef.current = nextSettings;
          setSettings(nextSettings);
          await saveSettings(nextSettings);
        }

        if (!silent) {
          if (firstError) {
            showToast(`同期エラー: ${firstError}`);
          } else if (pushedCount > 0 || pulledChangeCount > 0) {
            showToast(
              `Google Tasks と同期完了（送信${pushedCount}件 / 受信${pulledChangeCount}件）`
            );
          } else {
            showToast('Google Tasks は最新の状態です');
          }
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncingGoogle(false);
      }
    },
    [getFreshAccessToken, showToast]
  );

  // 初期データ読み込みと通知・バックグラウンドタスク・自動同期のセットアップ
  useEffect(() => {
    let active = true;
    (async () => {
      const [loadedTasks, loadedSettings, loadedLogs] = await Promise.all([
        loadTasks(),
        loadSettings(),
        loadDeliveryLogs(),
      ]);

      if (!active) return;
      tasksRef.current = loadedTasks;
      settingsRef.current = loadedSettings;
      setTasks(loadedTasks);
      setSettings(loadedSettings);
      setDeliveryLogs(loadedLogs);
      setIsLoading(false);

      await initializeNotifications();
      if (loadedSettings.backgroundFetchEnabled) {
        await registerBackgroundReminderTask();
      }

      // 起動時に Google 接続済みなら即座にサイレント自動同期
      if (
        !loadedSettings.mockMode &&
        (loadedSettings.googleAccessToken || loadedSettings.googleRefreshToken)
      ) {
        resyncTasksToGoogle({ silent: true }).catch(() => undefined);
      }
    })();

    return () => {
      active = false;
    };
  }, [resyncTasksToGoogle]);

  // Google ログイン完了直後に自動で同期を実行
  const prevTokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (isLoading) return;
    const token = settings.googleAccessToken;
    if (!settings.mockMode && token && token !== prevTokenRef.current) {
      prevTokenRef.current = token;
      resyncTasksToGoogle({ silent: true }).catch(() => undefined);
    } else if (!token) {
      prevTokenRef.current = null;
    }
  }, [isLoading, resyncTasksToGoogle, settings.googleAccessToken, settings.mockMode]);

  // フォアグラウンド復帰時 & 2分おきの常時自動同期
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

        if (
          !settingsRef.current.mockMode &&
          (settingsRef.current.googleAccessToken || settingsRef.current.googleRefreshToken)
        ) {
          resyncTasksToGoogle({ silent: true }).catch(() => undefined);
        }
      }
    });

    const intervalId = setInterval(() => {
      if (
        !settingsRef.current.mockMode &&
        (settingsRef.current.googleAccessToken || settingsRef.current.googleRefreshToken)
      ) {
        resyncTasksToGoogle({ silent: true }).catch(() => undefined);
      }
    }, AUTO_SYNC_INTERVAL_MS);

    return () => {
      subscription.remove();
      clearInterval(intervalId);
    };
  }, [resyncTasksToGoogle]);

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

      const freshToken = settings.mockMode ? null : await getFreshAccessToken(false);

      // Google Tasks 同期 & ローカル通知予約
      const [syncInfo, scheduledIds] = await Promise.all([
        createGoogleTask(draftTask, {
          accessToken: freshToken,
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
    [getFreshAccessToken, settings, showToast, syncTaskToBackend]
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

      const freshToken = settings.mockMode ? null : await getFreshAccessToken(false);
      const syncInfo = await updateGoogleTask(updatedBase, {
        accessToken: freshToken,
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
    [getFreshAccessToken, settings, showToast, syncTaskToBackend, tasks]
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

      const freshToken = settings.mockMode ? null : await getFreshAccessToken(false);
      const [scheduledIds, syncInfo] = await Promise.all([
        syncTaskNotifications(updatedBase),
        updateGoogleTask(updatedBase, {
          accessToken: freshToken,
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
    [getFreshAccessToken, settings, showToast, syncTaskToBackend, tasks]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;

      const freshToken = settings.mockMode ? null : await getFreshAccessToken(false);
      await Promise.all([
        cancelTaskNotifications(target.scheduledNotificationIds),
        deleteGoogleTask(target, {
          accessToken: freshToken,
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
    [getFreshAccessToken, settings, showToast, tasks]
  );

  const sendTestReminder = useCallback(
    async (taskId: string, channel: 'push' | 'email') => {
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;

      let effectiveSettings = settings;
      if (channel === 'email' && !settings.mockMode) {
        const freshToken = await getFreshAccessToken(false);
        effectiveSettings = { ...settingsRef.current, googleAccessToken: freshToken };
      }

      const log =
        channel === 'push'
          ? await sendTestPushNotification(target)
          : await sendEmailReminder(target, effectiveSettings);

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
    [getFreshAccessToken, settings, showToast, tasks]
  );

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next: AppSettings = {
      ...settingsRef.current,
      ...patch,
      defaultReminder: patch.defaultReminder
        ? { ...settingsRef.current.defaultReminder, ...patch.defaultReminder }
        : settingsRef.current.defaultReminder,
    };
    settingsRef.current = next;
    setSettings(next);
    await saveSettings(next);

    if (patch.backgroundFetchEnabled !== undefined) {
      if (patch.backgroundFetchEnabled) {
        await registerBackgroundReminderTask();
      } else {
        await unregisterBackgroundReminderTask();
      }
    }
  }, []);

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
      if (filter === 'urgent') {
        return t.status === 'pending' && getDueBadgeInfo(t.dueDate).daysRemaining <= 1;
      }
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
    isSyncingGoogle,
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
