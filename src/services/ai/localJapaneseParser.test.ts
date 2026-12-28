import { describe, expect, it } from 'vitest';
import { parseJapaneseTaskLocally } from './localJapaneseParser';
import { buildTaskExtractionSystemPrompt } from './promptBuilder';

describe('日本語自然言語パーサー (localJapaneseParser)', () => {
  // 基準日: 2026年12月22日 (火曜日) 10:00
  const refDate = new Date(2026, 11, 22, 10, 0, 0);

  it('明示的な月日表現から期限とタスク内容を正確に抽出する', () => {
    const aprilRef = new Date(2026, 3, 1, 10, 0, 0);
    const res = parseJapaneseTaskLocally(
      '5月10日までに、確定申告の書類を提出する',
      aprilRef
    );
    expect(res.dueDate).toBe('2026-05-10');
    expect(res.title).toBe('確定申告の書類を提出する');
    expect(res.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('年が省略され過去日になる場合は翌年へ自動補完する', () => {
    const res = parseJapaneseTaskLocally(
      '1月15日までに、新年会の会場を予約する',
      refDate
    );
    expect(res.dueDate).toBe('2027-01-15');
    expect(res.title).toBe('新年会の会場を予約する');
    expect(res.reasoning).toContain('翌年');
  });

  it('相対日付表現（今日・明日・明後日・しあさって）を正しく補完する', () => {
    expect(parseJapaneseTaskLocally('今日中にゴミを出す', refDate).dueDate).toBe(
      '2026-12-22'
    );
    expect(parseJapaneseTaskLocally('明日までに資料を送る', refDate).dueDate).toBe(
      '2026-12-23'
    );
    expect(parseJapaneseTaskLocally('明後日、病院へ行く', refDate).dueDate).toBe(
      '2026-12-24'
    );
    expect(parseJapaneseTaskLocally('しあさってまでに返済する', refDate).dueDate).toBe(
      '2026-12-25'
    );
  });

  it('曜日表現（来週の月曜・今週の金曜・再来週の水曜）を正確に算出する', () => {
    // 2026-12-22 は火曜日 → 今週月曜は12/21、来週月曜は12/28
    const nextMon = parseJapaneseTaskLocally(
      '来週の月曜までに、プロジェクトの見積書をクライアントへ送る',
      refDate
    );
    expect(nextMon.dueDate).toBe('2026-12-28');
    expect(nextMon.title).toBe('プロジェクトの見積書をクライアントへ送る');

    const thisFri = parseJapaneseTaskLocally(
      '今週の金曜までにデザインレビューをする',
      refDate
    );
    expect(thisFri.dueDate).toBe('2026-12-25');

    const twoWeeksWed = parseJapaneseTaskLocally(
      '再来週の水曜までに契約書を確認する',
      refDate
    );
    expect(twoWeeksWed.dueDate).toBe('2027-01-06');
  });

  it('月末・来月末・N日後・N週間後・Nヶ月後を算出する', () => {
    expect(parseJapaneseTaskLocally('今月末までに経費精算', refDate).dueDate).toBe(
      '2026-12-31'
    );
    expect(parseJapaneseTaskLocally('来月末までに更新手続き', refDate).dueDate).toBe(
      '2027-01-31'
    );
    expect(parseJapaneseTaskLocally('3日後に本を返却する', refDate).dueDate).toBe(
      '2026-12-25'
    );
    expect(parseJapaneseTaskLocally('2週間後にミーティング設定', refDate).dueDate).toBe(
      '2027-01-05'
    );
    expect(parseJapaneseTaskLocally('1ヶ月後に定期検診', refDate).dueDate).toBe(
      '2027-01-22'
    );
  });

  it('全角数字・漢数字と時刻表現、メタ発話の除去に対応する', () => {
    const zenkaku = parseJapaneseTaskLocally(
      '１２月２５日の午後3時半までにプレゼントを買うをリマインドして',
      refDate
    );
    expect(zenkaku.dueDate).toBe('2026-12-25');
    expect(zenkaku.dueTime).toBe('15:30');
    expect(zenkaku.title).toBe('プレゼントを買う');

    const kanji = parseJapaneseTaskLocally('三日後に図書館へ本を返す', refDate);
    expect(kanji.dueDate).toBe('2026-12-25');
    expect(kanji.title).toBe('図書館へ本を返す');
  });

  it('日付言及がない場合は翌日をデフォルト期限として補完する', () => {
    const res = parseJapaneseTaskLocally('パスポートの更新手続きをする', refDate);
    expect(res.dueDate).toBe('2026-12-23');
    expect(res.title).toBe('パスポートの更新手続きをする');
    expect(res.extractedDateText).toBeNull();
  });

  it('AIシステムプロンプトに基準日時・JSONスキーマ・日本語出力指示が含まれる', () => {
    const prompt = buildTaskExtractionSystemPrompt(refDate);
    expect(prompt).toContain('2026-12-22');
    expect(prompt).toContain('"dueDate"');
    expect(prompt).toContain('"title"');
    expect(prompt).toContain('日本語');
  });
});
