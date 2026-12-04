import { VercelRequest, VercelResponse } from '@vercel/node';

export const config = { maxDuration: 30 };

interface ChatMessage {
  role: 'system' | 'user';
  content: string;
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

    const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    const messages: ChatMessage[] = [];

    if (typeof systemInstruction === 'string' && systemInstruction.trim()) {
      messages.push({ role: 'system', content: systemInstruction });
    }
    messages.push({ role: 'user', content: prompt });

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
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
      return res.status(429).json({
        error: 'The AI is busy right now. Please wait a minute and try again.',
      });
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      const errorMessage =
        errorData?.error?.message || `Groq API request failed with status ${response.status}`;
      console.error('Groq API Error:', response.status, errorMessage);
      return res.status(response.status >= 500 ? 502 : response.status).json({
        error: 'Failed to generate content. Please try again.',
      });
    }

    const data = await response.json();
    const generatedText = data?.choices?.[0]?.message?.content;

    if (typeof generatedText !== 'string' || !generatedText.trim()) {
      return res.status(502).json({
        error: 'The AI returned an empty response. Please try again.',
      });
    }

    return res.status(200).json({ text: generatedText });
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
