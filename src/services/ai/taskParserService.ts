import { getEnvConfig } from '../../config/env';
import { AIProvider, ParsedTaskResult } from '../../types/task';
import { parseJapaneseTaskLocally } from './localJapaneseParser';
import {
  buildTaskExtractionSystemPrompt,
  buildTaskExtractionUserPrompt,
} from './promptBuilder';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // テキスト中に JSON が埋め込まれている場合を救済
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function validateAndNormalizeParsedJson(
  json: Record<string, unknown>,
  provider: AIProvider,
  fallback: ParsedTaskResult
): ParsedTaskResult {
  const title =
    typeof json.title === 'string' && json.title.trim().length > 0
      ? json.title.trim()
      : fallback.title;

  const dueDate =
    typeof json.dueDate === 'string' && ISO_DATE_PATTERN.test(json.dueDate.trim())
      ? json.dueDate.trim()
      : fallback.dueDate;

  const dueTime =
    typeof json.dueTime === 'string' && TIME_PATTERN.test(json.dueTime.trim())
      ? json.dueTime.trim()
      : null;

  const notes = typeof json.notes === 'string' ? json.notes.trim() : '';

  const extractedDateText =
    typeof json.extractedDateText === 'string' && json.extractedDateText.trim().length > 0
      ? json.extractedDateText.trim()
      : fallback.extractedDateText;

  const confidenceRaw = typeof json.confidence === 'number' ? json.confidence : 0.9;
  const confidence = Math.max(0, Math.min(1, confidenceRaw));

  const reasoning =
    typeof json.reasoning === 'string' && json.reasoning.trim().length > 0
      ? json.reasoning.trim()
      : `${provider.toUpperCase()} により自然言語からタスクと期限を構造化しました。`;

  return {
    title,
    dueDate,
    dueTime,
    notes,
    extractedDateText,
    confidence,
    provider,
    reasoning,
  };
}

async function callGeminiEndpoint(
  url: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        role: 'system',
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Gemini API エラー (${response.status}): ${errBody.slice(0, 180)}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
}

async function parseWithGemini(
  rawInput: string,
  referenceDate: Date,
  apiKey: string,
  model: string,
  fallback: ParsedTaskResult
): Promise<ParsedTaskResult> {
  const systemPrompt = buildTaskExtractionSystemPrompt(referenceDate);
  const userPrompt = buildTaskExtractionUserPrompt(rawInput);

  const vertexExpressUrl = `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const developerApiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  // AQ. で始まるキーは Vertex AI Express Mode 優先、それ以外は Gemini Developer API 優先
  const candidateUrls = apiKey.startsWith('AQ.')
    ? [vertexExpressUrl, developerApiUrl]
    : [developerApiUrl, vertexExpressUrl];

  let lastError: unknown = null;
  for (const url of candidateUrls) {
    try {
      const text = await callGeminiEndpoint(url, systemPrompt, userPrompt);
      const json = extractJsonObject(text);
      if (json) {
        return validateAndNormalizeParsedJson(json, 'gemini', fallback);
      }
      lastError = new Error('Gemini 応答のJSON解析に失敗しました');
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError ?? new Error('Gemini API 呼び出しに失敗しました');
}

async function parseWithOpenAI(
  rawInput: string,
  referenceDate: Date,
  apiKey: string,
  model: string,
  baseUrl: string,
  fallback: ParsedTaskResult
): Promise<ParsedTaskResult> {
  const systemPrompt = buildTaskExtractionSystemPrompt(referenceDate);
  const userPrompt = buildTaskExtractionUserPrompt(rawInput);

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI API エラー (${response.status})`);
  }

  const data = (await response.json()) as {
    choices?: Array<{
      message?: { content?: string };
    }>;
  };
  const text = data.choices?.[0]?.message?.content ?? '';
  const json = extractJsonObject(text);
  if (!json) {
    throw new Error('OpenAI 応答のJSON解析に失敗しました');
  }

  return validateAndNormalizeParsedJson(json, 'openai', fallback);
}

export interface ParseTaskOptions {
  provider?: AIProvider;
  referenceDate?: Date;
  mockMode?: boolean;
}

/**
 * 音声・テキスト入力を構造化タスクへ解析します。
 * 外部AI（Gemini / OpenAI）が設定されている場合はプロンプトエンジニアリング経由で解析し、
 * 未設定・モックモード・通信失敗時は高精度なローカル日本語パーサーに安全にフォールバックします。
 */
export async function parseNaturalLanguageTask(
  rawInput: string,
  options: ParseTaskOptions = {}
): Promise<ParsedTaskResult> {
  const env = getEnvConfig();
  const referenceDate = options.referenceDate ?? new Date();
  const localResult = parseJapaneseTaskLocally(rawInput, referenceDate);

  const provider = options.provider ?? env.aiProvider;
  const mockMode = options.mockMode ?? env.mockMode;

  if (!rawInput.trim() || mockMode || provider === 'local') {
    return localResult;
  }

  try {
    if (provider === 'gemini' && env.geminiApiKey) {
      return await parseWithGemini(
        rawInput,
        referenceDate,
        env.geminiApiKey,
        env.geminiModel,
        localResult
      );
    }

    if (provider === 'openai' && env.openaiApiKey) {
      return await parseWithOpenAI(
        rawInput,
        referenceDate,
        env.openaiApiKey,
        env.openaiModel,
        env.openaiBaseUrl,
        localResult
      );
    }
  } catch (error) {
    console.warn('[VoiceTask] 外部AI解析に失敗したためローカルパーサーへフォールバック:', error);
    return {
      ...localResult,
      reasoning: `${localResult.reasoning}（外部AI未接続のためローカル解析を使用）`,
    };
  }

  return localResult;
}
