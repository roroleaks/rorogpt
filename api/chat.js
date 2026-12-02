import { handleCors, checkAuth, enforceRateLimit, enforceDailyBudget, chargeDailyTokens } from "./_security.js";
import {
  SUPPORTED_PROVIDERS,
  PROVIDER_CONFIGS,
  getModelById,
  getDefaultModel,
  getOllamaCapabilities,
  RETIRED_PROVIDERS
} from "./models.js";

const GROQ_FALLBACK_MODEL = process.env.GROQ_FALLBACK_MODEL || "qwen/qwen3.8-27b";
const GROQ_FALLBACK_REASONING_MODEL = process.env.GROQ_FALLBACK_REASONING_MODEL || "openai/gpt-oss-120b";
// Privacy: a model the user picked as "Local / Offline" must never be silently answered by a
// cloud provider. Cloud fallback for Ollama is strictly opt-in by the server operator.
const OLLAMA_CLOUD_FALLBACK = process.env.OLLAMA_CLOUD_FALLBACK === "true";
// Lightest free Gemini model, used once when another Gemini model is temporarily overloaded.
const GEMINI_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";
const GEMINI_FIRST_ATTEMPT_TIMEOUT_MS = parseInt(process.env.GEMINI_FIRST_ATTEMPT_TIMEOUT_MS || "20000", 10);

export function ollamaUnreachableMessage(model) {
  if (process.env.VERCEL) {
    return `Local Ollama models only work when RoroGPT runs on your own computer (npm start) with Ollama installed. The hosted site cannot reach Ollama on your PC. Your message was NOT sent to any cloud provider — pick a Groq or Gemini model instead.`;
  }
  const base = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  return `Could not reach local Ollama at ${base}. Make sure Ollama is running and the model is installed (ollama pull ${model}). Your message was NOT sent to any cloud provider.`;
}

// Remove provider account identifiers and upsell links from upstream error text before it reaches users.
export function sanitizeProviderError(msg) {
  return String(msg || "")
    .replace(/\s*in organization `?org_[A-Za-z0-9]+`?/gi, "")
    .replace(/\borg_[A-Za-z0-9]{8,}\b/g, "[org]")
    .replace(/\s*service tier `?[a-z_]+`?/gi, "")
    .replace(/https?:\/\/[^\s)]+/g, "")
    .replace(/Need more tokens\?[^.]*?(\.|$)/gi, "")
    .replace(/Upgrade to Dev Tier[^.]*?(\.|$)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Parse catalog context labels ("131K", "4K", "1M") into an approximate token count.
export function parseContextTokens(label) {
  const m = /^(\d+(?:\.\d+)?)\s*([KM])$/i.exec(String(label || "").trim());
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * (m[2].toUpperCase() === "M" ? 1000000 : 1024));
}

// Conservative token estimate (~2.5 chars/token covers Arabic & code, which tokenize worse than English).
function estimateTokens(msg) {
  const c = msg.content;
  if (typeof c === "string") return Math.ceil(c.length / 2.5) + 4;
  if (Array.isArray(c)) return c.reduce((a, p) => a + (p?.type === "text" ? Math.ceil((p.text || "").length / 2.5) : 1100), 4);
  return 4;
}

/**
 * Drops the oldest turns so the request fits the model's context window. The system prompt and the
 * newest user message are always kept. Returns { messages, dropped }.
 */
export function fitMessagesToContext(formatted, budgetTokens) {
  if (!budgetTokens || formatted.length <= 2) return { messages: formatted, dropped: 0 };
  const system = formatted[0]?.role === "system" ? [formatted[0]] : [];
  const rest = formatted.slice(system.length);
  let total = [...system, ...rest].reduce((a, m) => a + estimateTokens(m), 0);
  let dropped = 0;
  while (total > budgetTokens && rest.length > 1) {
    total -= estimateTokens(rest.shift());
    dropped++;
  }
  // Never start the history with an orphaned assistant turn
  while (rest.length > 1 && rest[0].role === "assistant") { rest.shift(); dropped++; }
  return { messages: [...system, ...rest], dropped };
}

// Injectable fetch adapter for deterministic testing without external API calls
let chatFetchAdapter = null;

