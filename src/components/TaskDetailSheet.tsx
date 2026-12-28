import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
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
import { useTasks } from '../context/TaskContext';
import {
  DAYS_BEFORE_OPTIONS,
  REPEAT_INTERVAL_OPTIONS,
  Task,
  TaskReminderConfig,
} from '../types/task';
import {
  formatReminderDateTime,
  getUpcomingReminderDates,
  parseDueDateLocal,
} from '../services/reminder/reminderCalculator';
import { formatYYYYMMDD } from '../services/ai/localJapaneseParser';

interface TaskDetailSheetProps {
  task: Task | null;
  onClose: () => void;
}

const NOTIFY_HOUR_PRESETS = [8, 9, 12, 18, 20];

export function TaskDetailSheet({ task, onClose }: TaskDetailSheetProps) {
  const { theme, updateTask, deleteTask, sendTestReminder } = useTasks();
  const insets = useSafeAreaInsets();

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [reminder, setReminder] = useState<TaskReminderConfig | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setNotes(task.notes);
      setDueDate(task.dueDate);
      setDueTime(task.dueTime ?? '');
      setReminder({ ...task.reminder });
    }
  }, [task]);

  const previewSchedule = useMemo(() => {
    if (!task || !reminder || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return [];
    return getUpcomingReminderDates(
      {
        dueDate,
        status: task.status,
        reminder,
      },
      new Date(),
      4
    );
  }, [dueDate, reminder, task]);

  if (!task || !reminder) return null;

  const shiftDueDate = (days: number) => {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(dueDate)
      ? parseDueDateLocal(dueDate, 12, 0)
      : new Date();
    base.setDate(base.getDate() + days);
    setDueDate(formatYYYYMMDD(base));
  };

  const setDueRelativeFromToday = (daysFromToday: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysFromToday);
    setDueDate(formatYYYYMMDD(d));
  };

  const handleSave = async () => {
    if (!title.trim() || isSaving) return;
    setIsSaving(true);
    try {
      const normalizedDate = /^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim())
        ? dueDate.trim()
        : task.dueDate;
      const normalizedTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime.trim())
        ? dueTime.trim()
        : null;

      await updateTask(task.id, {
        title: title.trim(),
        notes: notes.trim(),
        dueDate: normalizedDate,
        dueTime: normalizedTime,
        reminder,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = () => {
    if (Platform.OS === 'web') {
      deleteTask(task.id).then(onClose);
      return;
    }
    Alert.alert('タスクの削除', `「${task.title}」を削除しますか？`, [
      { text: 'キャンセル', style: 'cancel' },
      {
        text: '削除する',
        style: 'destructive',
        onPress: () => {
          deleteTask(task.id).then(onClose);
        },
      },
    ]);
  };

  return (
    <Modal
      visible={Boolean(task)}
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
              paddingBottom: Math.max(insets.bottom, 18),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.borderStrong }]} />

          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.headerTitle, { color: theme.text }]}>
                タスク詳細・リマインド設定
              </Text>
              <Text style={[styles.headerSub, { color: theme.textMuted }]}>
                元の入力: 「{task.rawInput}」
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceSecondary }]}
            >
              <Ionicons name="close" size={20} color={theme.text} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {/* 基本情報 */}
            <View style={styles.section}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                タスク名
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surfaceSecondary,
                    color: theme.text,
                    borderColor: theme.border,
                  },
                ]}
              />

              <Text style={[styles.label, { color: theme.textSecondary }]}>
                メモ（Google Tasks にも同期）
              </Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                multiline
                placeholder="補足メモを入力..."
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  styles.multilineInput,
                  {
                    backgroundColor: theme.surfaceSecondary,
                    color: theme.text,
                    borderColor: theme.border,
                  },
                ]}
              />

              <View style={styles.dateRow}>
                <View style={{ flex: 1.4 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    期限日 (YYYY-MM-DD)
                  </Text>
                  <TextInput
                    value={dueDate}
                    onChangeText={setDueDate}
                    placeholder="2026-12-25"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.surfaceSecondary,
                        color: theme.text,
                        borderColor: theme.border,
                      },
                    ]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    時刻 (任意 HH:mm)
                  </Text>
                  <TextInput
                    value={dueTime}
                    onChangeText={setDueTime}
                    placeholder="18:00"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.surfaceSecondary,
                        color: theme.text,
                        borderColor: theme.border,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.quickDateRow}>
                <Pressable
                  onPress={() => setDueRelativeFromToday(0)}
                  style={[styles.miniChip, { backgroundColor: theme.surfaceSecondary }]}
                >
                  <Text style={[styles.miniChipText, { color: theme.text }]}>今日</Text>
                </Pressable>
                <Pressable
                  onPress={() => setDueRelativeFromToday(1)}
                  style={[styles.miniChip, { backgroundColor: theme.surfaceSecondary }]}
                >
                  <Text style={[styles.miniChipText, { color: theme.text }]}>明日</Text>
                </Pressable>
                <Pressable
                  onPress={() => shiftDueDate(1)}
                  style={[styles.miniChip, { backgroundColor: theme.surfaceSecondary }]}
                >
                  <Text style={[styles.miniChipText, { color: theme.primary }]}>+1日</Text>
                </Pressable>
                <Pressable
                  onPress={() => shiftDueDate(3)}
                  style={[styles.miniChip, { backgroundColor: theme.surfaceSecondary }]}
                >
                  <Text style={[styles.miniChipText, { color: theme.primary }]}>+3日</Text>
                </Pressable>
                <Pressable
                  onPress={() => shiftDueDate(7)}
                  style={[styles.miniChip, { backgroundColor: theme.surfaceSecondary }]}
                >
                  <Text style={[styles.miniChipText, { color: theme.primary }]}>+1週間</Text>
                </Pressable>
              </View>
            </View>

            {/* 通知チャネル設定 */}
            <View
              style={[
                styles.cardBlock,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.blockTitle, { color: theme.text }]}>
                リマインダー通知方法
              </Text>

              <View style={styles.switchRow}>
                <View style={styles.switchLabelGroup}>
                  <Ionicons name="notifications" size={18} color={theme.primary} />
                  <View>
                    <Text style={[styles.switchTitle, { color: theme.text }]}>
                      Android プッシュ通知
                    </Text>
                    <Text style={[styles.switchSub, { color: theme.textMuted }]}>
                      ローカル通知で確実にお知らせ
                    </Text>
                  </View>
                </View>
                <Switch
                  value={reminder.pushEnabled}
                  onValueChange={(val) =>
                    setReminder((prev) => (prev ? { ...prev, pushEnabled: val } : prev))
                  }
                  trackColor={{ false: theme.borderStrong, true: theme.primary }}
                />
              </View>

              <View style={[styles.divider, { backgroundColor: theme.border }]} />

              <View style={styles.switchRow}>
                <View style={styles.switchLabelGroup}>
                  <Ionicons name="mail" size={18} color={theme.accent} />
                  <View>
                    <Text style={[styles.switchTitle, { color: theme.text }]}>
                      メールリマインダー
                    </Text>
                    <Text style={[styles.switchSub, { color: theme.textMuted }]}>
                      Gmail API / 配信サーバーからメール送信
                    </Text>
                  </View>
                </View>
                <Switch
                  value={reminder.emailEnabled}
                  onValueChange={(val) =>
                    setReminder((prev) => (prev ? { ...prev, emailEnabled: val } : prev))
                  }
                  trackColor={{ false: theme.borderStrong, true: theme.accent }}
                />
              </View>
            </View>

            {/* 通知開始タイミング & 繰り返し間隔 */}
            <View
              style={[
                styles.cardBlock,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.blockTitle, { color: theme.text }]}>
                初回リマインドタイミング
              </Text>
              <View style={styles.optionWrap}>
                {DAYS_BEFORE_OPTIONS.map((opt) => {
                  const selected = reminder.daysBeforeDue === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() =>
                        setReminder((prev) =>
                          prev ? { ...prev, daysBeforeDue: opt.value } : prev
                        )
                      }
                      style={[
                        styles.choiceChip,
                        {
                          backgroundColor: selected ? theme.primary : theme.surface,
                          borderColor: selected ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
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

              <Text style={[styles.blockTitle, { color: theme.text, marginTop: 12 }]}>
                完了までの繰り返し間隔
              </Text>
              <View style={styles.optionWrap}>
                {REPEAT_INTERVAL_OPTIONS.map((opt) => {
                  const selected = reminder.repeatIntervalDays === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() =>
                        setReminder((prev) =>
                          prev ? { ...prev, repeatIntervalDays: opt.value } : prev
                        )
                      }
                      style={[
                        styles.choiceChip,
                        {
                          backgroundColor: selected ? theme.accent : theme.surface,
                          borderColor: selected ? theme.accent : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          {
                            color: selected ? '#FFFFFF' : theme.text,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.blockTitle, { color: theme.text, marginTop: 12 }]}>
                通知時刻
              </Text>
              <View style={styles.optionWrap}>
                {NOTIFY_HOUR_PRESETS.map((hour) => {
                  const selected = reminder.notifyHour === hour;
                  return (
                    <Pressable
                      key={hour}
                      onPress={() =>
                        setReminder((prev) =>
                          prev ? { ...prev, notifyHour: hour, notifyMinute: 0 } : prev
                        )
                      }
                      style={[
                        styles.choiceChip,
                        {
                          backgroundColor: selected ? theme.primary : theme.surface,
                          borderColor: selected ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          {
                            color: selected
                              ? theme.primaryTextOnColor
                              : theme.text,
                          },
                        ]}
                      >
                        {String(hour).padStart(2, '0')}:00
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 今後のリマインド予定プレビュー */}
            <View
              style={[
                styles.cardBlock,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.blockTitle, { color: theme.text }]}>
                今後のリマインド予定（完了すると自動停止）
              </Text>
              {task.status === 'completed' ? (
                <Text style={[styles.emptyTimeline, { color: theme.textMuted }]}>
                  このタスクは完了済みのため、すべてのリマインダーは停止しています。
                </Text>
              ) : previewSchedule.length === 0 ? (
                <Text style={[styles.emptyTimeline, { color: theme.textMuted }]}>
                  予定されているリマインダーはありません（通知設定をご確認ください）。
                </Text>
              ) : (
                <View style={styles.timelineList}>
                  {previewSchedule.map((dt, idx) => (
                    <View key={dt.toISOString()} style={styles.timelineRow}>
                      <View
                        style={[
                          styles.timelineDot,
                          {
                            backgroundColor:
                              idx === 0 ? theme.primary : theme.accent,
                          },
                        ]}
                      />
                      <Text style={[styles.timelineIndex, { color: theme.textMuted }]}>
                        {idx === 0 ? '次回' : `${idx + 1}回目`}
                      </Text>
                      <Text style={[styles.timelineDate, { color: theme.text }]}>
                        {formatReminderDateTime(dt)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {/* テスト送信ボタン */}
              <View style={styles.testRow}>
                <Pressable
                  onPress={() => sendTestReminder(task.id, 'push')}
                  style={[
                    styles.testBtn,
                    { backgroundColor: theme.primarySoft },
                  ]}
                >
                  <Ionicons name="notifications-outline" size={15} color={theme.primary} />
                  <Text style={[styles.testBtnText, { color: theme.primary }]}>
                    通知テスト
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => sendTestReminder(task.id, 'email')}
                  style={[
                    styles.testBtn,
                    { backgroundColor: theme.accentSoft },
                  ]}
                >
                  <Ionicons name="mail-outline" size={15} color={theme.accent} />
                  <Text style={[styles.testBtnText, { color: theme.accent }]}>
                    メールテスト送信
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Google Tasks 同期情報 */}
            <View
              style={[
                styles.syncInfoBox,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <Ionicons name="cloud-done-outline" size={16} color={theme.primary} />
              <Text style={[styles.syncInfoText, { color: theme.textSecondary }]}>
                Google Tasks 状態:{' '}
                {task.sync.status === 'synced'
                  ? `同期済み (${task.sync.googleTaskId})`
                  : task.sync.status === 'mock_synced'
                    ? `モック同期済み (${task.sync.googleTaskId})`
                    : task.sync.errorMessage || '未同期'}
              </Text>
            </View>

            {/* 保存 & 削除ボタン */}
            <View style={styles.bottomActions}>
              <Pressable
                onPress={handleDelete}
                style={[styles.deleteBtn, { backgroundColor: theme.dangerSoft }]}
              >
                <Ionicons name="trash-outline" size={18} color={theme.danger} />
                <Text style={[styles.deleteText, { color: theme.danger }]}>削除</Text>
              </Pressable>

              <Pressable
                onPress={handleSave}
                disabled={isSaving || !title.trim()}
                style={[
                  styles.saveBtn,
                  {
                    backgroundColor: theme.primary,
                    opacity: isSaving ? 0.7 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="checkmark"
                  size={20}
                  color={theme.primaryTextOnColor}
                />
                <Text
                  style={[styles.saveText, { color: theme.primaryTextOnColor }]}
                >
                  {isSaving ? '保存中...' : '変更を保存'}
                </Text>
              </Pressable>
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
    gap: 10,
    marginBottom: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  headerSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    gap: 14,
    paddingBottom: 16,
  },
  section: {
    gap: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
  },
  multilineInput: {
    minHeight: 62,
    textAlignVertical: 'top',
  },
  dateRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickDateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 2,
  },
  miniChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
  },
  miniChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardBlock: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  blockTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  switchSub: {
    fontSize: 11.5,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  optionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  choiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
  },
  choiceText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyTimeline: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  timelineList: {
    gap: 8,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  timelineIndex: {
    fontSize: 12,
    fontWeight: '700',
    width: 44,
  },
  timelineDate: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  testRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  testBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 11,
  },
  testBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  syncInfoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  syncInfoText: {
    fontSize: 12,
    flex: 1,
  },
  bottomActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
    height: 50,
    borderRadius: 15,
  },
  deleteText: {
    fontSize: 14,
    fontWeight: '800',
  },
  saveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 50,
    borderRadius: 15,
  },
  saveText: {
    fontSize: 15,
    fontWeight: '800',
  },
});
