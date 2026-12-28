import { ParsedTaskResult } from '../../types/task';

const WEEKDAY_MAP: Record<string, number> = {
  日: 0,
  月: 1,
  火: 2,
  水: 3,
  木: 4,
  金: 5,
  土: 6,
};

const KANJI_DIGITS: Record<string, number> = {
  〇: 0,
  零: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

function kanjiToNumber(kanji: string): number | null {
  if (/^\d+$/.test(kanji)) return parseInt(kanji, 10);
  if (kanji === '十') return 10;

  let total = 0;
  let current = 0;
  for (const ch of kanji) {
    if (ch === '十') {
      total += (current === 0 ? 1 : current) * 10;
      current = 0;
    } else if (ch in KANJI_DIGITS) {
      current = KANJI_DIGITS[ch];
    } else {
      return null;
    }
  }
  return total + current;
}

export function normalizeJapaneseText(input: string): string {
  // 全角英数字・一部記号を半角化
  let text = input
    .replace(/[０-９]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0xfee0))
    .replace(/／/g, '/')
    .replace(/：/g, ':')
    .replace(/－/g, '-')
    .replace(/\u3000/g, ' ');

  // 「十二月二十五日」「三日後」「二週間後」などの日付系漢数字をアラビア数字へ
  text = text.replace(/([一二三四五六七八九十]{1,3})(?=[月日週ヶかカヵ年])/g, (match) => {
    const num = kanjiToNumber(match);
    return num !== null ? String(num) : match;
  });

  return text.trim();
}

export function formatYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function addMonths(base: Date, months: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const targetMonth = d.getMonth() + months;
  const targetYear = d.getFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  return new Date(targetYear, normalizedMonth, Math.min(d.getDate(), lastDay));
}

function getMondayOfWeek(base: Date): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const day = d.getDay(); // 0=日, 1=月, ..., 6=土
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d;
}

function getMondayBasedOffset(jsDay: number): number {
  return jsDay === 0 ? 6 : jsDay - 1;
}

function isValidYMD(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const test = new Date(year, month - 1, day);
  return (
    test.getFullYear() === year &&
    test.getMonth() === month - 1 &&
    test.getDate() === day
  );
}

interface DateMatch {
  date: Date;
  matchedText: string;
  startIndex: number;
  endIndex: number;
  confidence: number;
  reasoning: string;
}

interface TimeMatch {
  timeStr: string;
  matchedText: string;
  startIndex: number;
  endIndex: number;
}

function extractTime(text: string): TimeMatch | null {
  // 1) 午前/午後 + H時(M分|半)
  const jpTimeRegex = /(午前|午後|朝|昼|夕方|夜)?\s*(\d{1,2})時(?:(\d{1,2})分|(半))?/;
  const jpMatch = jpTimeRegex.exec(text);
  if (jpMatch) {
    const period = jpMatch[1] ?? '';
    let hour = parseInt(jpMatch[2], 10);
    let minute = 0;
    if (jpMatch[3]) {
      minute = parseInt(jpMatch[3], 10);
    } else if (jpMatch[4] === '半') {
      minute = 30;
    }

    if ((period === '午後' || period === '夕方' || period === '夜') && hour >= 1 && hour <= 11) {
      hour += 12;
    } else if (period === '午前' && hour === 12) {
      hour = 0;
    }

    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return {
        timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        matchedText: jpMatch[0],
        startIndex: jpMatch.index,
        endIndex: jpMatch.index + jpMatch[0].length,
      };
    }
  }

  // 2) HH:mm 形式
  const colonRegex = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
  const colonMatch = colonRegex.exec(text);
  if (colonMatch) {
    const hour = parseInt(colonMatch[1], 10);
    const minute = parseInt(colonMatch[2], 10);
    return {
      timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      matchedText: colonMatch[0],
      startIndex: colonMatch.index,
      endIndex: colonMatch.index + colonMatch[0].length,
    };
  }

  return null;
}

