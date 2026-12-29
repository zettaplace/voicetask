import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTasks } from '../context/TaskContext';
import { getDueBadgeInfo } from '../services/reminder/reminderCalculator';

interface HeaderBarProps {
  onOpenSettings: () => void;
}

export function HeaderBar({ onOpenSettings }: HeaderBarProps) {
  const { tasks, filter, setFilter, settings, theme, updateSettings } = useTasks();

  const pendingTasks = tasks.filter((t) => t.status === 'pending');
  const completedCount = tasks.length - pendingTasks.length;
  const urgentCount = pendingTasks.filter((t) => {
    const info = getDueBadgeInfo(t.dueDate);
    return info.daysRemaining <= 1;
  }).length;

  const isGoogleRealConnected =
    !settings.mockMode &&
    settings.googleConnected &&
    Boolean(settings.googleAccessToken || settings.googleRefreshToken);

  const cycleTheme = () => {
    const nextMode = theme.isDark ? 'light' : 'dark';
    updateSettings({ themeMode: nextMode });
  };

  const handleToggleFilter = (target: 'pending' | 'urgent' | 'completed') => {
    setFilter(filter === target ? 'all' : target);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.topRow}>
        <View style={styles.brandGroup}>
          <View style={[styles.logoBadge, { backgroundColor: theme.primary }]}>
            <Ionicons name="mic" size={17} color={theme.primaryTextOnColor} />
          </View>
          <View style={styles.brandTextWrap}>
            <View style={styles.titleRow}>
              <Text numberOfLines={1} style={[styles.appTitle, { color: theme.text }]}>
                VoiceTask
              </Text>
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
                  numberOfLines={1}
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
                    ? 'モック'
                    : isGoogleRealConnected
                      ? 'Google同期'
                      : '未連携'}
                </Text>
              </View>
            </View>
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[styles.subtitle, { color: theme.textMuted }]}
            >
              声とフリックで即登録・確実リマインド
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={cycleTheme}
            hitSlop={6}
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
              size={19}
              color={theme.text}
            />
          </Pressable>
          <Pressable
            onPress={onOpenSettings}
            hitSlop={6}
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
            <Ionicons name="settings-outline" size={19} color={theme.text} />
          </Pressable>
        </View>
      </View>

      {/* クリッカブルな絞り込みサマリーボタン行 */}
      <View style={styles.summaryRow}>
        <Pressable
          onPress={() => handleToggleFilter('pending')}
          accessibilityRole="button"
          accessibilityState={{ selected: filter === 'pending' }}
          accessibilityLabel="未完了タスクで絞り込む"
          style={({ pressed }) => [
            styles.statCard,
            {
              backgroundColor:
                filter === 'pending' ? theme.primarySoft : theme.surface,
              borderColor:
                filter === 'pending' ? theme.primary : theme.border,
              borderWidth: filter === 'pending' ? 1.8 : 1,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Text style={[styles.statValue, { color: theme.primary }]}>
            {pendingTasks.length}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.statLabel,
              {
                color:
                  filter === 'pending' ? theme.primary : theme.textSecondary,
                fontWeight: filter === 'pending' ? '800' : '600',
              },
            ]}
          >
            未完了
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleToggleFilter('urgent')}
          accessibilityRole="button"
          accessibilityState={{ selected: filter === 'urgent' }}
          accessibilityLabel="明日まで・期限超過タスクで絞り込む"
          style={({ pressed }) => [
            styles.statCard,
            {
              backgroundColor:
                filter === 'urgent' || urgentCount > 0
                  ? theme.warningSoft
                  : theme.surface,
              borderColor:
                filter === 'urgent' || urgentCount > 0
                  ? theme.warning
                  : theme.border,
              borderWidth: filter === 'urgent' ? 2 : 1,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Text
            style={[
              styles.statValue,
              {
                color:
                  filter === 'urgent' || urgentCount > 0
                    ? theme.warning
                    : theme.text,
              },
            ]}
          >
            {urgentCount}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.statLabel,
              {
                color:
                  filter === 'urgent' || urgentCount > 0
                    ? theme.warning
                    : theme.textSecondary,
                fontWeight: filter === 'urgent' ? '800' : '600',
              },
            ]}
          >
            明日まで・超過
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleToggleFilter('completed')}
          accessibilityRole="button"
          accessibilityState={{ selected: filter === 'completed' }}
          accessibilityLabel="完了済みタスクで絞り込む"
          style={({ pressed }) => [
            styles.statCard,
            {
              backgroundColor:
                filter === 'completed' ? theme.accentSoft : theme.surface,
              borderColor:
                filter === 'completed' ? theme.accent : theme.border,
              borderWidth: filter === 'completed' ? 1.8 : 1,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Text style={[styles.statValue, { color: theme.accent }]}>
            {completedCount}
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.statLabel,
              {
                color:
                  filter === 'completed' ? theme.accent : theme.textSecondary,
                fontWeight: filter === 'completed' ? '800' : '600',
              },
            ]}
          >
            完了済み
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  brandTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  logoBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  appTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    gap: 4,
    flexShrink: 0,
  },
  syncDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  syncText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 7,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 4,
  },
  statValue: {
    fontSize: 17,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    flexShrink: 1,
  },
});
