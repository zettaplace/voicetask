import { Platform } from 'react-native';

/** 無音状態で自動終了するまでの待機時間（ミリ秒）: 8秒 */
export const DEFAULT_VOICE_SILENCE_TIMEOUT_MS = 8000;

export interface SpeechSessionCallbacks {
  onInterimResult: (transcript: string) => void;
  onFinalResult: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

export interface SpeechSessionHandle {
  stop: () => void;
  mode: 'native_speech' | 'web_speech' | 'simulation';
}

export interface SpeechSessionOptions {
  /** 無音待機時間（ミリ秒、デフォルト 8000ms = 8秒） */
  silenceTimeoutMs?: number;
  /** シミュレーション用デモテキスト */
  demoSampleText?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface NativeSpeechModuleLike {
  isRecognitionAvailable?: () => boolean;
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  start: (options: {
    lang: string;
    interimResults?: boolean;
    continuous?: boolean;
    androidIntentOptions?: Record<string, unknown>;
  }) => void;
  stop: () => void;
  addListener: (
    eventName: 'result' | 'error' | 'end',
    listener: (event: unknown) => void
  ) => { remove: () => void };
}

export const VOICE_DEMO_SAMPLES = [
  '来週の月曜までに、プロジェクトの見積書をクライアントへ送る',
  '明日の午後3時までに、歯医者の予約確認をする',
  '今月末までに、経費精算と領収書の提出を済ませる',
  '3日後に、ふるさと納税のワンストップ申請書を郵送する',
  '1月15日までに、新年会の会場を予約して案内を送る',
];

function getNativeSpeechModule(): NativeSpeechModuleLike | null {
  if (Platform.OS === 'web') return null;
  try {
    // Development Build / APK ではネイティブモジュールが利用可能、Expo Go では null にフォールバック
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pkg = require('expo-speech-recognition') as {
      ExpoSpeechRecognitionModule?: NativeSpeechModuleLike;
    };
    const mod = pkg?.ExpoSpeechRecognitionModule;
    if (!mod) return null;
    if (typeof mod.isRecognitionAvailable === 'function' && !mod.isRecognitionAvailable()) {
      return null;
    }
    return mod;
  } catch {
    return null;
  }
}

function getBrowserSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isLiveSpeechRecognitionAvailable(): boolean {
  return getNativeSpeechModule() !== null || getBrowserSpeechRecognitionCtor() !== null;
}

// 後方互換エイリアス
export const isNativeWebSpeechAvailable = isLiveSpeechRecognitionAvailable;

function joinTranscriptParts(committed: string[], current: string): string {
  const parts = [...committed, current.trim()].filter(Boolean);
  return parts.join(' ').trim();
}

/**
 * 日本語音声認識セッションを開始します。
 * - Android / iOS APK: expo-speech-recognition による連続認識 + 無音8秒待機（OS側の早期終了時も自動再開）
 * - Web ブラウザ（Chrome / Edge）: Web Speech API 連続認識 + 無音8秒待機
 * - その他（Expo Go・デモ発話指定時）: サンプル音声ストリーミングへ安全にフォールバック
 */
export function startJapaneseSpeechRecognition(
  callbacks: SpeechSessionCallbacks,
  demoSampleTextOrOptions?: string | SpeechSessionOptions
): SpeechSessionHandle {
  const options: SpeechSessionOptions =
    typeof demoSampleTextOrOptions === 'string'
      ? { demoSampleText: demoSampleTextOrOptions }
      : demoSampleTextOrOptions ?? {};

  const silenceTimeoutMs = options.silenceTimeoutMs ?? DEFAULT_VOICE_SILENCE_TIMEOUT_MS;
  const demoSampleText = options.demoSampleText;

  // 1) Android / iOS ネイティブ音声認識（APK 実機）
  const nativeMod = !demoSampleText ? getNativeSpeechModule() : null;
  if (nativeMod) {
    const committedSegments: string[] = [];
    let currentInterim = '';
    let finished = false;
    let userStopped = false;
    let silenceTimer: ReturnType<typeof setTimeout> | null = null;
    let restartTimer: ReturnType<typeof setTimeout> | null = null;
    let lastActivityAt = Date.now();
    const subscriptions: Array<{ remove: () => void }> = [];

    const clearTimers = () => {
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
      if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
    };

    const cleanup = () => {
      clearTimers();
      while (subscriptions.length > 0) {
        subscriptions.pop()?.remove();
      }
    };

    const getCombinedText = () => joinTranscriptParts(committedSegments, currentInterim);

    const finishOnce = (emitFinal: boolean) => {
      if (finished) return;
      finished = true;
      userStopped = true;
      cleanup();
      const combined = getCombinedText();
      if (emitFinal && combined) {
        callbacks.onFinalResult(combined);
      } else if (emitFinal && !combined) {
        callbacks.onError('音声が検出されませんでした。もう一度マイクをタップしてお話しください。');
      }
      callbacks.onEnd();
    };

    const resetSilenceTimer = () => {
      lastActivityAt = Date.now();
      if (silenceTimer) clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => {
        if (finished) return;
        userStopped = true;
        try {
          nativeMod.stop();
        } catch {
          // ignore
        }
        finishOnce(true);
      }, silenceTimeoutMs);
    };

    const startNativeSession = () => {
      if (finished || userStopped) return;
      try {
        nativeMod.start({
          lang: 'ja-JP',
          interimResults: true,
          continuous: true,
          androidIntentOptions: {
            EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: silenceTimeoutMs,
            EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: Math.max(
              4000,
              silenceTimeoutMs - 2000
            ),
            EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: silenceTimeoutMs,
          },
        });
      } catch (err) {
        callbacks.onError(
          `音声認識を開始できませんでした: ${err instanceof Error ? err.message : '不明なエラー'}`
        );
        finishOnce(false);
      }
    };

    const scheduleAutoRestartIfWithinWindow = () => {
      if (finished || userStopped) return;
      const elapsed = Date.now() - lastActivityAt;
      if (elapsed >= silenceTimeoutMs - 300) {
        finishOnce(true);
        return;
      }
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        if (!finished && !userStopped) {
          startNativeSession();
        }
      }, 250);
    };