function extractDate(text: string, refDate: Date): DateMatch | null {
  const refStart = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());

  // 1. YYYY年M月D日 / YYYY/M/D / YYYY-M-D
  const fullDateRegex = /(\d{4})(?:年|\/|-)(\d{1,2})(?:月|\/|-)(\d{1,2})日?/;
  const fullMatch = fullDateRegex.exec(text);
  if (fullMatch) {
    const y = parseInt(fullMatch[1], 10);
    const m = parseInt(fullMatch[2], 10);
    const d = parseInt(fullMatch[3], 10);
    if (isValidYMD(y, m, d)) {
      return {
        date: new Date(y, m - 1, d),
        matchedText: fullMatch[0],
        startIndex: fullMatch.index,
        endIndex: fullMatch.index + fullMatch[0].length,
        confidence: 0.98,
        reasoning: `明示的な年月日「${fullMatch[0]}」を期限として抽出しました。`,
      };
    }
  }

  // 2. 来年/今年 + M月D日
  const relYearDateRegex = /(来年|今年)の?(\d{1,2})月(\d{1,2})日/;
  const relYearMatch = relYearDateRegex.exec(text);
  if (relYearMatch) {
    const yearOffset = relYearMatch[1] === '来年' ? 1 : 0;
    const y = refStart.getFullYear() + yearOffset;
    const m = parseInt(relYearMatch[2], 10);
    const d = parseInt(relYearMatch[3], 10);
    if (isValidYMD(y, m, d)) {
      return {
        date: new Date(y, m - 1, d),
        matchedText: relYearMatch[0],
        startIndex: relYearMatch.index,
        endIndex: relYearMatch.index + relYearMatch[0].length,
        confidence: 0.97,
        reasoning: `「${relYearMatch[0]}」を基準年から ${y}年${m}月${d}日 として補完しました。`,
      };
    }
  }

  // 3. M月D日 または M/D（年省略 → 過去日なら翌年に自動補完）
  const mdRegex = /(\d{1,2})(?:月|\/)(\d{1,2})日?/;
  const mdMatch = mdRegex.exec(text);
  if (mdMatch) {
    const m = parseInt(mdMatch[1], 10);
    const d = parseInt(mdMatch[2], 10);
    let y = refStart.getFullYear();
    if (isValidYMD(y, m, d)) {
      let candidate = new Date(y, m - 1, d);
      let rolledOver = false;
      if (candidate.getTime() < refStart.getTime()) {
        y += 1;
        if (isValidYMD(y, m, d)) {
          candidate = new Date(y, m - 1, d);
          rolledOver = true;
        }
      }
      return {
        date: candidate,
        matchedText: mdMatch[0],
        startIndex: mdMatch.index,
        endIndex: mdMatch.index + mdMatch[0].length,
        confidence: 0.95,
        reasoning: rolledOver
          ? `年が省略された「${mdMatch[0]}」は今年の該当日が過去のため、翌年（${y}年）に自動補完しました。`
          : `年が省略された「${mdMatch[0]}」を現在年（${y}年）として補完しました。`,
      };
    }
  }

  // 4. 月末系（再来月末・来月末・今月末・月末）
  const monthEndRegex = /(再来月末|来月末|今月末|月末)/;
  const monthEndMatch = monthEndRegex.exec(text);
  if (monthEndMatch) {
    const token = monthEndMatch[1];
    const addM = token === '再来月末' ? 2 : token === '来月末' ? 1 : 0;
    const target = new Date(refStart.getFullYear(), refStart.getMonth() + addM + 1, 0);
    return {
      date: target,
      matchedText: monthEndMatch[0],
      startIndex: monthEndMatch.index,
      endIndex: monthEndMatch.index + monthEndMatch[0].length,
      confidence: 0.93,
      reasoning: `「${token}」を ${formatYYYYMMDD(target)} として算出しました。`,
    };
  }

  // 5. 来月/今月/再来月 + D日
  const relMonthDayRegex = /(再来月|来月|今月)の?(\d{1,2})日/;
  const relMonthDayMatch = relMonthDayRegex.exec(text);
  if (relMonthDayMatch) {
    const token = relMonthDayMatch[1];
    const d = parseInt(relMonthDayMatch[2], 10);
    const addM = token === '再来月' ? 2 : token === '来月' ? 1 : 0;
    const temp = new Date(refStart.getFullYear(), refStart.getMonth() + addM, 1);
    const lastDay = new Date(temp.getFullYear(), temp.getMonth() + 1, 0).getDate();
    const target = new Date(temp.getFullYear(), temp.getMonth(), Math.min(d, lastDay));
    return {
      date: target,
      matchedText: relMonthDayMatch[0],
      startIndex: relMonthDayMatch.index,
      endIndex: relMonthDayMatch.index + relMonthDayMatch[0].length,
      confidence: 0.94,
      reasoning: `「${relMonthDayMatch[0]}」を基準月から ${formatYYYYMMDD(target)} として算出しました。`,
    };
  }

  // 6. 曜日指定（再来週の〇曜 / 来週の〇曜 / 今週の〇曜 / 次の〇曜 / 〇曜日）
  const weekdayRegex = /(再来週|来週|今週|次)の?([日月火水木金土])曜(?:日)?|([日月火水木金土])曜日/;
  const weekdayMatch = weekdayRegex.exec(text);
  if (weekdayMatch) {
    const modifier = weekdayMatch[1];
    const dayChar = weekdayMatch[2] ?? weekdayMatch[3];
    const targetJsDay = WEEKDAY_MAP[dayChar];
    const monday = getMondayOfWeek(refStart);
    const offset = getMondayBasedOffset(targetJsDay);

    let target: Date;
    if (modifier === '再来週') {
      target = addDays(monday, 14 + offset);
    } else if (modifier === '来週') {
      target = addDays(monday, 7 + offset);
    } else if (modifier === '今週') {
      target = addDays(monday, offset);
    } else {
      // 「次の〇曜」または「〇曜日」→ 基準日より後の直近曜日
      const delta = (targetJsDay - refStart.getDay() + 7) % 7 || 7;
      target = addDays(refStart, delta);
    }

    return {
      date: target,
      matchedText: weekdayMatch[0],
      startIndex: weekdayMatch.index,
      endIndex: weekdayMatch.index + weekdayMatch[0].length,
      confidence: 0.93,
      reasoning: `曜日表現「${weekdayMatch[0]}」を基準日から ${formatYYYYMMDD(target)} として算出しました。`,
    };
  }

  // 7. 今週末 / 来週末 / 週末
  const weekendRegex = /(来週末|今週末|週末)/;
  const weekendMatch = weekendRegex.exec(text);
  if (weekendMatch) {
    const token = weekendMatch[1];
    const monday = getMondayOfWeek(refStart);
    let target: Date;
    if (token === '来週末') {
      target = addDays(monday, 7 + 5); // 来週土曜日
    } else {
      const sat = addDays(monday, 5);
      target = refStart.getTime() > sat.getTime() ? refStart : sat;
    }
    return {
      date: target,
      matchedText: weekendMatch[0],
      startIndex: weekendMatch.index,
      endIndex: weekendMatch.index + weekendMatch[0].length,
      confidence: 0.88,
      reasoning: `「${token}」を ${formatYYYYMMDD(target)} として算出しました。`,
    };
  }

  // 8. N日後 / N日以内 / N週間後 / Nヶ月後
  const relDurationRegex = /(\d{1,3})\s*(日後|日以内|週間後|週後|週間以内|ヶ月後|か月後|カ月後|ヵ月後|ヶ月以内|か月以内)/;
  const relDurationMatch = relDurationRegex.exec(text);
  if (relDurationMatch) {
    const amount = parseInt(relDurationMatch[1], 10);
    const unit = relDurationMatch[2];
    let target: Date;
    if (unit.startsWith('日')) {
      target = addDays(refStart, amount);
    } else if (unit.startsWith('週')) {
      target = addDays(refStart, amount * 7);
    } else {
      target = addMonths(refStart, amount);
    }
    return {
      date: target,
      matchedText: relDurationMatch[0],
      startIndex: relDurationMatch.index,
      endIndex: relDurationMatch.index + relDurationMatch[0].length,
      confidence: 0.94,
      reasoning: `相対期間「${relDurationMatch[0]}」を基準日から加算し ${formatYYYYMMDD(target)} としました。`,
    };
  }

  // 9. 相対キーワード（しあさって / 明後日 / 明日 / 今日 / 昨日）
  const relWordPatterns: Array<{ regex: RegExp; days: number; label: string }> = [
    { regex: /(明明後日|しあさって)/, days: 3, label: '3日後' },
    { regex: /(明後日|あさって)/, days: 2, label: '2日後' },
    { regex: /(明日|あした|あす)/, days: 1, label: '翌日' },
    { regex: /(本日|今日|きょう)/, days: 0, label: '当日' },
    { regex: /(昨日|きのう)/, days: -1, label: '前日' },
  ];

  for (const item of relWordPatterns) {
    const match = item.regex.exec(text);
    if (match) {
      const target = addDays(refStart, item.days);
      return {
        date: target,
        matchedText: match[0],
        startIndex: match.index,
        endIndex: match.index + match[0].length,
        confidence: 0.96,
        reasoning: `相対表現「${match[0]}」（${item.label}）を基準日から ${formatYYYYMMDD(target)} として補完しました。`,
      };
    }
  }

  return null;
}

