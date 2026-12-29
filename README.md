# VoiceTask（仮） — 音声・フリック入力 & Google Tasks 連携 Android ToDo アプリ

音声またはフリック入力で自然な日本語からタスクを即登録し、**Google Tasks** と自動同期しながら **Android プッシュ通知 + メール** で確実にリマインドしてくれるモバイルファースト ToDo アプリです（Expo / React Native + TypeScript）。

---

## 主な機能

1. **高精度な日本語自然言語解析（AI プロンプト + ローカルハイブリッド）**
   - 「来週の月曜までに、プロジェクトの見積書をクライアントへ送る」「1月15日までに新年会の会場を予約」「3日後の午後3時半に歯医者」などの自然な日本語から、**期限日 (`YYYY-MM-DD`)・時刻・タスク内容**を JSON 構造化データで抽出します。
   - 年が省略された日付が過去になる場合は自動で翌年に補完し、相対日付（明日・明後日・来週の〇曜・今月末・N日後など）や全角・漢数字にも対応します。
   - Gemini API / OpenAI API 用の厳密な日本語 JSON 抽出システムプロンプトを内蔵し、APIキー未設定やオフライン時はローカル日本語パーサーへ自動フォールバックします。

2. **Google Tasks API 連携 & モックモード**
   - タスク登録・編集・完了トグル・削除を Google Tasks API v1 と同期します。
   - 完了チェックボックスをワンタップすると、リマインダーが即座に停止し、Google Tasks 側も完了 (`completed`) 状態に同期されます。
   - 初期設定では **モックモード (`EXPO_PUBLIC_MOCK_MODE=true`)** が有効になっているため、OAuth や API キーを準備する前からローカルですぐに全機能を体験できます。

3. **確実なリマインダー（プッシュ通知 + メール）とバックグラウンド定期実行**
   - **標準挙動**: 期限の **前日 (09:00)** にプッシュ通知＆メールでお知らせし、タスクが「完了」になるまで **2日置き** に継続リマインドします。
   - **柔軟なカスタマイズ**: アプリ設定（デフォルト値）および各タスクの「詳細・設定」ボトムシートから、開始タイミング（当日／前日／2日前／3日前／1週間前）、繰り返し間隔（繰り返しなし／毎日／2日置き／3日置き／毎週）、通知時刻、通知／メールの個別 ON/OFF を変更できます。
   - **バックグラウンド実行**: Android 向け `expo-notifications` + `expo-background-fetch` / `expo-task-manager` に加え、端末が閉じていてもメール配信を継続できる軽量バックエンドサーバー (`server/src/index.ts`) を同梱しています。

4. **片手操作（モバイルファースト）UI & ダークモード**
   - 白基調＋爽やかなブルー＆ティールのモダン配色。システム連動および手動切替のダークモードに対応しています。
   - 親指が届く画面下部にフィルター切替、大きな **音声でタスク追加（マイク）** ボタン、**フリック** ボタンを集約しています。

---

## ディレクトリ構成

```text
todo_app/
├── App.tsx                                    # アプリエントリー・ホーム画面
├── app.json                                   # Expo / Android 権限・通知チャンネル設定
├── .env.example                               # 環境変数テンプレート
├── src/
│   ├── types/task.ts                          # タスク・リマインダー・設定の型定義
│   ├── config/env.ts                          # 環境変数読み込み
│   ├── theme/colors.ts                        # ライト / ダークカラーパレット
│   ├── context/TaskContext.tsx                # 状態管理・同期・通知統合コンテキスト
│   ├── components/
│   │   ├── HeaderBar.tsx                      # ヘッダー・同期ステータス・件数サマリー
│   │   ├── TaskCard.tsx                       # ワンタップ完了・期限・次回通知・ON/OFF表示カード
│   │   ├── BottomInputDock.tsx                # 下部片手操作ドック（音声・フリック・フィルタ）
│   │   ├── VoiceInputSheet.tsx                # 音声入力・波形アニメ・AI構造化プレビュー
│   │   ├── QuickTextInputSheet.tsx            # フリック入力・ライブ解析プレビュー
│   │   ├── TaskDetailSheet.tsx                # 詳細・リマインダー間隔変更・予定確認・テスト送信
│   │   └── SettingsModal.tsx                  # 設定・Google連携・プロンプト確認・配信ログ
│   └── services/
│       ├── ai/
│       │   ├── promptBuilder.ts               # 日本語JSON抽出AIシステムプロンプト
│       │   ├── localJapaneseParser.ts         # 高精度ローカル日本語自然言語パーサー
│       │   └── taskParserService.ts           # Gemini / OpenAI / ローカル統合サービス
│       ├── google/
│       │   ├── googleAuthService.ts           # Google OAuth 2.0 スコープ・設定
│       │   └── googleTasksService.ts          # Google Tasks REST API v1 クライアント
│       ├── reminder/
│       │   ├── reminderCalculator.ts          # 前日+2日置きスケジュール計算（純粋関数）
│       │   ├── notificationService.ts         # Androidローカル通知予約・キャンセル
│       │   ├── emailReminderService.ts        # Gmail API / 配信サーバー / モックメール送信
│       │   └── backgroundTaskService.ts       # バックグラウンド定期点検タスク
│       ├── storage/storageService.ts          # AsyncStorage 永続化・初期サンプルデータ
│       └── voice/speechService.ts             # Web Speech API / シミュレーション音声入力
└── server/
    └── src/index.ts                           # 実運用向けメール定期配信バックエンドサーバー
```

---

## セットアップ手順

### 1. 依存パッケージのインストール & 環境変数ファイルの準備

WSL (Ubuntu) ターミナルでプロジェクトルートに移動して実行します。

