'use strict';

/**
 * Provider helpers for NexAI:
 * - Multi-model Gemini fallback chain resolution & per-model 429 cooldown circuit breaker
 * - Gemini 4 / Gemma request payload normalization (e.g. thinkingConfig.thinkingLevel)
 * - Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell) image generation client
 */

const DEFAULT_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_FALLBACK_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.6-flash',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];
const DEFAULT_CF_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const DEFAULT_CF_STEPS = 4;
const DEFAULT_COOLDOWN_MS = 65 * 1000;
const QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
const MIN_COOLDOWN_MS = 5 * 1000;
const MAX_COOLDOWN_MS = 15 * 60 * 1000;
const VALID_GEMINI4_THINKING_LEVELS = new Set(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH']);

const modelCooldowns = new Map();

class ProviderError extends Error {
  constructor(status, code, message, meta = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.code = code;
    this.meta = meta;
  }
}

function parseModelList(raw) {
  if (Array.isArray(raw)) {
    raw = raw.join(',');
  }
  if (typeof raw !== 'string') return [];
  const seen = new Set();
  const out = [];
  for (const token of raw.split(/[\s,;|]+/)) {
    const clean = token.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function resolveModelChain({
  primary = process.env.GEMINI_MODEL,
  fallbacks = process.env.GEMINI_FALLBACK_MODELS,
  fallback = process.env.GEMINI_FALLBACK_MODEL,
  defaultPrimary = DEFAULT_PRIMARY_MODEL,
  useDefaultFallbacks = false,
} = {}) {
  const rawFallbacks = typeof fallbacks === 'string' ? fallbacks.trim() : '';
  const disableFallbacks = /^none|off|false|0$/i.test(rawFallbacks);
  const parsedPrimary = parseModelList(primary);
  const primaryList = parsedPrimary.length ? parsedPrimary : (defaultPrimary ? [defaultPrimary] : []);
  const explicitFallbacks = disableFallbacks
    ? []
    : [...parseModelList(rawFallbacks), ...parseModelList(fallback)];
  const autoDefaults = (useDefaultFallbacks && !disableFallbacks && !rawFallbacks)
    ? DEFAULT_FALLBACK_MODELS
    : [];
  const candidates = [
    ...primaryList,
    ...explicitFallbacks,
    ...autoDefaults,
  ];
  if (candidates.length === 0) return [];
  const seen = new Set();
  const deduped = [];
  for (const model of candidates) {
    if (seen.has(model)) continue;
    seen.add(model);
    deduped.push(model);
  }
  return deduped;
}

function parseRetryAfterMs(retryAfterHeader) {
  if (retryAfterHeader === undefined || retryAfterHeader === null) return 0;
  const raw = String(retryAfterHeader).trim();
  if (!raw) return 0;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    return Math.round(Number(raw) * 1000);
  }
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return 0;
}

function clampCooldownMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return DEFAULT_COOLDOWN_MS;
  return Math.max(MIN_COOLDOWN_MS, Math.min(MAX_COOLDOWN_MS, Math.round(ms)));
}

function markModelFailure(model, status, { retryAfter, errorText, overrideMs, now = Date.now() } = {}) {
  if (!model) return 0;
  let cooldownMs = 0;
  if (typeof overrideMs === 'number' && overrideMs > 0) {
    cooldownMs = overrideMs;
  } else {
    const parsedRetry = parseRetryAfterMs(retryAfter);
    if (parsedRetry > 0) {
      cooldownMs = clampCooldownMs(parsedRetry);
    } else if (status === 429) {
      const lower = String(errorText || '').toLowerCase();
      cooldownMs = /per\s*day|daily|rpd|resource_exhausted.*quota/.test(lower)
        ? QUOTA_COOLDOWN_MS
        : DEFAULT_COOLDOWN_MS;
    } else if (status === 404) {
      cooldownMs = MAX_COOLDOWN_MS;
    } else if (status === 503 || status === 502 || status === 504) {
      cooldownMs = 20 * 1000;
    }
  }
  if (cooldownMs > 0) {
    modelCooldowns.set(model, {
      until: now + cooldownMs,
      status: Number(status) || 0,
      recordedAt: now,
    });
  }
  return cooldownMs;
}

function markModelSuccess(model) {
  if (model) modelCooldowns.delete(model);
}

function clearCooldowns() {
  modelCooldowns.clear();
}

function isModelCoolingDown(model, now = Date.now()) {
  if (!model) return false;
  const entry = modelCooldowns.get(model);
  if (!entry) return false;
  if (entry.until <= now) {
    modelCooldowns.delete(model);
    return false;
  }
  return true;
}

function getOrderedModels(models, now = Date.now()) {
  const list = Array.isArray(models) ? models.filter(Boolean) : parseModelList(models);
  const ready = [];
  const cooling = [];
  for (const model of list) {
    const entry = modelCooldowns.get(model);
    if (entry && entry.until > now) {
      cooling.push({ model, until: entry.until });
    } else {
      if (entry) modelCooldowns.delete(model);
      ready.push(model);
    }
  }
  cooling.sort((a, b) => a.until - b.until);
  return [...ready, ...cooling.map((item) => item.model)];
}

function getCooldownSnapshot(now = Date.now()) {
  const snapshot = {};
  for (const [model, entry] of modelCooldowns.entries()) {
    if (entry.until <= now) {
      modelCooldowns.delete(model);
      continue;
    }
    snapshot[model] = {
      status: entry.status,
      remainingMs: entry.until - now,
    };
  }
  return snapshot;
}

function isGemini4Model(model) {
  return /^gemini-4(?:[.\-]|$)/i.test(String(model || '').trim());
}

function isGemmaModel(model) {
  return /^gemma-/i.test(String(model || '').trim());
}

function buildGeminiRequestBody(model, { system, identity, contents, generationConfig } = {}) {
  const sysParts = [system, identity].filter((part) => typeof part === 'string' && part.trim());
  const body = {
    contents: Array.isArray(contents) ? contents : [],
  };
  if (sysParts.length > 0) {
    body.systemInstruction = { parts: [{ text: sysParts.join('\n\n') }] };
  }

  let nextGenCfg = generationConfig && typeof generationConfig === 'object'
    ? { ...generationConfig }
    : null;

  if (isGemini4Model(model)) {
    const existingThinking = nextGenCfg?.thinkingConfig && typeof nextGenCfg.thinkingConfig === 'object'
      ? { ...nextGenCfg.thinkingConfig }
      : {};
    delete existingThinking.thinkingBudget;
    const envLevel = String(process.env.GEMINI_4_THINKING_LEVEL || 'LOW').trim().toUpperCase();
    const chosenLevel = VALID_GEMINI4_THINKING_LEVELS.has(String(existingThinking.thinkingLevel || '').toUpperCase())
      ? String(existingThinking.thinkingLevel).toUpperCase()
      : (VALID_GEMINI4_THINKING_LEVELS.has(envLevel) ? envLevel : 'LOW');
    existingThinking.thinkingLevel = chosenLevel;
    nextGenCfg = { ...(nextGenCfg || {}), thinkingConfig: existingThinking };
  } else if (isGemmaModel(model) && nextGenCfg?.thinkingConfig) {
    delete nextGenCfg.thinkingConfig;
  }

  if (nextGenCfg && Object.keys(nextGenCfg).length > 0) {
    body.generationConfig = nextGenCfg;
  }
  return body;
}

function isFailoverStatus(status, hasMoreModels) {
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  if (hasMoreModels && (status === 404 || status === 400)) return true;
  return false;
}

function getCloudflareConfig(env = process.env) {
  const accountId = String(env.CF_ACCOUNT_ID || env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = String(env.CF_API_TOKEN || env.CLOUDFLARE_API_TOKEN || '').trim();
  const rawModel = String(env.CF_IMAGE_MODEL || '').trim() || DEFAULT_CF_IMAGE_MODEL;
  const parsedSteps = Number.parseInt(String(env.CF_IMAGE_STEPS || DEFAULT_CF_STEPS), 10);
  const steps = Number.isFinite(parsedSteps) ? Math.max(1, Math.min(8, parsedSteps)) : DEFAULT_CF_STEPS;
  return { accountId, apiToken, model: rawModel, steps };
}

function isImageConfigured(env = process.env) {
  const cfg = getCloudflareConfig(env);
  return Boolean(cfg.accountId && cfg.apiToken);
}

function sanitizeCloudflareModelPath(model) {
  const clean = String(model || DEFAULT_CF_IMAGE_MODEL).trim();
  if (!/^@?cf\/[a-z0-9._-]+(?:\/[a-z0-9._-]+)+$/i.test(clean)) {
    throw new ProviderError(500, 'IMAGE_CONFIG', 'Invalid Cloudflare image model configuration.');
  }
  return clean;
}

function detectImageMimeType(buf, fallbackMime = 'image/png') {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return fallbackMime;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 12
    && buf.toString('ascii', 0, 4) === 'RIFF'
    && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  return fallbackMime;
}

function parseDataUrlOrBase64(rawValue) {
  const str = String(rawValue || '').trim();
  if (!str) return null;
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(str);
  if (match) {
    const cleanB64 = match[2].replace(/\s+/g, '');
    const buf = Buffer.from(cleanB64, 'base64');
    return { mimeType: detectImageMimeType(buf, match[1].toLowerCase()), buffer: buf, base64: cleanB64 };
  }
  const cleanB64 = str.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanB64) || cleanB64.length < 32) return null;
  const buf = Buffer.from(cleanB64, 'base64');
  return { mimeType: detectImageMimeType(buf, 'image/jpeg'), buffer: buf, base64: cleanB64 };
}

