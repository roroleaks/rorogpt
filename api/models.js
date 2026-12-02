import { handleCors } from "./_security.js";

// ==========================================================
// FREE-ONLY AI PROVIDER CONFIGURATION & MODEL CATALOG
// Strictly enforces zero payment, zero credit card, zero paid credits.
// Supported: Groq, Google Gemini, Cerebras Cloud, and Local Ollama.
// OpenRouter is completely removed.
// ==========================================================

export const SUPPORTED_PROVIDERS = ["groq", "gemini", "cerebras", "ollama"];

export const PROVIDER_CONFIGS = {
  groq: {
    id: "groq",
    name: "Groq",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    keyPrefix: "gsk_",
    envKeyName: "GROQ_API_KEY",
    keyUrl: "https://console.groq.com/keys",
    requiresKey: true,
    freeTierNotice: "Available on Groq's developer free tier where eligible. Quotas, rate limits, and model access are subject to Groq terms."
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    keyPrefix: "AIza",
    envKeyName: "GEMINI_API_KEY",
    keyUrl: "https://aistudio.google.com/apikey",
    requiresKey: true,
    freeTierNotice: "Available on Google AI Studio's free tier where eligible (subject to regional availability and quota policies)."
  },
  cerebras: {
    id: "cerebras",
    name: "Cerebras Cloud",
    endpoint: "https://api.cerebras.ai/v1/chat/completions",
    keyPrefix: "csk-",
    envKeyName: "CEREBRAS_API_KEY",
    keyUrl: "https://cloud.cerebras.ai",
    requiresKey: true,
    freeTierNotice: "Available on Cerebras Cloud free tier where eligible. Rate limits and terms are governed by Cerebras."
  },
  ollama: {
    id: "ollama",
    name: "Local Ollama",
    get endpoint() {
      const base = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
      return `${base}/v1/chat/completions`;
    },
    keyPrefix: "",
    envKeyName: null,
    keyUrl: "https://ollama.com",
    requiresKey: false,
    freeTierNotice: "Runs locally on your computer with zero API keys and zero cloud data sharing. Requires Ollama installed locally."
  }
};