    subscriptions.push(
      nativeMod.addListener('result', (rawEvent) => {
        if (finished) return;
        const event = rawEvent as {
          isFinal?: boolean;
          results?: Array<{ transcript?: string }>;
        };
        const text = event.results?.[0]?.transcript?.trim() ?? '';
        if (!text) return;

        resetSilenceTimer();
        if (event.isFinal) {
          committedSegments.push(text);
          currentInterim = '';
        } else {
          currentInterim = text;
        }
        callbacks.onInterimResult(getCombinedText());
      }),
      nativeMod.addListener('error', (rawEvent) => {
        if (finished) return;
        const event = rawEvent as { error?: string; message?: string };
        const code = event.error ?? 'unknown';

        // 無音タイムアウト系の早期終了は、設定した8秒ウィンドウ内なら自動再開して待機を継続
        if (code === 'no-speech' || code === 'speech-timeout') {
          scheduleAutoRestartIfWithinWindow();
          return;
        }
        if (code === 'aborted' && userStopped) {
          return;
        }

        if (code === 'not-allowed') {
          callbacks.onError('マイクと音声認識の権限が許可されていません。端末設定から許可してください。');
        } else {
          callbacks.onError(`音声認識エラー (${code}): ${event.message || ''}`.trim());
        }
        finishOnce(false);
      }),
      nativeMod.addListener('end', () => {
        if (finished) return;
        if (currentInterim) {
          committedSegments.push(currentInterim);
          currentInterim = '';
        }
        if (userStopped) {
          finishOnce(true);
          return;
        }
        // Android 側が早めにセッションを閉じた場合、残り無音待機時間内なら自動再開
        scheduleAutoRestartIfWithinWindow();
      })
    );

    nativeMod
      .requestPermissionsAsync()
      .then((perm) => {
        if (finished) return;
        if (!perm.granted) {
          callbacks.onError('マイクへのアクセスが拒否されました。Android のアプリ権限からマイクを許可してください。');
          finishOnce(false);
          return;
        }
        resetSilenceTimer();
        startNativeSession();
      })
      .catch((err) => {
        callbacks.onError(
          `音声認識を開始できませんでした: ${err instanceof Error ? err.message : '不明なエラー'}`
        );
        finishOnce(false);
      });

