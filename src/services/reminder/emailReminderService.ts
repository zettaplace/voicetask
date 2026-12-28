import { Platform } from 'react-native';
import { AppSettings, ReminderDeliveryLog, Task } from '../../types/task';
import {
  formatReminderDateTime,
  formatReminderRuleSummary,
  getDueBadgeInfo,
  getNextReminderDate,
} from './reminderCalculator';

export interface EmailReminderPayload {
  to: string;
  subject: string;
  bodyText: string;
}

export function buildReminderEmailPayload(
  task: Task,
  recipientEmail: string
): EmailReminderPayload {
  const dueBadge = getDueBadgeInfo(task.dueDate);
  const nextReminder = getNextReminderDate(task, new Date());
  const ruleSummary = formatReminderRuleSummary(task.reminder);

  const subject = `[VoiceTask リマインド] ${task.title}（期限: ${dueBadge.formattedDate}）`;
  const bodyLines = [
    `VoiceTask からの自動リマインダーです。`,
    ``,
    `■ タスク名: ${task.title}`,
    `■ 期限日: ${task.dueDate} (${dueBadge.formattedDate} / ${dueBadge.label})${task.dueTime ? ` ${task.dueTime}` : ''}`,
    task.notes ? `■ メモ: ${task.notes}` : null,
    `■ リマインド設定: ${ruleSummary}`,
    `■ 次回リマインド予定: ${formatReminderDateTime(nextReminder)}`,
    ``,
    `アプリでタスクを「完了」にすると、今後のリマインダーは自動的に停止されます。`,
  ].filter((line): line is string => line !== null);

  return {
    to: recipientEmail,
    subject,
    bodyText: bodyLines.join('\n'),
  };
}

function encodeUtf8Base64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeaderUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return `=?UTF-8?B?${base64}?=`;
}

async function sendViaGmailApi(
  payload: EmailReminderPayload,
  accessToken: string
): Promise<void> {
  const rawMessage = [
    `To: ${payload.to}`,
    `Subject: ${encodeMimeHeaderUtf8(payload.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    payload.bodyText,
  ].join('\r\n');

  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: encodeUtf8Base64Url(rawMessage),
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gmail API 送信失敗 (${response.status}): ${errText}`);
  }
}

async function sendViaBackendServer(
  task: Task,
  payload: EmailReminderPayload,
  backendUrl: string
): Promise<boolean> {
  try {
    const endpoint = `${backendUrl.replace(/\/+$/, '')}/api/reminders/send-email`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId: task.id,
        to: payload.to,
        subject: payload.subject,
        text: payload.bodyText,
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * メールリマインダーを送信します。
 * 優先順位:
 *  1. モックモードON時はローカルモック送信ログとして即時記録（安全に動作確認可能）
 *  2. 実運用モード時: リマインダー配信バックエンド → Gmail API 直接送信 の順に実行
 */
export async function sendEmailReminder(
  task: Task,
  settings: AppSettings
): Promise<ReminderDeliveryLog> {
  const recipient = settings.reminderEmail || settings.googleAccountEmail || 'user@example.com';
  const payload = buildReminderEmailPayload(task, recipient);

  if (settings.mockMode) {
    return {
      id: `log-email-${Date.now()}`,
      taskId: task.id,
      taskTitle: task.title,
      channel: 'email',
      status: 'mock_sent',
      sentAt: new Date().toISOString(),
      recipient,
      message: `件名: ${payload.subject}（モックモードで送信記録）`,
    };
  }

  // 1) 外部配信サーバーが設定されている場合のみ経由を試行（スマホ実機で localhost はスキップして高速に Gmail API へ）
  const isLocalhostUrl = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(
    settings.backendUrl || ''
  );
  if (settings.backendUrl && !(Platform.OS !== 'web' && isLocalhostUrl)) {
    const ok = await sendViaBackendServer(task, payload, settings.backendUrl);
    if (ok) {
      return {
        id: `log-email-${Date.now()}`,
        taskId: task.id,
        taskTitle: task.title,
        channel: 'email',
        status: 'sent',
        sentAt: new Date().toISOString(),
        recipient,
        message: `配信サーバー経由でメール送信完了: ${payload.subject}`,
      };
    }
  }

  // 2) Gmail API 直接送信を試行
  if (settings.googleAccessToken) {
    try {
      await sendViaGmailApi(payload, settings.googleAccessToken);
      return {
        id: `log-email-${Date.now()}`,
        taskId: task.id,
        taskTitle: task.title,
        channel: 'email',
        status: 'sent',
        sentAt: new Date().toISOString(),
        recipient,
        message: `Gmail API 経由でメール送信完了: ${payload.subject}`,
      };
    } catch (error) {
      return {
        id: `log-email-${Date.now()}`,
        taskId: task.id,
        taskTitle: task.title,
        channel: 'email',
        status: 'failed',
        sentAt: new Date().toISOString(),
        recipient,
        message: error instanceof Error ? error.message : 'Gmail API メール送信失敗',
      };
    }
  }

  return {
    id: `log-email-${Date.now()}`,
    taskId: task.id,
    taskTitle: task.title,
    channel: 'email',
    status: 'failed',
    sentAt: new Date().toISOString(),
    recipient,
    message: 'Google認証またはリマインダー配信サーバーが未接続のため送信できませんでした',
  };
}
