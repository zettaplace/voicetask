import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Task } from '../types/task';
import { ThemePalette } from '../theme/colors';
import { getDueBadgeInfo } from '../services/reminder/reminderCalculator';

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

  const getDueColors = () => {
    if (isCompleted) {
      return { bg: theme.surfaceSecondary, fg: theme.textMuted };
    }
    switch (dueInfo.urgency) {
      case 'overdue':
        return {
          bg: theme.isDark ? 'rgba(253, 216, 245, 0.2)' : '#fdd8f5',
          fg: theme.danger,
        };
      case 'today':
      case 'tomorrow':
        return { bg: theme.warningSoft, fg: theme.warning };
      default:
        return { bg: theme.primarySoft, fg: theme.primary };
    }
  };

  const dueColors = getDueColors();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor:
            !isCompleted && dueInfo.urgency === 'overdue'
              ? theme.isDark
                ? 'rgba(254, 236, 250, 0.14)'
                : '#feecfa'
              : theme.surface,
          borderColor: theme.border,
          shadowColor: theme.shadowColor,
          opacity: isCompleted ? 0.72 : 1,
        },
      ]}
    >
      <View style={styles.mainRow}>
        {/* ワンタップ完了チェックボックス */}
        <Pressable
          onPress={() => onToggleComplete(task.id)}
          hitSlop={4}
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
              <Ionicons name="checkmark" size={15} color="#FFFFFF" />
            )}
          </View>
        </Pressable>

        {/* タスク本文とコンパクトな期限・ステータス行 */}
        <Pressable
          onPress={() => onOpenDetail(task)}
          style={styles.content}
        >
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

          <View style={styles.metaRow}>
            <View style={[styles.badge, { backgroundColor: dueColors.bg }]}>
              <Ionicons name="calendar-outline" size={11.5} color={dueColors.fg} />
              <Text numberOfLines={1} style={[styles.badgeText, { color: dueColors.fg }]}>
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

            {task.sync.status === 'error' && (
              <View style={styles.syncErrorBadge}>
                <Ionicons
                  name="cloud-offline-outline"
                  size={12}
                  color={theme.danger}
                />
                <Text style={[styles.syncErrorText, { color: theme.danger }]}>
                  未同期
                </Text>
              </View>
            )}
          </View>
        </Pressable>

        {/* 詳細・設定ボタン（シンプルな「・・・」） */}
        <Pressable
          onPress={() => onOpenDetail(task)}
          hitSlop={6}
          accessibilityLabel={`${task.title}の詳細・設定を開く`}
          style={({ pressed }) => [
            styles.moreButton,
            {
              backgroundColor: pressed
                ? theme.primarySoft
                : theme.surfaceSecondary,
            },
          ]}
        >
          <Ionicons
            name="ellipsis-horizontal"
            size={18}
            color={theme.textSecondary}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 8,
    paddingLeft: 4,
    paddingRight: 8,
    marginBottom: 7,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 1,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  checkboxHitArea: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '700',
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  syncErrorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  syncErrorText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  moreButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
