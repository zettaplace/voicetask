import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTasks } from '../context/TaskContext';
import { getDueBadgeInfo } from '../services/reminder/reminderCalculator';

interface HeaderBarProps {
  onOpenSettings: () => void;
}

export function HeaderBar({ onOpenSettings }: HeaderBarProps) {
  const { tasks, settings, theme, updateSettings } = useTasks();

  const pendingTasks = tasks.filter((t) => t.status === 'pending');
  const completedCount = tasks.length - pendingTasks.length;
  const urgentCount = pendingTasks.filter((t) => {
    const info = getDueBadgeInfo(t.dueDate);
    return info.daysRemaining <= 1;
  }).length;

  const isGoogleRealConnected =
    !settings.mockMode && settings.googleConnected && Boolean(settings.googleAccessToken);

  const cycleTheme = () => {
    const nextMode = theme.isDark ? 'light' : 'dark';
    updateSettings({ themeMode: nextMode });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.topRow}>
        <View style={styles.brandGroup}>
          <View style={[styles.logoBadge, { backgroundColor: theme.primary }]}>
            <Ionicons name="mic" size={18} color={theme.primaryTextOnColor} />
          </View>
          <View>
            <View style={styles.titleRow}>
              <Text style={[styles.appTitle, { color: theme.text }]}>VoiceTask</Text>
              <View
                style={[
                  styles.syncPill,
                  {
                    backgroundColor: settings.mockMode
                      ? theme.accentSoft
                      : isGoogleRealConnected
                        ? theme.successSoft
                        : theme.surfaceSecondary,
                  },
                ]}
              >
                <View
                  style={[
                    styles.syncDot,
                    {
                      backgroundColor: settings.mockMode
                        ? theme.accent
                        : isGoogleRealConnected
                          ? theme.success
                          : theme.textMuted,
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.syncText,
                    {
                      color: settings.mockMode
                        ? theme.accent
                        : isGoogleRealConnected
                          ? theme.success
                          : theme.textMuted,
                    },
                  ]}
                >
                  {settings.mockMode
                    ? 'モック同期'
                    : isGoogleRealConnected
                      ? 'Google同期'
                      : '未連携'}
                </Text>
              </View>
            </View>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              声とフリックで即登録・確実リマインド
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={cycleTheme}
            accessibilityLabel="テーマ切替"
            style={({ pressed }) => [
              styles.iconButton,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons
              name={theme.isDark ? 'sunny-outline' : 'moon-outline'}
              size={20}
              color={theme.text}
            />
          </Pressable>
          <Pressable
            onPress={onOpenSettings}
            accessibilityLabel="設定を開く"
            style={({ pressed }) => [
              styles.iconButton,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons name="settings-outline" size={20} color={theme.text} />
          </Pressable>
        </View>
      </View>

      {/* サマリーカード行 */}
      <View style={styles.summaryRow}>
        <View
          style={[
            styles.statCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.statValue, { color: theme.primary }]}>
            {pendingTasks.length}
          </Text>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>未完了</Text>
        </View>
        <View
          style={[
            styles.statCard,
            {
              backgroundColor: urgentCount > 0 ? theme.warningSoft : theme.surface,
              borderColor: urgentCount > 0 ? theme.warning : theme.border,
            },
          ]}
        >
          <Text
            style={[
              styles.statValue,
              { color: urgentCount > 0 ? theme.warning : theme.text },
            ]}
          >
            {urgentCount}
          </Text>
          <Text
            style={[
              styles.statLabel,
              { color: urgentCount > 0 ? theme.warning : theme.textSecondary },
            ]}
          >
            明日まで・超過
          </Text>
        </View>
        <View
          style={[
            styles.statCard,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.statValue, { color: theme.accent }]}>{completedCount}</Text>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>完了済み</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  logoBadge: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  appTitle: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    gap: 5,
  },
  syncDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  syncText: {
    fontSize: 11,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  statValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
});
