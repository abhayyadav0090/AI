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

const TASK_PROFILES = {
  fast_lite: {
    preferredOrder: [
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash-lite',
      'gemma-4-26b-a4b-it',
      'gemma-4-31b-it',
      'gemini-3.6-flash',
      'gemini-4-hydrogen',
      'gemini-2.5-flash',
    ],
    maxOutputTokens: 600,
    thinkingLevel: 'MINIMAL',
    allowGemma: true,
  },
  balanced_chat: {
    preferredOrder: [
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-4-hydrogen',
      'gemini-3.6-flash',
      'gemma-4-31b-it',
      'gemma-4-26b-a4b-it',
      'gemini-2.5-flash-lite',
      'gemini-2.5-flash',
    ],
    maxOutputTokens: 2048,
    thinkingLevel: 'LOW',
    allowGemma: true,
    preserveConfiguredOrder: true,
  },
  structured_json: {
    preferredOrder: [
      'gemini-3.5-flash-lite',
      'gemini-3.6-flash',
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
    ],
    maxOutputTokens: 2048,
    thinkingLevel: 'LOW',
    allowGemma: false,
  },
  reasoning_capable: {
    preferredOrder: [
      'gemini-3.6-flash',
      'gemini-4-hydrogen',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemma-4-31b-it',
      'gemini-2.5-flash',
      'gemma-4-26b-a4b-it',
      'gemini-2.5-flash-lite',
    ],
    maxOutputTokens: 3072,
    thinkingLevel: 'LOW',
    allowGemma: true,
  },
  image_gen: {
    provider: 'cloudflare',
    model: DEFAULT_CF_IMAGE_MODEL,
  },
};

const TASK_TO_PROFILE = {
  insights: { profile: 'fast_lite', maxOutputTokens: 350 },
  study_keywords: { profile: 'fast_lite', maxOutputTokens: 160 },
  summary: { profile: 'fast_lite', maxOutputTokens: 600 },
  task_breakdown: { profile: 'fast_lite', maxOutputTokens: 500 },
  chat: { profile: 'balanced_chat', maxOutputTokens: 2048 },
  general_complete: { profile: 'balanced_chat', maxOutputTokens: 1536 },
  action_mode: { profile: 'structured_json', maxOutputTokens: 1536 },
  day_derailed: { profile: 'structured_json', maxOutputTokens: 1200 },
  plan_day: { profile: 'structured_json', maxOutputTokens: 1536 },
  structured_json: { profile: 'structured_json', maxOutputTokens: 2048 },
  study_quiz: { profile: 'structured_json', maxOutputTokens: 3072 },
  study_cards: { profile: 'structured_json', maxOutputTokens: 2560 },
  study_mindmap: { profile: 'structured_json', maxOutputTokens: 3500 },
  study_ask: { profile: 'reasoning_capable', maxOutputTokens: 2048 },
  document_analysis: { profile: 'reasoning_capable', maxOutputTokens: 3072, allowGemma: false },
  recall: { profile: 'reasoning_capable', maxOutputTokens: 2048 },
  coding: { profile: 'reasoning_capable', maxOutputTokens: 4096 },
  image_gen: { profile: 'image_gen' },
};

const modelCooldowns = new Map();
const providerMetrics = {
  models: new Map(),
  routes: new Map(),
};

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

