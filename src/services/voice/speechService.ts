import { Platform } from 'react-native';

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

/**
 * 日本語音声認識セッションを開始します。
 * - Android / iOS APK: expo-speech-recognition によるネイティブリアルタイム日本語音声認識
 * - Web ブラウザ（Chrome / Edge）: Web Speech API でリアルタイム音声認識
 * - その他（Expo Go・デモ発話指定時）: サンプル音声ストリーミングへ安全にフォールバック
 */
export function startJapaneseSpeechRecognition(
  callbacks: SpeechSessionCallbacks,
  demoSampleText?: string
): SpeechSessionHandle {
  // 1) Android / iOS ネイティブ音声認識（APK 実機）
  const nativeMod = !demoSampleText ? getNativeSpeechModule() : null;
  if (nativeMod) {
    let latestTranscript = '';
    let finished = false;
    const subscriptions: Array<{ remove: () => void }> = [];

    const cleanup = () => {
      while (subscriptions.length > 0) {
        subscriptions.pop()?.remove();
      }
    };

    const finishOnce = (emitFinal: boolean) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (emitFinal && latestTranscript) {
        callbacks.onFinalResult(latestTranscript);
      }
      callbacks.onEnd();
    };

    subscriptions.push(
      nativeMod.addListener('result', (rawEvent) => {
        const event = rawEvent as {
          isFinal?: boolean;
          results?: Array<{ transcript?: string }>;
        };
        const text = event.results?.[0]?.transcript?.trim() ?? '';
        if (!text) return;
        latestTranscript = text;
        callbacks.onInterimResult(text);
        if (event.isFinal) {
          finishOnce(true);
        }
      }),
      nativeMod.addListener('error', (rawEvent) => {
        const event = rawEvent as { error?: string; message?: string };
        const code = event.error ?? 'unknown';
        if (code === 'not-allowed') {
          callbacks.onError('マイクと音声認識の権限が許可されていません。端末設定から許可してください。');
        } else if (code === 'no-speech' || code === 'speech-timeout') {
          callbacks.onError('音声が検出されませんでした。もう一度マイクをタップしてお話しください。');
        } else {
          callbacks.onError(`音声認識エラー (${code}): ${event.message || ''}`.trim());
        }
        finishOnce(false);
      }),
      nativeMod.addListener('end', () => {
        finishOnce(true);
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
        nativeMod.start({
          lang: 'ja-JP',
          interimResults: true,
          continuous: false,
        });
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
        try {
          nativeMod.stop();
        } catch {
          // ignore
        }
        finishOnce(true);
      },
    };
  }

  // 2) Web Speech API（Chrome / Edge）
  const Ctor = getBrowserSpeechRecognitionCtor();
  if (Ctor && !demoSampleText) {
    try {
      const recognition = new Ctor();
      recognition.lang = 'ja-JP';
      recognition.continuous = false;
      recognition.interimResults = true;

      let latestTranscript = '';

      recognition.onresult = (event) => {
        let combined = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          combined += item[0].transcript;
          if (item.isFinal) hasFinal = true;
        }
        latestTranscript = combined.trim();
        callbacks.onInterimResult(latestTranscript);
        if (hasFinal && latestTranscript) {
          callbacks.onFinalResult(latestTranscript);
        }
      };

      recognition.onerror = (event) => {
        const code = event.error ?? 'unknown';
        if (code === 'not-allowed') {
          callbacks.onError('マイクへのアクセスが許可されていません。ブラウザ設定またはサンプル音声をお試しください。');
        } else if (code === 'no-speech') {
          callbacks.onError('音声が検出されませんでした。もう一度お話しください。');
        } else {
          callbacks.onError(`音声認識エラー (${code})`);
        }
      };

      recognition.onend = () => {
        if (latestTranscript) {
          callbacks.onFinalResult(latestTranscript);
        }
        callbacks.onEnd();
      };

      recognition.start();

      return {
        mode: 'web_speech',
        stop: () => {
          try {
            recognition.stop();
          } catch {
            // ignore
          }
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
