import { getEnvConfig } from '../../config/env';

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
