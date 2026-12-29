import { Platform } from 'react-native';
import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import {
  appendDeliveryLog,
  loadSettings,
  loadTasks,
  saveSettings,
  saveTasks,
} from '../storage/storageService';
import { resolveValidGoogleAccessToken } from '../google/googleAuthService';
import { updateGoogleTask } from '../google/googleTasksService';
import { sendEmailReminder } from './emailReminderService';
import { syncTaskNotifications } from './notificationService';
import { isReminderDueNow } from './reminderCalculator';

export const BACKGROUND_REMINDER_TASK = 'VOICETASK_REMINDER_BACKGROUND_FETCH';

/**
 * 未完了タスクのリマインダー送信チェック・ローカル通知補充・Google Tasks 自動同期を行います。
 * バックグラウンドフェッチおよびフォアグラウンド復帰時の両方から呼び出せます。
 */
export async function runReminderCheckCycle(now: Date = new Date()): Promise<{
  checkedCount: number;
  triggeredCount: number;
}> {
  const [tasks, loadedSettings] = await Promise.all([loadTasks(), loadSettings()]);
  let settings = loadedSettings;
  let triggeredCount = 0;
  let mutated = false;

  // バックグラウンドでもリフレッシュトークンで Google トークンを自動更新
  let freshGoogleToken: string | null = null;
  if (!settings.mockMode && (settings.googleAccessToken || settings.googleRefreshToken)) {
    const resolved = await resolveValidGoogleAccessToken(settings, false);
    freshGoogleToken = resolved.accessToken;
    if (resolved.refreshed) {
      settings = {
        ...settings,
        googleAccessToken: resolved.refreshed.accessToken,
        googleTokenExpiresAt: resolved.refreshed.expiresAt,
        googleRefreshToken: resolved.refreshed.refreshToken ?? settings.googleRefreshToken,
      };
      await saveSettings(settings);
    }
  }

  const updatedTasks = await Promise.all(
    tasks.map(async (task) => {
      let nextTask = task;

      // 未同期タスクがあればバックグラウンドで自動同期
      if (
        !settings.mockMode &&
        freshGoogleToken &&
        (task.sync.status !== 'synced' ||
          !task.sync.googleTaskId ||
          task.sync.googleTaskId.startsWith('mock-gtask-'))
      ) {
        const syncInfo = await updateGoogleTask(task, {
          accessToken: freshGoogleToken,
          taskListId: settings.googleTaskListId,
          mockMode: false,
        });
        nextTask = { ...nextTask, sync: syncInfo };
        mutated = true;
      }

      if (nextTask.status === 'completed') {
        return nextTask;
      }

      // 予約済みローカル通知が少なくなっていれば補充（完了するまで2日置きを継続）
      if (nextTask.reminder.pushEnabled && nextTask.scheduledNotificationIds.length < 3) {
        const refreshedIds = await syncTaskNotifications(nextTask);
        nextTask = { ...nextTask, scheduledNotificationIds: refreshedIds };
        mutated = true;
      }

      // メールリマインダーの発火タイミング判定
      if (nextTask.reminder.emailEnabled && isReminderDueNow(nextTask, now, 45)) {
        const log = await sendEmailReminder(nextTask, settings);
        await appendDeliveryLog(log);
        nextTask = {
          ...nextTask,
          lastRemindedAt: now.toISOString(),
        };
        triggeredCount += 1;
        mutated = true;
      }

      return nextTask;
    })
  );

  if (mutated) {
    await saveTasks(updatedTasks);
  }

  return {
    checkedCount: tasks.filter((t) => t.status === 'pending').length,
    triggeredCount,
  };
}

// ネイティブ環境（Android / iOS）のみバックグラウンドタスクを定義
if (Platform.OS !== 'web') {
  try {
    TaskManager.defineTask(BACKGROUND_REMINDER_TASK, async () => {
      try {
        const result = await runReminderCheckCycle(new Date());
        return result.triggeredCount > 0
          ? BackgroundFetch.BackgroundFetchResult.NewData
          : BackgroundFetch.BackgroundFetchResult.NoData;
      } catch (error) {
        console.warn('[BackgroundFetch] 定期実行エラー:', error);
        return BackgroundFetch.BackgroundFetchResult.Failed;
      }
    });
  } catch (error) {
    console.warn('[BackgroundFetch] タスク定義スキップ:', error);
  }
}

/**
 * Android / iOS のバックグラウンド定期実行を登録します。
 */
export async function registerBackgroundReminderTask(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }

  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_REMINDER_TASK);
    if (!isRegistered) {
      await BackgroundFetch.registerTaskAsync(BACKGROUND_REMINDER_TASK, {
        minimumInterval: 15 * 60, // 最小 15 分間隔
        stopOnTerminate: false, // Android でアプリ終了後も継続
        startOnBoot: true, // 端末再起動後も自動再開
      });
    }
    return true;
  } catch (error) {
    console.warn('[BackgroundFetch] 登録失敗:', error);
    return false;
  }
}

export async function unregisterBackgroundReminderTask(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_REMINDER_TASK);
    if (isRegistered) {
      await BackgroundFetch.unregisterTaskAsync(BACKGROUND_REMINDER_TASK);
    }
  } catch {
    // ignore
  }
}