export const FREE_MODELS_BY_PROVIDER = {
  groq: [
    {
      id: "qwen/qwen3.8-27b",
      name: "Qwen 3.8 27B (Groq)",
      provider: "groq",
      speed: "⚡ Ultra-Fast (~0.2s)",
      badge: "Fast & Capable",
      color: "#10b981",
      icon: "🚀",
      context: "131K",
      supportsVision: false,
      description: "Alibaba's 27B model on Groq LPUs. Available on Groq's developer free tier where eligible. Quotas and availability subject to Groq terms.",
      infoUrl: "https://console.groq.com/keys"
    },
    {
      id: "openai/gpt-oss-120b",
      name: "GPT OSS 120B (Groq)",
      provider: "groq",
      speed: "🧠 Deep Reasoning (~0.4s)",
      badge: "Flagship 120B",
      color: "#f59e0b",
      icon: "⚡",
      context: "131K",
      supportsVision: false,
      description: "120B reasoning model with 131K context. Available on Groq's developer free tier where eligible.",
      infoUrl: "https://console.groq.com/keys"
    },
    {
      id: "openai/gpt-oss-20b",
      name: "GPT OSS 20B (Groq)",
      provider: "groq",
      speed: "⚡ Instant (~0.2s)",
      badge: "Instant 20B",
      color: "#3b82f6",
      icon: "⚡",
      context: "131K",
      supportsVision: false,
      description: "Fast 20B model for coding and concise answers. Available on Groq's developer free tier where eligible.",
      infoUrl: "https://console.groq.com/keys"
    },
    {
      id: "allam-2-7b",
      name: "ALLaM 2 7B (Groq)",
      provider: "groq",
      speed: "⚡ Fast (~0.2s)",
      badge: "Multilingual",
      color: "#06b6d4",
      icon: "✨",
      context: "4K",
      supportsVision: false,
      description: "Small 7B bilingual model with fluent Arabic & English for short, simple replies. Weak at math and multi-step reasoning, and has only a 4K context (long chats are trimmed). Available on Groq's developer free tier where eligible.",
      infoUrl: "https://console.groq.com/keys"
    }
  ],
  // Verified 2026-12-02 against Google's pricing page: each model below is "Free of charge" on the
  // Gemini API Free Tier. Gemini 4 Carbon/Neon/Argon are NOT on the free tier and must not be added.
  // Retired: gemini-2.0-flash (shut down 2026-06-01), gemini-2.5-flash (shut down 2026-12-01).
  gemini: [
    {
      id: "gemini-3.8-flash",
      name: "Gemini 3.8 Flash (Google)",
      provider: "gemini",
      speed: "⚡ Fast",
      badge: "Flagship Free Flash",
      color: "#10b981",
      icon: "⚡",
      context: "1M",
      supportsVision: true,
      description: "Google's most capable Flash model, free on Google AI Studio's free tier where eligible. Note: on Google's free tier, prompts may be used to improve Google's products.",
      infoUrl: "https://aistudio.google.com/apikey"
    },
    {
      id: "gemini-3.6-flash",
      name: "Gemini 3.6 Flash (Google)",
      provider: "gemini",
      speed: "⚡ Fast",
      badge: "★ Stable Multimodal",
      color: "#06b6d4",
      icon: "✨",
      context: "1M",
      supportsVision: true,
      description: "Stable multimodal Flash model, free on Google AI Studio's free tier where eligible (official replacement for the retired Gemini 2.0 Flash). Free-tier prompts may be used to improve Google's products.",
      infoUrl: "https://aistudio.google.com/apikey"
    },
    {
      id: "gemini-3.5-flash-lite",
      name: "Gemini 3.5 Flash-Lite (Google)",
      provider: "gemini",
      speed: "⚡ Ultra-Fast",
      badge: "Lite • Vision",
      color: "#3b82f6",
      icon: "👁️",
      context: "1M",
      supportsVision: true,
      description: "Lightweight, fast model with text and image input, free on Google AI Studio's free tier where eligible (official replacement for the retired Gemini 2.5 Flash).",
      infoUrl: "https://aistudio.google.com/apikey"
    }
  ],
  // Verified 2026-12-02 against Cerebras docs: the only Shared Inference models, both on the Free Trial tier.
  // Retired: llama3.1-70b (deprecated 2025-01), llama3.1-8b (2026-05), qwen-3-32b (2026-02).
  cerebras: [
    {
      id: "gpt-oss-120b",
      name: "GPT OSS 120B (Cerebras)",
      provider: "cerebras",
      speed: "🚀 ~3000 tok/s",
      badge: "Fast 120B",
      color: "#8b5cf6",
      icon: "⚡",
      context: "64K",
      supportsVision: false,
      description: "OpenAI's open-weight 120B reasoning model on Cerebras wafer-scale hardware. Available on the Cerebras free trial tier (65K context on free) subject to Cerebras rate limits.",
      infoUrl: "https://cloud.cerebras.ai"
    },
    {
      id: "qwen-3.8-27b",
      name: "Qwen 3.8 27B (Cerebras)",
      provider: "cerebras",
      speed: "🚀 ~1850 tok/s",
      badge: "Ultra-Fast 27B",
      color: "#14b8a6",
      icon: "🚀",
      context: "64K",
      supportsVision: false,
      description: "Alibaba Qwen 3.8 27B on Cerebras. Available on the Cerebras free trial tier (64K context on free) subject to Cerebras rate limits.",
      infoUrl: "https://cloud.cerebras.ai"
    }
  ],
  ollama: [
    {
      id: "ollama/llama3.2-vision",
      name: "Ollama Llama 3.2 Vision (Local)",
      provider: "ollama",
      speed: "💻 Local GPU/CPU",
      badge: "★ Free Vision",
      color: "#10b981",
      icon: "👁️",
      context: "128K",
      supportsVision: true,
      description: "Meta's multimodal vision model running 100% locally and privately via Ollama with zero API keys. Run with: ollama run llama3.2-vision",
      infoUrl: "https://ollama.com/library/llama3.2-vision"
    },
    {
      id: "ollama/llava",
      name: "Ollama LLaVA Vision (Local)",
      provider: "ollama",
      speed: "💻 Local GPU/CPU",
      badge: "Free Vision",
      color: "#06b6d4",
      icon: "🖼️",
      context: "4K",
      supportsVision: true,
      description: "Open-source Large Language and Vision Assistant running 100% privately via Ollama. Run with: ollama run llava",
      infoUrl: "https://ollama.com/library/llava"
    },
    {
      id: "ollama/llama3",
      name: "Ollama Llama 3 (Local)",
      provider: "ollama",
      speed: "💻 Local Hardware",
      badge: "100% Offline",
      color: "#64748b",
      icon: "💻",
      context: "Local",
      supportsVision: false,
      description: "Runs locally and privately on your computer via Ollama with zero API keys. Requires model installed locally (ollama run llama3).",
      infoUrl: "https://ollama.com"
    },
    {
      id: "ollama/deepseek-r1",
      name: "Ollama DeepSeek R1 (Local)",
      provider: "ollama",
      speed: "💻 Local Hardware",
      badge: "Local Reasoning",
      color: "#3b82f6",
      icon: "🧠",
      context: "Local",
      supportsVision: false,
      description: "Runs DeepSeek R1 locally on your machine with total privacy. Requires model installed locally (ollama run deepseek-r1).",
      infoUrl: "https://ollama.com"
    }
  ]
};

