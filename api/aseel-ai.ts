import type { VercelRequest, VercelResponse } from '@vercel/node';

interface AiRequestPayload {
  question?: string;
  grounded?: string;
  source?: string;
  model?: string;
  maxChars?: number;
  policy?: {
    citeSources?: boolean;
    keepGuardrails?: boolean;
    noNewFacts?: boolean;
  };
  history?: Array<{ role: 'visitor' | 'bot'; text: string }>;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body = (req.body ?? {}) as AiRequestPayload;
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    const grounded = typeof body.grounded === 'string' ? body.grounded.trim() : '';
    const requestedModel = typeof body.model === 'string' ? body.model : 'gemini-1.5-flash';
    const maxChars = typeof body.maxChars === 'number' ? body.maxChars : 600;

    if (!grounded) {
      return res.status(400).json({ error: 'Missing grounded response context' });
    }

    // Server-side provider API keys
    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
    const openaiKey = process.env.OPENAI_API_KEY || '';
    const anthropicKey = process.env.ANTHROPIC_API_KEY || '';

    let aiAnswer: string | null = null;
    let usedProvider = 'grounded-fallback';
    let usedModel = requestedModel;

    // Helper for exponential backoff retry with jitter
    async function retryWithBackoff<T>(fn: () => Promise<T>, retries = 2, delay = 300): Promise<T> {
      try {
        return await fn();
      } catch (err: any) {
        const status = err?.status || err?.statusCode || 0;
        const isRateLimit = status === 429 || /rate.?limit|quota|too many requests/i.test(String(err?.message || ''));
        if (retries > 0 && (isRateLimit || status >= 500)) {
          const jitter = Math.random() * 200;
          await new Promise((r) => setTimeout(r, delay + jitter));
          return retryWithBackoff(fn, retries - 1, delay * 2);
        }
        throw err;
      }
    }

    const systemPrompt = `You are Aseel, the polite and precise avian concierge for PawNest in Al Hofuf, Saudi Arabia. Your task is to polish and refine the grounded response for the visitor's question while strictly preserving all catalogue prices, stock caveats, and medical refusals. Never invent stock or prices.`;

    const userPrompt = `Question: ${question}\nGrounded response: ${grounded}\nPlease refine naturally and concisely in the appropriate language (Arabic or English), keeping all prices and caveats intact.`;

    // Try Gemini if available
    if (!aiAnswer && (geminiKey || requestedModel.startsWith('gemini'))) {
      try {
        const apiKey = geminiKey || process.env.GEMINI_API_KEY || '';
        if (apiKey) {
          aiAnswer = await retryWithBackoff(async () => {
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
            const response = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  { role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] },
                ],
                generationConfig: { maxOutputTokens: Math.round(maxChars / 2), temperature: 0.3 },
              }),
            });
            if (!response.ok) {
              const errText = await response.text();
              throw new Error(`Gemini API error ${response.status}: ${errText}`);
            }
            const json = await response.json() as any;
            return json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
          });
          usedProvider = 'gemini';
          usedModel = 'gemini-1.5-flash';
        }
      } catch (err) {
        console.warn('Gemini provider failed, attempting failover:', err);
      }
    }

    // Try OpenAI failover if Gemini failed or unavailable
    if (!aiAnswer && openaiKey) {
      try {
        aiAnswer = await retryWithBackoff(async () => {
          const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${openaiKey}`,
            },
            body: JSON.stringify({
              model: 'gpt-4o-mini',
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              max_tokens: Math.round(maxChars / 2),
              temperature: 0.3,
            }),
          });
          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`OpenAI API error ${response.status}: ${errText}`);
          }
          const json = await response.json() as any;
          return json?.choices?.[0]?.message?.content?.trim() || null;
        });
        usedProvider = 'openai';
        usedModel = 'gpt-4o-mini';
      } catch (err) {
        console.warn('OpenAI provider failed, attempting failover:', err);
      }
    }

    // Try Anthropic failover
    if (!aiAnswer && anthropicKey) {
      try {
        aiAnswer = await retryWithBackoff(async () => {
          const response = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': anthropicKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model: 'claude-3-haiku-20240307',
              system: systemPrompt,
              messages: [{ role: 'user', content: userPrompt }],
              max_tokens: Math.round(maxChars / 2),
            }),
          });
          if (!response.ok) {
            const errText = await response.text();
            throw new Error(`Anthropic API error ${response.status}: ${errText}`);
          }
          const json = await response.json() as any;
          return json?.content?.[0]?.text?.trim() || null;
        });
        usedProvider = 'anthropic';
        usedModel = 'claude-3-haiku';
      } catch (err) {
        console.warn('Anthropic provider failed:', err);
      }
    }

    // Final fallback to grounded text if all AI providers failed or are unconfigured
    const finalAnswer = aiAnswer && aiAnswer.length >= 10 ? aiAnswer : grounded;

    return res.status(200).json({
      answer: finalAnswer.slice(0, maxChars),
      provider: usedProvider,
      model: usedModel,
      success: Boolean(aiAnswer),
    });
  } catch (error: any) {
    console.error('Aseel AI Engine Error:', error);
    return res.status(500).json({
      error: 'AI orchestration error',
      message: error?.message || 'Unknown error',
    });
  }
}
