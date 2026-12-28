import { Platform } from 'react-native';
import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import {
  appendDeliveryLog,
  loadSettings,
  loadTasks,
  saveTasks,
} from '../storage/storageService';
import { sendEmailReminder } from './emailReminderService';
import { syncTaskNotifications } from './notificationService';
import { isReminderDueNow } from './reminderCalculator';

export const BACKGROUND_REMINDER_TASK = 'VOICETASK_REMINDER_BACKGROUND_FETCH';

/**
 * 未完了タスクのリマインダー送信チェックとローカル通知の補充を行います。
 * バックグラウンドフェッチおよびフォアグラウンド復帰時の両方から呼び出せます。
 */
export async function runReminderCheckCycle(now: Date = new Date()): Promise<{
  checkedCount: number;
  triggeredCount: number;
}> {
  const [tasks, settings] = await Promise.all([loadTasks(), loadSettings()]);
  let triggeredCount = 0;
  let mutated = false;

  const updatedTasks = await Promise.all(
    tasks.map(async (task) => {
      if (task.status === 'completed') {
        return task;
      }

      let nextTask = task;

      // 予約済みローカル通知が少なくなっていれば補充（完了するまで2日置きを継続）
      if (task.reminder.pushEnabled && task.scheduledNotificationIds.length < 3) {
        const refreshedIds = await syncTaskNotifications(task);
        nextTask = { ...nextTask, scheduledNotificationIds: refreshedIds };
        mutated = true;
      }

      // メールリマインダーの発火タイミング判定
      if (task.reminder.emailEnabled && isReminderDueNow(task, now, 45)) {
        const log = await sendEmailReminder(task, settings);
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
