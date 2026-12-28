import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTasks } from '../context/TaskContext';
import { parseJapaneseTaskLocally } from '../services/ai/localJapaneseParser';
import { parseNaturalLanguageTask } from '../services/ai/taskParserService';
import {
  formatReminderDateTime,
  getDueBadgeInfo,
  getFirstReminderDate,
} from '../services/reminder/reminderCalculator';

interface QuickTextInputSheetProps {
  visible: boolean;
  onClose: () => void;
}

const QUICK_DATE_CHIPS = [
  '今日までに、',
  '明日までに、',
  '明後日までに、',
  '来週の月曜までに、',
  '今月末までに、',
  '3日後に、',
];

export function QuickTextInputSheet({
  visible,
  onClose,
}: QuickTextInputSheetProps) {
  const { theme, settings, addTaskFromParsed } = useTasks();
  const insets = useSafeAreaInsets();
  const [inputText, setInputText] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!visible) {
      setInputText('');
      setIsSaving(false);
    }
  }, [visible]);

  // 入力に合わせてリアルタイムで自然言語解析をライブプレビュー
  const livePreview = useMemo(() => {
    if (!inputText.trim()) return null;
    return parseJapaneseTaskLocally(inputText);
  }, [inputText]);

  const handleInsertChip = (prefix: string) => {
    setInputText((prev) => {
      const trimmed = prev.trimStart();
      return `${prefix}${trimmed}`;
    });
  };

  const handleSubmit = async () => {
    if (!inputText.trim() || isSaving) return;
    setIsSaving(true);
    try {
      const parsed = await parseNaturalLanguageTask(inputText, {
        provider: settings.aiProvider,
        mockMode: settings.mockMode,
      });
      await addTaskFromParsed(parsed, 'text', inputText);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const previewDue = livePreview ? getDueBadgeInfo(livePreview.dueDate) : null;
  const previewFirstReminder = livePreview
    ? getFirstReminderDate(livePreview.dueDate, settings.defaultReminder)
    : null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: theme.overlay }]}
      >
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
            <View>
              <Text style={[styles.title, { color: theme.text }]}>
                フリックでタスク登録
              </Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                自然な日本語で入力するだけで期限と内容を自動抽出
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.surfaceSecondary }]}
            >
              <Ionicons name="close" size={20} color={theme.text} />
            </Pressable>
          </View>

          {/* クイック日付入力チップ（片手操作補助） */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {QUICK_DATE_CHIPS.map((chip) => (
              <Pressable
                key={chip}
                onPress={() => handleInsertChip(chip)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: theme.primarySoft,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: theme.primary }]}>
                  +{chip.replace('、', '')}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* メイン入力フィールド */}
          <View
            style={[
              styles.inputContainer,
              {
                backgroundColor: theme.surfaceSecondary,
                borderColor: theme.primary,
              },
            ]}
          >
            <TextInput
              value={inputText}
              onChangeText={setInputText}
              placeholder="例: 5月10日までに、レポートを提出する"
              placeholderTextColor={theme.textMuted}
              autoFocus
              multiline
              returnKeyType="done"
              style={[styles.textInput, { color: theme.text }]}
            />
          </View>

          {/* リアルタイム解析プレビュー */}
          {livePreview && previewDue && (
            <View
              style={[
                styles.livePreview,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <View style={styles.previewRow}>
                <Ionicons name="sparkles" size={14} color={theme.primary} />
                <Text style={[styles.previewTitle, { color: theme.text }]}>
                  {livePreview.title}
                </Text>
              </View>
              <View style={styles.previewMetaRow}>
                <View
                  style={[styles.metaPill, { backgroundColor: theme.primarySoft }]}
                >
                  <Ionicons name="calendar" size={12} color={theme.primary} />
                  <Text style={[styles.metaText, { color: theme.primary }]}>
                    期限: {livePreview.dueDate}（{previewDue.formattedDate}）
                    {livePreview.dueTime ? ` ${livePreview.dueTime}` : ''}
                  </Text>
                </View>
                <View
                  style={[styles.metaPill, { backgroundColor: theme.accentSoft }]}
                >
                  <Ionicons name="alarm" size={12} color={theme.accent} />
                  <Text style={[styles.metaText, { color: theme.accent }]}>
                    初回通知: {formatReminderDateTime(previewFirstReminder)}
                  </Text>
                </View>
              </View>
              <Text style={[styles.reasoning, { color: theme.textMuted }]}>
                {livePreview.reasoning}
              </Text>
            </View>
          )}

          {/* 登録アクションボタン */}
          <Pressable
            onPress={handleSubmit}
            disabled={!inputText.trim() || isSaving}
            style={({ pressed }) => [
              styles.submitBtn,
              {
                backgroundColor: inputText.trim()
                  ? theme.primary
                  : theme.surfaceSecondary,
                opacity: pressed || isSaving ? 0.8 : 1,
              },
            ]}
          >
            <Ionicons
              name="send"
              size={18}
              color={
                inputText.trim() ? theme.primaryTextOnColor : theme.textMuted
              }
            />
            <Text
              style={[
                styles.submitText,
                {
                  color: inputText.trim()
                    ? theme.primaryTextOnColor
                    : theme.textMuted,
                },
              ]}
            >
              {isSaving ? '解析・登録中...' : 'タスクを登録する'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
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
    gap: 12,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: {
    gap: 7,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputContainer: {
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  textInput: {
    fontSize: 16,
    minHeight: 54,
    textAlignVertical: 'top',
  },
  livePreview: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 7,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    flex: 1,
  },
  previewMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  metaText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  reasoning: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  submitBtn: {
    height: 50,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitText: {
    fontSize: 15,
    fontWeight: '800',
  },
});
