'use strict';

const { ProviderError } = require('./errors');

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

class OpenRouterProvider {
  /**
   * @param {string} [apiKey]
   */
  constructor(apiKey) {
    this.name = 'openrouter';
    this.apiKey = apiKey || process.env.OPENROUTER_API_KEY || '';
    this.siteUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    this.siteName = 'AdCraft AI';
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  _headers() {
    if (!this.apiKey) {
      throw new ProviderError('OpenRouter API key is not configured', {
        provider: 'openrouter',
        code: 'PROVIDER_NOT_CONFIGURED',
        statusCode: 503,
      });
    }
    return {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': this.siteUrl,
      'X-Title': this.siteName,
    };
  }

  async testConnection() {
    if (!this.apiKey) {
      return { ok: false, message: 'OpenRouter API key is not configured.' };
    }
    try {
      const res = await fetch(`${OPENROUTER_BASE_URL}/auth/key`, {
        method: 'GET',
        headers: this._headers(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          message: data?.error?.message || `OpenRouter returned HTTP ${res.status}`,
        };
      }
      const limitRemaining = data?.data?.limit_remaining;
      const note =
        limitRemaining != null
          ? `Connected. Remaining limit: $${Number(limitRemaining).toFixed(4)}`
          : 'Connected to OpenRouter.';
      return { ok: true, message: note, data: data?.data || null };
    } catch (err) {
      return { ok: false, message: err.message || 'OpenRouter connection failed' };
    }
  }

  async discoverModels() {
    const res = await fetch(`${OPENROUTER_BASE_URL}/models`, {
      method: 'GET',
      headers: this.apiKey ? this._headers() : { 'Content-Type': 'application/json' },
    });
    if (!res.ok) {
      throw new ProviderError(`OpenRouter model discovery failed (${res.status})`, {
        provider: 'openrouter',
        code: 'PROVIDER_ERROR',
        statusCode: res.status,
      });
    }
    const json = await res.json();
    const list = Array.isArray(json?.data) ? json.data : [];
    return list.slice(0, 60).map((m) => ({
      provider: 'openrouter',
      modelId: m.id,
      displayName: m.name || m.id,
      kind: 'chat',
      capabilities: {
        chat: true,
        reasoning: /r1|o1|o3|thinking|reason/i.test(m.id),
        code: /coder|code|claude|gpt|deepseek|qwen/i.test(m.id),
        document: (m.context_length || 0) >= 32000,
      },
      pricing: {
        unit: 'token',
        promptUsdPerToken: Number(m.pricing?.prompt || 0),
        completionUsdPerToken: Number(m.pricing?.completion || 0),
        contextLength: m.context_length || null,
        source: 'openrouter-api',
      },
      freeEligible: Number(m.pricing?.prompt || 0) === 0 && Number(m.pricing?.completion || 0) === 0,
      paidEligible: true,
    }));
  }

  /**
   * Generate chat / reasoning / coding / document analysis response via OpenRouter.
   */
  async generateChat({ model, messages, systemPrompt, maxTokens = 2048, temperature = 0.7 }) {
    const modelId = model || process.env.OPENROUTER_CHAT_MODEL || 'openai/gpt-4o-mini';
    const payloadMessages = [];
    if (systemPrompt) {
      payloadMessages.push({ role: 'system', content: systemPrompt });
    }
    for (const m of messages || []) {
      payloadMessages.push({ role: m.role, content: m.content });
    }

    const res = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify({
        model: modelId,
        messages: payloadMessages,
        max_tokens: maxTokens,
        temperature,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `OpenRouter error (${res.status})`;
      throw new ProviderError(msg, {
        provider: 'openrouter',
        code: res.status === 402 ? 'INSUFFICIENT_PROVIDER_CREDITS' : res.status === 429 ? 'RATE_LIMITED' : 'PROVIDER_ERROR',
        statusCode: res.status,
      });
    }

    const choice = data?.choices?.[0];
    const text = choice?.message?.content || '';
    const usage = data?.usage || {};
    return {
      provider: 'openrouter',
      model: data?.model || modelId,
      text,
      usage: {
        promptTokens: usage.prompt_tokens || 0,
        completionTokens: usage.completion_tokens || 0,
        totalTokens: usage.total_tokens || 0,
        costUsd: usage.cost != null ? Number(usage.cost) : null,
      },
      raw: data,
    };
  }
}

module.exports = { OpenRouterProvider, OPENROUTER_BASE_URL };