function buildGeminiRequestBody(model, { system, identity, contents, generationConfig, defaultThinkingLevel } = {}) {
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
    const envLevel = String(process.env.GEMINI_4_THINKING_LEVEL || '').trim().toUpperCase();
    const taskDefault = String(defaultThinkingLevel || '').trim().toUpperCase();
    const explicitLevel = String(existingThinking.thinkingLevel || '').trim().toUpperCase();
    const chosenLevel = VALID_GEMINI4_THINKING_LEVELS.has(explicitLevel)
      ? explicitLevel
      : (VALID_GEMINI4_THINKING_LEVELS.has(envLevel)
        ? envLevel
        : (VALID_GEMINI4_THINKING_LEVELS.has(taskDefault) ? taskDefault : 'LOW'));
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

function isCodingPrompt(text) {
  const s = String(text || '');
  if (!s) return false;
  if (/```[a-z0-9_-]*\n/i.test(s)) return true;
  return /\b(?:javascript|typescript|python|java|c\+\+|rust|golang|sql|regex|stack\s*trace|debug|refactor|algorithm|function\s+\w+|const\s+\w+\s*=|async\s+function|syntaxerror|typeerror)\b/i.test(s);
}

function classifyTask({ task, endpoint, message, system, prompt, hasAttachments = false, isRecall = false } = {}) {
  const cleanTask = typeof task === 'string' ? task.trim().toLowerCase() : '';
  if (cleanTask && Object.prototype.hasOwnProperty.call(TASK_TO_PROFILE, cleanTask)) {
    return { task: cleanTask, ...TASK_TO_PROFILE[cleanTask] };
  }
  if (endpoint === 'image') return { task: 'image_gen', ...TASK_TO_PROFILE.image_gen };
  if (endpoint === 'insights') return { task: 'insights', ...TASK_TO_PROFILE.insights };
  if (endpoint === 'complete') {
    const sys = String(system || '');
    const p = String(prompt || '');
    if (/valid\s+json|return\s+only\s+valid\s+json|action\s+mode/i.test(sys + ' ' + p)) {
      return { task: 'action_mode', ...TASK_TO_PROFILE.action_mode };
    }
    if (/summarize|summary|bulleted\s+list|break\s+this\s+task/i.test(sys + ' ' + p)) {
      return { task: 'summary', ...TASK_TO_PROFILE.summary };
    }
    return { task: 'general_complete', ...TASK_TO_PROFILE.general_complete };
  }
  if (hasAttachments) return { task: 'document_analysis', ...TASK_TO_PROFILE.document_analysis };
  if (isRecall) return { task: 'recall', ...TASK_TO_PROFILE.recall };
  if (isCodingPrompt(message)) return { task: 'coding', ...TASK_TO_PROFILE.coding };
  return { task: 'chat', ...TASK_TO_PROFILE.chat };
}

function selectRouteForTask({
  task,
  endpoint,
  message,
  system,
  prompt,
  hasAttachments = false,
  isRecall = false,
  maxOutputTokens,
  primary = process.env.GEMINI_MODEL,
  fallbacks = process.env.GEMINI_FALLBACK_MODELS,
  fallback = process.env.GEMINI_FALLBACK_MODEL,
  useDefaultFallbacks = true,
  now = Date.now(),
} = {}) {
  const spec = classifyTask({ task, endpoint, message, system, prompt, hasAttachments, isRecall });
  const profileName = spec.profile || 'balanced_chat';
  const profile = TASK_PROFILES[profileName] || TASK_PROFILES.balanced_chat;

  if (profileName === 'image_gen') {
    const cfg = getCloudflareConfig();
    return { task: spec.task, profile: profileName, provider: 'cloudflare', models: [cfg.model], generationConfig: null };
  }

  const baseChain = resolveModelChain({ primary, fallbacks, fallback, useDefaultFallbacks });
  const allowGemma = spec.allowGemma !== undefined ? spec.allowGemma : (profile.allowGemma !== false);
  const filtered = (!allowGemma || hasAttachments)
    ? baseChain.filter((m) => !isGemmaModel(m))
    : baseChain;
  const pool = filtered.length > 0 ? filtered : baseChain;

  const rankMap = new Map((profile.preferredOrder || []).map((m, idx) => [m, idx]));
  const sorted = profile.preserveConfiguredOrder
    ? pool
    : [...pool].sort((a, b) => {
        const ra = rankMap.has(a) ? rankMap.get(a) : Number.MAX_SAFE_INTEGER;
        const rb = rankMap.has(b) ? rankMap.get(b) : Number.MAX_SAFE_INTEGER;
        if (ra !== rb) return ra - rb;
        return pool.indexOf(a) - pool.indexOf(b);
      });

  const models = getOrderedModels(sorted, now);
  const tokenLimit = Number.isInteger(maxOutputTokens) && maxOutputTokens > 0
    ? maxOutputTokens
    : (spec.maxOutputTokens || profile.maxOutputTokens || 2048);

  return {
    task: spec.task,
    profile: profileName,
    provider: 'gemini',
    models,
    allowGemma: Boolean(allowGemma && !hasAttachments),
    defaultThinkingLevel: profile.thinkingLevel || 'LOW',
    generationConfig: { maxOutputTokens: tokenLimit },
  };
}

function recordModelCall({ model, route, ok, status = 200, latencyMs = 0, isFallback = false } = {}) {
  if (!model) return;
  let m = providerMetrics.models.get(model);
  if (!m) {
    m = { calls: 0, successes: 0, failures: 0, fallbacks: 0, totalLatencyMs: 0, lastStatus: null, lastUsedAt: 0 };
    providerMetrics.models.set(model, m);
  }
  m.calls += 1;
  if (ok) m.successes += 1;
  else m.failures += 1;
  if (isFallback) m.fallbacks += 1;
  if (Number.isFinite(latencyMs) && latencyMs >= 0) m.totalLatencyMs += latencyMs;
  m.lastStatus = status;
  m.lastUsedAt = Date.now();

  if (route) {
    let r = providerMetrics.routes.get(route);
    if (!r) {
      r = { calls: 0, fallbacks: 0 };
      providerMetrics.routes.set(route, r);
    }
    r.calls += 1;
    if (isFallback) r.fallbacks += 1;
  }
}

function getProviderMetrics() {
  const models = {};
  for (const [name, m] of providerMetrics.models.entries()) {
    models[name] = {
      calls: m.calls,
      successes: m.successes,
      failures: m.failures,
      fallbacks: m.fallbacks,
      avgLatencyMs: m.calls ? Math.round(m.totalLatencyMs / m.calls) : 0,
      lastStatus: m.lastStatus,
    };
  }
  const routes = {};
  for (const [name, r] of providerMetrics.routes.entries()) {
    routes[name] = { ...r };
  }
  return { models, routes };
}

function resetProviderMetrics() {
  providerMetrics.models.clear();
  providerMetrics.routes.clear();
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
  TASK_PROFILES,
  TASK_TO_PROFILE,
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
  isCodingPrompt,
  classifyTask,
  selectRouteForTask,
  recordModelCall,
  getProviderMetrics,
  resetProviderMetrics,
  buildGeminiRequestBody,
  isFailoverStatus,
  getCloudflareConfig,
  isImageConfigured,
  detectImageMimeType,
  generateCloudflareImage,
};
