export type TaskStatus = 'pending' | 'completed';

export type TaskInputSource = 'voice' | 'text';

export type ThemeMode = 'system' | 'light' | 'dark';

export type AIProvider = 'local' | 'gemini' | 'openai';

export type SyncStatus = 'synced' | 'pending' | 'error' | 'mock_synced';

export interface TaskReminderConfig {
  /** Android プッシュ通知（ローカル通知）の ON/OFF */
  pushEnabled: boolean;
  /** メール通知（Gmail API / 外部メール配信）の ON/OFF */
  emailEnabled: boolean;
  /** 期限の何日前から通知を開始するか（0: 当日, 1: 前日[デフォルト], 2: 2日前...） */
  daysBeforeDue: number;
  /** 完了するまでの繰り返し間隔（日数。0: 繰り返しなし, 1: 毎日, 2: 2日置き[デフォルト], 3: 3日置き...） */
  repeatIntervalDays: number;
  /** 通知時刻（時: 0-23、デフォルト 9） */
  notifyHour: number;
  /** 通知時刻（分: 0-59、デフォルト 0） */
  notifyMinute: number;
}

export interface TaskSyncInfo {
  provider: 'google_tasks' | 'mock';
  googleTaskId: string | null;
  googleTaskListId: string;
  status: SyncStatus;
  lastSyncedAt: string | null;
  errorMessage?: string | null;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  /** YYYY-MM-DD 形式の期限日 */
  dueDate: string;
  /** HH:mm 形式の任意時刻 */
  dueTime: string | null;
  status: TaskStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  source: TaskInputSource;
  rawInput: string;
  reminder: TaskReminderConfig;
  /** expo-notifications で予約済みの通知IDリスト */
  scheduledNotificationIds: string[];
  /** 最後にリマインド（通知またはメール）を実行した日時 ISO文字列 */
  lastRemindedAt: string | null;
  sync: TaskSyncInfo;
}

export interface ParsedTaskResult {
  title: string;
  /** YYYY-MM-DD */
  dueDate: string;
  /** HH:mm または null */
  dueTime: string | null;
  notes: string;
  extractedDateText: string | null;
  /** 0.0 〜 1.0 */
  confidence: number;
  provider: AIProvider;
  /** 日本語での解析理由・補完説明 */
  reasoning: string;
}

export interface ReminderDeliveryLog {
  id: string;
  taskId: string;
  taskTitle: string;
  channel: 'push' | 'email';
  status: 'sent' | 'mock_sent' | 'failed';
  sentAt: string;
  recipient?: string;
  message: string;
}

export interface AppSettings {
  themeMode: ThemeMode;
  mockMode: boolean;
  aiProvider: AIProvider;
  reminderEmail: string;
  defaultReminder: TaskReminderConfig;
  googleConnected: boolean;
  googleAccountEmail: string | null;
  googleAccessToken: string | null;
  googleRefreshToken: string | null;
  googleTokenExpiresAt: number | null;
  lastGoogleSyncAt: string | null;
  googleWebClientId: string;
  googleAndroidClientId: string;
  googleTaskListId: string;
  backendUrl: string;
  backgroundFetchEnabled: boolean;
}

export const DEFAULT_REMINDER_CONFIG: TaskReminderConfig = {
  pushEnabled: true,
  emailEnabled: true,
  daysBeforeDue: 1, // デフォルト: 期限の前日
  repeatIntervalDays: 2, // デフォルト: 完了まで2日置き
  notifyHour: 9,
  notifyMinute: 0,
};

export const DAYS_BEFORE_OPTIONS = [
  { label: '当日', value: 0 },
  { label: '前日', value: 1 },
  { label: '2日前', value: 2 },
  { label: '3日前', value: 3 },
  { label: '1週間前', value: 7 },
] as const;

export const REPEAT_INTERVAL_OPTIONS = [
  { label: '繰り返しなし', value: 0 },
  { label: '毎日（1日置き）', value: 1 },
  { label: '2日置き', value: 2 },
  { label: '3日置き', value: 3 },
  { label: '毎週（7日置き）', value: 7 },
] as const;
