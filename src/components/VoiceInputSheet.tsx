import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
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
import { ParsedTaskResult } from '../types/task';
import { parseNaturalLanguageTask } from '../services/ai/taskParserService';
import {
  isNativeWebSpeechAvailable,
  SpeechSessionHandle,
  startJapaneseSpeechRecognition,
  VOICE_DEMO_SAMPLES,
} from '../services/voice/speechService';
import {
  formatReminderDateTime,
  formatReminderRuleSummary,
  getFirstReminderDate,
} from '../services/reminder/reminderCalculator';

interface VoiceInputSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function VoiceInputSheet({ visible, onClose }: VoiceInputSheetProps) {
  const { theme, settings, addTaskFromParsed } = useTasks();
  const insets = useSafeAreaInsets();

  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [parsed, setParsed] = useState<ParsedTaskResult | null>(null);
  const [editedTitle, setEditedTitle] = useState('');
  const [editedDueDate, setEditedDueDate] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [sessionMode, setSessionMode] = useState<
    'native_speech' | 'web_speech' | 'simulation' | null
  >(null);

  const sessionRef = useRef<SpeechSessionHandle | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) {
      sessionRef.current?.stop();
      sessionRef.current = null;
      setIsListening(false);
      setTranscript('');
      setParsed(null);
      setEditedTitle('');
      setEditedDueDate('');
      setVoiceError(null);
      setSessionMode(null);
    }
  }, [visible]);

  useEffect(() => {
    if (!isListening) {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.18,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isListening, pulseAnim]);

  const runParse = async (text: string) => {
    if (!text.trim()) return;
    setIsParsing(true);
    try {
      const result = await parseNaturalLanguageTask(text, {
        provider: settings.aiProvider,
        mockMode: settings.mockMode,
      });
      setParsed(result);
      setEditedTitle(result.title);
      setEditedDueDate(result.dueDate);
    } finally {
      setIsParsing(false);
    }
  };

  const handleStartListening = (sampleText?: string) => {
    setVoiceError(null);
    setParsed(null);
    setTranscript('');
    setIsListening(true);

    const handle = startJapaneseSpeechRecognition(
      {
        onInterimResult: (text) => {
          setTranscript(text);
        },
        onFinalResult: (finalText) => {
          setTranscript(finalText);
          runParse(finalText);
        },
        onError: (msg) => {
          setVoiceError(msg);
          setIsListening(false);
        },
        onEnd: () => {
          setIsListening(false);
        },
      },
      sampleText
    );

    sessionRef.current = handle;
    setSessionMode(handle.mode);
  };

  const handleStopListening = () => {
    sessionRef.current?.stop();
    setIsListening(false);
    if (transcript.trim() && !parsed) {
      runParse(transcript);
    }
  };

  const handleRegister = async () => {
    if (!parsed || isSaving) return;
    setIsSaving(true);
    try {
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(editedDueDate.trim())
        ? editedDueDate.trim()
        : parsed.dueDate;
      await addTaskFromParsed(
        {
          ...parsed,
          title: editedTitle.trim() || parsed.title,
          dueDate: validDate,
        },
        'voice',
        transcript
      );
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const firstReminderPreview =
    parsed && /^\d{4}-\d{2}-\d{2}$/.test(editedDueDate.trim())
      ? getFirstReminderDate(editedDueDate.trim(), settings.defaultReminder)
      : null;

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

          <View style={styles.sheetHeader}>
            <View>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>
                音声でタスク登録
              </Text>
              <Text style={[styles.sheetSub, { color: theme.textMuted }]}>
                {isNativeWebSpeechAvailable()
                  ? '話しかけると日付と内容を自動抽出します'
                  : 'マイクまたはサンプル発話で自動解析を体験できます'}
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
            contentContainerStyle={styles.body}
          >
            {/* 大きな録音マイクボタン */}
            <View style={styles.micStage}>
              <Animated.View
                style={[
                  styles.pulseRing,
                  {
                    backgroundColor: isListening
                      ? theme.primarySoft
                      : 'transparent',
                    transform: [{ scale: pulseAnim }],
                  },
                ]}
              >
                <Pressable
                  onPress={() =>
                    isListening ? handleStopListening() : handleStartListening()
                  }
                  style={[
                    styles.bigMicBtn,
                    {
                      backgroundColor: isListening ? theme.danger : theme.primary,
                    },
                  ]}
                >
                  <Ionicons
                    name={isListening ? 'stop' : 'mic'}
                    size={36}
                    color="#FFFFFF"
                  />
                </Pressable>
              </Animated.View>
              <Text style={[styles.micHint, { color: theme.textSecondary }]}>
                {isListening
                  ? sessionMode === 'simulation'
                    ? '音声認識シミュレーション中...（タップで停止）'
                    : '聞き取り中（無音 8 秒まで待機・話し終わったらタップ）'
                  : 'マイクをタップして話しかける'}
              </Text>
            </View>

            {voiceError && (
              <View
                style={[styles.errorBox, { backgroundColor: theme.dangerSoft }]}
              >
                <Ionicons name="alert-circle" size={16} color={theme.danger} />
                <Text style={[styles.errorText, { color: theme.danger }]}>
                  {voiceError}
                </Text>
              </View>
            )}

            {/* 書き起こしテキスト表示・編集欄 */}
            <View
              style={[
                styles.transcriptBox,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: isListening ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                認識テキスト（タップして微修正・キーボード音声入力も可）
              </Text>
              <TextInput
                value={transcript}
                onChangeText={setTranscript}
                onEndEditing={() => {
                  if (transcript.trim()) runParse(transcript);
                }}
                placeholder="例: 「来週の月曜までに、見積書を送る」"
                placeholderTextColor={theme.textMuted}
                multiline
                style={[styles.transcriptInput, { color: theme.text }]}
              />
              {transcript.trim().length > 0 && !isListening && (
                <Pressable
                  onPress={() => runParse(transcript)}
                  style={[styles.reparseBtn, { backgroundColor: theme.primarySoft }]}
                >
                  <Ionicons name="sparkles" size={14} color={theme.primary} />
                  <Text style={[styles.reparseText, { color: theme.primary }]}>
                    この文章をAI解析する
                  </Text>
                </Pressable>
              )}
            </View>

            {/* クイック発話デモサンプル */}
            {!parsed && !isListening && (
              <View style={styles.samplesSection}>
                <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                  ワンタップで音声認識デモを試す
                </Text>
                <View style={styles.sampleList}>
                  {VOICE_DEMO_SAMPLES.slice(0, 3).map((sample) => (
                    <Pressable
                      key={sample}
                      onPress={() => handleStartListening(sample)}
                      style={({ pressed }) => [
                        styles.sampleChip,
                        {
                          backgroundColor: theme.surfaceSecondary,
                          borderColor: theme.border,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <Ionicons
                        name="volume-medium-outline"
                        size={15}
                        color={theme.primary}
                      />
                      <Text
                        numberOfLines={1}
                        style={[styles.sampleText, { color: theme.text }]}
                      >
                        {sample}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            {/* 解析中インジケーター */}
            {isParsing && (
              <View style={styles.parsingRow}>
                <ActivityIndicator color={theme.primary} />
                <Text style={[styles.parsingText, { color: theme.textSecondary }]}>
                  自然言語から期限とタスク内容を構造化中...
                </Text>
              </View>
            )}

            {/* 構造化AI解析プレビューカード */}
            {parsed && !isParsing && (
              <View
                style={[
                  styles.previewCard,
                  {
                    backgroundColor: theme.surfaceSecondary,
                    borderColor: theme.primary,
                  },
                ]}
              >
                <View style={styles.previewHeader}>
                  <View style={styles.previewBadge}>
                    <Ionicons name="sparkles" size={14} color={theme.primary} />
                    <Text style={[styles.previewBadgeText, { color: theme.primary }]}>
                      構造化解析結果（{parsed.provider.toUpperCase()} / 信頼度{' '}
                      {Math.round(parsed.confidence * 100)}%）
                    </Text>
                  </View>
                </View>

                <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                  抽出されたタスク内容
                </Text>
                <TextInput
                  value={editedTitle}
                  onChangeText={setEditedTitle}
                  style={[
                    styles.fieldInput,
                    {
                      backgroundColor: theme.surface,
                      color: theme.text,
                      borderColor: theme.border,
                    },
                  ]}
                />

                <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                  抽出・補完された期限日 (YYYY-MM-DD)
                </Text>
                <TextInput
                  value={editedDueDate}
                  onChangeText={setEditedDueDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.fieldInput,
                    {
                      backgroundColor: theme.surface,
                      color: theme.text,
                      borderColor: theme.border,
                    },
                  ]}
                />

                <Text style={[styles.reasoningText, { color: theme.textSecondary }]}>
                  💡 {parsed.reasoning}
                </Text>

                <View
                  style={[
                    styles.reminderSummaryBox,
                    { backgroundColor: theme.accentSoft },
                  ]}
                >
                  <Ionicons name="alarm-outline" size={16} color={theme.accent} />
                  <Text style={[styles.reminderSummaryText, { color: theme.accent }]}>
                    初回通知: {formatReminderDateTime(firstReminderPreview)}（
                    {formatReminderRuleSummary(settings.defaultReminder)}）
                  </Text>
                </View>

                <Pressable
                  onPress={handleRegister}
                  disabled={isSaving || !editedTitle.trim()}
                  style={({ pressed }) => [
                    styles.submitBtn,
                    {
                      backgroundColor: theme.primary,
                      opacity: pressed || isSaving ? 0.8 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name="checkmark-circle"
                    size={20}
                    color={theme.primaryTextOnColor}
                  />
                  <Text
                    style={[
                      styles.submitBtnText,
                      { color: theme.primaryTextOnColor },
                    ]}
                  >
                    {isSaving
                      ? '登録中...'
                      : 'Google Tasksに登録 & リマインド予約'}
                  </Text>
                </Pressable>
              </View>
            )}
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
    maxHeight: '88%',
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
  sheetSub: {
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
  body: {
    gap: 14,
    paddingBottom: 10,
  },
  micStage: {
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
  },
  pulseRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigMicBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  micHint: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
  },
  errorText: {
    fontSize: 12.5,
    flex: 1,
  },
  transcriptBox: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    gap: 6,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  transcriptInput: {
    fontSize: 15,
    minHeight: 46,
    textAlignVertical: 'top',
  },
  reparseBtn: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  reparseText: {
    fontSize: 12,
    fontWeight: '700',
  },
  samplesSection: {
    gap: 8,
  },
  sampleList: {
    gap: 7,
  },
  sampleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  sampleText: {
    fontSize: 13,
    flex: 1,
  },
  parsingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  parsingText: {
    fontSize: 13,
    fontWeight: '600',
  },
  previewCard: {
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 14,
    gap: 8,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  previewBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 2,
  },
  fieldInput: {
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
    fontWeight: '600',
  },
  reasoningText: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  reminderSummaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    padding: 10,
    borderRadius: 11,
  },
  reminderSummaryText: {
    fontSize: 12,
    fontWeight: '700',
    flex: 1,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 15,
    marginTop: 4,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
});
