import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { useTasks } from '../context/TaskContext';
import {
  AIProvider,
  DAYS_BEFORE_OPTIONS,
  REPEAT_INTERVAL_OPTIONS,
  ThemeMode,
} from '../types/task';
import {
  fetchGoogleUserEmail,
  getGoogleOAuthClientIds,
  GOOGLE_OAUTH_SCOPES,
} from '../services/google/googleAuthService';
import { buildTaskExtractionSystemPrompt } from '../services/ai/promptBuilder';

WebBrowser.maybeCompleteAuthSession();

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: 'システム' },
  { value: 'light', label: 'ライト' },
  { value: 'dark', label: 'ダーク' },
];

const AI_PROVIDER_OPTIONS: Array<{ value: AIProvider; label: string }> = [
  { value: 'local', label: 'ローカル高精度' },
  { value: 'gemini', label: 'Gemini API' },
  { value: 'openai', label: 'OpenAI API' },
];

export function SettingsModal({ visible, onClose }: SettingsModalProps) {
  const {
    settings,
    deliveryLogs,
    theme,
    isSyncingGoogle,
    updateSettings,
    triggerManualReminderCheck,
    resyncTasksToGoogle,
    showToast,
  } = useTasks();
  const insets = useSafeAreaInsets();
  const [showPrompt, setShowPrompt] = useState(false);

  const clientIds = getGoogleOAuthClientIds();
  const effectiveWebClientId = (settings.googleWebClientId || clientIds.webClientId || '').trim();
  const effectiveAndroidClientId = (
    settings.googleAndroidClientId ||
    clientIds.androidClientId ||
    ''
  ).trim();
  const effectiveIosClientId = (clientIds.iosClientId || '').trim();
  const hasRealClientId = Boolean(
    Platform.OS === 'web'
      ? effectiveWebClientId
      : Platform.OS === 'android'
        ? effectiveAndroidClientId
        : effectiveIosClientId || effectiveWebClientId
  );

  const webRedirectUri =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.location.origin
      : undefined;

  // モックの仮接続と実際の OAuth 接続を明確に区別
  const isActivelyConnected = settings.mockMode
    ? settings.googleConnected
    : settings.googleConnected &&
      Boolean(settings.googleAccessToken || settings.googleRefreshToken);

  // Google OAuth 2.0 認証フック
  // Android/iOS 実機では access_type=offline を付けて refresh_token を取得し、常時自動同期を維持
  const [request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: effectiveAndroidClientId || 'unconfigured-android-client-id',
    iosClientId: effectiveIosClientId || 'unconfigured-ios-client-id',
    webClientId: effectiveWebClientId || 'unconfigured-web-client-id',
    ...(webRedirectUri ? { redirectUri: webRedirectUri } : {}),
    ...(Platform.OS !== 'web'
      ? {
          extraParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        }
      : {}),
    scopes: GOOGLE_OAUTH_SCOPES,
  });

  useEffect(() => {
    if (response?.type === 'success' && response.authentication?.accessToken) {
      const auth = response.authentication;
      const token = auth.accessToken;
      const expiresInSec = typeof auth.expiresIn === 'number' ? auth.expiresIn : 3500;
      const expiresAt = Date.now() + expiresInSec * 1000;
      const refreshToken = auth.refreshToken ?? settings.googleRefreshToken ?? null;

      fetchGoogleUserEmail(token).then((email) => {
        updateSettings({
          mockMode: false,
          googleConnected: true,
          googleAccessToken: token,
          googleRefreshToken: refreshToken,
          googleTokenExpiresAt: expiresAt,
          googleAccountEmail: email ?? settings.googleAccountEmail,
          reminderEmail: email ?? settings.reminderEmail,
        });
        showToast(
          refreshToken
            ? 'Google と常時自動同期で連携しました'
            : 'Google アカウント（Tasks / Gmail）と連携しました'
        );
      });
    } else if (response?.type === 'error') {
      showToast(
        `Google 認証エラー: ${response.error?.message || 'Client ID またはリダイレクトURIを確認してください'}`
      );
    }
  }, [
    response,
    settings.googleAccountEmail,
    settings.googleRefreshToken,
    settings.reminderEmail,
    showToast,
    updateSettings,
  ]);

  const handleToggleMockMode = (val: boolean) => {
    if (!val && !settings.googleAccessToken) {
      // モック解除時は仮の demo.user@gmail.com 接続をクリアして実ログイン状態へ
      updateSettings({
        mockMode: false,
        googleConnected: false,
        googleAccountEmail: null,
      });
      return;
    }
    if (val && !settings.googleConnected) {
      updateSettings({
        mockMode: true,
        googleConnected: true,
        googleAccountEmail: 'demo.user@gmail.com',
      });
      return;
    }
    updateSettings({ mockMode: val });
  };

  const handleGoogleConnect = () => {
    if (settings.mockMode) {
      updateSettings({
        googleConnected: true,
        googleAccountEmail: 'demo.user@gmail.com',
      });
      showToast('モック Google アカウントに接続しました');
      return;
    }
    if (!hasRealClientId) {
      showToast('先に Google OAuth クライアント ID を入力してください');
      return;
    }
    promptAsync();
  };

  const handleGoogleDisconnect = () => {
    updateSettings({
      googleConnected: false,
      googleAccountEmail: null,
      googleAccessToken: null,
      googleRefreshToken: null,
      googleTokenExpiresAt: null,
    });
    showToast('Google 連携を解除しました');
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <Pressable style={styles.backdropTouch} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              paddingBottom: Math.max(insets.bottom, 20),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.borderStrong }]} />

          <View style={styles.header}>
            <Text style={[styles.headerTitle, { color: theme.text }]}>
              アプリ設定・連携
            </Text>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceSecondary }]}
            >
              <Ionicons name="close" size={20} color={theme.text} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
          >
            {/* テーマ設定 */}
            <View
              style={[
                styles.block,
                { backgroundColor: theme.surfaceSecondary, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.blockTitle, { color: theme.text }]}>
                外観・ダークモード
              </Text>
              <View style={styles.segmentRow}>
                {THEME_OPTIONS.map((opt) => {
                  const active = settings.themeMode === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => updateSettings({ themeMode: opt.value })}
                      style={[
                        styles.segmentBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.surface,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          {
                            color: active
                              ? theme.primaryTextOnColor
                              : theme.text,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Google Tasks / Gmail 連携 & モックモード */}
            <View
              style={[
                styles.block,
                { backgroundColor: theme.surfaceSecondary, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.blockTitle, { color: theme.text }]}>
                Google Tasks / Gmail 連携
              </Text>

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: theme.text }]}>
                    ローカルモックモード
                  </Text>
                  <Text style={[styles.itemSub, { color: theme.textMuted }]}>
                    APIキー未設定でも全機能をローカルで即体験できます
                  </Text>
                </View>
                <Switch
                  value={settings.mockMode}
                  onValueChange={handleToggleMockMode}
                  trackColor={{ false: theme.borderStrong, true: theme.accent }}
                />
              </View>

              {!settings.mockMode && (
                <>
                  <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                    {Platform.OS === 'android'
                      ? 'Google OAuth クライアント ID（Android 用）'
                      : 'Google OAuth クライアント ID（Web アプリケーション用）'}
                  </Text>
                  <TextInput
                    value={
                      Platform.OS === 'android'
                        ? settings.googleAndroidClientId
                        : settings.googleWebClientId
                    }
                    onChangeText={(val) =>
                      updateSettings(
                        Platform.OS === 'android'
                          ? { googleAndroidClientId: val.trim() }
                          : { googleWebClientId: val.trim() }
                      )
                    }
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="xxxxxxxxxxxx-xxxxxxxxxxxxxxxx.apps.googleusercontent.com"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.surface,
                        color: theme.text,
                        borderColor: hasRealClientId ? theme.primary : theme.border,
                      },
                    ]}
                  />
                  <Text style={[styles.itemSub, { color: theme.textMuted }]}>
                    {Platform.OS === 'android'
                      ? 'Google Cloud Console で「Android」クライアント（パッケージ名: com.voicetask.app）を作成し、クライアント ID を入力してください。'
                      : `Google Cloud Console の「承認済みの JavaScript 生成元」および「承認済みのリダイレクト URI」に ${webRedirectUri ?? 'http://localhost:8081'} を登録してください。`}
                  </Text>
                </>
              )}

              <View
                style={[
                  styles.accountCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Ionicons
                  name="logo-google"
                  size={20}
                  color={isActivelyConnected ? theme.primary : theme.textMuted}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: theme.text }]}>
                    {isActivelyConnected
                      ? settings.googleAccountEmail || 'Google 連携中'
                      : 'Google アカウント未接続'}
                  </Text>
                  <Text style={[styles.itemSub, { color: theme.textMuted }]}>
                    {settings.mockMode
                      ? 'モックモードで自動同期をシミュレート中'
                      : isActivelyConnected
                        ? 'Google Tasks & Gmail API 実同期中'
                        : hasRealClientId
                          ? '「接続」を押して Google アカウントでログイン'
                          : '上の欄（または .env）に Google Client ID を設定してください'}
                  </Text>
                </View>
                {isActivelyConnected ? (
                  <Pressable
                    onPress={handleGoogleDisconnect}
                    style={[styles.smallBtn, { backgroundColor: theme.dangerSoft }]}
                  >
                    <Text style={[styles.smallBtnText, { color: theme.danger }]}>
                      解除
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={handleGoogleConnect}
                    disabled={!settings.mockMode && (!hasRealClientId || !request)}
                    style={[
                      styles.smallBtn,
                      {
                        backgroundColor:
                          settings.mockMode || hasRealClientId
                            ? theme.primary
                            : theme.surfaceSecondary,
                        opacity: !settings.mockMode && (!hasRealClientId || !request) ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.smallBtnText,
                        {
                          color:
                            settings.mockMode || hasRealClientId
                              ? theme.primaryTextOnColor
                              : theme.textMuted,
                        },
                      ]}
                    >
                      {settings.mockMode ? '接続' : 'ログイン'}
                    </Text>
                  </Pressable>
                )}
              </View>

              {!settings.mockMode && isActivelyConnected && (
                <>
                  <Pressable
                    onPress={() => resyncTasksToGoogle({ silent: false })}
                    disabled={isSyncingGoogle}
                    style={[
                      styles.secondaryBtn,
                      {
                        backgroundColor: theme.primarySoft,
                        opacity: isSyncingGoogle ? 0.65 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="sync-outline" size={16} color={theme.primary} />
                    <Text style={[styles.secondaryBtnText, { color: theme.primary }]}>
                      {isSyncingGoogle
                        ? 'Google Tasks と同期中...'
                        : '今すぐ手動同期（通常は自動同期）'}
                    </Text>
                  </Pressable>
                  <Text style={[styles.itemSub, { color: theme.textMuted }]}>
                    {settings.googleRefreshToken
                      ? '自動同期 ON（トークン自動更新・起動時/復帰時/2分おき・操作時に自動同期）'
                      : '起動時・復帰時・2分おき・操作時に自動同期します（Android 実機で再ログインするとトークン自動更新も有効になります）'}
                    {settings.lastGoogleSyncAt
                      ? `\n最終同期: ${new Date(settings.lastGoogleSyncAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}`
                      : ''}
                  </Text>
                </>
              )}

              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                リマインド送信先メールアドレス
              </Text>
              <TextInput
                value={settings.reminderEmail}
                onChangeText={(val) => updateSettings({ reminderEmail: val })}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="you@example.com"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surface,
                    color: theme.text,
                    borderColor: theme.border,
                  },
                ]}
              />
            </View>

            {/* デフォルトリマインダー設定 */}
            <View
              style={[
                styles.block,
                { backgroundColor: theme.surfaceSecondary, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.blockTitle, { color: theme.text }]}>
                デフォルトのリマインド設定（新規タスク適用）
              </Text>

              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                初回通知タイミング（標準: 期限の前日）
              </Text>
              <View style={styles.optionWrap}>
                {DAYS_BEFORE_OPTIONS.map((opt) => {
                  const selected = settings.defaultReminder.daysBeforeDue === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() =>
                        updateSettings({
                          defaultReminder: {
                            ...settings.defaultReminder,
                            daysBeforeDue: opt.value,
                          },
                        })
                      }
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? theme.primary : theme.surface,
                          borderColor: selected ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: selected
                              ? theme.primaryTextOnColor
                              : theme.text,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                完了までの繰り返し間隔（標準: 2日置き）
              </Text>
              <View style={styles.optionWrap}>
                {REPEAT_INTERVAL_OPTIONS.map((opt) => {
                  const selected =
                    settings.defaultReminder.repeatIntervalDays === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() =>
                        updateSettings({
                          defaultReminder: {
                            ...settings.defaultReminder,
                            repeatIntervalDays: opt.value,
                          },
                        })
                      }
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? theme.accent : theme.surface,
                          borderColor: selected ? theme.accent : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: selected ? '#FFFFFF' : theme.text },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.switchRow}>
                <Text style={[styles.itemTitle, { color: theme.text }]}>
                  バックグラウンド定期実行（スケジューラ）
                </Text>
                <Switch
                  value={settings.backgroundFetchEnabled}
                  onValueChange={(val) =>
                    updateSettings({ backgroundFetchEnabled: val })
                  }
                  trackColor={{ false: theme.borderStrong, true: theme.primary }}
                />
              </View>

              <Pressable
                onPress={triggerManualReminderCheck}
                style={[styles.secondaryBtn, { backgroundColor: theme.primarySoft }]}
              >
                <Ionicons name="sync-outline" size={16} color={theme.primary} />
                <Text style={[styles.secondaryBtnText, { color: theme.primary }]}>
                  今すぐリマインダー定期点検を実行
                </Text>
              </Pressable>
            </View>

            {/* AI 自然言語解析プロバイダー & プロンプト確認 */}
            <View
              style={[
                styles.block,
                { backgroundColor: theme.surfaceSecondary, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.blockTitle, { color: theme.text }]}>
                AI 自然言語解析エンジン
              </Text>
              <View style={styles.segmentRow}>
                {AI_PROVIDER_OPTIONS.map((opt) => {
                  const active = settings.aiProvider === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => updateSettings({ aiProvider: opt.value })}
                      style={[
                        styles.segmentBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.surface,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          {
                            color: active
                              ? theme.primaryTextOnColor
                              : theme.text,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={() => setShowPrompt((v) => !v)}
                style={styles.accordionBtn}
              >
                <Text style={[styles.accordionText, { color: theme.primary }]}>
                  {showPrompt
                    ? '内部AIプロンプトを隠す'
                    : '内部AI解析プロンプト（JSON構造化指示）を見る'}
                </Text>
                <Ionicons
                  name={showPrompt ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={theme.primary}
                />
              </Pressable>

              {showPrompt && (
                <View
                  style={[
                    styles.promptPreview,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.promptText, { color: theme.textSecondary }]}>
                    {buildTaskExtractionSystemPrompt(new Date())}
                  </Text>
                </View>
              )}
            </View>

            {/* 直近のリマインダー配信ログ */}
            <View
              style={[
                styles.block,
                { backgroundColor: theme.surfaceSecondary, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.blockTitle, { color: theme.text }]}>
                直近のリマインダー配信履歴（通知・メール）
              </Text>
              {deliveryLogs.length === 0 ? (
                <Text style={[styles.itemSub, { color: theme.textMuted }]}>
                  まだ送信履歴はありません。各タスクの「詳細・設定」から通知・メールのテスト送信ができます。
                </Text>
              ) : (
                <View style={styles.logList}>
                  {deliveryLogs.slice(0, 6).map((log) => (
                    <View
                      key={log.id}
                      style={[
                        styles.logItem,
                        { backgroundColor: theme.surface, borderColor: theme.border },
                      ]}
                    >
                      <View style={styles.logTop}>
                        <Ionicons
                          name={log.channel === 'email' ? 'mail' : 'notifications'}
                          size={14}
                          color={log.channel === 'email' ? theme.accent : theme.primary}
                        />
                        <Text
                          numberOfLines={1}
                          style={[styles.logTitle, { color: theme.text }]}
                        >
                          {log.taskTitle}
                        </Text>
                        <Text
                          style={[
                            styles.logStatus,
                            {
                              color:
                                log.status === 'failed'
                                  ? theme.danger
                                  : theme.success,
                            },
                          ]}
                        >
                          {log.status === 'mock_sent'
                            ? 'モック送信'
                            : log.status === 'sent'
                              ? '送信済み'
                              : '失敗'}
                        </Text>
                      </View>
                      <Text
                        numberOfLines={2}
                        style={[styles.logMsg, { color: theme.textMuted }]}
                      >
                        {log.message}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdropTouch: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '90%',
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: 14,
    paddingBottom: 20,
  },
  block: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  blockTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  itemTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  itemSub: {
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  smallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  input: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  optionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 11,
  },
  secondaryBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  accordionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  accordionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  promptPreview: {
    borderRadius: 11,
    borderWidth: 1,
    padding: 10,
  },
  promptText: {
    fontSize: 11,
    lineHeight: 16,
  },
  logList: {
    gap: 7,
  },
  logItem: {
    borderRadius: 11,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  logTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  logTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1,
  },
  logStatus: {
    fontSize: 11,
    fontWeight: '800',
  },
  logMsg: {
    fontSize: 11.5,
    lineHeight: 15,
  },
});