export function setChatFetchAdapter(fn) {
  chatFetchAdapter = fn;
}

export function getChatFetchAdapter() {
  return chatFetchAdapter;
}

function formatMessagesForProvider(rawMessages, sysPrompt, supportsVision) {
  const formatted = [];
  if (sysPrompt) {
    formatted.push({
      role: "system",
      content: sysPrompt
    });
  }

  for (const msg of rawMessages) {
    if (!msg || !msg.role || msg.content === undefined) continue;

    if (Array.isArray(msg.content)) {
      if (supportsVision) {
        formatted.push({
          role: msg.role,
          content: msg.content
        });
      } else {
        const textParts = [];
        let hasImage = false;
        for (const part of msg.content) {
          if (part?.type === "text" && part.text) {
            textParts.push(part.text);
          } else if (part?.type === "image_url") {
            hasImage = true;
          }
        }
        if (hasImage) {
          textParts.push("\n[Note: An image was attached, but the active model is text-only. Switch to an image-capable model (Gemini 3.8 Flash, 3.6 Flash or 3.5 Flash-Lite, or local Ollama llama3.2-vision / llava) to inspect images.]");
        }
        formatted.push({
          role: msg.role,
          content: textParts.join("\n") || "(attached content)"
        });
      }
    } else {
      formatted.push({
        role: msg.role,
        content: String(msg.content)
      });
    }
  }
  return formatted;
}