export const ALL_MODELS = [
  ...FREE_MODELS_BY_PROVIDER.groq,
  ...FREE_MODELS_BY_PROVIDER.gemini,
  ...FREE_MODELS_BY_PROVIDER.cerebras,
  ...FREE_MODELS_BY_PROVIDER.ollama
];

export function getModelById(modelId) {
  if (!modelId || typeof modelId !== "string") return null;
  const trimmed = modelId.trim();

  // Exact match from curated catalog
  const exact = ALL_MODELS.find(m => m.id === trimmed);
  if (exact) return exact;

  // Cerebras prefix alias (e.g. cerebras/llama3.1-70b -> llama3.1-70b)
  if (trimmed.startsWith("cerebras/")) {
    const rawTag = trimmed.replace("cerebras/", "");
    const baseMatch = ALL_MODELS.find(m => m.provider === "cerebras" && m.id === rawTag);
    if (baseMatch) return { ...baseMatch, id: trimmed };
  }

  // Local Ollama dynamic model support (e.g. ollama/mistral, ollama/llama3.2-vision or any local model installed by user)
  if (trimmed.startsWith("ollama/")) {
    const rawTag = trimmed.replace("ollama/", "");
    const isVision = /(vision|llava|vl|vlm)/i.test(rawTag);
    return {
      id: trimmed,
      name: `Ollama (${rawTag})`,
      provider: "ollama",
      speed: "💻 Local Hardware",
      badge: isVision ? "Local Vision" : "Local Ollama",
      color: isVision ? "#10b981" : "#64748b",
      icon: isVision ? "👁️" : "💻",
      context: "Local",
      supportsVision: isVision,
      description: `Locally running ${isVision ? "vision " : ""}model '${rawTag}' via Ollama with zero API keys.`,
      infoUrl: "https://ollama.com"
    };
  }

  return null;
}

// ==========================================================
// LOCAL OLLAMA DISCOVERY (only when the server runs next to Ollama, never on hosted deployments)
// ==========================================================
const ollamaCapsCache = new Map();

export function ollamaBaseUrl() {
  return (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
}

async function fetchWithTimeout(url, opts = {}, ms = 1500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

/** Returns Ollama's declared capabilities for a model (e.g. ["completion","vision"]), cached. */
export async function getOllamaCapabilities(name) {
  if (ollamaCapsCache.has(name)) return ollamaCapsCache.get(name);
  try {
    const r = await fetchWithTimeout(`${ollamaBaseUrl()}/api/show`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: name })
    });
    if (!r.ok) return null;
    const data = await r.json();
    const caps = Array.isArray(data.capabilities) ? data.capabilities : null;
    if (caps) ollamaCapsCache.set(name, caps);
    return caps;
  } catch {
    return null;
  }
}

/**
 * Lists chat-capable models installed in the local Ollama.
 * Returns { reachable, models: [{ name, vision }] }.
 */
export async function discoverOllamaModels() {
  if (process.env.VERCEL) return { reachable: false, models: [] };
  if (process.env.OLLAMA_DISCOVERY === "false") return { reachable: false, models: [], disabled: true };
  try {
    const r = await fetchWithTimeout(`${ollamaBaseUrl()}/api/tags`);
    if (!r.ok) return { reachable: false, models: [] };
    const data = await r.json();
    const names = (data.models || []).map(m => m.name || m.model).filter(Boolean);
    const models = [];
    await Promise.all(names.map(async (name) => {
      const caps = await getOllamaCapabilities(name);
      // Skip embedding-only models (e.g. nomic-embed-text) — they cannot chat
      if (caps && !caps.includes("completion")) return;
      models.push({ name, vision: caps ? caps.includes("vision") : /(vision|llava|vl\b|moondream|bakllava)/i.test(name) });
    }));
    models.sort((a, b) => a.name.localeCompare(b.name));
    return { reachable: true, models };
  } catch {
    return { reachable: false, models: [] };
  }
}

