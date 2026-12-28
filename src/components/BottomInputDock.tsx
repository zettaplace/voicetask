import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TaskFilter, useTasks } from '../context/TaskContext';

interface BottomInputDockProps {
  onPressVoice: () => void;
  onPressText: () => void;
}

const FILTER_TABS: Array<{ key: TaskFilter; label: string }> = [
  { key: 'pending', label: '未完了' },
  { key: 'all', label: 'すべて' },
  { key: 'completed', label: '完了' },
];

export function BottomInputDock({
  onPressVoice,
  onPressText,
}: BottomInputDockProps) {
  const { filter, setFilter, theme } = useTasks();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          paddingBottom: Math.max(insets.bottom, 14),
          shadowColor: theme.shadowColor,
        },
      ]}
    >
      {/* 片手で届くフィルターセグメント */}
      <View
        style={[
          styles.filterBar,
          { backgroundColor: theme.surfaceSecondary },
        ]}
      >
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setFilter(tab.key)}
              style={[
                styles.filterTab,
                active && {
                  backgroundColor: theme.surface,
                  shadowColor: theme.shadowColor,
                  shadowOpacity: 0.08,
                  shadowRadius: 4,
                  shadowOffset: { width: 0, height: 1 },
                  elevation: 2,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  {
                    color: active ? theme.primary : theme.textSecondary,
                    fontWeight: active ? '800' : '600',
                  },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* 大きな音声入力ボタン + フリック（テキスト）入力ボタン */}
      <View style={styles.actionRow}>
        <Pressable
          onPress={onPressVoice}
          accessibilityLabel="音声入力でタスクを追加"
          style={({ pressed }) => [
            styles.micButton,
            {
              backgroundColor: theme.primary,
              transform: [{ scale: pressed ? 0.97 : 1 }],
              shadowColor: theme.primary,
            },
          ]}
        >
          <View style={styles.micIconCircle}>
            <Ionicons name="mic" size={26} color={theme.primary} />
          </View>
          <View style={styles.micLabelGroup}>
            <Text style={[styles.micTitle, { color: theme.primaryTextOnColor }]}>
              音声でタスク追加
            </Text>
            <Text style={[styles.micSub, { color: theme.primaryTextOnColor }]}>
              例「来週の月曜までに〜」
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={onPressText}
          accessibilityLabel="フリック入力でタスクを追加"
          style={({ pressed }) => [
            styles.textButton,
            {
              backgroundColor: theme.accentSoft,
              borderColor: theme.accent,
              transform: [{ scale: pressed ? 0.96 : 1 }],
            },
          ]}
        >
          <Ionicons name="create-outline" size={24} color={theme.accent} />
          <Text style={[styles.textButtonLabel, { color: theme.accent }]}>
            フリック
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 10,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 10,
  },
  filterBar: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    gap: 4,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterText: {
    fontSize: 13,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  micButton: {
    flex: 1,
    height: 62,
    borderRadius: 20,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 5,
  },
  micIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  micLabelGroup: {
    flex: 1,
  },
  micTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  micSub: {
    fontSize: 11,
    opacity: 0.88,
    marginTop: 1,
  },
  textButton: {
    width: 86,
    height: 62,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  textButtonLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
});
