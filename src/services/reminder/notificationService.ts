import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { ReminderDeliveryLog, Task } from '../../types/task';
import {
  formatReminderDateTime,
  getDueBadgeInfo,
  getUpcomingReminderDates,
} from './reminderCalculator';

export const ANDROID_REMINDER_CHANNEL_ID = 'voicetask-reminders';

let handlerInitialized = false;

/**
 * アプリ起動時に通知ハンドラおよび Android 通知チャンネルを初期化します。
 */
export async function initializeNotifications(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return true;
  }

  if (!handlerInitialized) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    handlerInitialized = true;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(ANDROID_REMINDER_CHANNEL_ID, {
      name: 'タスクリマインダー',
      description: 'VoiceTask の期限前リマインダーと定期再通知',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 200, 250],
      lightColor: '#0284C7',
      enableVibrate: true,
      showBadge: true,
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  if (existingStatus === 'granted') {
    return true;
  }

  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

/**
 * 既存の予約済みローカル通知をすべてキャンセルします（完了時・設定変更時・削除時）。
 */
export async function cancelTaskNotifications(notificationIds: string[]): Promise<void> {
  if (Platform.OS === 'web' || notificationIds.length === 0) {
    return;
  }

  await Promise.all(
    notificationIds.map((id) =>
      Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)
    )
  );
}

/**
 * タスクの次回〜最大8回分の Android ローカル通知をスケジューリングします。
 * 完了済みまたはプッシュ通知OFFの場合は既存通知をキャンセルして空配列を返します。
 */
export async function syncTaskNotifications(task: Task): Promise<string[]> {
  await cancelTaskNotifications(task.scheduledNotificationIds);

  if (task.status === 'completed' || !task.reminder.pushEnabled) {
    return [];
  }

  const upcomingDates = getUpcomingReminderDates(task, new Date(), 8);
  if (upcomingDates.length === 0) {
    return [];
  }

  if (Platform.OS === 'web') {
    // Web プレビュー時は仮想IDを返してスケジュール状態を可視化
    return upcomingDates.map((d) => `web-notif-${task.id}-${d.getTime()}`);
  }

  const scheduledIds: string[] = [];
  const dueBadge = getDueBadgeInfo(task.dueDate);

  for (let i = 0; i < upcomingDates.length; i++) {
    const triggerDate = upcomingDates[i];
    const isFollowUp = i > 0;
    const title = isFollowUp
      ? `🔔 未完了リマインド: ${task.title}`
      : `⏰ 期限リマインド: ${task.title}`;

    const body = isFollowUp
      ? `期限 ${dueBadge.formattedDate} のタスクが未完了です。完了するまで${task.reminder.repeatIntervalDays}日置きにお知らせします。`
      : `期限は ${dueBadge.formattedDate}${task.dueTime ? ` ${task.dueTime}` : ''} です。忘れずに対応しましょう。`;

    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: true,
          data: {
            taskId: task.id,
            dueDate: task.dueDate,
            scheduledFor: triggerDate.toISOString(),
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
          channelId: Platform.OS === 'android' ? ANDROID_REMINDER_CHANNEL_ID : undefined,
        },
      });
      scheduledIds.push(id);
    } catch (error) {
      console.warn('[Notifications] 通知予約失敗:', error);
    }
  }

  return scheduledIds;
}

/**
 * テスト用の即時プッシュ通知を発火します。
 */
export async function sendTestPushNotification(task: Task): Promise<ReminderDeliveryLog> {
  const dueBadge = getDueBadgeInfo(task.dueDate);
  const message = `【テスト通知】「${task.title}」（期限: ${dueBadge.formattedDate}）`;

  if (Platform.OS !== 'web') {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `🔔 VoiceTask リマインド: ${task.title}`,
          body: `期限は ${dueBadge.formattedDate} です（次回予定: ${formatReminderDateTime(
            getUpcomingReminderDates(task, new Date(), 1)[0] ?? null
          )}）`,
          sound: true,
          data: { taskId: task.id, test: true },
        },
        trigger: null,
      });
      return {
        id: `log-push-${Date.now()}`,
        taskId: task.id,
        taskTitle: task.title,
        channel: 'push',
        status: 'sent',
        sentAt: new Date().toISOString(),
        message,
      };
    } catch (error) {
      return {
        id: `log-push-${Date.now()}`,
        taskId: task.id,
        taskTitle: task.title,
        channel: 'push',
        status: 'failed',
        sentAt: new Date().toISOString(),
        message: `${message} - エラー: ${error instanceof Error ? error.message : '送信失敗'}`,
      };
    }
  }

  return {
    id: `log-push-${Date.now()}`,
    taskId: task.id,
    taskTitle: task.title,
    channel: 'push',
    status: 'mock_sent',
    sentAt: new Date().toISOString(),
    message: `${message}（Webプレビューモック通知）`,
  };
}
