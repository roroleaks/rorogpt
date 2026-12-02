// 100% Free Lexical & Local Semantic Embeddings Calculator (Zero Paid Credits Required)
import { handleCors, enforceRateLimit } from "./_security.js";

export const CURATED_EMBEDDING_MODELS = [
  {
    id: "free-lexical-vector",
    name: "Roro Lexical Vectors (Local, Free)",
    dimensions: 256,
    kind: "lexical",
    description: "Built-in hashed word + character-trigram vectors. Measures shared words and spelling, not meaning: paraphrases with different words score low. Instant, private, zero API cost. Works with any script (Latin, Arabic, CJK, etc.)."
  },
  {
    id: "free-fast-vector", // Backward-compatible alias for free-lexical-vector
    name: "Roro Lexical Vectors (Local, Free)",
    dimensions: 256,
    kind: "lexical",
    description: "Alias of free-lexical-vector. Measures shared words and spelling, not meaning."
  },
  {
    id: "free-multilingual-ngram",
    name: "Roro Multilingual Character N-grams (Local, Free)",
    dimensions: 512,
    kind: "lexical",
    description: "Hashed character 2-4-gram vectors inside each word, with accents/diacritics folded. More tolerant of word forms (e.g. Arabic prefixes, plurals, typos) than the word model, but still lexical: it does not understand meaning or translate between languages."
  },
  {
    id: "free-ollama-embed",
    name: "Ollama nomic-embed-text (Local Semantic)",
    dimensions: 768,
    kind: "semantic",
    description: "True semantic embeddings from nomic-embed-text via a local Ollama install (ollama pull nomic-embed-text). Captures meaning and paraphrases. Only available when RoroGPT runs on the same computer as Ollama — not on the hosted site."
  }
];

// FNV-1a 32-bit hash (stable, well-distributed for short strings)
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Unicode-aware normalisation: lowercase, fold accents/Arabic diacritics (harakat, tatweel),
// unify common Arabic letter variants, keep letters & digits of every script.
export function normalizeForEmbedding(text) {
  return String(text)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u0622\u0623\u0625]/g, "\u0627") // آ أ إ -> ا
    .replace(/\u0629/g, "\u0647")               // ة -> ه
    .replace(/\u0649/g, "\u064A")               // ى -> ي
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function addHashed(vector, key, weight) {
  const h = fnv1a(key);
  // Signed hashing halves collision bias
  vector[h % vector.length] += (h & 0x80000000) ? -weight : weight;
}

function unitNormalize(vector) {
  let norm = 0;
  for (const v of vector) norm += v * v;
  norm = Math.sqrt(norm);
  if (!norm) return vector; // all-zero stays all-zero (caller reports "no comparable content")
  return vector.map(v => v / norm);
}

// Local lexical vector: hashed words (+ sublinear TF) and padded character trigrams per word.
export function computeLocalEmbedding(text, dimensions = 256, mode = "lexical") {
  const clean = normalizeForEmbedding(text);
  const words = clean ? clean.split(" ") : [];
  const vector = new Array(dimensions).fill(0);
  const tf = new Map();
  for (const w of words) tf.set(w, (tf.get(w) || 0) + 1);

  for (const [word, count] of tf) {
    const tfw = 1 + Math.log(count);
    if (mode === "ngram") {
      const padded = `<${word}>`;
      const grams = [];
      for (let n = 2; n <= 4; n++) {
        for (let i = 0; i + n <= padded.length; i++) grams.push(padded.slice(i, i + n));
      }
      const w = tfw / Math.sqrt(grams.length || 1);
      for (const g of grams) addHashed(vector, "g:" + g, w);
      addHashed(vector, "w:" + word, tfw * 0.5);
    } else {
      addHashed(vector, "w:" + word, tfw);
      const padded = `<${word}>`;
      for (let i = 0; i + 3 <= padded.length; i++) addHashed(vector, "t:" + padded.slice(i, i + 3), 0.35 * tfw);
    }
  }
  return unitNormalize(vector);
}

