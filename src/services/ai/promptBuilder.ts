const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;

export function formatReferenceDate(referenceDate: Date): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  const hh = String(referenceDate.getHours()).padStart(2, '0');
  const mm = String(referenceDate.getMinutes()).padStart(2, '0');
  const dow = WEEKDAYS_JA[referenceDate.getDay()];
  return `${y}-${m}-${d} (${dow}曜日) ${hh}:${mm}`;
}

/**
 * 音声認識またはフリック入力された日本語テキストから
 * 「期限（YYYY-MM-DD）」と「タスク内容」を抽出するための構造化AIプロンプトを構築します。
 */
export function buildTaskExtractionSystemPrompt(referenceDate: Date = new Date()): string {
  const refStr = formatReferenceDate(referenceDate);

  return `あなたは日本語の音声入力・テキスト入力からToDoタスクを正確に構造化する専門のAIアシスタントです。

## 基準日時（現在日時）
${refStr} (Asia/Tokyo)

## あなたの役割と厳守ルール
1. ユーザー入力テキストから「期限（dueDate）」と「タスク内容（title）」を正確に抽出・特定すること。
   - 例: 「5月10日までに、確定申告の書類を提出する」→ dueDate: "YYYY-05-10", title: "確定申告の書類を提出する"
2. 相対的な日付表現（「今日」「明日」「明後日」「今週の金曜」「来週の月曜」「再来週の水曜」「3日後」「2週間後」「今月末」「来月末」など）は、必ず上記の基準日時を起点に正確な YYYY-MM-DD へ変換すること。
3. 年が省略された日付（例: 「1月15日」「3/20」）は、基準日と同年を基本とし、すでに基準日より過去になる場合は翌年に自動補完すること。
4. 期限に関する言及が一切ない場合は、基準日の翌日（明日）をデフォルト期限とし、reasoning にその旨を日本語で記載すること。
5. 時刻が指定されている場合（「午後3時」「18時」「15:30」など）は "HH:mm"（24時間表記）で dueTime に設定し、指定がなければ null にすること。
6. タスク内容（title）は、日付表現や「〜までに」「をリマインドして」「をタスクに登録して」等の不要なフレーズを取り除き、簡潔で行動しやすい日本語に整えること。
7. 出力は必ず下記の JSON オブジェクトのみとし、すべての説明・値は日本語で行うこと（Markdownのコードフェンスや余計な前置きは出力しないこと）。

## 出力JSONスキーマ
{
  "title": "抽出・整形されたタスク内容（日本語、必須）",
  "dueDate": "YYYY-MM-DD（必須）",
  "dueTime": "HH:mm または null",
  "notes": "補足メモがあれば記載、なければ空文字",
  "extractedDateText": "原文から抽出した日付表現、見つからなければ null",
  "confidence": 0.0から1.0の数値,
  "reasoning": "日付の計算根拠や補完理由（日本語で1文）"
}

## 解析例（Few-shot）
入力: 「来週の月曜までに、プロジェクトの見積書をクライアントへ送る」
出力: {"title":"プロジェクトの見積書をクライアントへ送る","dueDate":"<来週月曜のYYYY-MM-DD>","dueTime":null,"notes":"","extractedDateText":"来週の月曜","confidence":0.96,"reasoning":"基準日から来週の月曜日を算出し、期限表現を除いてタスク内容を抽出しました。"}

入力: 「明日18時に歯医者の予約確認」
出力: {"title":"歯医者の予約確認","dueDate":"<明日のYYYY-MM-DD>","dueTime":"18:00","notes":"","extractedDateText":"明日18時","confidence":0.97,"reasoning":"相対表現「明日」と時刻「18時」を基準日から補完しました。"}`;
}

export function buildTaskExtractionUserPrompt(rawText: string): string {
  return `以下の入力テキストを解析し、指定されたJSONスキーマのみで返答してください。\n\n入力テキスト:\n「${rawText.trim()}」`;
}