```bash
cd ~/workplace/todo_app
npm install
cp .env.example .env
```

> 初期状態の `.env`（`EXPO_PUBLIC_MOCK_MODE=true`）のまま、Google APIキーやAI APIキーなしで即座に動作確認できます。

### 2. アプリを起動する

#### A. Android 実機へアプリ（.apk）としてインストールする（本番・常時利用向け）
ローカルに Android Studio や Java を入れずに、Expo のクラウドビルド（EAS Build）で直接インストールできる `.apk` ファイルを生成できます。

```bash
cd ~/workplace/todo_app

# 1. 無料の Expo アカウントでログイン（初回のみ）
npx eas login

# 2. EAS プロジェクトを紐づけ（初回のみ・質問はすべて Yes）
npx eas init

# 3. Gemini API キーを EAS 環境変数へ安全に登録
npx eas env:create --environment preview --name EXPO_PUBLIC_GEMINI_API_KEY --value "YOUR_GEMINI_API_KEY" --visibility plaintext

# 4. Android APK をビルド（5〜10分ほどでダウンロード用 QR コードが発行されます）
npm run build:android:apk
```

ビルド完了後に表示される **QR コード** を Android スマホのカメラで読み取ると `.apk` をダウンロードしてそのままインストールできます（Android の「不明なアプリのインストール」を許可してください）。

##### Android APK での Google Tasks / Gmail 連携設定
1. 初回ビルド後、以下のコマンドで Android キーストアの **SHA-1 フィンガープリント** を確認します:
   ```bash
   npx eas credentials -p android
   ```
   （「Keystore」→「SHA1 Fingerprint」をコピー）
2. [Google Cloud Console](https://console.cloud.google.com/) の「Google Auth Platform」→「クライアント」→「クライアントを作成」で以下を作成:
   - アプリケーションの種類: **Android**
   - パッケージ名: `com.voicetask.app`
   - SHA-1 証明書フィンガープリント: 手順 1 でコピーした値
3. 発行された **Android 用クライアント ID** を、スマホ上の VoiceTask「設定」画面に貼り付けて **「ログイン」** すれば完了です（`eas env:create` で `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` として焼き込むことも可能です）。

#### B. Web アプリ（PWA）として公開し、スマホのホーム画面から使う（Vercel / Cloudflare Pages）
Android アプリと同じ単一コードベースのまま、`git push` だけで常に最新版がスマホへ反映されます（APK の再ダウンロード不要）。

1. GitHub にプライベートリポジトリを作成して `main` ブランチをプッシュします。
2. [Vercel](https://vercel.com/) で GitHub リポジトリをインポートします（`vercel.json` によりビルドコマンド `npm run build:web`・出力先 `dist` が自動認識されます）。
3. Vercel の **Environment Variables** に `.env` の `EXPO_PUBLIC_*`（`EXPO_PUBLIC_MOCK_MODE=false`, `EXPO_PUBLIC_AI_PROVIDER=gemini`, `EXPO_PUBLIC_GEMINI_API_KEY`, `EXPO_PUBLIC_GEMINI_MODEL=gemini-3.5-flash-lite`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_DEFAULT_REMINDER_EMAIL`）を設定してデプロイします。
4. 発行された `https://<your-app>.vercel.app` を Google Cloud Console の Web クライアント（「承認済みの JavaScript 生成元」および「承認済みのリダイレクト URI」）に 1 行追加します。
5. スマホの Chrome で公開 URL を開き、メニューから **「ホーム画面に追加」** を選ぶとアプリとしてフルスクリーン起動できます。

#### C. ローカルブラウザ（Web モバイルプレビュー）で即座に確認する
```bash
npm run web
```
Chrome / Edge で開くと、スマートフォン幅のモバイルUIで即座に動作確認でき、Chrome の **Web Speech API（日本語音声認識）** を使ってマイク入力もそのまま試せます。

### 3. リマインダー配信バックエンドを起動する（任意）

アプリが終了している間も定期的にメールリマインダーを送信したい場合は、別ターミナルで以下を実行します。

```bash
npm run server:dev
```
デフォルトでは `http://localhost:8787` でモックメール送信サーバーとして起動します。`.env` の `EMAIL_PROVIDER=resend` と `RESEND_API_KEY` を設定すると実際のメール配信に切り替わります。

---

## 実運用向け外部サービス連携手順

### Google Tasks API / Gmail API（OAuth 2.0）
1. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクトを作成し、**Google Tasks API** と **Gmail API** を有効化します。
2. 「OAuth 同意画面」を設定し、以下のスコープを追加します。
   - `https://www.googleapis.com/auth/tasks`
   - `https://www.googleapis.com/auth/gmail.send`
3. 「認証情報」から Android / Web 用の OAuth 2.0 クライアント ID を作成し、`.env` の `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` / `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` に設定します。
4. `.env` の `EXPO_PUBLIC_MOCK_MODE=false` に変更してアプリを再起動し、設定画面から「接続」を押すと実アカウントと同期します。

### AI 自然言語解析（Gemini / OpenAI）
`.env` で以下を設定すると、内部システムプロンプト (`src/services/ai/promptBuilder.ts`) を使った LLM 構造化解析が有効になります。

```env
EXPO_PUBLIC_MOCK_MODE=false
EXPO_PUBLIC_AI_PROVIDER=gemini
EXPO_PUBLIC_GEMINI_API_KEY=your_gemini_api_key
```

---

## テスト・品質チェック

```bash
# TypeScript 型チェック
npm run typecheck

# ユニットテスト（日本語自然言語パーサー・リマインダー計算・Google Tasks同期）
npm test

# Web 向け本番バンドルビルド確認
npm run build:web
```
