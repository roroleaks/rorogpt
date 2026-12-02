#!/usr/bin/env node
// Smoke-tests a RoroGPT deployment (preview or production) end-to-end with real HTTP calls.
//
//   node scripts/smoke-deploy.mjs https://rorogpt-xxxx.vercel.app
//
// Protected preview deployments: set VERCEL_AUTOMATION_BYPASS_SECRET (Vercel → Project → Settings →
// Deployment Protection → Protection Bypass for Automation). Previews stay private; the secret is
// sent only to the deployment URL being tested.
//
// Makes at most ONE real chat request (a few tokens of free-tier quota). Exit code 1 on any failure.

const base = (process.argv[2] || "").replace(/\/+$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("Usage: node scripts/smoke-deploy.mjs <deployment-url>");
  process.exit(2);
}
const bypass = (process.env.VERCEL_AUTOMATION_BYPASS_SECRET || "").trim();
const origin = new URL(base).origin;
let cookieJar = "";
let failed = 0;

function headers(extra = {}) {
  const h = { ...extra };
  if (bypass) h["x-vercel-protection-bypass"] = bypass;
  if (cookieJar) h.cookie = cookieJar;
  return h;
}

function check(cond, label, detail = "") {
  console.log(`${cond ? "  ✅" : "  ❌"} ${label}${!cond && detail ? ` — ${detail}` : ""}`);
  if (!cond) failed++;
}

async function req(path, opts = {}) {
  const res = await fetch(base + path, { redirect: "manual", ...opts, headers: headers(opts.headers || {}) });
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of set) {
    const pair = c.split(";")[0];
    const name = pair.split("=")[0];
    cookieJar = [...cookieJar.split("; ").filter(p => p && !p.startsWith(name + "=")), pair].join("; ");
  }
  return res;
}

console.log(`\nSmoke test: ${base}${bypass ? " (with automation bypass)" : ""}\n`);

try {
  // 1. Static app + security headers
  const home = await req("/");
  check(home.status === 200, "GET / returns 200", `status ${home.status}${home.status === 401 ? " (protected: set VERCEL_AUTOMATION_BYPASS_SECRET)" : ""}`);
  if (home.status === 200) {
    const html = await home.text();
    check(html.includes("RoroGPT"), "App HTML served");
    check(/integrity="sha384-/.test(html), "CDN assets carry SRI hashes");
    check(home.headers.get("x-content-type-options") === "nosniff", "nosniff header present");
    check((home.headers.get("content-security-policy") || "").includes("frame-ancestors"), "frame-ancestors CSP present");
  }

  // 2. Model catalog honesty
  const modelsRes = await req("/api/models");
  const models = modelsRes.ok ? await modelsRes.json() : null;
  check(Boolean(models?.success), "GET /api/models succeeds", `status ${modelsRes.status}`);
  const ready = (models?.models || []).filter(m => m.availability === "ready");
  check((models?.models || []).every(m => m.availability), "Every model reports availability");
  check(!(models?.models || []).some(m => /^gemini-4-(carbon|neon|argon)$|openrouter|:free/.test(m.id)), "No paid-only or OpenRouter models in catalog");
  check(!(models?.models || []).some(m => m.provider === "cerebras"), "No card-required providers (Cerebras) in catalog");

  // 3. Security boundary
  const junk = await req("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: "openai/gpt-oss-20b", apiKey: "x", messages: [{ role: "user", content: "hi" }] }) });
  check(junk.status === 401 || junk.status === 400, "Junk client key cannot use server quota", `status ${junk.status}`);
  const noSession = await req("/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "hi" }] }) });
  const noSessionBody = await noSession.json().catch(() => ({}));
  check(noSession.status === 401 && noSessionBody.code === "session_required", "Same-origin request without session is rejected", `status ${noSession.status}`);
  const ssrf = await req("/api/fetch-url", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ url: "http://169.254.169.254/latest/meta-data/" }) });
  check([401, 403].includes(ssrf.status), "Cloud-metadata SSRF blocked", `status ${ssrf.status}`);

  // 4. Session + one real streamed chat on the first ready cloud model
  const sess = await req("/api/session", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: "{}" });
  check(sess.status === 200 && cookieJar.includes("roro_session="), "POST /api/session issues session cookie", `status ${sess.status}`);
  const chatModel = ready.find(m => m.provider !== "ollama");
  if (!chatModel) {
    console.log("  ⚠️  No cloud model is 'ready' on this deployment (no provider keys) — skipping live chat.");
  } else {
    const t0 = Date.now();
    const chat = await req("/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ model: chatModel.id, provider: chatModel.provider, temperature: 0, messages: [{ role: "user", content: "Reply with exactly: PONG" }] }) });
    const text = await chat.text();
    const content = text.split("\n").filter(l => l.startsWith("data: {")).map(l => { try { return JSON.parse(l.slice(6)).content || ""; } catch { return ""; } }).join("");
    check(chat.status === 200 && /pong/i.test(content), `Live streamed chat via ${chatModel.id} (${Date.now() - t0} ms)`, `status ${chat.status}: ${text.slice(0, 160)}`);
  }
  const ollama = await req("/api/chat", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ model: "ollama/llama3", messages: [{ role: "user", content: "hi" }] }) });
  const ollamaBody = await ollama.json().catch(() => ({}));
  check(ollama.status === 503 && /NOT sent to any cloud provider/.test(ollamaBody.error || ""), "Hosted Ollama request is refused (never silently sent to cloud)", `status ${ollama.status}`);
} catch (err) {
  check(false, "Smoke test run", err.message);
}

console.log(`\n${failed === 0 ? "PASS" : `FAIL (${failed})`}\n`);
process.exit(failed === 0 ? 0 : 1);
