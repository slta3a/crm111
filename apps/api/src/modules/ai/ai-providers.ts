/**
 * AI provider abstraction.
 *
 * HONESTY RULE: when no provider is configured (AI_PROVIDER=none, the
 * default), every AI endpoint returns status NOT_CONFIGURED with a clear
 * message — no fabricated analysis, summaries or sentiment is ever shown
 * as if it were real AI output.
 */
export interface AiProvider {
  readonly name: string;
  readonly configured: boolean;
  /** Returns analysis text; throws AiProviderError on failure. */
  analyze(request: AnalyzeRequest): Promise<string>;
}

export interface AnalyzeRequest {
  system: string;
  input: string;
  maxTokens?: number;
}

export class AiProviderError extends Error {}

export class NullAiProvider implements AiProvider {
  readonly name = 'not-configured';
  readonly configured = false;

  async analyze(): Promise<string> {
    throw new AiProviderError('AI provider is not configured');
  }
}

/**
 * Any OpenAI-compatible chat-completions endpoint (OpenAI, GLM, …).
 * Configured via AI_BASE_URL / AI_API_KEY / AI_MODEL.
 */
export class OpenAiCompatibleProvider implements AiProvider {
  readonly name: string;
  readonly configured: boolean;

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
  ) {
    this.name = `openai-compatible:${model}`;
    this.configured = true;
  }

  async analyze(request: AnalyzeRequest): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: request.system },
            { role: 'user', content: request.input },
          ],
          max_tokens: request.maxTokens ?? 800,
          temperature: 0.2,
        }),
      });
      if (!res.ok) {
        throw new AiProviderError(`provider returned ${res.status}`);
      }
      const body = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = body.choices?.[0]?.message?.content?.trim();
      if (!text) throw new AiProviderError('empty response');
      return text;
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      throw new AiProviderError(err instanceof Error ? err.message : 'request failed');
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The 6 real-estate objection categories the coaching looks for. */
export const REAL_ESTATE_OBJECTIONS = {
  price: 'السعر أعلى من المتوقع',
  downPayment: 'المقدم مرتفع',
  location: 'موقع المشروع',
  installmentPeriod: 'مدة التقسيط',
  deliveryDate: 'موعد التسليم',
  credibility: 'مصداقية المطور/المشروع',
} as const;