    return {
      mode: 'native_speech',
      stop: () => {
        userStopped = true;
        try {
          nativeMod.stop();
        } catch {
          // ignore
        }
        finishOnce(true);
      },
    };
  }

  // 2) Web Speech API（Chrome / Edge）連続認識 + 無音8秒待機
  const Ctor = getBrowserSpeechRecognitionCtor();
  if (Ctor && !demoSampleText) {
    try {
      const committedSegments: string[] = [];
      let currentInterim = '';
      let finished = false;
      let userStopped = false;
      let silenceTimer: ReturnType<typeof setTimeout> | null = null;
      let restartTimer: ReturnType<typeof setTimeout> | null = null;
      let lastActivityAt = Date.now();
      let activeRecognition: BrowserSpeechRecognition | null = null;

      const clearTimers = () => {
        if (silenceTimer) {
          clearTimeout(silenceTimer);
          silenceTimer = null;
        }
        if (restartTimer) {
          clearTimeout(restartTimer);
          restartTimer = null;
        }
      };

      const getCombinedText = () => joinTranscriptParts(committedSegments, currentInterim);

      const finishOnce = (emitFinal: boolean) => {
        if (finished) return;
        finished = true;
        userStopped = true;
        clearTimers();
        const combined = getCombinedText();
        if (emitFinal && combined) {
          callbacks.onFinalResult(combined);
        } else if (emitFinal && !combined) {
          callbacks.onError('音声が検出されませんでした。もう一度お話しください。');
        }
        callbacks.onEnd();
      };

      const resetSilenceTimer = () => {
        lastActivityAt = Date.now();
        if (silenceTimer) clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => {
          if (finished) return;
          userStopped = true;
          try {
            activeRecognition?.stop();
          } catch {
            // ignore
          }
          finishOnce(true);
        }, silenceTimeoutMs);
      };

      const startWebSession = () => {
        if (finished || userStopped) return;
        const recognition = new Ctor();
        activeRecognition = recognition;
        recognition.lang = 'ja-JP';
        recognition.continuous = true;
        recognition.interimResults = true;

        let sessionFinal = '';

        recognition.onresult = (event) => {
          if (finished) return;
          resetSilenceTimer();
          let finals = '';
          let interims = '';
          for (let i = 0; i < event.results.length; i++) {
            const item = event.results[i];
            if (item.isFinal) {
              finals += item[0].transcript;
            } else {
              interims += item[0].transcript;
            }
          }
          sessionFinal = finals.trim();
          currentInterim = [sessionFinal, interims.trim()].filter(Boolean).join(' ');
          callbacks.onInterimResult(getCombinedText());
        };

        recognition.onerror = (event) => {
          if (finished) return;
          const code = event.error ?? 'unknown';
          if (code === 'no-speech') {
            return; // onend でウィンドウ内なら自動再開
          }
          if (code === 'aborted' && userStopped) {
            return;
          }
          if (code === 'not-allowed') {
            callbacks.onError('マイクへのアクセスが許可されていません。ブラウザ設定またはサンプル音声をお試しください。');
          } else {
            callbacks.onError(`音声認識エラー (${code})`);
          }
          finishOnce(false);
        };

        recognition.onend = () => {
          if (finished) return;
          if (currentInterim) {
            committedSegments.push(currentInterim);
            currentInterim = '';
          }
          if (userStopped) {
            finishOnce(true);
            return;
          }
          const elapsed = Date.now() - lastActivityAt;
          if (elapsed >= silenceTimeoutMs - 300) {
            finishOnce(true);
            return;
          }
          if (restartTimer) clearTimeout(restartTimer);
          restartTimer = setTimeout(() => {
            if (!finished && !userStopped) {
              startWebSession();
            }
          }, 200);
        };

        recognition.start();
      };

      resetSilenceTimer();
      startWebSession();

      return {
        mode: 'web_speech',
        stop: () => {
          userStopped = true;
          try {
            activeRecognition?.stop();
          } catch {
            // ignore
          }
          finishOnce(true);
        },
      };
    } catch {
      // フォールバックへ
    }
  }

  // 3) シミュレーション音声入力（デモ発話・Expo Go 動作確認用）
  const sample =
    demoSampleText ??
    VOICE_DEMO_SAMPLES[Math.floor(Math.random() * VOICE_DEMO_SAMPLES.length)];
  const chars = Array.from(sample);
  let index = 0;
  let stopped = false;

  const timer = setInterval(() => {
    if (stopped) {
      clearInterval(timer);
      return;
    }
    index = Math.min(chars.length, index + 2);
    const partial = chars.slice(0, index).join('');
    callbacks.onInterimResult(partial);

    if (index >= chars.length) {
      clearInterval(timer);
      callbacks.onFinalResult(sample);
      callbacks.onEnd();
    }
  }, 65);

  return {
    mode: 'simulation',
    stop: () => {
      stopped = true;
      clearInterval(timer);
      const partial = chars.slice(0, index).join('');
      if (partial) {
        callbacks.onFinalResult(partial);
      }
      callbacks.onEnd();
    },
  };
}
