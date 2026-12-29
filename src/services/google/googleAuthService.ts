import { Platform } from 'react-native';
import { getEnvConfig } from '../../config/env';
import { AppSettings } from '../../types/task';

export const GOOGLE_OAUTH_SCOPES = [
  'openid',
  'profile',
  'email',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/gmail.send',
];

export interface GoogleClientIds {
  androidClientId?: string;
  iosClientId?: string;
  webClientId?: string;
}

export function getGoogleOAuthClientIds(): GoogleClientIds {
  const env = getEnvConfig();
  return {
    androidClientId: env.googleAndroidClientId || undefined,
    iosClientId: env.googleIosClientId || undefined,
    webClientId: env.googleWebClientId || undefined,
  };
}

export function hasConfiguredGoogleClientId(): boolean {
  const ids = getGoogleOAuthClientIds();
  return Boolean(ids.androidClientId || ids.iosClientId || ids.webClientId);
}

export async function fetchGoogleUserEmail(accessToken: string): Promise<string | null> {
  try {
    const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { email?: string };
    return data.email ?? null;
  } catch {
    return null;
  }
}

export interface TokenRefreshResult {
  accessToken: string;
  expiresAt: number;
  refreshToken?: string;
}

/**
 * Android / ネイティブ OAuth のリフレッシュトークンを使って
 * アクセストークンをサイレント自動更新します（再ログイン不要で常時同期を維持）。
 */
export async function refreshGoogleAccessToken(params: {
  clientId: string;
  refreshToken: string;
}): Promise<TokenRefreshResult | null> {
  try {
    const body = new URLSearchParams({
      client_id: params.clientId,
      grant_type: 'refresh_token',
      refresh_token: params.refreshToken,
    }).toString();

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    if (!response.ok) {
      console.warn('[GoogleAuth] トークン自動更新失敗:', response.status);
      return null;
    }

    const data = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
      refresh_token?: string;
    };

    if (!data.access_token) return null;

    const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3500;
    return {
      accessToken: data.access_token,
      expiresAt: Date.now() + expiresInSec * 1000,
      refreshToken: data.refresh_token || params.refreshToken,
    };
  } catch (error) {
    console.warn('[GoogleAuth] トークン自動更新エラー:', error);
    return null;
  }
}

/**
 * 有効な Google アクセストークンを返します。
 * 有効期限が 2 分以内または切れている場合、リフレッシュトークンがあれば自動更新します。
 */
export async function resolveValidGoogleAccessToken(
  settings: AppSettings,
  forceRefresh = false
): Promise<{
  accessToken: string | null;
  refreshed?: TokenRefreshResult;
}> {
  if (settings.mockMode) {
    return { accessToken: null };
  }

  const now = Date.now();
  const isStillValid =
    !forceRefresh &&
    Boolean(settings.googleAccessToken) &&
    (!settings.googleTokenExpiresAt || settings.googleTokenExpiresAt - now > 2 * 60 * 1000);

  if (isStillValid) {
    return { accessToken: settings.googleAccessToken };
  }

  // リフレッシュトークンがある場合は自動で更新（主に Android / iOS 実機）
  if (settings.googleRefreshToken) {
    const envIds = getGoogleOAuthClientIds();
    const clientId =
      Platform.OS === 'android'
        ? settings.googleAndroidClientId || envIds.androidClientId || ''
        : Platform.OS === 'ios'
          ? envIds.iosClientId || ''
          : settings.googleWebClientId || envIds.webClientId || '';

    if (clientId) {
      const refreshed = await refreshGoogleAccessToken({
        clientId,
        refreshToken: settings.googleRefreshToken,
      });
      if (refreshed) {
        return {
          accessToken: refreshed.accessToken,
          refreshed,
        };
      }
    }
  }

  return { accessToken: settings.googleAccessToken };
}
