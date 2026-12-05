import { VercelRequest, VercelResponse } from '@vercel/node';

export const config = { maxDuration: 30 };

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_PRIMARY_MODEL = 'openai/gpt-oss-120b';
const FALLBACK_MODEL = 'openai/gpt-oss-20b';

interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

interface GroqFailure {
  ok: false;
  status: number;
  isRateLimit: boolean;
  isEmpty?: boolean;
}

interface GroqSuccess {
  ok: true;
  text: string;
}

type GroqAttemptResult = GroqSuccess | GroqFailure;

async function callGroqModel(
  apiKey: string,
  model: string,
  messages: ChatMessage[]
): Promise<GroqAttemptResult> {
  try {
    const response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
      }),
    });

    if (response.status === 429) {
      console.warn(`Groq model "${model}" rate limited (429).`);
      return { ok: false, status: 429, isRateLimit: true };
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      const errorMessage =
        errorData?.error?.message || `Groq API request failed with status ${response.status}`;
      console.error(`Groq API Error (${model}, ${response.status}):`, errorMessage);
      return { ok: false, status: response.status, isRateLimit: false };
    }

    const data = await response.json();
    const generatedText = data?.choices?.[0]?.message?.content;

    if (typeof generatedText !== 'string' || !generatedText.trim()) {
      console.warn(`Groq model "${model}" returned an empty response.`);
      return { ok: false, status: 502, isRateLimit: false, isEmpty: true };
    }

    return { ok: true, text: generatedText };
  } catch (error: any) {
    console.error(`Groq request failed (${model}):`, error?.message || error);
    const isRateLimit =
      error?.status === 429 ||
      error?.code === 429 ||
      (typeof error?.message === 'string' && error.message.includes('429'));
    return { ok: false, status: isRateLimit ? 429 : 502, isRateLimit };
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { prompt, systemInstruction } = req.body || {};

    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8000) {
      return res.status(400).json({ error: 'Invalid prompt' });
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      console.error('Groq API key not configured in process.env.GROQ_API_KEY');
      return res.status(500).json({ error: 'Groq API key not configured' });
    }

    const messages: ChatMessage[] = [];
    if (typeof systemInstruction === 'string' && systemInstruction.trim()) {
      messages.push({ role: 'system', content: systemInstruction });
    }
    messages.push({ role: 'user', content: prompt });

    const primaryModel = (process.env.GROQ_MODEL || DEFAULT_PRIMARY_MODEL).trim() || DEFAULT_PRIMARY_MODEL;
    const modelsToTry =
      primaryModel === FALLBACK_MODEL ? [primaryModel] : [primaryModel, FALLBACK_MODEL];

    let lastFailure: GroqFailure | null = null;
    let allRateLimited = true;

    for (const model of modelsToTry) {
      const result = await callGroqModel(apiKey, model, messages);
      if ('text' in result) {
        return res.status(200).json({ text: result.text });
      }
      lastFailure = result;
      if (!result.isRateLimit) {
        allRateLimited = false;
      }
    }

    if (lastFailure?.isRateLimit || allRateLimited) {
      return res.status(429).json({
        error: 'The AI is busy right now. Please wait a minute and try again.',
      });
    }

    if (lastFailure?.isEmpty) {
      return res.status(502).json({
        error: 'The AI returned an empty response. Please try again.',
      });
    }

    return res.status(502).json({
      error: 'Failed to generate content. Please try again.',
    });
  } catch (error: any) {
    console.error('Groq Serverless Function Error:', error?.message || error);
    const isRateLimit =
      error?.status === 429 ||
      error?.code === 429 ||
      (typeof error?.message === 'string' && error.message.includes('429'));
    if (isRateLimit) {
      return res.status(429).json({
        error: 'The AI is busy right now. Please wait a minute and try again.',
      });
    }
    return res.status(500).json({ error: 'Failed to generate content' });
  }
}
