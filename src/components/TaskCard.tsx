import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Task } from '../types/task';
import { ThemePalette } from '../theme/colors';
import {
  formatReminderDateTime,
  getDueBadgeInfo,
  getNextReminderDate,
} from '../services/reminder/reminderCalculator';

interface TaskCardProps {
  task: Task;
  theme: ThemePalette;
  onToggleComplete: (taskId: string) => void;
  onOpenDetail: (task: Task) => void;
}

export function TaskCard({
  task,
  theme,
  onToggleComplete,
  onOpenDetail,
}: TaskCardProps) {
  const isCompleted = task.status === 'completed';
  const dueInfo = getDueBadgeInfo(task.dueDate);
  const nextReminder = getNextReminderDate(task);

  const getDueColors = () => {
    if (isCompleted) {
      return { bg: theme.surfaceSecondary, fg: theme.textMuted };
    }
    switch (dueInfo.urgency) {
      case 'overdue':
        return { bg: theme.dangerSoft, fg: theme.danger };
      case 'today':
        return { bg: theme.warningSoft, fg: theme.warning };
      case 'tomorrow':
        return { bg: theme.primarySoft, fg: theme.primary };
      default:
        return { bg: theme.accentSoft, fg: theme.accent };
    }
  };

  const dueColors = getDueColors();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor:
            !isCompleted && dueInfo.urgency === 'overdue'
              ? theme.danger
              : theme.border,
          shadowColor: theme.shadowColor,
          opacity: isCompleted ? 0.78 : 1,
        },
      ]}
    >
      <View style={styles.mainRow}>
        {/* ワンタップ完了チェックボックス（片手操作しやすい48x48タップ領域） */}
        <Pressable
          onPress={() => onToggleComplete(task.id)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isCompleted }}
          accessibilityLabel={`${task.title}を${isCompleted ? '未完了に戻す' : '完了にする'}`}
          style={({ pressed }) => [
            styles.checkboxHitArea,
            { transform: [{ scale: pressed ? 0.92 : 1 }] },
          ]}
        >
          <View
            style={[
              styles.checkbox,
              {
                borderColor: isCompleted ? theme.accent : theme.primary,
                backgroundColor: isCompleted ? theme.accent : 'transparent',
              },
            ]}
          >
            {isCompleted && (
              <Ionicons name="checkmark" size={18} color="#FFFFFF" />
            )}
          </View>
        </Pressable>

        {/* タスク本文とメタ情報 */}
        <View style={styles.content}>
          <View style={styles.titleLine}>
            <Text
              numberOfLines={2}
              style={[
                styles.title,
                {
                  color: isCompleted ? theme.textMuted : theme.text,
                  textDecorationLine: isCompleted ? 'line-through' : 'none',
                },
              ]}
            >
              {task.title}
            </Text>
          </View>

          {/* 期限・ステータス・入力ソースバッジ行 */}
          <View style={styles.badgeRow}>
            <View style={[styles.badge, { backgroundColor: dueColors.bg }]}>
              <Ionicons name="calendar-outline" size={13} color={dueColors.fg} />
              <Text style={[styles.badgeText, { color: dueColors.fg }]}>
                {dueInfo.formattedDate}
                {task.dueTime ? ` ${task.dueTime}` : ''} ・ {dueInfo.label}
              </Text>
            </View>

            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: isCompleted
                    ? theme.successSoft
                    : theme.surfaceSecondary,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  { color: isCompleted ? theme.success : theme.textSecondary },
                ]}
              >
                {isCompleted ? '完了' : '未完了'}
              </Text>
            </View>
          </View>

          {/* 次回リマインド予定日時 */}
          <View style={styles.reminderInfoRow}>
            <Ionicons
              name={isCompleted ? 'notifications-off-outline' : 'alarm-outline'}
              size={14}
              color={isCompleted ? theme.textMuted : theme.primary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.reminderText,
                { color: isCompleted ? theme.textMuted : theme.textSecondary },
              ]}
            >
              {isCompleted
                ? 'リマインダー停止中（完了済み）'
                : nextReminder
                  ? `次回リマインド: ${formatReminderDateTime(nextReminder)}`
                  : 'リマインド予定なし（通知OFF）'}
            </Text>
          </View>

          {/* 通知チャネルON/OFF & Google Tasks同期 & 詳細ボタン */}
          <View style={[styles.footerRow, { borderTopColor: theme.border }]}>
            <View style={styles.channelIndicators}>
              <View
                style={[
                  styles.channelPill,
                  {
                    backgroundColor:
                      !isCompleted && task.reminder.pushEnabled
                        ? theme.primarySoft
                        : theme.surfaceSecondary,
                  },
                ]}
              >
                <Ionicons
                  name={
                    task.reminder.pushEnabled
                      ? 'notifications'
                      : 'notifications-off-outline'
                  }
                  size={12}
                  color={
                    !isCompleted && task.reminder.pushEnabled
                      ? theme.primary
                      : theme.textMuted
                  }
                />
                <Text
                  style={[
                    styles.channelText,
                    {
                      color:
                        !isCompleted && task.reminder.pushEnabled
                          ? theme.primary
                          : theme.textMuted,
                    },
                  ]}
                >
                  通知 {task.reminder.pushEnabled ? 'ON' : 'OFF'}
                </Text>
              </View>

              <View
                style={[
                  styles.channelPill,
                  {
                    backgroundColor:
                      !isCompleted && task.reminder.emailEnabled
                        ? theme.accentSoft
                        : theme.surfaceSecondary,
                  },
                ]}
              >
                <Ionicons
                  name={task.reminder.emailEnabled ? 'mail' : 'mail-outline'}
                  size={12}
                  color={
                    !isCompleted && task.reminder.emailEnabled
                      ? theme.accent
                      : theme.textMuted
                  }
                />
                <Text
                  style={[
                    styles.channelText,
                    {
                      color:
                        !isCompleted && task.reminder.emailEnabled
                          ? theme.accent
                          : theme.textMuted,
                    },
                  ]}
                >
                  メール {task.reminder.emailEnabled ? 'ON' : 'OFF'}
                </Text>
              </View>

              <View style={styles.syncMini}>
                <Ionicons
                  name={
                    task.sync.status === 'error'
                      ? 'cloud-offline-outline'
                      : 'cloud-done-outline'
                  }
                  size={13}
                  color={
                    task.sync.status === 'error'
                      ? theme.danger
                      : task.sync.status === 'synced'
                        ? theme.success
                        : theme.textMuted
                  }
                />
                {task.sync.status === 'error' && (
                  <Text style={[styles.channelText, { color: theme.danger }]}>未同期</Text>
                )}
              </View>
            </View>

            <Pressable
              onPress={() => onOpenDetail(task)}
              style={({ pressed }) => [
                styles.detailButton,
                {
                  backgroundColor: pressed
                    ? theme.primarySoft
                    : theme.surfaceSecondary,
                },
              ]}
            >
              <Text style={[styles.detailButtonText, { color: theme.primary }]}>
                詳細・設定
              </Text>
              <Ionicons name="chevron-forward" size={14} color={theme.primary} />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    paddingTop: 14,
    paddingBottom: 10,
    paddingRight: 14,
    paddingLeft: 6,
    marginBottom: 12,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  checkboxHitArea: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -4,
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 9,
    borderWidth: 2.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    gap: 8,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    flex: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 5,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  reminderInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reminderText: {
    fontSize: 12.5,
    fontWeight: '500',
    flex: 1,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 9,
    marginTop: 2,
    gap: 8,
  },
  channelIndicators: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  channelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    gap: 4,
  },
  channelText: {
    fontSize: 11,
    fontWeight: '700',
  },
  syncMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 2,
  },
  detailButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    gap: 3,
  },
  detailButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