function removeRangesAndCleanTitle(
  text: string,
  ranges: Array<{ start: number; end: number }>
): string {
  // 後ろから削除してインデックスずれを防ぐ
  const sorted = [...ranges].sort((a, b) => b.start - a.start);
  let result = text;

  for (const range of sorted) {
    const before = result.slice(0, range.start);
    let after = result.slice(range.end);

    // 日付/時刻の直後に続く助詞・区切り文字を除去
    after = after.replace(
      /^(?:の)?(?:までに|までには|まで|には|に|ごろまで|頃まで|ごろに|頃に|ごろ|頃|くらいまで|位まで|中|じゅう)?[、,，\s]*/,
      ''
    );

    // 直前の不要な区切りを整える
    const cleanBefore = before.replace(/[、,，\s]+$/, '');
    result = cleanBefore && after ? `${cleanBefore} ${after}` : `${cleanBefore}${after}`;
  }

  // 先頭の不要助詞・記号を削除
  result = result.replace(/^[、,，。.\sのにをはがへ]+/, '');

  // 末尾のメタ発話（「をリマインドして」「をタスクに登録して」等）を削除
  result = result
    .replace(
      /(?:を|ことを)?(?:リマインド(?:して|してください|する|お願い)?|通知(?:して|してください)?|タスク(?:に)?(?:追加|登録)(?:して|してください)?|登録(?:して|してください)?|覚えておいて|忘れないように(?:して)?)[。！!?\s]*$/,
      ''
    )
    .replace(/[。、,，\s]+$/, '')
    .trim();

  return result;
}

