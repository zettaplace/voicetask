import { AIProvider } from '../types/task';

export interface EnvConfig {
  mockMode: boolean;
  aiProvider: AIProvider;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  openaiModel: string;
  openaiBaseUrl: string;
  googleAndroidClientId: string;
  googleIosClientId: string;
  googleWebClientId: string;
  googleTaskListId: string;
  reminderApiUrl: string;
  defaultReminderEmail: string;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value.toLowerCase() === 'true' || value === '1';
}

function parseAIProvider(value: string | undefined): AIProvider {
  if (value === 'gemini' || value === 'openai' || value === 'local') {
    return value;
  }
  return 'local';
}

export function getEnvConfig(): EnvConfig {
  // Expo Metro の静的インライン置換に対応するため直接プロパティ参照を使用
  return {
    mockMode: parseBool(process.env.EXPO_PUBLIC_MOCK_MODE, true),
    aiProvider: parseAIProvider(process.env.EXPO_PUBLIC_AI_PROVIDER),
    geminiApiKey: process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '',
    geminiModel: process.env.EXPO_PUBLIC_GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
    openaiApiKey: process.env.EXPO_PUBLIC_OPENAI_API_KEY ?? '',
    openaiModel: process.env.EXPO_PUBLIC_OPENAI_MODEL ?? 'gpt-4o-mini',
    openaiBaseUrl: process.env.EXPO_PUBLIC_OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
    googleAndroidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? '',
    googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '',
    googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
    googleTaskListId: process.env.EXPO_PUBLIC_GOOGLE_TASK_LIST_ID ?? '@default',
    reminderApiUrl: process.env.EXPO_PUBLIC_REMINDER_API_URL ?? 'http://localhost:8787',
    defaultReminderEmail: process.env.EXPO_PUBLIC_DEFAULT_REMINDER_EMAIL ?? 'user@example.com',
  };
}