export default async function handler(req, res) {
  if (!handleCors(req, res, "POST, GET, OPTIONS")) {
    return;
  }

  if (req.method === "GET") {
    return res.status(200).json({
      success: true,
      models: CURATED_EMBEDDING_MODELS
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST or GET." });
  }

  // Bound CPU use from scripted batch requests (100 x 100K chars per call is otherwise unlimited)
  if (!enforceRateLimit(req, res, "embeddings")) {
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

  const { input, model = "free-lexical-vector" } = body || {};

  // Support resolving free-fast-vector as alias to free-lexical-vector
  const selectedModel = CURATED_EMBEDDING_MODELS.find(m => m.id === model || (model === "free-fast-vector" && m.id === "free-fast-vector"));
  if (!selectedModel) {
    return res.status(400).json({
      error: `Unsupported embedding model '${model}'. Supported models: ${CURATED_EMBEDDING_MODELS.map(m => m.id).join(", ")}.`
    });
  }

  if (input === undefined || input === null) {
    return res.status(400).json({ error: "Input text is required for embeddings." });
  }

  if (typeof input !== "string" && !Array.isArray(input)) {
    return res.status(400).json({ error: "Input must be a string or an array of strings." });
  }

  if (typeof input === "string") {
    if (!input.trim()) {
      return res.status(400).json({ error: "Input string cannot be empty." });
    }
    if (input.length > 100000) {
      return res.status(400).json({ error: "Input text exceeds maximum length of 100,000 characters." });
    }
  }

  if (Array.isArray(input)) {
    if (input.length === 0) {
      return res.status(400).json({ error: "Input array cannot be empty." });
    }
    if (input.length > 100) {
      return res.status(400).json({ error: "Input array exceeds maximum batch size of 100 items." });
    }
    for (let i = 0; i < input.length; i++) {
      const item = input[i];
      if (typeof item !== "string" || !item.trim()) {
        return res.status(400).json({ error: `Input element at index ${i} must be a non-empty string.` });
      }
      if (item.length > 100000) {
        return res.status(400).json({ error: `Input element at index ${i} exceeds maximum length of 100,000 characters.` });
      }
    }
  }

  const inputs = Array.isArray(input) ? input : [input];

  // If local Ollama semantic embedding model requested, lazily proxy or return 503 if unreachable
  if (selectedModel.id === "free-ollama-embed") {
    if (process.env.VERCEL) {
      return res.status(503).json({
        error: "Ollama semantic embeddings only work when RoroGPT runs on your own computer next to Ollama. On the hosted site, use a local lexical model instead."
      });
    }
    const ollamaBase = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
    try {
      const ollamaRes = await fetch(`${ollamaBase}/v1/embeddings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "nomic-embed-text", input: inputs })
      });
      if (!ollamaRes.ok) {
        return res.status(503).json({
          error: "Ollama not reachable or nomic-embed-text model not pulled. Ensure Ollama is running locally with 'ollama run nomic-embed-text'."
        });
      }
      const ollamaData = await ollamaRes.json();
      return res.status(200).json({
        success: true,
        model: selectedModel.id,
        kind: selectedModel.kind,
        dimensions: Array.isArray(ollamaData?.data?.[0]?.embedding) ? ollamaData.data[0].embedding.length : selectedModel.dimensions,
        data: ollamaData.data,
        usage: ollamaData.usage || { prompt_tokens: inputs.reduce((acc, t) => acc + t.length, 0), total_tokens: 0 }
      });
    } catch {
      return res.status(503).json({
        error: "Ollama not reachable. Ensure Ollama is running locally with 'ollama run nomic-embed-text'."
      });
    }
  }

  const dims = selectedModel.dimensions;

  // Compute free local embeddings without external API dependencies or paid credits
  const data = inputs.map((text, idx) => ({
    object: "embedding",
    index: idx,
    embedding: computeLocalEmbedding(String(text), dims, selectedModel.id === "free-multilingual-ngram" ? "ngram" : "lexical")
  }));

  return res.status(200).json({
    success: true,
    model: selectedModel.id,
    kind: selectedModel.kind,
    dimensions: dims,
    data,
    usage: { prompt_tokens: inputs.reduce((acc, t) => acc + t.length, 0), total_tokens: 0 }
  });
}
