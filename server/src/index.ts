import http from 'node:http';
import { Task } from '../../src/types/task';
import {
  formatReminderRuleSummary,
  getDueBadgeInfo,
  isReminderDueNow,
} from '../../src/services/reminder/reminderCalculator';

interface SyncedTaskRecord {
  task: Task;
  recipientEmail: string;
}

export interface ServerDeliveryLog {
  id: string;
  taskId: string;
  to: string;
  subject: string;
  provider: string;
  status: 'sent' | 'mock_sent' | 'failed';
  sentAt: string;
  detail: string;
}

export interface ReminderServerInstance {
  server: http.Server;
  runScheduledReminderScan: (now?: Date) => Promise<{ scanned: number; sent: number }>;
  getTaskCount: () => number;
}

function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(data));
}

export function createReminderServer(): ReminderServerInstance {
  const CHECK_INTERVAL_MINUTES = Number(process.env.REMINDER_CHECK_INTERVAL_MINUTES || 15);
  const EMAIL_PROVIDER = (process.env.EMAIL_PROVIDER || 'mock').toLowerCase();
  const EMAIL_FROM = process.env.EMAIL_FROM || 'VoiceTask <reminders@voicetask.example.com>';
  const RESEND_API_KEY = process.env.RESEND_API_KEY || '';

  const taskStore = new Map<string, SyncedTaskRecord>();
  const deliveryLogs: ServerDeliveryLog[] = [];

  async function dispatchEmail(params: {
    taskId: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<ServerDeliveryLog> {
    const nowIso = new Date().toISOString();

    if (EMAIL_PROVIDER === 'resend' && RESEND_API_KEY) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: EMAIL_FROM,
            to: [params.to],
            subject: params.subject,
            text: params.text,
          }),
        });
        if (!response.ok) {
          const err = await response.text();
          throw new Error(`Resend API (${response.status}): ${err}`);
        }
        const log: ServerDeliveryLog = {
          id: `srv-mail-${Date.now()}`,
          taskId: params.taskId,
          to: params.to,
          subject: params.subject,
          provider: 'resend',
          status: 'sent',
          sentAt: nowIso,
          detail: 'Resend API でメール送信完了',
        };
        deliveryLogs.unshift(log);
        return log;
      } catch (error) {
        const log: ServerDeliveryLog = {
          id: `srv-mail-${Date.now()}`,
          taskId: params.taskId,
          to: params.to,
          subject: params.subject,
          provider: 'resend',
          status: 'failed',
          sentAt: nowIso,
          detail: error instanceof Error ? error.message : '送信エラー',
        };
        deliveryLogs.unshift(log);
        return log;
      }
    }

    const log: ServerDeliveryLog = {
      id: `srv-mail-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      taskId: params.taskId,
      to: params.to,
      subject: params.subject,
      provider: 'mock',
      status: 'mock_sent',
      sentAt: nowIso,
      detail: 'モックモードで配信記録を作成しました',
    };
    deliveryLogs.unshift(log);
    if (deliveryLogs.length > 100) deliveryLogs.length = 100;
    return log;
  }

  async function runScheduledReminderScan(now: Date = new Date()): Promise<{
    scanned: number;
    sent: number;
  }> {
    let scanned = 0;
    let sent = 0;

    for (const [id, record] of taskStore.entries()) {
      const { task, recipientEmail } = record;
      if (task.status === 'completed' || !task.reminder.emailEnabled) {
        continue;
      }
      scanned += 1;

      if (isReminderDueNow(task, now, Math.max(CHECK_INTERVAL_MINUTES + 5, 20))) {
        const dueBadge = getDueBadgeInfo(task.dueDate, now);
        const subject = `[VoiceTask リマインド] ${task.title}（期限: ${dueBadge.formattedDate}）`;
        const text = [
          `VoiceTask 定期リマインダーサーバーからの通知です。`,
          ``,
          `■ タスク名: ${task.title}`,
          `■ 期限日: ${task.dueDate} (${dueBadge.formattedDate} / ${dueBadge.label})`,
          `■ 通知ルール: ${formatReminderRuleSummary(task.reminder)}`,
          ``,
          `アプリで「完了」を押すと、以降のリマインドは自動で停止します。`,
        ].join('\n');

        const log = await dispatchEmail({
          taskId: task.id,
          to: recipientEmail,
          subject,
          text,
        });

        if (log.status !== 'failed') {
          record.task = { ...task, lastRemindedAt: now.toISOString() };
          taskStore.set(id, record);
          sent += 1;
        }
      }
    }

    return { scanned, sent };
  }

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }

    const url = req.url ?? '/';

    try {
      if (req.method === 'GET' && url === '/health') {
        sendJson(res, 200, {
          status: 'ok',
          service: 'voicetask-reminder-server',
          emailProvider: EMAIL_PROVIDER,
          checkIntervalMinutes: CHECK_INTERVAL_MINUTES,
          syncedTaskCount: taskStore.size,
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/tasks/sync') {
        const body = await readJsonBody<{ task: Task; recipientEmail?: string }>(req);
        if (!body.task?.id) {
          sendJson(res, 400, { error: 'task.id is required' });
          return;
        }
        taskStore.set(body.task.id, {
          task: body.task,
          recipientEmail: body.recipientEmail || 'user@example.com',
        });
        sendJson(res, 200, { ok: true, syncedTaskId: body.task.id });
        return;
      }

      if (req.method === 'POST' && url === '/api/reminders/send-email') {
        const body = await readJsonBody<{
          taskId?: string;
          to: string;
          subject: string;
          text: string;
        }>(req);
        if (!body.to || !body.subject) {
          sendJson(res, 400, { error: 'to and subject are required' });
          return;
        }
        const log = await dispatchEmail({
          taskId: body.taskId ?? 'manual',
          to: body.to,
          subject: body.subject,
          text: body.text ?? '',
        });
        sendJson(res, log.status === 'failed' ? 502 : 200, {
          ok: log.status !== 'failed',
          log,
        });
        return;
      }

      if (req.method === 'POST' && url === '/api/reminders/run-check') {
        const result = await runScheduledReminderScan(new Date());
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (req.method === 'GET' && url === '/api/reminders/logs') {
        sendJson(res, 200, { logs: deliveryLogs });
        return;
      }

      sendJson(res, 404, { error: 'Not Found' });
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : 'Internal Server Error',
      });
    }
  });

  return {
    server,
    runScheduledReminderScan,
    getTaskCount: () => taskStore.size,
  };
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  !process.env.VITEST &&
  Boolean(process.argv[1]?.replace(/\\/g, '/').endsWith('server/src/index.ts'));

if (isDirectExecution) {
  const PORT = Number(process.env.SERVER_PORT || 8787);
  const CHECK_INTERVAL_MINUTES = Number(process.env.REMINDER_CHECK_INTERVAL_MINUTES || 15);
  const instance = createReminderServer();

  instance.server.listen(PORT, () => {
    console.log(
      `[VoiceTask Reminder Server] http://localhost:${PORT} で起動しました (interval=${CHECK_INTERVAL_MINUTES}m)`
    );
  });

  setInterval(() => {
    instance
      .runScheduledReminderScan(new Date())
      .then((res) => {
        if (res.sent > 0) {
          console.log(`[VoiceTask Scheduler] 点検完了: 対象${res.scanned}件 / 送信${res.sent}件`);
        }
      })
      .catch((err) => {
        console.error('[VoiceTask Scheduler] 点検エラー:', err);
      });
  }, CHECK_INTERVAL_MINUTES * 60 * 1000);
}