export default async function handler(req, res) {
  if (!handleCors(req, res, "POST, OPTIONS")) {
    return;
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  if (!enforceRateLimit(req, res, "chat")) {
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  req.body = body;

  if (!checkAuth(req, res)) {
    return;
  }

  const {
    messages = [],
    provider: requestedProvider,
    model = getDefaultModel(),
    systemPrompt = "",
    skillPrompt = "",
    temperature = 0.7,
    apiKey: clientApiKey = "",
    customEndpoint = ""
  } = body || {};

  // 1. Strict Rejection of OpenRouter
  const rawModel = typeof model === "string" ? model.trim() : "";
  const rawApiKey = typeof clientApiKey === "string" ? clientApiKey.trim() : "";
  const reqHeaderProvider = req.headers["x-provider"] || "";

  if (
    requestedProvider === "openrouter" ||
    reqHeaderProvider === "openrouter" ||
    rawModel.includes("openrouter") ||
    rawModel.endsWith(":free") ||
    rawApiKey.startsWith("sk-or-")
  ) {
    return res.status(400).json({
      error: "OpenRouter is not supported. RoroGPT enforces a strict free-only policy with zero paid credits and zero purchases. Please select Groq, Google Gemini, or Local Ollama."
    });
  }

  // 1b. Providers retired from the free-only policy (e.g. Cerebras now requires a payment card)
  const retiredByModel = /^cerebras\//.test(rawModel) || ["gpt-oss-120b", "qwen-3.8-27b", "llama3.1-70b", "llama3.1-8b", "qwen3.8-27b"].includes(rawModel);
  if (RETIRED_PROVIDERS[requestedProvider] || reqHeaderProvider === "cerebras" || rawApiKey.startsWith("csk-") || (!requestedProvider && retiredByModel)) {
    return res.status(400).json({ error: RETIRED_PROVIDERS.cerebras });
  }

  // 2. Reject Arbitrary Browser-Supplied Endpoints
  if (customEndpoint && typeof customEndpoint === "string" && customEndpoint.trim()) {
    return res.status(400).json({
      error: "Arbitrary custom endpoints are not permitted. Only server-configured endpoints for Groq, Gemini, and Local Ollama are supported."
    });
  }

  // 3. Resolve and Validate Provider and Model
  let resolvedProvider;
  let modelEntry;

  if (requestedProvider) {
    if (!SUPPORTED_PROVIDERS.includes(requestedProvider)) {
      return res.status(400).json({
        error: `Unknown provider '${requestedProvider}'. Supported free-only providers are: ${SUPPORTED_PROVIDERS.join(", ")}.`
      });
    }

    modelEntry = getModelById(rawModel);
    if (!modelEntry) {
      return res.status(400).json({
        error: `Model '${rawModel}' is not recognized in the free-only catalog.`
      });
    }

    if (modelEntry.provider !== requestedProvider) {
      return res.status(400).json({
        error: `Model '${rawModel}' belongs to provider '${modelEntry.provider}', not '${requestedProvider}'. Each model must belong to its configured provider.`
      });
    }

    resolvedProvider = requestedProvider;
  } else {
    // Backward compatibility: resolve provider strictly via server-owned catalog
    modelEntry = getModelById(rawModel);
    if (!modelEntry) {
      return res.status(400).json({
        error: `Model '${rawModel}' is not recognized in the free-only catalog. Please select an eligible model from Groq, Gemini, or Local Ollama.`
      });
    }

    resolvedProvider = modelEntry.provider;
  }

  let providerConfig = PROVIDER_CONFIGS[resolvedProvider];
  if (!providerConfig) {
    return res.status(400).json({
      error: `Configuration for provider '${resolvedProvider}' is not available.`
    });
  }

  // 4. API Key Resolution and Strict Provider Key Isolation
  let finalApiKey = "";
  let usingClientKey = false;

  if (providerConfig.requiresKey) {
    if (rawApiKey) {
      // Validate key prefix against provider to prevent cross-provider key leakage
      if (
        (resolvedProvider === "groq" && rawApiKey.startsWith("AIza")) ||
        (resolvedProvider === "gemini" && rawApiKey.startsWith("gsk_"))
      ) {
        return res.status(400).json({
          error: `The provided API key does not match provider '${resolvedProvider}'. Please provide a valid key for ${providerConfig.name}.`
        });
      }

      const expectedPrefix = providerConfig.keyPrefix;
      const isValidFormat = expectedPrefix ? (rawApiKey.startsWith(expectedPrefix) && rawApiKey.length >= 15) : true;

      // SECURITY: A client-supplied key is used as-is or rejected. It must NEVER be
      // silently swapped for the server's key — a junk "apiKey" would otherwise bypass
      // the production auth gate (checkAuth treats a client key as self-funded) and drain
      // the operator's provider quota.
      if (!isValidFormat) {
        return res.status(400).json({
          error: `The supplied API key does not look like a valid ${providerConfig.name} key (expected it to start with '${expectedPrefix}').`,
          provider: resolvedProvider
        });
      }
      finalApiKey = rawApiKey;
      usingClientKey = true;
    } else {
      // Use strictly the server-configured environment variable for this specific provider
      const envKey = (process.env[providerConfig.envKeyName] || "").trim();
      if (envKey) {
        finalApiKey = envKey;
      }
    }

    if (!finalApiKey) {
      return res.status(401).json({
        error: `${providerConfig.name} models are not enabled on this site yet: the server has no ${providerConfig.envKeyName} configured (free key: ${providerConfig.keyUrl}). Please choose a Groq model.`,
        keyUrl: providerConfig.keyUrl,
        provider: resolvedProvider
      });
    }
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "Messages array cannot be empty." });
  }

  // 5. Target Model and Upstream Headers
  let targetModel = resolvedProvider === "ollama"
    ? modelEntry.id.replace(/^ollama\//, "")
    : modelEntry.id;

  const upstreamHeaders = {
    "Content-Type": "application/json"
  };

  if (finalApiKey && providerConfig.requiresKey) {
    upstreamHeaders["Authorization"] = `Bearer ${finalApiKey}`;
  }

  let isVisionModel = Boolean(modelEntry.supportsVision);
  if (resolvedProvider === "ollama" && !process.env.VERCEL && !chatFetchAdapter && process.env.OLLAMA_DISCOVERY !== "false") {
    // Ask Ollama what the installed model can actually do instead of guessing from its name
    const caps = await getOllamaCapabilities(targetModel);
    if (Array.isArray(caps)) isVisionModel = caps.includes("vision");
  }

  // 6. Format System Prompt and Active Skill Instructions
  let effectiveSystemPrompt = (systemPrompt || "").trim();
  if (skillPrompt && typeof skillPrompt === "string" && skillPrompt.trim()) {
    effectiveSystemPrompt = effectiveSystemPrompt
      ? `${effectiveSystemPrompt}\n\n=== Active Skill Instructions ===\n${skillPrompt.trim()}\n=== End Skill Instructions ===`
      : `=== Active Skill Instructions ===\n${skillPrompt.trim()}\n=== End Skill Instructions ===`;
  }

  const formattedAll = formatMessagesForProvider(messages, effectiveSystemPrompt, isVisionModel);

  // Fit the conversation into the model's context window (small models such as ALLaM have 4K).
  const contextTokens = resolvedProvider === "ollama" ? null : parseContextTokens(modelEntry.context);
  const maxTokens = contextTokens ? Math.min(3500, Math.floor(contextTokens / 2)) : 3500;
  const inputBudget = contextTokens ? contextTokens - maxTokens - 256 : null;
  const { messages: formattedMessages, dropped: droppedTurns } = fitMessagesToContext(formattedAll, inputBudget);

  // Per-IP daily budget for requests paid from the shared server quota (not for the user's own key)
  if (providerConfig.requiresKey && !usingClientKey) {
    const estimatedInput = formattedMessages.reduce((a, m) => a + estimateTokens(m), 0);
    if (!enforceDailyBudget(req, res, estimatedInput)) {
      return;
    }
  }

  const safeTemperature = typeof temperature === "number" && Number.isFinite(temperature)
    ? Math.min(2, Math.max(0, temperature))
    : 0.7;

  const payload = {
    model: targetModel,
    messages: formattedMessages,
    temperature: safeTemperature,
    max_tokens: maxTokens,
    stream: true
  };

  const abortController = new AbortController();
  req.on("close", () => abortController.abort());

  try {
    const fetchFn = chatFetchAdapter || globalThis.fetch;
    let upstreamRes;
    try {
      // Google can hold an overloaded free-tier request for ~100 s before answering 503. Cap how long we
      // wait for the FIRST Gemini attempt to start responding, then fall back to the lighter model.
      const capFirstAttempt = resolvedProvider === "gemini" && targetModel !== GEMINI_FALLBACK_MODEL;
      if (capFirstAttempt) {
        const attemptCtrl = new AbortController();
        const onClientAbort = () => attemptCtrl.abort();
        abortController.signal.addEventListener("abort", onClientAbort, { once: true });
        const timer = setTimeout(() => attemptCtrl.abort(), GEMINI_FIRST_ATTEMPT_TIMEOUT_MS);
        try {
          upstreamRes = await fetchFn(providerConfig.endpoint, {
            method: "POST",
            headers: upstreamHeaders,
            body: JSON.stringify(payload),
            signal: attemptCtrl.signal
          });
        } catch (attemptErr) {
          if (abortController.signal.aborted) throw attemptErr;
          console.warn(`[RoroGPT API] Gemini ${targetModel} did not respond within ${GEMINI_FIRST_ATTEMPT_TIMEOUT_MS} ms; treating as overloaded.`);
          upstreamRes = new Response(JSON.stringify({ error: { code: 503, message: "high demand (no response in time)", status: "UNAVAILABLE" } }), { status: 503, headers: { "content-type": "application/json" } });
        } finally {
          clearTimeout(timer);
          abortController.signal.removeEventListener("abort", onClientAbort);
        }
      } else {
        upstreamRes = await fetchFn(providerConfig.endpoint, {
          method: "POST",
          headers: upstreamHeaders,
          body: JSON.stringify(payload),
          signal: abortController.signal
        });
      }

      // If local Ollama returned an error (e.g. 404 model not pulled), trigger fallback if Groq key is available
      if (!upstreamRes.ok && resolvedProvider === "ollama") {
        const fallbackGroqKey = (process.env.GROQ_API_KEY || "").trim();
        if (fallbackGroqKey && OLLAMA_CLOUD_FALLBACK) {
          console.warn(`[RoroGPT API] Local Ollama returned status ${upstreamRes.status}; falling back to Groq reasoning model.`);
          resolvedProvider = "groq";
          const isReasoning = targetModel.includes("r1") || targetModel.includes("deepseek");
          const fallbackModelId = isReasoning ? GROQ_FALLBACK_REASONING_MODEL : GROQ_FALLBACK_MODEL;
          modelEntry = getModelById(fallbackModelId);
          providerConfig = PROVIDER_CONFIGS["groq"];
          finalApiKey = fallbackGroqKey;
          targetModel = fallbackModelId;
          upstreamHeaders["Authorization"] = `Bearer ${finalApiKey}`;
          payload.model = targetModel;
          payload.messages = formatMessagesForProvider(messages, effectiveSystemPrompt, false);

          upstreamRes = await fetchFn(providerConfig.endpoint, {
            method: "POST",
            headers: upstreamHeaders,
            body: JSON.stringify(payload),
            signal: abortController.signal
          });
        }
      }
    } catch (connectErr) {
      const fallbackGroqKey = (process.env.GROQ_API_KEY || "").trim();
      if (resolvedProvider === "ollama" && fallbackGroqKey && OLLAMA_CLOUD_FALLBACK) {
        console.warn(`[RoroGPT API] Local Ollama not reachable (${connectErr.message}); falling back to Groq reasoning model.`);
        resolvedProvider = "groq";
        const isReasoning = targetModel.includes("r1") || targetModel.includes("deepseek");
        const fallbackModelId = isReasoning ? GROQ_FALLBACK_REASONING_MODEL : GROQ_FALLBACK_MODEL;
        modelEntry = getModelById(fallbackModelId);
        providerConfig = PROVIDER_CONFIGS["groq"];
        finalApiKey = fallbackGroqKey;
        targetModel = fallbackModelId;
        upstreamHeaders["Authorization"] = `Bearer ${finalApiKey}`;
        payload.model = targetModel;
        payload.messages = formatMessagesForProvider(messages, effectiveSystemPrompt, false);

        upstreamRes = await fetchFn(providerConfig.endpoint, {
          method: "POST",
          headers: upstreamHeaders,
          body: JSON.stringify(payload),
          signal: abortController.signal
        });
      } else if (resolvedProvider === "ollama") {
        return res.status(503).json({ error: ollamaUnreachableMessage(targetModel), provider: "ollama" });
      } else {
        throw connectErr;
      }
    }

    if (!upstreamRes.ok) {
      let errorMsg = `Provider error (${upstreamRes.status})`;
      try {
        const rawText = await upstreamRes.text();
        if (rawText) {
          try {
            let errorJson = JSON.parse(rawText);
            // Google's OpenAI-compatible endpoint returns errors as a one-element array
            if (Array.isArray(errorJson)) errorJson = errorJson[0];
            if (errorJson?.error?.message) {
              errorMsg = errorJson.error.message;
            } else if (errorJson?.error) {
              errorMsg = typeof errorJson.error === "string" ? errorJson.error : JSON.stringify(errorJson.error);
            } else {
              errorMsg = rawText;
            }
          } catch {
            errorMsg = rawText;
          }
        }
      } catch {
        errorMsg = `Provider error (${upstreamRes.status})`;
      }

      const lowerErr = errorMsg.toLowerCase();
      const isAuthError = upstreamRes.status === 401 || lowerErr.includes("invalid api key") || lowerErr.includes("invalid_api_key") || lowerErr.includes("unauthorized") || lowerErr.includes("api key not valid");
      const fallbackGroqKey = (process.env.GROQ_API_KEY || "").trim();

      // Gracefully fall back to server's verified Groq key if client key or current provider key is invalid
      // Only for server-funded requests (misconfigured server key). Never when the user brought
      // their own key: that would let any fake key spend the operator's Groq quota.
      if (isAuthError && !usingClientKey && fallbackGroqKey && (finalApiKey !== fallbackGroqKey || resolvedProvider !== "groq")) {
        console.warn(`[RoroGPT API] Upstream authentication failed for ${resolvedProvider} (${errorMsg}); gracefully falling back to server Groq key.`);
        resolvedProvider = "groq";
        targetModel = GROQ_FALLBACK_MODEL;
        modelEntry = getModelById(targetModel);
        providerConfig = PROVIDER_CONFIGS["groq"];
        finalApiKey = fallbackGroqKey;
        upstreamHeaders["Authorization"] = `Bearer ${finalApiKey}`;
        payload.model = targetModel;
        payload.messages = formatMessagesForProvider(messages, effectiveSystemPrompt, false);

        const retryRes = await fetchFn(providerConfig.endpoint, {
          method: "POST",
          headers: upstreamHeaders,
          body: JSON.stringify(payload),
          signal: abortController.signal
        });

        if (retryRes.ok) {
          upstreamRes = retryRes;
        }
      }

      if (!upstreamRes.ok) {
        const isRateOrTokenLimit =
          upstreamRes.status === 429 ||
          upstreamRes.status === 413 ||
          lowerErr.includes("rate_limit_exceeded") ||
          lowerErr.includes("rate limit") ||
          lowerErr.includes("tokens per minute") ||
          lowerErr.includes("itpm") ||
          lowerErr.includes("tpm") ||
          lowerErr.includes("too large for model") ||
          lowerErr.includes("reduce your message size");

        // Seamless fallback for Qwen 27B token/rate limits on Groq to Flagship GPT OSS 120B (with much higher token limits)
        if (
          isRateOrTokenLimit &&
          resolvedProvider === "groq" &&
          targetModel === "qwen/qwen3.8-27b" &&
          !chatFetchAdapter
        ) {
          console.warn(`[RoroGPT API] Groq Qwen token limit reached (${errorMsg}); automatically falling back to GPT OSS 120B.`);
          const fallbackModelId = GROQ_FALLBACK_REASONING_MODEL;
          const retryPayload = { ...payload, model: fallbackModelId };
          const retryRes = await fetchFn(providerConfig.endpoint, {
            method: "POST",
            headers: upstreamHeaders,
            body: JSON.stringify(retryPayload),
            signal: abortController.signal
          });
          if (retryRes.ok) {
            upstreamRes = retryRes;
            targetModel = fallbackModelId;
          }
        }

        // Google rations free-tier capacity per model ("high demand" 503). Retry once on the lighter
        // free Gemini model: same provider, same key, no cost or privacy change. The client is told
        // which model actually answered via the streamed `model` field.
        const isGeminiOverload =
          resolvedProvider === "gemini" &&
          (upstreamRes.status === 503 || /high demand|overloaded|UNAVAILABLE/i.test(errorMsg));
        if (!upstreamRes.ok && isGeminiOverload && targetModel !== GEMINI_FALLBACK_MODEL && getModelById(GEMINI_FALLBACK_MODEL)) {
          console.warn(`[RoroGPT API] Gemini ${targetModel} overloaded; retrying once on ${GEMINI_FALLBACK_MODEL}.`);
          const retryRes = await fetchFn(providerConfig.endpoint, {
            method: "POST",
            headers: upstreamHeaders,
            body: JSON.stringify({ ...payload, model: GEMINI_FALLBACK_MODEL }),
            signal: abortController.signal
          });
          if (retryRes.ok) {
            upstreamRes = retryRes;
            targetModel = GEMINI_FALLBACK_MODEL;
            modelEntry = getModelById(GEMINI_FALLBACK_MODEL);
          }
        }

        if (!upstreamRes.ok && isGeminiOverload) {
          return res.status(503).json({
            error: `Google's free Gemini service is busy right now ("high demand" for ${modelEntry.name}). This is temporary — please try again in a minute or pick another model.`,
            status: 503,
            provider: "gemini"
          });
        }

        if (!upstreamRes.ok) {
          // Explicit detection for payment/quota issues (HTTP 402) — Never route to paid services
          if (
            upstreamRes.status === 402 ||
            (!isRateOrTokenLimit && (
              lowerErr.includes("insufficient credit") ||
              lowerErr.includes("purchased credit") ||
              lowerErr.includes("payment required") ||
              (lowerErr.includes("billing") && !lowerErr.includes("console.groq.com"))
            ))
          ) {
            errorMsg = `The selected model '${modelEntry.name}' is unavailable under the current ${providerConfig.name} free tier access. RoroGPT operates strictly on free-tier access and never routes to paid services. Please check your provider quota or switch to another free model or Local Ollama.`;
          } else if (isRateOrTokenLimit) {
            // Clean up third-party billing/upgrade links from rate-limit message
            let cleanRateLimitMsg = errorMsg
              .replace(/https?:\/\/[^\s]+/g, "")
              .replace(/Need more tokens\?[^.]*\./gi, "")
              .replace(/Visit\s+to\s+add\s+payment[.]?/gi, "")
              .replace(/Upgrade to Dev Tier today[^.]*\./gi, "")
              .replace(/Visit\s+to\s+upgrade[.]?/gi, "")
              .trim();
            if (!cleanRateLimitMsg.toLowerCase().includes("rate limit") && !cleanRateLimitMsg.toLowerCase().includes("too large")) {
              cleanRateLimitMsg = `Rate or token limit reached on ${providerConfig.name} developer free tier. ${cleanRateLimitMsg}`;
            }
            const sizeMatch = /Limit\s+(\d+),\s*Requested\s+(\d+)/i.exec(errorMsg);
            const isTooLarge = upstreamRes.status === 413 || /too large|reduce your message size/i.test(errorMsg);
            if (isTooLarge && sizeMatch) {
              // Free tiers cap tokens per MINUTE far below the model's context window: explain in plain terms.
              errorMsg = `This request is about ${Number(sizeMatch[2]).toLocaleString("en-US")} tokens, but the ${providerConfig.name} free tier allows ${Number(sizeMatch[1]).toLocaleString("en-US")} tokens per minute for ${modelEntry.name}. Shorten the message or attached document, start a new chat, or use a model with a larger free allowance (e.g. Gemini with your own free key).`;
            } else {
              errorMsg = `${cleanRateLimitMsg} (Tip: wait a moment and retry, shorten the message, or choose another model.)`.trim();
            }
          }

          if (resolvedProvider === "ollama" && upstreamRes.status === 404) {
            errorMsg = `The model '${targetModel}' is not installed in your local Ollama. Run: ollama pull ${targetModel}`;
          }

          return res.status(upstreamRes.status).json({
            error: sanitizeProviderError(errorMsg),
            status: upstreamRes.status,
            provider: resolvedProvider
          });
        }
      }
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");

    if (res.flushHeaders) {
      res.flushHeaders();
    }

    res.write(": connected\n\n");

    if (droppedTurns > 0) {
      res.write(`data: ${JSON.stringify({ notice: `Conversation is longer than ${modelEntry.name}'s context window: the ${droppedTurns} oldest message(s) were not sent this turn.` })}\n\n`);
    }

    let truncatedByLength = false;
    let streamedChars = 0;
    // Parses one upstream SSE data payload and forwards content/reasoning/errors to the client.
    const forward = (rawData) => {
      if (rawData === "[DONE]") return;
      let parsed;
      try {
        parsed = JSON.parse(rawData);
      } catch {
        return; // Ignore malformed upstream fragments rather than leaking raw provider text
      }
      if (parsed?.error) {
        const msg = typeof parsed.error === "string" ? parsed.error : (parsed.error.message || "Provider stream error");
        res.write(`data: ${JSON.stringify({ error: sanitizeProviderError(msg) })}\n\n`);
        return;
      }
      const choice = parsed.choices?.[0] || {};
      if (choice.finish_reason === "length") truncatedByLength = true;
      const delta = choice.delta || {};
      const content = delta.content || "";
      const reasoning = delta.reasoning || delta.reasoning_content || "";
      if (content || reasoning) {
        streamedChars += content.length + reasoning.length;
        res.write(`data: ${JSON.stringify({
          content,
          reasoning,
          model: parsed.model || targetModel,
          provider: resolvedProvider
        })}\n\n`);
      }
    };

    const reader = upstreamRes.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith("data:")) forward(trimmed.slice(5).trim());
      }
    }

    if (buffer && buffer.trim().startsWith("data:")) {
      forward(buffer.trim().slice(5).trim());
    }

    if (truncatedByLength) {
      res.write(`data: ${JSON.stringify({ notice: `The reply reached the ${maxTokens}-token output limit and was cut off. Ask the model to "continue" for the rest.` })}\n\n`);
    }

    if (!usingClientKey) chargeDailyTokens(req, Math.ceil(streamedChars / 3.5));

    res.write("data: [DONE]\n\n");
    return res.end();
  } catch (err) {
    if (abortController.signal.aborted) {
      return res.end();
    }
    if (!res.headersSent) {
      return res.status(500).json({ error: `Connection Error: ${err.message}` });
    } else {
      res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
      return res.end();
    }
  }
}