async function generateCloudflareImage({
  prompt,
  steps,
  seed,
  timeoutMs = 45000,
  fetchImpl = fetch,
  env = process.env,
} = {}) {
  const cfg = getCloudflareConfig(env);
  if (!cfg.accountId || !cfg.apiToken) {
    throw new ProviderError(
      503,
      'IMAGE_NOT_CONFIGURED',
      'Image generation is not configured yet. Add CF_ACCOUNT_ID and CF_API_TOKEN to enable it.'
    );
  }

  const cleanPrompt = typeof prompt === 'string' ? prompt.trim() : '';
  if (!cleanPrompt) {
    throw new ProviderError(400, 'BAD_PROMPT', 'Please enter a description of the image you want to generate.');
  }
  if (cleanPrompt.length > 2048) {
    throw new ProviderError(413, 'PROMPT_TOO_LONG', 'Image prompt must be 2048 characters or fewer.');
  }

  let chosenSteps = cfg.steps;
  if (steps !== undefined && steps !== null && steps !== '') {
    const parsed = Number(steps);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 8) {
      throw new ProviderError(400, 'BAD_STEPS', 'Image steps must be an integer between 1 and 8.');
    }
    chosenSteps = parsed;
  }

  const payload = { prompt: cleanPrompt, steps: chosenSteps };
  if (seed !== undefined && seed !== null && seed !== '') {
    const parsedSeed = Number(seed);
    if (!Number.isInteger(parsedSeed) || parsedSeed < 0) {
      throw new ProviderError(400, 'BAD_SEED', 'Image seed must be a non-negative integer.');
    }
    payload.seed = parsedSeed;
  }

  const modelPath = sanitizeCloudflareModelPath(cfg.model);
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/ai/run/${modelPath}`;

  let upstream;
  try {
    upstream = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new ProviderError(504, 'IMAGE_TIMEOUT', 'Image generation took too long. Please try again.');
    }
    throw new ProviderError(502, 'IMAGE_UPSTREAM', 'Could not reach the image service right now.');
  }

  if (!upstream.ok) {
    let upstreamDetail = '';
    try {
      const errText = await upstream.text();
      try {
        const parsed = JSON.parse(errText);
        upstreamDetail = parsed?.errors?.[0]?.message || parsed?.message || '';
      } catch (_) {
        upstreamDetail = '';
      }
    } catch (_) {}

    if (upstream.status === 429) {
      throw new ProviderError(
        429,
        'IMAGE_RATE_LIMIT',
        'Daily free image capacity has been reached or is temporarily busy. Please try again later.'
      );
    }
    if (upstream.status === 401 || upstream.status === 403) {
      throw new ProviderError(
        502,
        'IMAGE_AUTH',
        'Image service authentication failed. Check the Cloudflare Workers AI token permissions.'
      );
    }
    if (upstream.status === 400 || upstream.status === 422) {
      throw new ProviderError(
        400,
        'IMAGE_REJECTED',
        upstreamDetail && upstreamDetail.length < 180
          ? `Could not generate image: ${upstreamDetail}`
          : 'This image prompt was rejected. Please try rephrasing it.'
      );
    }
    throw new ProviderError(502, 'IMAGE_UPSTREAM', 'Image generation is temporarily unavailable. Please try again.');
  }

  const contentType = String(upstream.headers?.get?.('content-type') || '').toLowerCase();
  let decoded = null;

  if (contentType.startsWith('image/')) {
    const ab = await upstream.arrayBuffer();
    const buf = Buffer.from(ab);
    if (buf.length < 32) {
      throw new ProviderError(502, 'IMAGE_EMPTY', 'The image service returned an empty image.');
    }
    const headerMime = contentType.split(';')[0].trim();
    const mimeType = detectImageMimeType(buf, headerMime);
    decoded = { mimeType, buffer: buf, base64: buf.toString('base64') };
  } else {
    let data;
    try {
      data = await upstream.json();
    } catch (_) {
      throw new ProviderError(502, 'IMAGE_INVALID', 'The image service returned an unreadable response.');
    }
    if (data?.success === false) {
      const msg = data?.errors?.[0]?.message || 'Image generation failed on the upstream service.';
      throw new ProviderError(502, 'IMAGE_UPSTREAM', msg.slice(0, 200));
    }
    const rawImage = data?.result?.image || data?.result?.data || data?.image || '';
    decoded = parseDataUrlOrBase64(rawImage);
  }

  if (!decoded || !decoded.base64) {
    throw new ProviderError(502, 'IMAGE_EMPTY', 'The image service did not return image data.');
  }

  return {
    dataUrl: `data:${decoded.mimeType};base64,${decoded.base64}`,
    mimeType: decoded.mimeType,
    base64: decoded.base64,
    model: cfg.model,
    steps: chosenSteps,
    byteLength: decoded.buffer.length,
  };
}

module.exports = {
  DEFAULT_PRIMARY_MODEL,
  DEFAULT_FALLBACK_MODELS,
  DEFAULT_CF_IMAGE_MODEL,
  DEFAULT_CF_STEPS,
  DEFAULT_COOLDOWN_MS,
  QUOTA_COOLDOWN_MS,
  ProviderError,
  parseModelList,
  resolveModelChain,
  parseRetryAfterMs,
  markModelFailure,
  markModelSuccess,
  clearCooldowns,
  isModelCoolingDown,
  getOrderedModels,
  getCooldownSnapshot,
  isGemini4Model,
  isGemmaModel,
  buildGeminiRequestBody,
  isFailoverStatus,
  getCloudflareConfig,
  isImageConfigured,
  detectImageMimeType,
  generateCloudflareImage,
};