export function getDefaultModel() {
  const envDefault = (process.env.DEFAULT_MODEL || "").trim();
  if (envDefault) {
    const found = ALL_MODELS.find(m => m.id === envDefault);
    if (found) return found.id;
  }
  return "qwen/qwen3.8-27b";
}

export default async function handler(req, res) {
  if (!handleCors(req, res, "GET, OPTIONS")) {
    return;
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }

  const defaultModel = getDefaultModel();

  // Report honestly which models can actually answer on THIS deployment.
  const serverKeys = {
    groq: Boolean((process.env.GROQ_API_KEY || "").trim()),
    gemini: Boolean((process.env.GEMINI_API_KEY || "").trim()),
    cerebras: Boolean((process.env.CEREBRAS_API_KEY || "").trim())
  };
  const isHosted = Boolean(process.env.VERCEL);
  const ollama = isHosted ? { reachable: false, models: [] } : await discoverOllamaModels();
  const installed = new Set(ollama.models.map(m => m.name.replace(/:latest$/, "")));
  const availabilityFor = (m) => {
    if (m.provider === "ollama") {
      if (isHosted) return "local-only";
      if (ollama.disabled) return "local";
      if (!ollama.reachable) return "ollama-offline";
      return installed.has(m.id.replace(/^ollama\//, "").replace(/:latest$/, "")) ? "ready" : "not-installed";
    }
    return serverKeys[m.provider] ? "ready" : "needs-key";
  };
  // Installed local models not in the curated list are offered too (they run 100% on this computer)
  const discovered = ollama.models
    .map(m => ({ ...m, id: `ollama/${m.name.replace(/:latest$/, "")}` }))
    .filter(m => !ALL_MODELS.some(c => c.id === m.id))
    .map(m => ({
      id: m.id,
      name: `${m.name.replace(/:latest$/, "")} (Local Ollama)`,
      provider: "ollama",
      speed: "💻 Local Hardware",
      badge: m.vision ? "Local Vision" : "Installed",
      color: m.vision ? "#10b981" : "#64748b",
      icon: m.vision ? "👁️" : "💻",
      context: "Local",
      supportsVision: m.vision,
      description: `Installed in your local Ollama. Runs 100% on this computer with zero API keys.`,
      infoUrl: "https://ollama.com",
      discovered: true
    }));

  return res.status(200).json({
    success: true,
    hasServerKey: Boolean(
      process.env.GROQ_API_KEY ||
      process.env.GEMINI_API_KEY ||
      process.env.CEREBRAS_API_KEY
    ),
    defaultModel,
    providers: [
      {
        id: "groq",
        name: "Groq (Developer Free Tier)",
        keyPrefix: "gsk_",
        keyUrl: "https://console.groq.com/keys",
        requiresKey: true,
        freeTierNotice: PROVIDER_CONFIGS.groq.freeTierNotice,
        description: "Available on Groq's developer free tier without credit card. Quotas and availability subject to Groq terms."
      },
      {
        id: "gemini",
        name: "Google AI Studio (Free Tier)",
        keyPrefix: "AIza",
        keyUrl: "https://aistudio.google.com/apikey",
        requiresKey: true,
        freeTierNotice: PROVIDER_CONFIGS.gemini.freeTierNotice,
        description: "Available on Google AI Studio's free tier where eligible (subject to regional quota limits)."
      },
      {
        id: "cerebras",
        name: "Cerebras Cloud (Free Tier)",
        keyPrefix: "csk-",
        keyUrl: "https://cloud.cerebras.ai",
        requiresKey: true,
        freeTierNotice: PROVIDER_CONFIGS.cerebras.freeTierNotice,
        description: "Available on Cerebras Cloud free tier where eligible. Rate limits governed by Cerebras."
      },
      {
        id: "ollama",
        name: "Local Ollama (100% Offline & No Key)",
        keyPrefix: "",
        keyUrl: "https://ollama.com",
        requiresKey: false,
        freeTierNotice: PROVIDER_CONFIGS.ollama.freeTierNotice,
        description: "Zero API keys needed, 100% private, runs entirely on your local PC via Ollama."
      }
    ],
    providerStatus: {
      groq: { serverKey: serverKeys.groq },
      gemini: { serverKey: serverKeys.gemini },
      cerebras: { serverKey: serverKeys.cerebras },
      ollama: { reachableFromServer: !isHosted && ollama.reachable, installed: ollama.models.map(m => m.name) }
    },
    models: [
      ...ALL_MODELS.map(m => ({ ...m, availability: availabilityFor(m) })),
      ...discovered.map(m => ({ ...m, availability: "ready" }))
    ]
  });
}
