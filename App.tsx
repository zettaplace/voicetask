import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { TaskProvider, useTasks } from './src/context/TaskContext';
import { HeaderBar } from './src/components/HeaderBar';
import { TaskCard } from './src/components/TaskCard';
import { BottomInputDock } from './src/components/BottomInputDock';
import { VoiceInputSheet } from './src/components/VoiceInputSheet';
import { QuickTextInputSheet } from './src/components/QuickTextInputSheet';
import { TaskDetailSheet } from './src/components/TaskDetailSheet';
import { SettingsModal } from './src/components/SettingsModal';
import { Task } from './src/types/task';

function HomeScreen() {
  const {
    filteredTasks,
    filter,
    theme,
    isLoading,
    toastMessage,
    toggleTaskCompletion,
  } = useTasks();

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safeArea, { backgroundColor: theme.background }]}
    >
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />

      {/* モバイルファースト中央フレーム（大画面Webではスマホ幅に綺麗に収める） */}
      <View
        style={[
          styles.shell,
          Platform.OS === 'web' && styles.webShell,
          { backgroundColor: theme.background, borderColor: theme.border },
        ]}
      >
        <HeaderBar onOpenSettings={() => setSettingsOpen(true)} />

        {isLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[styles.loadingText, { color: theme.textMuted }]}>
              タスクを読み込み中...
            </Text>
          </View>
        ) : (
          <FlatList
            data={filteredTasks}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <TaskCard
                task={item}
                theme={theme}
                onToggleComplete={toggleTaskCompletion}
                onOpenDetail={(t) => setSelectedTask(t)}
              />
            )}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <View
                  style={[
                    styles.emptyIconCircle,
                    { backgroundColor: theme.primarySoft },
                  ]}
                >
                  <Ionicons
                    name={
                      filter === 'completed'
                        ? 'checkmark-done-outline'
                        : 'mic-outline'
                    }
                    size={34}
                    color={theme.primary}
                  />
                </View>
                <Text style={[styles.emptyTitle, { color: theme.text }]}>
                  {filter === 'completed'
                    ? '完了したタスクはまだありません'
                    : filter === 'urgent'
                      ? '明日まで・期限超過のタスクはありません'
                      : '未完了のタスクはありません'}
                </Text>
                <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                  下の「音声でタスク追加」または「フリック」から、
                  {'\n'}「来週の月曜までに〜」と手軽に話しかけてみましょう。
                </Text>
              </View>
            }
          />
        )}

        {/* トースト通知 */}
        {toastMessage && (
          <View
            pointerEvents="none"
            style={[
              styles.toast,
              {
                backgroundColor: theme.isDark ? '#1E293B' : '#0F172A',
              },
            ]}
          >
            <Ionicons name="checkmark-circle" size={16} color="#38BDF8" />
            <Text style={styles.toastText}>{toastMessage}</Text>
          </View>
        )}

        {/* 画面下部：片手操作の親指ゾーン */}
        <BottomInputDock
          onPressVoice={() => setVoiceOpen(true)}
          onPressText={() => setTextOpen(true)}
        />

        {/* 各種ボトムシート・モーダル */}
        <VoiceInputSheet
          visible={voiceOpen}
          onClose={() => setVoiceOpen(false)}
        />
        <QuickTextInputSheet
          visible={textOpen}
          onClose={() => setTextOpen(false)}
        />
        <TaskDetailSheet
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
        />
        <SettingsModal
          visible={settingsOpen}
          onClose={() => setSettingsOpen(false)}
        />
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <TaskProvider>
        <HomeScreen />
      </TaskProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  shell: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
  },
  webShell: {
    maxWidth: 480,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 2,
    paddingBottom: 16,
    flexGrow: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: 28,
    gap: 10,
  },
  emptyIconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  toast: {
    position: 'absolute',
    bottom: 138,
    left: 20,
    right: 20,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  toastText: {
    color: '#F8FAFC',
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1,
  },
});