/**
 * ローカル高精度日本語自然言語パーサー。
 * APIキー未設定時・オフライン時・ライブ入力プレビュー時に即時動作します。
 */
export function parseJapaneseTaskLocally(
  rawInput: string,
  referenceDate: Date = new Date()
): ParsedTaskResult {
  const normalized = normalizeJapaneseText(rawInput);

  if (!normalized) {
    const fallbackDate = addDays(referenceDate, 1);
    return {
      title: '',
      dueDate: formatYYYYMMDD(fallbackDate),
      dueTime: null,
      notes: '',
      extractedDateText: null,
      confidence: 0,
      provider: 'local',
      reasoning: '入力が空のため、デフォルト期限（明日）を設定しました。',
    };
  }

  const dateMatch = extractDate(normalized, referenceDate);
  const timeMatch = extractTime(normalized);

  const rangesToRemove: Array<{ start: number; end: number }> = [];
  if (dateMatch) {
    rangesToRemove.push({ start: dateMatch.startIndex, end: dateMatch.endIndex });
  }
  if (timeMatch) {
    // 日付範囲と重ならない場合のみ削除対象に追加
    const overlaps =
      dateMatch &&
      !(timeMatch.endIndex <= dateMatch.startIndex || timeMatch.startIndex >= dateMatch.endIndex);
    if (!overlaps) {
      rangesToRemove.push({ start: timeMatch.startIndex, end: timeMatch.endIndex });
    }
  }

  let title = removeRangesAndCleanTitle(normalized, rangesToRemove);
  if (!title) {
    title = normalized;
  }

  if (dateMatch) {
    const extractedDateText = timeMatch
      ? `${dateMatch.matchedText} ${timeMatch.matchedText}`
      : dateMatch.matchedText;

    return {
      title,
      dueDate: formatYYYYMMDD(dateMatch.date),
      dueTime: timeMatch ? timeMatch.timeStr : null,
      notes: '',
      extractedDateText,
      confidence: dateMatch.confidence,
      provider: 'local',
      reasoning: timeMatch
        ? `${dateMatch.reasoning} 時刻「${timeMatch.timeStr}」も抽出しました。`
        : dateMatch.reasoning,
    };
  }

  // 日付が見つからない場合は基準日の翌日（明日）をデフォルト期限に設定
  const defaultDue = addDays(referenceDate, 1);
  return {
    title,
    dueDate: formatYYYYMMDD(defaultDue),
    dueTime: timeMatch ? timeMatch.timeStr : null,
    notes: '',
    extractedDateText: timeMatch ? timeMatch.matchedText : null,
    confidence: 0.72,
    provider: 'local',
    reasoning: '期限の明示がなかったため、翌日（明日）をデフォルト期限として補完しました。',
  };
}
