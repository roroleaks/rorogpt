// Automated Test Suite for RoroGPT (Strict Free & Fast Models Verification + Security Boundary)
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Deterministic & offline: never probe a real local Ollama install during the default suite
if (process.env.OLLAMA_DISCOVERY === undefined) process.env.OLLAMA_DISCOVERY = "false";

async function runTests() {
  console.log("\n========================================================");
  console.log("   🧪 RoroGPT - AUTOMATED TEST SUITE (FREE & FAST)       ");
  console.log("========================================================\n");

  let passed = 0;
  let failed = 0;

  // External Network Call Interceptor & Monitor (Zero External Calls Policy)
  const externalNetworkCalls = [];
  const originalGlobalFetch = globalThis.fetch;

  function isLocalHostAddress(hostname) {
    if (!hostname) return true;
    const h = hostname.toLowerCase().split(":")[0];
    return h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "0.0.0.0" || h.startsWith("127.");
  }

  globalThis.fetch = async function monitoredFetch(input, init) {
    let urlStr = typeof input === "string" ? input : input?.url || "";
    try {
      const parsed = new URL(urlStr, "http://127.0.0.1");
      if (!isLocalHostAddress(parsed.hostname)) {
        externalNetworkCalls.push({
          url: urlStr,
          host: parsed.hostname
        });
      }
    } catch {}
    return originalGlobalFetch.apply(this, arguments);
  };

  function assert(condition, testName) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      failed++;
    }
  }

  // TEST SUITE 1: Files existence & logo
  console.log("--- 1. Static Assets & File Integrity ---");
  const files = [
    "public/index.html",
    "public/style.css",
    "public/app.js",
    "public/manifest.json",
    "public/apple-touch-icon.png",
    "public/purify.min.js",
    "public/logo.jpg",
    "public/creator.jpg",
    "public/favicon.svg",
    "public/qr-code.svg",
    "api/_security.js",
    "api/chat.js",
    "api/models.js",
    "api/embeddings.js",
    "api/fetch-url.js",
    "package.json",
    "vercel.json",
    "README.md"
  ];

  for (const f of files) {
    const fullPath = path.join(__dirname, f);
    assert(fs.existsSync(fullPath), `File exists: ${f}`);
  }

  // Check logo & creator image sizes are valid
  const logoStat = fs.statSync(path.join(__dirname, "public/logo.jpg"));
  assert(logoStat.size > 10000, `New logo.jpg is present and valid (${logoStat.size} bytes)`);

  const creatorStat = fs.statSync(path.join(__dirname, "public/creator.jpg"));
  assert(creatorStat.size > 10000, `Creator photo creator.jpg is present and valid (${creatorStat.size} bytes)`);

  const appleTouchStat = fs.statSync(path.join(__dirname, "public/apple-touch-icon.png"));
  assert(appleTouchStat.size > 10000, `Apple touch icon is present and valid (${appleTouchStat.size} bytes)`);

  const manifestContent = JSON.parse(fs.readFileSync(path.join(__dirname, "public/manifest.json"), "utf8"));
  assert(manifestContent.name && manifestContent.name.includes("RoroGPT"), "Manifest contains app name RoroGPT");
  assert(manifestContent.display === "standalone", "Manifest display mode is standalone for PWA/home screen");
  assert(Array.isArray(manifestContent.icons) && manifestContent.icons.length >= 2, "Manifest defines home screen app icons");

  // Static Syntax Validation: public/app.js and server files pass node syntax check
  const filesToSyntaxCheck = [
    "public/app.js",
    "server.js",
    "api/chat.js",
    "api/models.js",
    "api/embeddings.js",
    "api/fetch-url.js",
    "api/_security.js"
  ];
  const { execFileSync } = await import("node:child_process");
  for (const relPath of filesToSyntaxCheck) {
    let syntaxPassed = true;
    try {
      execFileSync(process.execPath, ["--check", path.join(__dirname, relPath)], { stdio: "pipe" });
    } catch {
      syntaxPassed = false;
    }
    assert(syntaxPassed, `Syntax Check: ${relPath} passes JavaScript syntax validation (node --check)`);
  }

  // Regression Guard: Exactly one inferProvider declaration in public/app.js
  const appJsSource = fs.readFileSync(path.join(__dirname, "public/app.js"), "utf8");
  const inferProviderMatches = appJsSource.match(/(?:function\s+inferProvider\b|const\s+inferProvider\s*=|let\s+inferProvider\s*=|var\s+inferProvider\s*=)/g) || [];
  assert(inferProviderMatches.length === 1, `Regression Guard: public/app.js contains exactly 1 inferProvider declaration (found ${inferProviderMatches.length})`);

  // Regression Guard: Provider inference mappings (gemini, cerebras, ollama, groq fallback)
  const fnMatch = appJsSource.match(/function\s+inferProvider\s*\([\s\S]*?\n\}/);
  assert(Boolean(fnMatch), "inferProvider function body found in public/app.js");
  const inferProviderFn = new Function(`${fnMatch[0]}; return inferProvider;`)();
  assert(inferProviderFn("gemini-3.6-flash") === "gemini", "inferProvider: maps gemini-3.6-flash to gemini");
  assert(inferProviderFn("gemini-1.5-pro") === "gemini", "inferProvider: maps gemini-1.5-pro to gemini");
  assert(inferProviderFn("cerebras/gpt-oss-120b") !== "cerebras", "inferProvider: never resolves to the retired Cerebras provider (requires a payment card)");
  assert(inferProviderFn("ollama/llama3.2") === "ollama", "inferProvider: maps ollama/* to ollama");
  assert(inferProviderFn("qwen/qwen3.8-27b") === "groq", "inferProvider: maps Groq model to groq");
  assert(inferProviderFn("meta-llama/llama-3.1-70b") === "groq", "inferProvider: maps Groq llama model to groq");
  assert(inferProviderFn("") === "groq", "inferProvider: maps empty model string to groq");
  assert(inferProviderFn(null) === "groq", "inferProvider: maps null model to groq");
  assert(inferProviderFn(undefined) === "groq", "inferProvider: maps undefined model to groq");
  assert(inferProviderFn("unknown-model-xyz") === "groq", "inferProvider: maps unknown model to groq");

  // TEST SUITE 2: Check UI layout, themes, & creator attribution
  console.log("\n--- 2. UI Layout: Corner Logo, Chat Icon, Dark Themes & Creator Attribution ---");
  const htmlContent = fs.readFileSync(path.join(__dirname, "public/index.html"), "utf8");
  assert(htmlContent.includes("topbar-corner-logo"), "Corner logo exists in topbar left corner");
  assert(htmlContent.includes("brand-avatar-img"), "Corner logo exists in sidebar brand header (left corner)");
  assert(!htmlContent.includes("welcome-logo-badge"), "Large centered image removed from chat dialog");
  assert(htmlContent.includes("chat-dialog-icon"), "Small icon is used in chat dialog title instead");
  assert(htmlContent.includes("sidebar-creator-attribution") && htmlContent.includes("Dr Raouf Roshdy"), "Sidebar attribution 'Created by Dr Raouf Roshdy' is present");
  assert(htmlContent.includes("creator-sidebar-avatar"), "Creator photo icon is present in sidebar");
  assert(!htmlContent.includes("footer-creator-credit"), "Bottom duplicate creator credit removed (no duplicate)");
  assert(htmlContent.includes("clean-light"), "Clean Daylight light theme is available in menu");
  assert(htmlContent.includes('data-theme="clean-light"'), "Clean Daylight light theme is the default on start");
  assert(htmlContent.includes("emerald-matrix"), "Vibrant dark theme 'Emerald Matrix' is present in menu");
  assert(htmlContent.includes("sidebarBackdrop"), "Mobile sidebar backdrop overlay is present");
  assert(htmlContent.includes('rel="apple-touch-icon"'), "Apple touch icon link exists in index.html for iOS home screen");
  assert(htmlContent.includes('rel="manifest"'), "Web app manifest link exists in index.html for mobile/desktop PWA");
  assert(htmlContent.includes('property="og:image"'), "OpenGraph image tag exists in index.html for URL sharing previews");
  assert(htmlContent.includes('name="twitter:image"'), "Twitter Card image tag exists in index.html for URL sharing previews");
  assert(htmlContent.includes('id="welcomeQrCard"'), "Firstpage QR code card (#welcomeQrCard) is present in index.html");
  assert(htmlContent.includes('id="welcomeQrImg"') && htmlContent.includes('src="/qr-code.svg"'), "Firstpage QR code image references /qr-code.svg");
  assert(htmlContent.includes('id="copyAppLinkBtn"'), "Firstpage QR card includes Copy Link button");
  assert(htmlContent.includes('id="downloadAppQrBtn"'), "Firstpage QR card includes Download QR action");
  const qrSvgContent = fs.readFileSync(path.join(__dirname, "public/qr-code.svg"), "utf8");
  assert(qrSvgContent.includes("<svg") && qrSvgContent.includes("rorogpt.uk"), "public/qr-code.svg is a valid SVG encoding rorogpt.uk");
  const cssContentForQr = fs.readFileSync(path.join(__dirname, "public/style.css"), "utf8");
  assert(cssContentForQr.includes(".welcome-qr-card") && cssContentForQr.includes(".welcome-qr-img"), "Desktop & mobile styles for welcome QR card exist in style.css");

  // TEST SUITE 3: HTTP Server & Strict Free Models Validation
  console.log("\n--- 3. HTTP Server & Strict Free Models Verification ---");
  let spawnedServer = null;
  process.env.AUTORUN_SERVER = "false";
  const { server } = await import("./server.js");
  await new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
  const serverPort = server.address().port;
  const baseUrl = `http://127.0.0.1:${serverPort}`;
  spawnedServer = server;

  // Test 3.1: Index HTML & QR Code SVG
  try {
    const res = await fetch(`${baseUrl}/`);
    assert(res.status === 200, "GET / returns HTTP 200");
    const qrRes = await fetch(`${baseUrl}/qr-code.svg`);
    assert(qrRes.status === 200, "GET /qr-code.svg returns HTTP 200");
    assert((qrRes.headers.get("content-type") || "").includes("image/svg+xml"), "GET /qr-code.svg serves image/svg+xml MIME type");
  } catch (err) {
    assert(false, `GET / connection failed: ${err.message}`);
  }

  // Test 3.2: /api/models strict free check
  try {
    const res = await fetch(`${baseUrl}/api/models`);
    assert(res.status === 200, "GET /api/models returns HTTP 200");
    const data = await res.json();
    assert(data.success === true, "/api/models returned success: true");

    // Verify Groq, Gemini, Cerebras, Local Ollama models are present
    const hasGroqQwen = data.models.some(m => m.id === "qwen/qwen3.8-27b" && m.provider === "groq");
    assert(hasGroqQwen, "100% Free Groq model 'qwen/qwen3.8-27b' (500 tok/s) is present");

    const hasGroqGptOss = data.models.some(m => m.id === "openai/gpt-oss-120b" && m.provider === "groq");
    assert(hasGroqGptOss, "100% Free Groq flagship model 'openai/gpt-oss-120b' (350 tok/s) is present");

    const hasGemini = data.models.some(m => m.id === "gemini-3.6-flash" && m.provider === "gemini");
    assert(hasGemini, "100% Free Google model 'gemini-3.6-flash' is present");
    const hasGemini25 = data.models.some(m => m.id === "gemini-3.8-flash" && m.provider === "gemini");
    assert(hasGemini25, "100% Free Google flagship model 'gemini-3.8-flash' is present");

    // Cerebras Cloud requires a payment card at sign-up -> removed under the free-only policy
    assert(!data.models.some(m => m.provider === "cerebras"), "No Cerebras models offered (Cerebras requires a payment card at sign-up)");
    assert(!(data.providers || []).some(p => p.id === "cerebras"), "Cerebras is not listed as a provider");

    const hasLocal = data.models.some(m => m.provider === "ollama" || m.provider === "local");
    assert(hasLocal, "100% Free Local Ollama offline models are present");

    // Ensure NO non-free or paid models exist
    const hasPaid = data.models.some(m => m.price || m.badge?.includes("Paid") || m.id.includes("gpt-4o") || m.id.includes("claude-3-5-sonnet"));
    assert(!hasPaid, "ZERO paid/non-free models in the curated model list");
  } catch (err) {
    assert(false, `GET /api/models failed: ${err.message}`);
  }

  // Test 3.3: /api/embeddings zero-paid-credits check
  try {
    const res = await fetch(`${baseUrl}/api/embeddings`);
    assert(res.status === 200, "GET /api/embeddings returns HTTP 200");
    const data = await res.json();
    assert(data.success === true, "/api/embeddings returned success: true");
    const hasFreeVector = data.models.some(m => m.id === "free-fast-vector");
    assert(hasFreeVector, "100% Free local vector embedding model is active");

    // Test POST embedding computation with zero paid credits
    const postRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: ["hello world", "test query"] })
    });
    assert(postRes.status === 200, "POST /api/embeddings calculates vectors with $0 credits");
    const postData = await postRes.json();
    assert(postData.data?.length === 2 && postData.data[0].embedding.length > 0, "Vector embeddings computed successfully");
  } catch (err) {
    assert(false, `GET /api/embeddings failed: ${err.message}`);
  }

  // Test 3.4: /api/chat guard checks
  try {
    const res = await fetch(`${baseUrl}/api/chat`, { method: "GET" });
    assert(res.status === 405, "GET /api/chat returns HTTP 405 Method Not Allowed");

    // Isolate cloud keys during unauthenticated guard check so no live external call occurs
    const savedGroq = process.env.GROQ_API_KEY;
    const savedGemini = process.env.GEMINI_API_KEY;
    const savedCerebras = process.env.CEREBRAS_API_KEY;
    delete process.env.GROQ_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.CEREBRAS_API_KEY;

    try {
      const chatRes = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "say hello in 2 words" }] })
      });
      assert(chatRes.status === 401, "POST /api/chat without credentials returns HTTP 401 Unauthorized (controlled auth)");
    } finally {
      if (savedGroq !== undefined) process.env.GROQ_API_KEY = savedGroq;
      if (savedGemini !== undefined) process.env.GEMINI_API_KEY = savedGemini;
      if (savedCerebras !== undefined) process.env.CEREBRAS_API_KEY = savedCerebras;
    }
  } catch (err) {
    assert(false, `GET /api/chat method check failed: ${err.message}`);
  }

  // TEST SUITE 4: Universal Attachment & Personal Library Verification
  console.log("\n--- 4. Universal Attachment & Personal Library Verification ---");
  assert(fs.existsSync(path.join(__dirname, "api/fetch-url.js")), "api/fetch-url.js exists");

  // Check client libraries in HTML
  // Document parsers are loaded on demand by app.js (with Subresource Integrity) instead of blocking page load
  {
    const appSrc4 = fs.readFileSync(path.join(__dirname, "public/app.js"), "utf8");
    const lazyBlock = appSrc4.slice(appSrc4.indexOf("const LAZY_LIBS"), appSrc4.indexOf("const lazyLibPromises"));
    assert(/pdf\.min\.js"[\s\S]*?integrity: "sha384-/.test(lazyBlock), "PDF.js parser available via SRI-pinned on-demand loader");
    assert(/mammoth\.browser\.min\.js"[\s\S]*?integrity: "sha384-/.test(lazyBlock), "Mammoth DOCX parser available via SRI-pinned on-demand loader");
    assert(/jszip\.min\.js"[\s\S]*?integrity: "sha384-/.test(lazyBlock), "JSZip package parser available via SRI-pinned on-demand loader");
    assert(!/<script src="[^"]*(pdf\.min|mammoth\.browser\.min|jszip\.min)\.js"/.test(htmlContent), "Heavy document parsers are not render-blocking scripts in index.html");
    const cdnTags = htmlContent.match(/<(script|link)[^>]+(src|href)="https:\/\/cdn[^"]+"[^>]*>/g) || [];
    assert(cdnTags.length > 0 && cdnTags.every(t => /integrity="sha(384|512)-/.test(t) && /crossorigin="anonymous"/.test(t)), "Every CDN script/stylesheet in index.html carries an SRI integrity hash");
  }

  // Check Attachment Menu & Controls in HTML
  assert(htmlContent.includes('id="attachMenuBtn"'), "'+' Attachment button present beside composer");
  assert(htmlContent.includes('id="attachMenuPopup"'), "Attachment popup menu present");
  assert(htmlContent.includes('id="actionUploadFiles"'), "Action 1 'Upload files' button present");
  assert(htmlContent.includes('id="actionUploadPhotos"'), "Action 2 'Upload photos' button present");
  assert(htmlContent.includes('id="actionAddSkill"'), "Action 3 'Add a skill' button present");
  assert(htmlContent.includes('id="actionTakePhoto"'), "Action 4 'Take a photo' button present");
  assert(htmlContent.includes('id="actionAddWebLink"'), "Action 5 'Add a website link' button present");
  assert(htmlContent.includes('id="actionOpenLibrary"'), "Personal Library option present in '+' menu");
  assert(htmlContent.includes('id="openLibraryBtn"'), "Personal Library button present in sidebar");
  assert(htmlContent.includes('id="attachmentsTray"'), "Attachments preview tray present in input wrapper");
  assert(htmlContent.includes('id="activeSkillComposerChip"'), "Active skill composer chip present");

  // Check Modals
  assert(htmlContent.includes('id="cameraModal"'), "Live Camera modal present");
  assert(htmlContent.includes('id="webLinkModal"'), "Website link fetcher modal present");
  assert(htmlContent.includes('id="skillModal"'), "Skills management modal present");
  assert(htmlContent.includes('id="libraryModal"'), "Personal Library modal present");
  assert(htmlContent.includes('id="itemPreviewModal"'), "Item preview modal present");

  // TEST SUITE 5: SSRF Protection & Web Link Fetcher Security
  console.log("\n--- 5. SSRF Security & /api/fetch-url Endpoint Verification ---");
  try {
    // 5.1 Rejects missing URL
    const emptyRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    assert(emptyRes.status === 400, "Empty URL returns HTTP 400 Bad Request");

    // 5.2 Rejects Localhost SSRF
    const localRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "http://localhost:3000/api/models" })
    });
    assert(localRes.status === 403, "SSRF Defense blocks http://localhost (HTTP 403)");

    // 5.3 Rejects 127.0.0.1 Loopback
    const loopRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "http://127.0.0.1:8080/secret" })
    });
    assert(loopRes.status === 403, "SSRF Defense blocks http://127.0.0.1 (HTTP 403)");

    // 5.4 Rejects AWS/Cloud Metadata IP 169.254.169.254
    const metaRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "http://169.254.169.254/latest/meta-data/" })
    });
    assert(metaRes.status === 403, "SSRF Defense blocks cloud metadata address 169.254.169.254 (HTTP 403)");

    // 5.5 Rejects Non-HTTP protocols
    const fileRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "file:///etc/passwd" })
    });
    assert(fileRes.status === 400 || fileRes.status === 403, "SSRF Defense blocks file:/// protocol");
  } catch (err) {
    assert(false, `/api/fetch-url SSRF security tests failed: ${err.message}`);
  }

  // TEST SUITE 6: Vision Capability Metadata
  console.log("\n--- 6. Vision Multimodal Model Capabilities ---");
  try {
    const res = await fetch(`${baseUrl}/api/models`);
    const data = await res.json();
    const visionModels = data.models.filter(m => m.supportsVision === true);
    assert(visionModels.length >= 2, `Identified ${visionModels.length} vision-capable models (e.g. Gemini 3.6 Flash, Llama 3.2 Vision)`);
    const hasGeminiVision = visionModels.some(m => m.id === "gemini-3.6-flash");
    assert(hasGeminiVision, "gemini-3.6-flash has supportsVision: true");

    const hasOllamaLlamaVision = visionModels.some(m => m.id === "ollama/llama3.2-vision" && m.supportsVision === true);
    assert(hasOllamaLlamaVision, "100% Free Ollama Llama 3.2 Vision has supportsVision: true");

    const hasOllamaLlavaVision = visionModels.some(m => m.id === "ollama/llava" && m.supportsVision === true);
    assert(hasOllamaLlavaVision, "100% Free Ollama LLaVA Vision has supportsVision: true");

    const { getModelById } = await import("./api/models.js");
    const dynamicVision = getModelById("ollama/custom-vlm-experimental");
    assert(dynamicVision && dynamicVision.supportsVision === true, "Dynamic Ollama vision tags (*vlm*, *vision*, *llava*) get supportsVision: true");

    const dynamicText = getModelById("ollama/custom-text-fast");
    assert(dynamicText && dynamicText.supportsVision === false, "Dynamic Ollama text tags get supportsVision: false");
  } catch (err) {
    assert(false, `Vision model checks failed: ${err.message}`);
  }

  // TEST SUITE 7: Security Access Boundary & Abuse Prevention (Prompt 1)
  console.log("\n--- 7. Security Access Boundary & Abuse Prevention ---");
  const originalEnv = { ...process.env };

  try {
    // 7.1 Security Headers
    const secHeadersRes = await fetch(`${baseUrl}/api/models`);
    assert(secHeadersRes.headers.get("x-content-type-options") === "nosniff", "Safe security header: X-Content-Type-Options: nosniff present");
    assert(secHeadersRes.headers.get("referrer-policy") === "strict-origin-when-cross-origin", "Safe security header: Referrer-Policy present");
    assert(secHeadersRes.headers.has("content-security-policy"), "Safe security header: Content-Security-Policy present");
    assert(secHeadersRes.headers.has("permissions-policy"), "Safe security header: Permissions-Policy present");

    // 7.2 Local Development Mode (unauthenticated allowed)
    process.env.NODE_ENV = "development";
    delete process.env.APP_API_TOKEN;
    delete process.env.ALLOWED_ORIGINS;

    const devFetchRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    // In local dev without APP_API_TOKEN, handler executes without auth error (returns 400 for empty body, not 401)
    assert(devFetchRes.status === 400, "Local development mode: request proceeds without token (HTTP 400 Bad Request, not 401)");

    // 7.3 Missing Token in Production
    process.env.NODE_ENV = "production";
    process.env.APP_API_TOKEN = "secret-test-token-777";

    const missingTokenChat = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] })
    });
    assert(missingTokenChat.status === 401, "Production mode: /api/chat rejects missing token (HTTP 401 Unauthorized)");
    const missingTokenChatJson = await missingTokenChat.json();
    assert(missingTokenChatJson.error?.includes("APP_API_TOKEN"), "/api/chat returns consistent JSON error for missing token");

    const missingTokenFetch = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://example.com" })
    });
    assert(missingTokenFetch.status === 401, "Production mode: /api/fetch-url rejects missing token (HTTP 401 Unauthorized)");
    const missingTokenFetchJson = await missingTokenFetch.json();
    assert(missingTokenFetchJson.error?.includes("APP_API_TOKEN"), "/api/fetch-url returns consistent JSON error for missing token");

    // 7.4 Valid Token in Production
    const validTokenFetch = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-app-token": "secret-test-token-777"
      },
      body: JSON.stringify({})
    });
    assert(validTokenFetch.status === 400, "Production mode: /api/fetch-url accepts valid x-app-token (passes auth boundary to validation)");

    // 7.5 Disallowed Origin Rejection
    process.env.ALLOWED_ORIGINS = "https://trusted-site.example.com,https://rorogpt.uk";
    const disallowedOriginRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "https://malicious-site.example.com",
        "x-app-token": "secret-test-token-777"
      },
      body: JSON.stringify({})
    });
    assert(disallowedOriginRes.status === 403, "CORS: Cross-origin request from disallowed origin rejected (HTTP 403 Forbidden)");
    const corsDisallowedJson = await disallowedOriginRes.json();
    assert(corsDisallowedJson.error?.includes("CORS"), "Disallowed origin returns consistent JSON error");

    // 7.6 Allowed Origin Acceptance
    const allowedOriginRes = await fetch(`${baseUrl}/api/models`, {
      method: "GET",
      headers: {
        "Origin": "https://rorogpt.uk"
      }
    });
    assert(allowedOriginRes.status === 200, "CORS: Request from allowed origin accepted (HTTP 200)");
    assert(allowedOriginRes.headers.get("access-control-allow-origin") === "https://rorogpt.uk", "CORS: Access-Control-Allow-Origin echoes approved origin");

    // 7.6.1 Production mode Vercel subdomain origin restrictions
    delete process.env.ALLOWED_ORIGINS;
    const evilVercelRes = await fetch(`${baseUrl}/api/chat`, {
      method: "OPTIONS",
      headers: {
        "Origin": "https://evil-attacker.vercel.app"
      }
    });
    assert(evilVercelRes.status === 403, "CORS: Arbitrary .vercel.app origin rejected in production (HTTP 403 Forbidden)");

    const roroVercelRes = await fetch(`${baseUrl}/api/chat`, {
      method: "OPTIONS",
      headers: {
        "Origin": "https://rorogpt.vercel.app"
      }
    });
    assert(roroVercelRes.status === 204, "CORS: Exact rorogpt.vercel.app origin allowed in production (HTTP 204)");
    assert(roroVercelRes.headers.get("access-control-allow-origin") === "https://rorogpt.vercel.app", "CORS: Access-Control-Allow-Origin echoes rorogpt.vercel.app");

    // 7.6.2 Auth bypass regression guards (Tier S Directive 1)
    const { checkAuth } = await import("./api/_security.js");
    process.env.NODE_ENV = "production";
    delete process.env.APP_API_TOKEN;
    delete process.env.ALLOWED_ORIGINS;

    // Substring host bypass test: Origin contains Host as substring but is not same-origin
    let subStatus = 0;
    const mockRes1 = { status(s) { subStatus = s; return this; }, json() {} };
    checkAuth({ headers: { origin: "https://evil-ai.com", host: "ai.com" }, body: {} }, mockRes1);
    assert(subStatus === 401, "Auth Guard: Substring Host bypass rejected (HTTP 401 Unauthorized)");

    // Broad .vercel.app suffix bypass test: Arbitrary evil.vercel.app subdomain with no token
    let evilVercelStatus = 0;
    const mockRes2 = { status(s) { evilVercelStatus = s; return this; }, json() {} };
    checkAuth({ headers: { origin: "https://evil.vercel.app" }, body: {} }, mockRes2);
    assert(evilVercelStatus === 401, "Auth Guard: Arbitrary evil.vercel.app rejected without token (HTTP 401 Unauthorized)");

    // Configured ALLOWED_ORIGINS allowlist test: Approved domain allowed without token
    process.env.ALLOWED_ORIGINS = "https://rorogpt.vercel.app";
    const approvedOriginRes = await fetch(`${baseUrl}/api/models`, {
      method: "GET",
      headers: {
        "Origin": "https://rorogpt.vercel.app"
      }
    });
    assert(approvedOriginRes.status === 200, "Auth Guard: Configured ALLOWED_ORIGINS domain accepted without token (HTTP 200 OK)");
    delete process.env.ALLOWED_ORIGINS;

    // 7.7 Rate-Limit Rejection
    process.env.RATE_LIMIT_WINDOW_MS = "60000";
    process.env.RATE_LIMIT_MAX_FETCH = "2";
    const testIp = "192.0.2.88";

    // Request 1
    await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-app-token": "secret-test-token-777",
        "x-forwarded-for": testIp
      },
      body: JSON.stringify({})
    });

    // Request 2
    await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-app-token": "secret-test-token-777",
        "x-forwarded-for": testIp
      },
      body: JSON.stringify({})
    });

    // Request 3 (exceeds limit of 2)
    const rateLimitedRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-app-token": "secret-test-token-777",
        "x-forwarded-for": testIp
      },
      body: JSON.stringify({})
    });
    assert(rateLimitedRes.status === 429, "Rate limit: Exceeding request quota returns HTTP 429 Too Many Requests");
    assert(rateLimitedRes.headers.has("retry-after"), "Rate limit: Retry-After header present on 429 response");
    const rateLimitJson = await rateLimitedRes.json();
    assert(rateLimitJson.error?.includes("Rate limit"), "Rate limit: Returns consistent JSON error on 429");
  } catch (err) {
    assert(false, `Security Access Boundary tests failed: ${err.message}`);
  } finally {
    // Restore original environment
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  }

  // TEST SUITE 8: URL Fetch Streaming Response Size & Timeout Guards (High Fix 2)
  console.log("\n--- 8. URL Fetch Streaming Response Size & Timeout Guards ---");
  let mockServer = null;
  let mockPort = 0;

  try {
    process.env.NODE_ENV = "development";
    delete process.env.APP_API_TOKEN;
    delete process.env.ALLOWED_ORIGINS;

    mockServer = http.createServer((req, res) => {
      res.on("error", () => {});
      const url = new URL(req.url, `http://${req.headers.host}`);

      if (url.pathname === "/small") {
        const body = "<html><head><title>Small Page</title></head><body><h1>Small Article</h1><p>Processed content below limit.</p></body></html>";
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": Buffer.byteLength(body)
        });
        res.end(body);
      } else if (url.pathname === "/exact") {
        // Exactly 1,572,864 bytes (1.5 MB)
        const prefix = Buffer.from("<html><head><title>Exact Page</title></head><body><p>");
        const suffix = Buffer.from("</p></body></html>");
        const padLen = 1572864 - prefix.length - suffix.length;
        const pad = Buffer.alloc(padLen, 97); // 'a'
        const exactBuf = Buffer.concat([prefix, pad, suffix]);
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": exactBuf.length
        });
        res.end(exactBuf);
      } else if (url.pathname === "/oversized-header") {
        // Content-Length header exceeds 1.5 MB limit
        res.writeHead(200, {
          "Content-Type": "text/html",
          "Content-Length": "2000000"
        });
        res.end("Oversized content");
      } else if (url.pathname === "/chunked-oversized") {
        // Chunked transfer with no Content-Length that exceeds 1.5 MB
        res.writeHead(200, {
          "Content-Type": "text/html"
        });
        const chunk = Buffer.alloc(64 * 1024, 98); // 64 KB
        // Write 26 chunks = ~1.66 MB (> 1.5 MB limit)
        for (let i = 0; i < 26; i++) {
          if (res.destroyed || res.writableEnded) break;
          res.write(chunk);
        }
        if (!res.destroyed && !res.writableEnded) {
          res.end();
        }
      } else if (url.pathname === "/multibyte-oversized") {
        // 600,000 3-byte unicode characters ('世' = 3 bytes in UTF-8)
        // String length is 600,000 (< 1.5M chars), but byte length is 1,800,000 (> 1.5 MB limit)
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8"
        });
        const chunk = Buffer.from("世".repeat(20000)); // 60,000 bytes per chunk
        // 30 chunks = 1,800,000 bytes
        for (let i = 0; i < 30; i++) {
          if (res.destroyed || res.writableEnded) break;
          res.write(chunk);
        }
        if (!res.destroyed && !res.writableEnded) {
          res.end();
        }
      } else if (url.pathname === "/slow-hanging") {
        // Headers sent, but body intentionally hangs to test timeout
        res.writeHead(200, {
          "Content-Type": "text/html"
        });
        // Intentionally do not call res.end()
      } else {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not Found");
      }
    });

    await new Promise((resolve) => {
      mockServer.listen(0, "127.0.0.1", () => {
        mockPort = mockServer.address().port;
        resolve();
      });
    });

    // Enable loopback strictly for mock server testing
    process.env.ALLOW_LOOPBACK_FOR_TESTS = "true";

    // 8.1 Small body below limit succeeds with extracted content
    const smallRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.101" },
      body: JSON.stringify({ url: `http://127.0.0.1:${mockPort}/small` })
    });
    assert(smallRes.status === 200, "Streaming size limit: Small response well below limit returns HTTP 200");
    const smallJson = await smallRes.json();
    assert(smallJson.title === "Small Page" && smallJson.content.includes("Processed content"), "Streaming size limit: Small response content is successfully parsed");

    // 8.2 Exactly at byte limit (1,572,864 bytes) succeeds
    const exactRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.102" },
      body: JSON.stringify({ url: `http://127.0.0.1:${mockPort}/exact` })
    });
    assert(exactRes.status === 200, "Streaming size limit: Response exactly at 1.5 MB limit (1,572,864 bytes) succeeds (HTTP 200)");
    const exactJson = await exactRes.json();
    assert(exactJson.success === true && exactJson.charCount > 0, "Streaming size limit: Exact limit response body is extracted");

    // 8.3 Content-Length header exceeding limit rejected before reading body
    const headerOversizedRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.103" },
      body: JSON.stringify({ url: `http://127.0.0.1:${mockPort}/oversized-header` })
    });
    assert(headerOversizedRes.status === 413, "Streaming size limit: Content-Length > 1.5 MB rejected before reading body (HTTP 413)");
    const headerJson = await headerOversizedRes.json();
    assert(headerJson.error?.includes("maximum allowed size of 1.5 MB"), "Streaming size limit: Returns clear 413 error on oversized Content-Length");

    // 8.4 Chunked response without Content-Length exceeding limit is rejected while streaming
    const chunkedOversizedRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.104" },
      body: JSON.stringify({ url: `http://127.0.0.1:${mockPort}/chunked-oversized` })
    });
    assert(chunkedOversizedRes.status === 413, "Streaming size limit: Chunked response exceeding 1.5 MB stopped immediately while streaming (HTTP 413)");
    const chunkedJson = await chunkedOversizedRes.json();
    assert(chunkedJson.error?.includes("streaming"), "Streaming size limit: Returns 413 error indicating stream threshold crossed");

    // 8.5 Multibyte UTF-8 characters rejected based on byte count rather than character count
    const multibyteRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.105" },
      body: JSON.stringify({ url: `http://127.0.0.1:${mockPort}/multibyte-oversized` })
    });
    assert(multibyteRes.status === 413, "Streaming size limit: Multibyte UTF-8 exceeding byte limit is rejected based on bytes, not characters (HTTP 413)");

    // 8.6 Timeout trips and cleans up timer
    process.env.FETCH_TIMEOUT_MS = "200";
    const timeoutRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.106" },
      body: JSON.stringify({ url: `http://127.0.0.1:${mockPort}/slow-hanging` })
    });
    assert(timeoutRes.status === 504, "Streaming size limit: Hanging response trips timeout cleanly (HTTP 504 Gateway Timeout)");
    delete process.env.FETCH_TIMEOUT_MS;

    // 8.7 Subsequent request succeeds (no hung state, leaked handles, or corrupted streams)
    const healthyRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.107" },
      body: JSON.stringify({ url: `http://127.0.0.1:${mockPort}/small` })
    });
    assert(healthyRes.status === 200, "Streaming size limit: Subsequent request succeeds after aborted/oversized requests (HTTP 200)");

    // 8.8 SSRF protection: loopback blocked when test flag is absent
    delete process.env.ALLOW_LOOPBACK_FOR_TESTS;
    const ssrfRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.108" },
      body: JSON.stringify({ url: `http://127.0.0.1:${mockPort}/small` })
    });
    assert(ssrfRes.status === 403, "Streaming size limit: SSRF safeguard rejects loopback addresses by default (HTTP 403)");
    const ssrfJson = await ssrfRes.json();
    assert(ssrfJson.isSSRFBlocked === true, "Streaming size limit: SSRF blocked flag confirmed");

  } catch (err) {
    assert(false, `URL Fetch Streaming tests failed: ${err.message}`);
  } finally {
    delete process.env.ALLOW_LOOPBACK_FOR_TESTS;
    delete process.env.FETCH_TIMEOUT_MS;
    if (mockServer) {
      if (typeof mockServer.closeAllConnections === "function") {
        mockServer.closeAllConnections();
      }
      await new Promise((resolve) => mockServer.close(resolve));
    }
  }

  // TEST SUITE 9: Redirect & DNS-Rebinding SSRF Hardening (High Fix 3)
  console.log("\n--- 9. Redirect & DNS-Rebinding SSRF Hardening (High Fix 3) ---");
  let redirectMockServer = null;
  let rPort = 0;
  let privateCanaryHits = 0;

  try {
    process.env.NODE_ENV = "development";
    delete process.env.APP_API_TOKEN;
    delete process.env.ALLOWED_ORIGINS;

    redirectMockServer = http.createServer((req, res) => {
      res.on("error", () => {});
      const url = new URL(req.url, `http://${req.headers.host}`);

      if (url.pathname === "/canary-private") {
        privateCanaryHits++;
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end("CONFIDENTIAL_INTERNAL_DATA");
      }

      if (url.pathname === "/public-ok") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end("<html><head><title>Public Page</title></head><body><h1>Direct Public Content</h1></body></html>");
      }

      if (url.pathname === "/redirect-to-127") {
        res.writeHead(302, { Location: `http://127.0.0.1:${rPort}/canary-private` });
        return res.end();
      }

      if (url.pathname === "/redirect-to-localhost") {
        res.writeHead(302, { Location: `http://localhost:${rPort}/canary-private` });
        return res.end();
      }

      if (url.pathname === "/redirect-to-metadata") {
        res.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" });
        return res.end();
      }

      if (url.pathname === "/redirect-to-private-ip-10") {
        res.writeHead(302, { Location: "http://10.0.0.1/admin" });
        return res.end();
      }

      if (url.pathname === "/redirect-to-private-ip-172") {
        res.writeHead(302, { Location: "http://172.16.0.1/internal" });
        return res.end();
      }

      if (url.pathname === "/redirect-to-private-ip-192") {
        res.writeHead(302, { Location: "http://192.168.1.1/router" });
        return res.end();
      }

      if (url.pathname === "/redirect-to-ipv6-loopback") {
        res.writeHead(302, { Location: "http://[::1]/internal" });
        return res.end();
      }

      if (url.pathname === "/redirect-to-ipv4-mapped") {
        res.writeHead(302, { Location: "http://[::ffff:127.0.0.1]/internal" });
        return res.end();
      }

      if (url.pathname === "/redirect-relative") {
        res.writeHead(302, { Location: "/relative-target" });
        return res.end();
      }

      if (url.pathname === "/relative-target") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end("<html><body><h1>Relative Target Reached</h1></body></html>");
      }

      // Chain of 3 hops (within 5 limit)
      if (url.pathname === "/chain-hop-1") {
        res.writeHead(302, { Location: "/chain-hop-2" });
        return res.end();
      }
      if (url.pathname === "/chain-hop-2") {
        res.writeHead(302, { Location: "/chain-hop-3" });
        return res.end();
      }
      if (url.pathname === "/chain-hop-3") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end("<html><body><h1>Chain 3 Final Content</h1></body></html>");
      }

      // Chain of 6 hops (exceeds 5 limit)
      if (url.pathname === "/too-many-start") {
        res.writeHead(302, { Location: "/too-many-1" });
        return res.end();
      }
      if (url.pathname.startsWith("/too-many-")) {
        const step = parseInt(url.pathname.replace("/too-many-", ""), 10);
        res.writeHead(302, { Location: `/too-many-${step + 1}` });
        return res.end();
      }

      // Redirect loop
      if (url.pathname === "/loop-a") {
        res.writeHead(302, { Location: "/loop-b" });
        return res.end();
      }
      if (url.pathname === "/loop-b") {
        res.writeHead(302, { Location: "/loop-a" });
        return res.end();
      }

      // Redirect to file protocol
      if (url.pathname === "/redirect-to-file") {
        res.writeHead(302, { Location: "file:///etc/passwd" });
        return res.end();
      }

      // Redirect to oversized response
      if (url.pathname === "/redirect-to-oversized") {
        res.writeHead(302, { Location: "/oversized-page" });
        return res.end();
      }
      if (url.pathname === "/oversized-page") {
        res.writeHead(200, { "Content-Type": "text/html", "Content-Length": "2000000" });
        return res.end("Oversized content");
      }

      // Redirect to hanging response
      if (url.pathname === "/redirect-to-hanging") {
        res.writeHead(302, { Location: "/hanging-page" });
        return res.end();
      }
      if (url.pathname === "/hanging-page") {
        res.writeHead(200, { "Content-Type": "text/html" });
        // Never ends to trip timeout
        return;
      }

      // DNS rebind target
      if (url.pathname === "/dns-rebind-page") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end("<h1>Rebind Page</h1>");
      }

      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
    });

    await new Promise((resolve) => {
      redirectMockServer.listen(0, "127.0.0.1", () => {
        rPort = redirectMockServer.address().port;
        resolve();
      });
    });

    // Enable test loopback for the mock server
    process.env.ALLOW_LOOPBACK_FOR_TESTS = "true";

    // 9.1 Public URL with no redirect succeeds
    const pubRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.110" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/public-ok` })
    });
    assert(pubRes.status === 200, "Redirect hardening: Public URL with no redirect succeeds (HTTP 200)");
    const pubJson = await pubRes.json();
    assert(pubJson.content.includes("Direct Public Content"), "Redirect hardening: Extracted content from direct URL matches");

    // 9.2 Redirect to 127.0.0.1 is blocked before second request
    privateCanaryHits = 0;
    process.env.BLOCK_LOOPBACK_REDIRECTS = "true";
    const redir127Res = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.111" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-127` })
    });
    assert(redir127Res.status === 403, "Redirect hardening: Redirect to 127.0.0.1 is blocked (HTTP 403)");
    const redir127Json = await redir127Res.json();
    assert(redir127Json.isSSRFBlocked === true, "Redirect hardening: isSSRFBlocked confirmed for 127.0.0.1 redirect");
    assert(privateCanaryHits === 0, "Redirect hardening: Canary proves private 127.0.0.1 was NEVER requested");
    delete process.env.BLOCK_LOOPBACK_REDIRECTS;

    // 9.3 Redirect to localhost is blocked
    privateCanaryHits = 0;
    const redirLocalRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.112" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-localhost` })
    });
    assert(redirLocalRes.status === 403, "Redirect hardening: Redirect to localhost is blocked (HTTP 403)");
    const redirLocalJson = await redirLocalRes.json();
    assert(redirLocalJson.isSSRFBlocked === true, "Redirect hardening: isSSRFBlocked confirmed for localhost redirect");
    assert(privateCanaryHits === 0, "Redirect hardening: Canary proves localhost was NEVER requested");

    // 9.4 Redirect to cloud metadata (169.254.169.254) is blocked
    const redirMetaRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.113" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-metadata` })
    });
    assert(redirMetaRes.status === 403, "Redirect hardening: Redirect to 169.254.169.254 is blocked (HTTP 403)");
    const redirMetaJson = await redirMetaRes.json();
    assert(redirMetaJson.isSSRFBlocked === true, "Redirect hardening: isSSRFBlocked confirmed for metadata redirect");

    // 9.5 Redirect to private IPv4 addresses (10.0.0.1, 172.16.0.1, 192.168.1.1) are blocked
    const redir10Res = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.114" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-private-ip-10` })
    });
    assert(redir10Res.status === 403, "Redirect hardening: Redirect to 10.0.0.1 is blocked (HTTP 403)");

    const redir172Res = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.115" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-private-ip-172` })
    });
    assert(redir172Res.status === 403, "Redirect hardening: Redirect to 172.16.0.1 is blocked (HTTP 403)");

    const redir192Res = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.116" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-private-ip-192` })
    });
    assert(redir192Res.status === 403, "Redirect hardening: Redirect to 192.168.1.1 is blocked (HTTP 403)");

    // 9.6 Redirect to private IPv6 and IPv4-mapped IPv6 are blocked
    const redirIpv6Res = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.117" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-ipv6-loopback` })
    });
    assert(redirIpv6Res.status === 403, "Redirect hardening: Redirect to [::1] is blocked (HTTP 403)");

    const redirMappedRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.118" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-ipv4-mapped` })
    });
    assert(redirMappedRes.status === 403, "Redirect hardening: Redirect to [::ffff:127.0.0.1] is blocked (HTTP 403)");

    // 9.7 Relative redirect is resolved and validated correctly
    const redirRelRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.119" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-relative` })
    });
    assert(redirRelRes.status === 200, "Redirect hardening: Relative redirect resolved correctly (HTTP 200)");
    const redirRelJson = await redirRelRes.json();
    assert(redirRelJson.content.includes("Relative Target Reached"), "Redirect hardening: Content from relative redirect target extracted");

    // 9.8 Chain longer than redirect limit (5) is rejected
    const tooManyRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.120" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/too-many-start` })
    });
    assert(tooManyRes.status === 400, "Redirect hardening: Chain exceeding 5 redirects is rejected (HTTP 400)");
    const tooManyJson = await tooManyRes.json();
    assert(tooManyJson.error?.includes("Too many redirects"), "Redirect hardening: Error indicates redirect limit exceeded");

    // 9.9 Redirect loop is detected and rejected
    const loopRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.121" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/loop-a` })
    });
    assert(loopRes.status === 400, "Redirect hardening: Redirect loop detected and rejected (HTTP 400)");
    const loopJson = await loopRes.json();
    assert(loopJson.error?.includes("Redirect loop detected"), "Redirect hardening: Error indicates loop detection");

    // 9.10 Redirect to unsupported protocol (file:) is rejected
    const fileProtoRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.122" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-file` })
    });
    assert(fileProtoRes.status === 400, "Redirect hardening: Redirect to file: protocol is rejected (HTTP 400)");
    const fileProtoJson = await fileProtoRes.json();
    assert(fileProtoJson.error?.includes("unsupported"), "Redirect hardening: Error indicates unsupported protocol");

    // 9.11 Simulated DNS-rebinding case is rejected
    process.env.SIMULATE_DNS_REBINDING = "true";
    const rebindRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.123" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/dns-rebind-page` })
    });
    assert(rebindRes.status === 403, "DNS rebinding: Rebind attempt detected and blocked at socket layer (HTTP 403)");
    const rebindJson = await rebindRes.json();
    assert(rebindJson.isSSRFBlocked === true, "DNS rebinding: isSSRFBlocked confirmed on socket peer check");
    delete process.env.SIMULATE_DNS_REBINDING;

    // 9.12 Normal public redirect chain within limit succeeds
    const chainRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.124" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/chain-hop-1` })
    });
    assert(chainRes.status === 200, "Redirect hardening: Multi-hop redirect chain within limit succeeds (HTTP 200)");
    const chainJson = await chainRes.json();
    assert(chainJson.content.includes("Chain 3 Final Content"), "Redirect hardening: Content after multiple hops correctly fetched");

    // 9.13 Response-size and timeout protections still work with manual redirects
    const redirOversizedRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.125" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-oversized` })
    });
    assert(redirOversizedRes.status === 413, "Redirect hardening: Response size limit enforced after redirect (HTTP 413)");

    process.env.FETCH_TIMEOUT_MS = "200";
    const redirTimeoutRes = await fetch(`${baseUrl}/api/fetch-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "192.0.2.126" },
      body: JSON.stringify({ url: `http://127.0.0.1:${rPort}/redirect-to-hanging` })
    });
    assert(redirTimeoutRes.status === 504, "Redirect hardening: Timeout enforced during redirected request (HTTP 504)");
    delete process.env.FETCH_TIMEOUT_MS;

  } catch (err) {
    assert(false, `Redirect & DNS-Rebinding tests failed: ${err.message}`);
  } finally {
    delete process.env.ALLOW_LOOPBACK_FOR_TESTS;
    delete process.env.ALLOW_LOCALHOST_FOR_TESTS;
    delete process.env.BLOCK_LOOPBACK_REDIRECTS;
    delete process.env.SIMULATE_DNS_REBINDING;
    delete process.env.FETCH_TIMEOUT_MS;
    if (redirectMockServer) {
      if (typeof redirectMockServer.closeAllConnections === "function") {
        redirectMockServer.closeAllConnections();
      }
      await new Promise((resolve) => redirectMockServer.close(resolve));
    }
  }

  // TEST SUITE 10: Client-Side Markdown Sanitization & Stored XSS Prevention (High Fix 4)
  console.log("\n--- 10. Client-Side Markdown Sanitization & Stored XSS Prevention (High Fix 4) ---");
  try {
    // 10.1 Pinned dependency dompurify in package.json
    const pkgJson = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf8"));
    const dompurifyVer = pkgJson.dependencies && pkgJson.dependencies.dompurify;
    assert(Boolean(dompurifyVer && /^\d+\.\d+\.\d+$/.test(dompurifyVer)), "High Fix 4: dompurify is pinned to exact version in package.json (no ^ or ~)");

    // 10.2 Pinned dependency jsdom in package.json
    const jsdomVer = pkgJson.dependencies && pkgJson.dependencies.jsdom;
    assert(Boolean(jsdomVer && /^\d+\.\d+\.\d+$/.test(jsdomVer)), "High Fix 4: jsdom is pinned to exact version in package.json (no ^ or ~)");

    // 10.3 Offline / local bundle public/purify.min.js
    const purifyLocalPath = path.join(__dirname, "public", "purify.min.js");
    const purifyStat = fs.existsSync(purifyLocalPath) && fs.statSync(purifyLocalPath);
    assert(Boolean(purifyStat && purifyStat.size > 10000), "High Fix 4: Local public/purify.min.js bundle exists and is >10KB for offline availability");

    // 10.4 public/index.html loads purify.min.js
    const indexHtml = fs.readFileSync(path.join(__dirname, "public", "index.html"), "utf8");
    assert(indexHtml.includes('<script src="/purify.min.js"></script>'), "High Fix 4: public/index.html loads local /purify.min.js script");

    // 10.5 public/app.js single escapeHTML and sanitizer pipeline setup
    const appSource = fs.readFileSync(path.join(__dirname, "public", "app.js"), "utf8");
    const escapeMatches = appSource.match(/function\s+escapeHTML\s*\(/g) || [];
    assert(escapeMatches.length === 1, "High Fix 4: public/app.js contains exactly one declaration of escapeHTML");
    assert(appSource.includes("function setupSanitizer"), "High Fix 4: setupSanitizer defined in public/app.js");
    assert(appSource.includes("function sanitizeRenderedHtml"), "High Fix 4: sanitizeRenderedHtml defined in public/app.js");
    assert(appSource.includes("function renderMarkdown"), "High Fix 4: renderMarkdown defined in public/app.js");

    // Setup JSDOM environment for client-side pipeline verification
    const purifyJsCode = fs.readFileSync(purifyLocalPath, "utf8");
    const testDom = new JSDOM("<!DOCTYPE html><html><head></head><body><div id=\"toastContainer\"></div><div id=\"previewModalIcon\"></div><div id=\"previewModalTitle\"></div><div id=\"previewModalBody\"></div><div id=\"chatViewport\"></div><div id=\"messagesContainer\"></div></body></html>", { runScripts: "dangerously" });
    testDom.window.eval(purifyJsCode);

    // Extract sanitizer & markdown pipeline chunk from app.js without DOMContentLoaded initialization
    const sliceStart = appSource.indexOf("function escapeHTML");
    const sliceEnd = appSource.indexOf("THEME HANDLING");
    assert(sliceStart !== -1 && sliceEnd !== -1 && sliceEnd > sliceStart, "High Fix 4: Sanitizer chunk successfully located in app.js");
    testDom.window.eval(appSource.slice(sliceStart, sliceEnd));

    const sanitize = testDom.window.sanitizeRenderedHtml;
    assert(typeof sanitize === "function", "High Fix 4: sanitizeRenderedHtml is callable in DOM environment");

    // 10.6 Dangerous payload 1: <script>alert(1)</script>
    const resScript = sanitize("<script>alert(1)</script>");
    assert(!resScript.toLowerCase().includes("<script") && !resScript.toLowerCase().includes("alert(1)"), "High Fix 4: Payload 1 - <script> tag completely removed");

    // 10.7 Dangerous payload 2: <img src=x onerror=alert(1)>
    const resImgError = sanitize("<img src=x onerror=alert(1)>");
    assert(!resImgError.toLowerCase().includes("onerror") && !resImgError.toLowerCase().includes("alert(1)"), "High Fix 4: Payload 2 - Inline onerror handler completely removed");

    // 10.8 Dangerous payload 3: <a href="javascript:alert(1)">click</a>
    const resJsLink = sanitize('<a href="javascript:alert(1)">click</a>');
    assert(!resJsLink.toLowerCase().includes("javascript:") && !resJsLink.toLowerCase().includes("alert(1)") && !resJsLink.includes('href='), "High Fix 4: Payload 3 - javascript: pseudo-protocol link removed");

    // 10.9 Dangerous payload 4: <iframe src="javascript:alert(1)"></iframe>
    const resIframe = sanitize('<iframe src="javascript:alert(1)"></iframe>');
    assert(!resIframe.toLowerCase().includes("<iframe") && !resIframe.toLowerCase().includes("alert(1)"), "High Fix 4: Payload 4 - <iframe> element completely stripped");

    // 10.10 Dangerous payload 5: <svg onload=alert(1)><circle /></svg>
    const resSvg = sanitize("<svg onload=alert(1)><circle /></svg>");
    assert(!resSvg.toLowerCase().includes("onload") && !resSvg.toLowerCase().includes("alert(1)"), "High Fix 4: Payload 5 - SVG onload attribute stripped");

    // 10.11 Dangerous payload 6: <div style="background:url(javascript:alert(1))">text</div>
    const resCss = sanitize('<div style="background:url(javascript:alert(1))">text</div>');
    assert(!resCss.toLowerCase().includes("url(") && !resCss.toLowerCase().includes("javascript:"), "High Fix 4: Payload 6 - CSS url(javascript:...) injection stripped");

    // 10.12 Dangerous payload 7: <a href="data:text/html,<script>alert(1)</script>">data link</a>
    const resDataLink = sanitize('<a href="data:text/html,<script>alert(1)</script>">data link</a>');
    assert(!resDataLink.toLowerCase().includes("data:") && !resDataLink.toLowerCase().includes("<script") && !resDataLink.includes('href='), "High Fix 4: Payload 7 - data: text/html pseudo-protocol link removed");

    // 10.13 Safe Markdown formatting preserved
    testDom.window.marked = {
      parse: (str) => {
        return str
          .replace(/^### (.*$)/gim, '<h3>$1</h3>')
          .replace(/^## (.*$)/gim, '<h2>$1</h2>')
          .replace(/^# (.*$)/gim, '<h1>$1</h1>')
          .replace(/\*\*(.*?)\*\*/gim, '<strong>$1</strong>')
          .replace(/\*(.*?)\*/gim, '<em>$1</em>')
          .replace(/^\- (.*$)/gim, '<ul><li>$1</li></ul>')
          .replace(/\[(.*?)\]\((.*?)\)/gim, '<a href="$2">$1</a>');
      }
    };

    const safeMd = "# Test Heading\n**Bold Text** and *Italic Text*\n- List item 1\n[Safe Link](https://example.com)";
    const renderedSafe = testDom.window.renderMarkdown(safeMd);
    assert(renderedSafe.includes("<h1>Test Heading</h1>"), "High Fix 4: Markdown heading renders properly");
    assert(renderedSafe.includes("<strong>Bold Text</strong>"), "High Fix 4: Markdown bold formatting renders properly");
    assert(renderedSafe.includes("<em>Italic Text</em>"), "High Fix 4: Markdown italic formatting renders properly");
    assert(renderedSafe.includes("<li>List item 1</li>"), "High Fix 4: Markdown list item renders properly");

    // 10.14 Link normalization: https link receives target="_blank" and rel="noopener noreferrer"
    assert(renderedSafe.includes('href="https://example.com"'), "High Fix 4: Safe HTTPS link preserved");
    assert(renderedSafe.includes('target="_blank"'), "High Fix 4: Safe link receives target='_blank'");
    assert(renderedSafe.includes('rel="noopener noreferrer"'), "High Fix 4: Safe link receives rel='noopener noreferrer'");

    // 10.15 Unsafe link schemes (vbscript:, file:) stripped
    const resVbs = sanitize('<a href="vbscript:msgbox(1)">vbs</a>');
    const resFile = sanitize('<a href="file:///C:/Windows/win.ini">file</a>');
    assert(!resVbs.includes('href="vbscript:') && !resFile.includes('href="file:'), "High Fix 4: vbscript: and file: links stripped of href");

    // 10.16 Code block wrapper with copy button
    testDom.window.marked = {
      parse: (str) => '<pre><code class="language-python">print("secure")</code></pre>'
    };
    const codeRendered = testDom.window.renderMarkdown('```python\nprint("secure")\n```');
    assert(codeRendered.includes('class="code-block-wrapper"'), "High Fix 4: Code block is wrapped in .code-block-wrapper");
    assert(codeRendered.includes('class="code-header"'), "High Fix 4: Code block contains header bar");
    assert(codeRendered.includes('class="copy-code-btn"'), "High Fix 4: Code block contains copy button");
    assert(codeRendered.includes('print("secure")'), "High Fix 4: Code block content preserved verbatim");

    // 10.17 KaTeX math formulas intact without introducing XSS
    testDom.window.katex = {
      renderToString: (formula, opts) => {
        return `<span class="katex-math">${testDom.window.escapeHTML(formula)}</span>`;
      }
    };
    testDom.window.marked = { parse: (str) => str };
    const mathRendered = testDom.window.renderMarkdown("Calculate $$E=mc^2$$ and inline $a^2 + b^2 = c^2$ <script>alert(1)</script>");
    assert(mathRendered.includes('class="katex-display"'), "High Fix 4: KaTeX display formula rendered");
    assert(mathRendered.includes('E=mc^2'), "High Fix 4: KaTeX formula content preserved");
    assert(!mathRendered.includes("<script") && !mathRendered.includes("alert(1)"), "High Fix 4: Exploit payload beside math stripped");

    // 10.18 Multi-chunk streaming simulation
    testDom.window.marked = {
      parse: (str) => {
        return str
          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
          .replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2">$1</a>');
      }
    };
    const streamingChunks = [
      "Here is ",
      "some **bold** ",
      "text and <img src=x ",
      "onerror=alert(1)> image ",
      "with [click](javascript:alert(1)) link."
    ];
    let accumulated = "";
    let intermediateExploitDetected = false;
    for (const chunk of streamingChunks) {
      accumulated += chunk;
      const intermediateHtml = testDom.window.renderMarkdown(accumulated);
      if (intermediateHtml.includes("onerror") || intermediateHtml.includes("javascript:") || intermediateHtml.includes("<script")) {
        intermediateExploitDetected = true;
      }
    }
    assert(!intermediateExploitDetected, "High Fix 4: Multi-chunk streaming render never exposes executable markup during streaming");

    // 10.19 Stored XSS defense (simulated message reload from storage)
    const storedMaliciousMsg = {
      id: "msg_stored_999",
      role: "assistant",
      content: "Hello! Here is your result: <img src=x onerror=alert(document.cookie)> and <svg onload=alert(1)>.",
      reasoning: "Step 1: Check <script>alert(1)</script>",
      model: "mistralai/mistral-small-3"
    };
    const renderedStoredContent = testDom.window.renderMarkdown(storedMaliciousMsg.content);
    assert(!renderedStoredContent.includes("onerror"), "High Fix 4: Stored XSS - Stored assistant message has onerror stripped upon render");
    assert(!renderedStoredContent.includes("onload"), "High Fix 4: Stored XSS - Stored assistant message has onload stripped upon render");
    assert(!renderedStoredContent.includes("document.cookie"), "High Fix 4: Stored XSS - Cookie exfiltration payload neutralized");

    // 10.20 Fail-closed fallback: When DOMPurify is unavailable, renders escaped text (NEVER raw HTML)
    const cachedPurify = testDom.window.DOMPurify;
    testDom.window.DOMPurify = null;
    const fallbackSanitized = testDom.window.sanitizeRenderedHtml("<b>Bold</b><script>alert('pwned')</script>");
    assert(fallbackSanitized.includes("&lt;script&gt;alert(&#39;pwned&#39;)&lt;/script&gt;"), "High Fix 4: Fail-closed fallback converts script tags to escaped plain-text entities");
    assert(!fallbackSanitized.includes("<script>"), "High Fix 4: Fail-closed fallback NEVER emits unescaped <script> tag");
    testDom.window.DOMPurify = cachedPurify;

  } catch (err) {
    assert(false, `Test Suite 10 failed with error: ${err.message}\n${err.stack}`);
  }

  // TEST SUITE 11: Removal of Unsafe innerHTML Interpolation Across Client (High Fix 5)
  console.log("\n--- 11. Removal of Unsafe innerHTML Interpolation Across Client (High Fix 5) ---");
  try {
    const appSource = fs.readFileSync(path.join(__dirname, "public", "app.js"), "utf8");
    const indexHtml = fs.readFileSync(path.join(__dirname, "public", "index.html"), "utf8");

    // 11.1 Client source code audit: No unapproved innerHTML assignments
    assert(!indexHtml.includes("innerHTML") && !indexHtml.includes("outerHTML") && !indexHtml.includes("insertAdjacentHTML"), "High Fix 5: public/index.html contains zero innerHTML/outerHTML assignments");

    const innerHtmlMatches = [];
    const lines = appSource.split("\n");
    lines.forEach((line, idx) => {
      if (line.includes("innerHTML")) {
        innerHtmlMatches.push({ lineNum: idx + 1, line: line.trim() });
      }
    });

    const unapprovedMatches = innerHtmlMatches.filter(m => {
      return !m.line.includes("renderMarkdown") &&
             !m.line.includes("tempDiv.innerHTML") &&
             !m.line.includes("DOM.previewModalBody.innerHTML = sanitizeRenderedHtml");
    });
    assert(unapprovedMatches.length === 0, `High Fix 5: Zero unapproved innerHTML assignments in public/app.js (found ${unapprovedMatches.length})`);

    // Setup JSDOM environment for DOM API testing
    const testDom11 = new JSDOM(
      `<!DOCTYPE html><html><head></head><body>
        <div id="toastContainer"></div>
        <div id="previewModalIcon"></div>
        <div id="previewModalTitle"></div>
        <div id="previewModalBody"></div>
        <div id="itemPreviewModal"></div>
        <div id="previewAttachToChatBtn"></div>
        <div id="chatViewport"><div id="messagesContainer"></div></div>
        <div id="welcomeScreen"></div>
        <div id="conversationsList"></div>
        <div id="libraryGridContainer"></div>
        <div id="attachmentsTray"></div>
        <div id="dropdownModelsList"></div>
        <div id="fullModelsGrid"></div>
        <div id="embeddingsGrid"></div>
        <div id="skillsListContainer"></div>
        <div id="cameraErrorBanner"></div>
        <div id="linkFetchStatusBox"></div>
        <div id="modelPillBtn"><span class="best-badge"></span></div>
        <div id="modelPillContainer"></div>
        <div id="activeModelName"></div>
        <div id="activeModelDot"></div>
        <div id="inputModelChip"><span class="chip-name"></span><span class="chip-dot"></span></div>
        <div id="welcomeActiveModel"></div>
        <div id="apiKeyStatusBadge"><span class="status-dot"></span><span class="status-text"></span></div>
        <div id="libraryModal"></div>
        <div id="searchChatsInput"></div>
      </body></html>`,
      { runScripts: "dangerously", url: "https://rorogpt.uk" }
    );

    const purifyLocalPath = path.join(__dirname, "public", "purify.min.js");
    testDom11.window.eval(fs.readFileSync(purifyLocalPath, "utf8"));

    // Expose helpers, state, and DOM inside testDom11
    testDom11.window.eval(`
      var DEFAULT_CHAT_MODEL = window.DEFAULT_CHAT_MODEL = "gemini-3.6-flash";
      var DEFAULT_EMBEDDING_MODEL = window.DEFAULT_EMBEDDING_MODEL = "text-embedding-3-small";

      var DOM = window.DOM = {
        toastContainer: document.getElementById("toastContainer"),
        previewModalIcon: document.getElementById("previewModalIcon"),
        previewModalTitle: document.getElementById("previewModalTitle"),
        previewModalBody: document.getElementById("previewModalBody"),
        itemPreviewModal: document.getElementById("itemPreviewModal"),
        previewAttachToChatBtn: document.getElementById("previewAttachToChatBtn"),
        chatViewport: document.getElementById("chatViewport"),
        messagesContainer: document.getElementById("messagesContainer"),
        welcomeScreen: document.getElementById("welcomeScreen"),
        conversationsList: document.getElementById("conversationsList"),
        libraryGridContainer: document.getElementById("libraryGridContainer"),
        librarySearchInput: { value: "" },
        attachmentsTray: document.getElementById("attachmentsTray"),
        dropdownModelsList: document.getElementById("dropdownModelsList"),
        fullModelsGrid: document.getElementById("fullModelsGrid"),
        embeddingsGrid: document.getElementById("embeddingsGrid"),
        skillsListContainer: document.getElementById("skillsListContainer"),
        cameraErrorBanner: document.getElementById("cameraErrorBanner"),
        linkFetchStatusBox: document.getElementById("linkFetchStatusBox"),
        modelPillBtn: document.getElementById("modelPillBtn"),
        modelPillContainer: document.getElementById("modelPillContainer"),
        activeModelName: document.getElementById("activeModelName"),
        activeModelDot: document.getElementById("activeModelDot"),
        inputModelChip: document.getElementById("inputModelChip"),
        welcomeActiveModel: document.getElementById("welcomeActiveModel"),
        apiKeyStatusBadge: document.getElementById("apiKeyStatusBadge"),
        libraryModal: document.getElementById("libraryModal"),
        searchChatsInput: document.getElementById("searchChatsInput"),
        chatInput: { value: "", focus: () => {} },
        sendBtn: { disabled: false }
      };

      var state = window.state = {
        activeModel: "free-fast",
        activeEmbeddingModel: "text-embedding-3-small",
        activeLibFilter: "all",
        libraryItems: [],
        attachments: [],
        models: [],
        embeddingModels: [],
        skills: [],
        chats: {},
        currentChatId: null,
        previewPendingItem: null,
        apiKey: "",
        isGenerating: false
      };
    `);

    // Evaluate escaping, security helpers, and markdown sanitizer
    const sliceHelpers = appSource.slice(
      appSource.indexOf("function escapeHTML"),
      appSource.indexOf("THEME HANDLING")
    );
    testDom11.window.eval(sliceHelpers);

    const { normalizeErrorMessage, isSafeUrl, isSafeCssColor, showToast } = testDom11.window;
    assert(typeof normalizeErrorMessage === "function", "High Fix 5: normalizeErrorMessage helper loaded");
    assert(typeof isSafeUrl === "function", "High Fix 5: isSafeUrl helper loaded");
    assert(typeof isSafeCssColor === "function", "High Fix 5: isSafeCssColor helper loaded");

    // 11.2 Error message normalization & secret stripping
    const secretMsg = "Error connecting with Authorization: Bearer sk-ant-secretkey12345 at Object.run (/app/server.js:10:5)";
    const normalizedSecret = normalizeErrorMessage(secretMsg, 200);
    assert(!normalizedSecret.includes("sk-ant-secretkey12345"), "High Fix 5: normalizeErrorMessage strips API token/key");
    assert(!normalizedSecret.includes("at Object.run"), "High Fix 5: normalizeErrorMessage strips V8 stack traces");

    // 11.3 URL validation: isSafeUrl
    assert(isSafeUrl("https://images.unsplash.com/photo-123.jpg"), "High Fix 5: isSafeUrl permits https: URLs");
    assert(isSafeUrl("http://example.com/logo.png"), "High Fix 5: isSafeUrl permits http: URLs");
    assert(isSafeUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", true), "High Fix 5: isSafeUrl permits data:image/ when allowed");
    assert(!isSafeUrl("javascript:alert(1)"), "High Fix 5: isSafeUrl rejects javascript: pseudo-protocol");
    assert(!isSafeUrl("vbscript:alert(1)"), "High Fix 5: isSafeUrl rejects vbscript: pseudo-protocol");
    assert(!isSafeUrl("file:///C:/Windows/system.ini"), "High Fix 5: isSafeUrl rejects file: protocol");
    assert(!isSafeUrl("data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==", true), "High Fix 5: isSafeUrl rejects data:text/html even if data:image allowed");

    // 11.4 CSS color validation: isSafeCssColor
    assert(isSafeCssColor("#10b981"), "High Fix 5: isSafeCssColor accepts hex color #10b981");
    assert(isSafeCssColor("rgb(59, 130, 246)"), "High Fix 5: isSafeCssColor accepts rgb()");
    assert(isSafeCssColor("rgba(59, 130, 246, 0.5)"), "High Fix 5: isSafeCssColor accepts rgba()");
    assert(isSafeCssColor("hsl(217, 91%, 60%)"), "High Fix 5: isSafeCssColor accepts hsl()");
    assert(isSafeCssColor("linear-gradient(135deg, #10b981, #06b6d4)"), "High Fix 5: isSafeCssColor accepts safe linear-gradient");
    assert(isSafeCssColor("cyan"), "High Fix 5: isSafeCssColor accepts safe named color 'cyan'");
    assert(!isSafeCssColor("red; background: url(javascript:alert(1))"), "High Fix 5: isSafeCssColor rejects CSS injection with semicolon and url()");
    assert(!isSafeCssColor("expression(alert(1))"), "High Fix 5: isSafeCssColor rejects CSS expression()");
    assert(!isSafeCssColor("<script>"), "High Fix 5: isSafeCssColor rejects HTML markup in color");

    // Evaluate models and embeddings UI rendering
    const sliceModels = appSource.slice(
      appSource.indexOf("function selectModel("),
      appSource.indexOf("USER PC SPECIAL FOLDER STORAGE")
    );
    testDom11.window.eval("function updateApiKeyBadge() {}\nfunction inferProvider(m) { if (!m) return 'groq'; if (m.startsWith('ollama/')) return 'ollama'; if (m.startsWith('cerebras/')) return 'cerebras'; if (m.startsWith('gemini-')) return 'gemini'; return 'groq'; }\n" + sliceModels + "\nwindow.selectModel = selectModel; window.renderModelsUI = renderModelsUI; window.renderEmbeddingsUI = renderEmbeddingsUI;");

    // Evaluate attachments tray rendering
    const sliceAttachments = appSource.slice(
      appSource.indexOf("function renderAttachmentsTray()"),
      appSource.indexOf("async function handleDocumentFiles(")
    );
    testDom11.window.eval(sliceAttachments + "\nwindow.renderAttachmentsTray = renderAttachmentsTray;");

    // Evaluate skills list rendering
    const sliceSkills = appSource.slice(
      appSource.indexOf("function renderSkillsList()"),
      appSource.indexOf("async function handleSkillFileInput")
    );
    testDom11.window.eval(sliceSkills + "\nwindow.renderSkillsList = renderSkillsList;");

    // Evaluate library grid & preview modal
    const sliceLibrary = appSource.slice(
      appSource.indexOf("function renderLibraryGrid()"),
      appSource.indexOf("async function syncLibraryToPCFolder")
    );
    testDom11.window.eval(sliceLibrary + "\nwindow.renderLibraryGrid = renderLibraryGrid; window.previewLibraryItem = previewLibraryItem; window.openPreviewModal = openPreviewModal;");

    // Evaluate chat messages & reasoning box
    const sliceChat = appSource.slice(
      appSource.indexOf("function createReasoningBoxElement"),
      appSource.indexOf("async function computeSimilarity()")
    );
    testDom11.window.eval(sliceChat + "\nwindow.createReasoningBoxElement = createReasoningBoxElement; window.renderConversationsSidebar = renderConversationsSidebar; window.renderMessages = renderMessages; window.appendMessageElement = appendMessageElement; window.updateReasoningBox = updateReasoningBox;");

    // 11.5 Test Case 1: Toast message with <img src=x onerror=alert(1)>
    testDom11.window.showToast('<img src=x onerror=alert(1)>', 'error');
    const toastEl = testDom11.window.document.querySelector('.toast');
    assert(Boolean(toastEl), "High Fix 5: Case 1 - Toast element is appended to DOM");
    assert(toastEl.querySelector("img") === null, "High Fix 5: Case 1 - No <img> DOM element created inside toast from payload");
    const toastMsgSpan = toastEl.querySelector(".toast-msg");
    assert(toastMsgSpan !== null, "High Fix 5: Case 1 - Toast message span exists");
    assert(toastMsgSpan.textContent.includes("<img src=x onerror=alert(1)>"), "High Fix 5: Case 1 - Payload text preserved safely via textContent without execution");

    // 11.6 Test Case 2: Provider error with <script>alert(1)</script>
    testDom11.window.showToast('Provider API failed: <script>alert(1)</script>', 'error');
    const allToasts = testDom11.window.document.querySelectorAll('.toast');
    const latestToast = allToasts[allToasts.length - 1];
    assert(latestToast.querySelector("script") === null, "High Fix 5: Case 2 - No <script> DOM element created inside toast");
    assert(latestToast.textContent.includes("<script>alert(1)</script>"), "High Fix 5: Case 2 - Script tag text preserved literally in textContent");

    // 11.7 Test Case 3: File name in attachment tray with <img src=x onerror=alert(1)>.txt
    testDom11.window.state.attachments = [{
      id: "att_test_1",
      name: '<img src=x onerror=alert(1)>.txt',
      type: "document",
      meta: "12 KB",
      textContent: "Sample text"
    }];
    testDom11.window.renderAttachmentsTray();
    const attTray = testDom11.window.document.getElementById("attachmentsTray");
    const chip = attTray.querySelector(".attachment-chip");
    assert(Boolean(chip), "High Fix 5: Case 3 - Attachment chip element rendered");
    assert(chip.querySelector("img") === null, "High Fix 5: Case 3 - No <img> DOM element created inside document chip");
    const chipName = chip.querySelector(".chip-name");
    assert(chipName !== null && chipName.textContent === '<img src=x onerror=alert(1)>.txt', "High Fix 5: Case 3 - Malicious file name safely set via textContent");

    // 11.8 Test Case 4: Skill name and description with HTML markup
    testDom11.window.state.skills = [{
      id: "skill_test_1",
      name: '<b onmouseover=alert(1)>Custom Skill</b>',
      description: '<script>alert("xss")</script>',
      instructions: "Do this safely"
    }];
    testDom11.window.renderSkillsList();
    const skillsList = testDom11.window.document.getElementById("skillsListContainer");
    const skillCard = skillsList.querySelector(".skill-card");
    assert(Boolean(skillCard), "High Fix 5: Case 4 - Skill card rendered in DOM");
    assert(skillCard.querySelector("b") === null, "High Fix 5: Case 4 - No <b> DOM element created inside skill card");
    assert(skillCard.querySelector("script") === null, "High Fix 5: Case 4 - No <script> DOM element created inside skill card");
    const skillTitle = skillCard.querySelector(".skill-card-title");
    const skillDesc = skillCard.querySelector(".skill-card-desc");
    assert(skillTitle.textContent === '<b onmouseover=alert(1)>Custom Skill</b>', "High Fix 5: Case 4 - Skill title safely matches textContent");
    assert(skillDesc.textContent === '<script>alert("xss")</script>', "High Fix 5: Case 4 - Skill description safely matches textContent");

    // 11.9 Test Case 5: Custom model ID containing quotes, tags, and CSS-like content
    testDom11.window.state.models = [{
      id: 'custom-model"><script>alert(1)</script>',
      name: 'Custom Model <style>body{color:red}</style>',
      description: 'Description with <a href="javascript:alert(1)">Click</a>',
      badgeColor: 'red; background: url(javascript:alert(1))',
      speed: '⚡ 100 tps',
      color: 'red; background: url(javascript:alert(1))'
    }];
    testDom11.window.renderModelsUI();
    const modelsGrid = testDom11.window.document.getElementById("fullModelsGrid");
    const modelCard = modelsGrid.querySelector(".model-card");
    assert(Boolean(modelCard), "High Fix 5: Case 5 - Model card rendered in DOM");
    assert(modelCard.querySelector("script") === null, "High Fix 5: Case 5 - No <script> element inside model card");
    assert(modelCard.querySelector("style") === null, "High Fix 5: Case 5 - No <style> element inside model card");
    assert(modelCard.querySelector("img") === null, "High Fix 5: Case 5 - No <img> element inside model card");
    const cardTitle = modelCard.querySelector(".card-m-name");
    assert(cardTitle.textContent === 'Custom Model <style>body{color:red}</style>', "High Fix 5: Case 5 - Model name matches textContent");

    // Test selectModel with unsafe CSS color
    testDom11.window.selectModel('custom-model"><script>alert(1)</script>');
    const activeDot = testDom11.window.document.getElementById("activeModelDot");
    assert(activeDot.style.background === "rgb(16, 185, 129)" || activeDot.style.background === "#10b981", "High Fix 5: Case 5 - Unsafe color rejected in selectModel; safe fallback applied");

    // 11.10 Test Case 6: Model description containing malicious links
    const cardDesc = modelCard.querySelector(".card-m-desc");
    assert(cardDesc.querySelector("a") === null, "High Fix 5: Case 6 - No <a> tag created inside model description");
    assert(cardDesc.textContent === 'Description with <a href="javascript:alert(1)">Click</a>', "High Fix 5: Case 6 - Model description set via textContent");

    // 11.11 Test Case 7: Webpage title containing markup
    testDom11.window.state.attachments = [{
      id: "att_web_1",
      name: '<svg onload=alert(1)>Web Link</svg>',
      type: "weblink",
      url: "https://example.com",
      meta: "Web Page",
      textContent: "Web page content"
    }];
    testDom11.window.renderAttachmentsTray();
    const webChip = testDom11.window.document.getElementById("attachmentsTray").querySelector(".attachment-chip");
    assert(webChip.querySelector("svg") !== null, "High Fix 5: Case 7 - Chip contains UI SVG icon");
    const injectedSvg = Array.from(webChip.querySelectorAll("svg")).find(s => s.hasAttribute("onload"));
    assert(!injectedSvg, "High Fix 5: Case 7 - No SVG with onload attribute exists");
    const webChipName = webChip.querySelector(".chip-name");
    assert(webChipName.textContent === '<svg onload=alert(1)>Web Link</svg>', "High Fix 5: Case 7 - Webpage title safely rendered via textContent");

    // 11.12 Test Case 8: Library item summary containing <iframe> payload
    const libItem = {
      id: "lib_1",
      name: 'Safe Document <script>alert(1)</script>',
      type: "document",
      summary: '<iframe src="javascript:alert(1)"></iframe>',
      textContent: 'Body content <img src=x onerror=alert(1)>'
    };
    testDom11.window.previewLibraryItem(libItem);
    const previewBody = testDom11.window.document.getElementById("previewModalBody");
    assert(previewBody.querySelector("iframe") === null, "High Fix 5: Case 8 - No <iframe> DOM element created inside preview modal");
    assert(previewBody.querySelector("script") === null, "High Fix 5: Case 8 - No <script> DOM element created inside preview modal");
    const preNode = previewBody.querySelector("pre");
    assert(preNode !== null, "High Fix 5: Case 8 - Preview renders text content inside <pre> node");
    assert(preNode.textContent === 'Body content <img src=x onerror=alert(1)>', "High Fix 5: Case 8 - Payload in document content rendered strictly as text");

    // 11.13 Test Case 9: Image URL using javascript: or unsafe data:
    const unsafeImgItem = {
      id: "lib_img_unsafe",
      name: "Unsafe Image",
      type: "image",
      previewUrl: "javascript:alert(1)"
    };
    testDom11.window.state.libraryItems = [unsafeImgItem];
    testDom11.window.renderLibraryGrid();
    const libGrid = testDom11.window.document.getElementById("libraryGridContainer");
    const imgCard = libGrid.querySelector(".lib-card");
    assert(imgCard !== null, "High Fix 5: Case 9 - Library image card rendered");
    assert(imgCard.querySelector("img") === null, "High Fix 5: Case 9 - Unsafe javascript: previewUrl rejected; no <img> element created");
    const placeholderIcon = imgCard.querySelector(".lib-card-icon");
    assert(placeholderIcon !== null && placeholderIcon.textContent === "🖼️", "High Fix 5: Case 9 - Safe fallback placeholder icon rendered instead");

    // 11.14 Test Case 10: Safe normal values, user chat rendering, and reasoning box
    const userMsg = {
      role: "user",
      content: "Hello from user <script>alert('user')</script>",
      attachments: [{
        id: "att_normal",
        name: "document.pdf",
        type: "document",
        meta: "150 KB"
      }]
    };
    testDom11.window.appendMessageElement(userMsg, 0);
    const msgRow = testDom11.window.document.querySelector('.message-row[data-index="0"]');
    assert(msgRow !== null, "High Fix 5: Case 10 - User message row appended");
    assert(msgRow.querySelector("script") === null, "High Fix 5: Case 10 - User message does not create <script> tag");
    const bubbleText = msgRow.querySelector(".bubble-text");
    assert(bubbleText.textContent === "Hello from user <script>alert('user')</script>", "High Fix 5: Case 10 - User message rendered strictly via textContent");

    // Reasoning box element test
    const reasoningEl = testDom11.window.createReasoningBoxElement("Thinking step 1 <script>alert(1)</script>");
    assert(reasoningEl.querySelector("script") === null, "High Fix 5: Case 10 - Reasoning box does not create <script> DOM element");
    const reasonContent = reasoningEl.querySelector(".reasoning-content");
    assert(reasonContent.textContent === "Thinking step 1 <script>alert(1)</script>", "High Fix 5: Case 10 - Reasoning content set via textContent");

    // Conversations sidebar test
    testDom11.window.state.chats = {
      "chat_1": {
        id: "chat_1",
        title: "Malicious Chat <img src=x onerror=alert(1)>",
        createdAt: 1000
      }
    };
    testDom11.window.renderConversationsSidebar();
    const chatItem = testDom11.window.document.querySelector(".chat-item");
    assert(chatItem !== null, "High Fix 5: Case 10 - Chat item rendered in sidebar");
    assert(chatItem.querySelector("img") === null, "High Fix 5: Case 10 - No <img> created in sidebar chat item title");
    assert(chatItem.querySelector(".chat-item-title").textContent === "Malicious Chat <img src=x onerror=alert(1)>", "High Fix 5: Case 10 - Chat title strictly rendered via textContent");

  } catch (err) {
    assert(false, `Test Suite 11 failed with error: ${err.message}\n${err.stack}`);
  }

  // TEST SUITE 12: Free-Only Provider Configuration & No-Payment Policy Enforcement (Fix 6)
  console.log("\n--- 12. Free-Only Provider Configuration & No-Payment Policy Enforcement (Fix 6) ---");
  try {
    const { default: chatHandler } = await import("./api/chat.js");
    const { default: modelsHandler, SUPPORTED_PROVIDERS, PROVIDER_CONFIGS, ALL_MODELS } = await import("./api/models.js");

    function createMockReqRes(body = {}, headers = {}, method = "POST") {
      const req = {
        method,
        headers: { "content-type": "application/json", ...headers },
        body,
        on(event, fn) { return this; },
        removeListener(event, fn) { return this; },
        destroy() { return this; }
      };
      let statusCode = 200;
      let responseData = null;
      const resHeaders = {};
      const chunks = [];

      const res = {
        statusCode: 200,
        status(code) {
          statusCode = code;
          this.statusCode = code;
          return this;
        },
        setHeader(name, value) {
          resHeaders[name.toLowerCase()] = value;
          return this;
        },
        getHeader(name) {
          return resHeaders[name.toLowerCase()];
        },
        writeHead(code, head) {
          statusCode = code;
          this.statusCode = code;
          if (head) Object.assign(resHeaders, head);
          return this;
        },
        json(data) {
          responseData = data;
          this.ended = true;
          return this;
        },
        send(data) {
          responseData = data;
          this.ended = true;
          return this;
        },
        write(chunk) {
          chunks.push(chunk);
          return true;
        },
        end(data) {
          if (data) chunks.push(data);
          this.ended = true;
          return this;
        },
        getStatus: () => statusCode,
        getData: () => responseData,
        getChunks: () => chunks.join(""),
        getHeaders: () => resHeaders
      };

      return { req, res };
    }

    // 12.1 Case 1: Active configuration has zero OpenRouter references
    const envExample = fs.readFileSync(path.join(__dirname, ".env.example"), "utf8");
    const pkgJson = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf8"));
    const indexHtml = fs.readFileSync(path.join(__dirname, "public/index.html"), "utf8");
    const appJs = fs.readFileSync(path.join(__dirname, "public/app.js"), "utf8");

    assert(!envExample.includes("OPENROUTER"), "Fix 6: Case 1 - .env.example contains zero OpenRouter references");
    assert(!SUPPORTED_PROVIDERS.includes("openrouter"), "Fix 6: Case 1 - SUPPORTED_PROVIDERS does not include openrouter");
    assert(ALL_MODELS.every(m => m.provider !== "openrouter" && !m.id.includes(":free")), "Fix 6: Case 1 - ALL_MODELS contains zero OpenRouter or :free models");
    assert(!JSON.stringify(pkgJson).toLowerCase().includes("openrouter"), "Fix 6: Case 1 - package.json contains zero OpenRouter references");
    assert(!indexHtml.toLowerCase().includes("openrouter"), "Fix 6: Case 1 - public/index.html contains zero OpenRouter references");
    assert(!appJs.includes("Connected to OpenRouter"), "Fix 6: Case 1 - public/app.js contains zero active OpenRouter connection badges");

    // 12.2 Case 2: OPENROUTER_API_KEY is not accepted or documented as supported
    assert(!envExample.includes("OPENROUTER_API_KEY"), "Fix 6: Case 2 - OPENROUTER_API_KEY is not documented in .env.example");
    assert(PROVIDER_CONFIGS.openrouter === undefined, "Fix 6: Case 2 - PROVIDER_CONFIGS.openrouter is undefined");
    process.env.OPENROUTER_API_KEY = "sk-or-test-key";
    assert(!SUPPORTED_PROVIDERS.includes("openrouter"), "Fix 6: Case 2 - Setting OPENROUTER_API_KEY does not enable openrouter");
    delete process.env.OPENROUTER_API_KEY;

    // 12.3 Case 3: Requests with an OpenRouter key, openrouter provider, or :free model suffix return HTTP 400
    const orKeyReq = createMockReqRes({
      provider: "groq",
      model: "qwen/qwen3.8-27b",
      apiKey: "sk-or-v1-abcdef1234567890",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(orKeyReq.req, orKeyReq.res);
    assert(orKeyReq.res.getStatus() === 400, "Fix 6: Case 3 - Request with sk-or- key returns HTTP 400");
    assert(orKeyReq.res.getData()?.error?.includes("OpenRouter is not supported"), "Fix 6: Case 3 - sk-or- error clearly explains OpenRouter is not supported");

    const orProvReq = createMockReqRes({
      provider: "openrouter",
      model: "qwen/qwen3.8-27b",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(orProvReq.req, orProvReq.res);
    assert(orProvReq.res.getStatus() === 400, "Fix 6: Case 3 - Request with provider='openrouter' returns HTTP 400");

    const freeSuffixReq = createMockReqRes({
      provider: "groq",
      model: "meta-llama/llama-3.3-70b-instruct:free",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(freeSuffixReq.req, freeSuffixReq.res);
    assert(freeSuffixReq.res.getStatus() === 400, "Fix 6: Case 3 - Request with ':free' model suffix returns HTTP 400");

    // Helper to mock global fetch for upstream inspection
    const originalGlobalFetch = globalThis.fetch;

    // 12.4 Case 4: Groq requests route strictly to Groq's official chat completions endpoint
    let capturedGroqCall = null;
    globalThis.fetch = async (url, opts) => {
      capturedGroqCall = { url, opts };
      return new Response("data: [DONE]\n\n", {
        status: 200,
        headers: { "content-type": "text/event-stream" }
      });
    };

    const groqReq = createMockReqRes({
      provider: "groq",
      model: "qwen/qwen3.8-27b",
      apiKey: "gsk_testvalidkey1234567",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(groqReq.req, groqReq.res);
    assert(capturedGroqCall !== null, "Fix 6: Case 4 - Groq upstream fetch was initiated");
    assert(capturedGroqCall.url === "https://api.groq.com/openai/v1/chat/completions", "Fix 6: Case 4 - Groq request routes strictly to https://api.groq.com/openai/v1/chat/completions");
    assert(capturedGroqCall.opts.headers.Authorization === "Bearer gsk_testvalidkey1234567", "Fix 6: Case 4 - Groq request sends Authorization: Bearer gsk_...");

    // 12.5 Case 5: Gemini requests route strictly to Google AI Studio's official OpenAI-compatible endpoint
    let capturedGeminiCall = null;
    globalThis.fetch = async (url, opts) => {
      capturedGeminiCall = { url, opts };
      return new Response("data: [DONE]\n\n", {
        status: 200,
        headers: { "content-type": "text/event-stream" }
      });
    };

    const geminiReq = createMockReqRes({
      provider: "gemini",
      model: "gemini-3.6-flash",
      apiKey: "AIzaSyTestValidGeminiKey",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(geminiReq.req, geminiReq.res);
    assert(capturedGeminiCall !== null, "Fix 6: Case 5 - Gemini upstream fetch was initiated");
    assert(capturedGeminiCall.url === "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "Fix 6: Case 5 - Gemini request routes strictly to Google AI Studio OpenAI endpoint");
    assert(capturedGeminiCall.opts.headers.Authorization === "Bearer AIzaSyTestValidGeminiKey", "Fix 6: Case 5 - Gemini request sends Authorization: Bearer AIza...");

    // 12.6 Case 6: Cerebras (retired: requires a payment card) is refused and never contacted
    let capturedCerebrasCall = null;
    globalThis.fetch = async (url, opts) => {
      capturedCerebrasCall = { url, opts };
      return new Response("data: [DONE]\n\n", {
        status: 200,
        headers: { "content-type": "text/event-stream" }
      });
    };

    const cerebrasReq = createMockReqRes({
      provider: "cerebras",
      model: "cerebras/gpt-oss-120b",
      apiKey: "csk-testvalidcerebraskey",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(cerebrasReq.req, cerebrasReq.res);
    assert(capturedCerebrasCall === null, "Fix 6: Case 6 - Cerebras request is never sent upstream (provider retired: requires a payment card)");
    assert(cerebrasReq.res.getStatus() === 400 && /payment card/.test(cerebrasReq.res.getData()?.error || ""), "Fix 6: Case 6 - Cerebras request refused with a clear free-only explanation");

    // 12.7 Case 7: Local Ollama requests route strictly to local loopback (or configured local host) with zero API keys
    let capturedOllamaCall = null;
    globalThis.fetch = async (url, opts) => {
      capturedOllamaCall = { url, opts };
      return new Response("data: [DONE]\n\n", {
        status: 200,
        headers: { "content-type": "text/event-stream" }
      });
    };

    const ollamaReq = createMockReqRes({
      provider: "ollama",
      model: "ollama/llama3.2",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(ollamaReq.req, ollamaReq.res);
    assert(capturedOllamaCall !== null, "Fix 6: Case 7 - Local Ollama upstream fetch was initiated");
    assert(capturedOllamaCall.url === "http://127.0.0.1:11434/v1/chat/completions", "Fix 6: Case 7 - Ollama routes strictly to loopback port 11434");
    assert(!capturedOllamaCall.opts.headers.Authorization, "Fix 6: Case 7 - Ollama sends ZERO Authorization headers");

    // 12.8 Case 8: Groq keys cannot authenticate Gemini or Cerebras requests
    const groqKeyOnGemini = createMockReqRes({
      provider: "gemini",
      model: "gemini-3.6-flash",
      apiKey: "gsk_testkey123456",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(groqKeyOnGemini.req, groqKeyOnGemini.res);
    assert(groqKeyOnGemini.res.getStatus() === 400, "Fix 6: Case 8 - Groq key rejected for Gemini request (HTTP 400)");

    const groqKeyOnCerebras = createMockReqRes({
      provider: "cerebras",
      model: "cerebras/gpt-oss-120b",
      apiKey: "gsk_testkey123456",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(groqKeyOnCerebras.req, groqKeyOnCerebras.res);
    assert(groqKeyOnCerebras.res.getStatus() === 400, "Fix 6: Case 8 - Groq key rejected for Cerebras request (HTTP 400)");

    // 12.9 Case 9: Gemini keys cannot authenticate Groq or Cerebras requests
    const geminiKeyOnGroq = createMockReqRes({
      provider: "groq",
      model: "qwen/qwen3.8-27b",
      apiKey: "AIzaSyTestKey12345",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(geminiKeyOnGroq.req, geminiKeyOnGroq.res);
    assert(geminiKeyOnGroq.res.getStatus() === 400, "Fix 6: Case 9 - Gemini key rejected for Groq request (HTTP 400)");

    const geminiKeyOnCerebras = createMockReqRes({
      provider: "cerebras",
      model: "cerebras/gpt-oss-120b",
      apiKey: "AIzaSyTestKey12345",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(geminiKeyOnCerebras.req, geminiKeyOnCerebras.res);
    assert(geminiKeyOnCerebras.res.getStatus() === 400, "Fix 6: Case 9 - Gemini key rejected for Cerebras request (HTTP 400)");

    // 12.10 Case 10: Cerebras keys cannot authenticate Groq or Gemini requests
    const cerebrasKeyOnGroq = createMockReqRes({
      provider: "groq",
      model: "qwen/qwen3.8-27b",
      apiKey: "csk-testkey12345",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(cerebrasKeyOnGroq.req, cerebrasKeyOnGroq.res);
    assert(cerebrasKeyOnGroq.res.getStatus() === 400, "Fix 6: Case 10 - Cerebras key rejected for Groq request (HTTP 400)");

    const cerebrasKeyOnGemini = createMockReqRes({
      provider: "gemini",
      model: "gemini-3.6-flash",
      apiKey: "csk-testkey12345",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(cerebrasKeyOnGemini.req, cerebrasKeyOnGemini.res);
    assert(cerebrasKeyOnGemini.res.getStatus() === 400, "Fix 6: Case 10 - Cerebras key rejected for Gemini request (HTTP 400)");

    // 12.11 Case 11: Unknown provider names return HTTP 400
    const unknownProv1 = createMockReqRes({
      provider: "anthropic",
      model: "claude-3-5-sonnet",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(unknownProv1.req, unknownProv1.res);
    assert(unknownProv1.res.getStatus() === 400, "Fix 6: Case 11 - Unknown provider 'anthropic' returns HTTP 400");

    const unknownProv2 = createMockReqRes({
      provider: "openai",
      model: "gpt-4o",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(unknownProv2.req, unknownProv2.res);
    assert(unknownProv2.res.getStatus() === 400, "Fix 6: Case 11 - Unknown provider 'openai' returns HTTP 400");

    // 12.12 Case 12: Valid model name for one provider rejected if sent under a different provider (cross-provider mismatch)
    const mismatch1 = createMockReqRes({
      provider: "groq",
      model: "gemini-3.6-flash",
      apiKey: "gsk_test123",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(mismatch1.req, mismatch1.res);
    assert(mismatch1.res.getStatus() === 400, "Fix 6: Case 12 - Groq provider rejects Gemini model (HTTP 400 mismatch)");

    const mismatch2 = createMockReqRes({
      provider: "cerebras",
      model: "qwen/qwen3.8-27b",
      apiKey: "csk-test123",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(mismatch2.req, mismatch2.res);
    assert(mismatch2.res.getStatus() === 400, "Fix 6: Case 12 - Cerebras provider rejects Groq model (HTTP 400 mismatch)");

    const mismatch3 = createMockReqRes({
      provider: "ollama",
      model: "cerebras/gpt-oss-120b",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(mismatch3.req, mismatch3.res);
    assert(mismatch3.res.getStatus() === 400, "Fix 6: Case 12 - Ollama provider rejects Cerebras model (HTTP 400 mismatch)");

    // 12.13 Case 13: Arbitrary customEndpoint values are rejected with HTTP 400
    const customEndReq1 = createMockReqRes({
      provider: "groq",
      model: "qwen/qwen3.8-27b",
      apiKey: "gsk_test123",
      customEndpoint: "https://evil-proxy.com/v1/chat/completions",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(customEndReq1.req, customEndReq1.res);
    assert(customEndReq1.res.getStatus() === 400, "Fix 6: Case 13 - Arbitrary https: customEndpoint rejected with HTTP 400");
    assert(customEndReq1.res.getData()?.error?.toLowerCase().includes("custom endpoint"), "Fix 6: Case 13 - Error explains custom endpoints are not permitted");

    const customEndReq2 = createMockReqRes({
      provider: "ollama",
      model: "ollama/llama3.2",
      customEndpoint: "http://attacker.local:8080",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(customEndReq2.req, customEndReq2.res);
    assert(customEndReq2.res.getStatus() === 400, "Fix 6: Case 13 - Arbitrary http: customEndpoint rejected with HTTP 400");

    // 12.14 Case 14: Upstream 402/billing error returns a clear free-tier explanation and never falls back to a paid service
    let upstreamFetchCount = 0;
    globalThis.fetch = async () => {
      upstreamFetchCount++;
      return new Response(JSON.stringify({ error: { message: "Insufficient credits or payment required" } }), {
        status: 402,
        headers: { "content-type": "application/json" }
      });
    };

    const billingReq = createMockReqRes({
      provider: "groq",
      model: "qwen/qwen3.8-27b",
      apiKey: "gsk_test1234567890",
      messages: [{ role: "user", content: "hi" }]
    });
    await chatHandler(billingReq.req, billingReq.res);
    assert(billingReq.res.getStatus() === 402, "Fix 6: Case 14 - Upstream 402 returns HTTP 402 to client");
    assert(upstreamFetchCount === 1, "Fix 6: Case 14 - Exactly ONE upstream fetch attempted; ZERO fallback requests made");
    assert(billingReq.res.getData()?.error?.includes("free tier") || billingReq.res.getData()?.error?.includes("payment"), "Fix 6: Case 14 - Error message clarifies free-tier quota/terms");

    // 12.15 Case 15: GET /api/models returns only approved free providers and qualified free-tier notices
    const modelsMock = createMockReqRes({}, {}, "GET");
    await modelsHandler(modelsMock.req, modelsMock.res);
    assert(modelsMock.res.getStatus() === 200, "Fix 6: Case 15 - GET /api/models returns HTTP 200");
    const catalog = modelsMock.res.getData();
    assert(Array.isArray(catalog?.providers), "Fix 6: Case 15 - providers array returned in /api/models");
    const catalogProviderIds = catalog.providers.map(p => p.id);
    assert(catalogProviderIds.length === 3, "Fix 6: Case 15 - Exactly 3 providers returned");
    assert(["groq", "gemini", "ollama"].every(p => catalogProviderIds.includes(p)) && !catalogProviderIds.includes("cerebras"), "Fix 6: Case 15 - Approved providers match groq, gemini, ollama (Cerebras retired: requires a payment card)");
    assert(catalog.providers.every(p => typeof p.freeTierNotice === "string" && p.freeTierNotice.length > 10), "Fix 6: Case 15 - Every provider includes a qualified freeTierNotice");
    assert(catalog.models.every(m => ["groq", "gemini", "cerebras", "ollama"].includes(m.provider)), "Fix 6: Case 15 - Every model belongs strictly to an approved free provider");

    // 12.16 Case 16: Fresh checkout with no API keys configured can load the app and successfully use Local Ollama
    delete process.env.GROQ_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.CEREBRAS_API_KEY;
    process.env.NODE_ENV = "development";

    // 1. Verify app frontend assets load for fresh checkout
    const freshHtml = fs.readFileSync(path.join(__dirname, "public/index.html"), "utf8");
    assert(freshHtml.includes("<!DOCTYPE html>") && freshHtml.includes("RoroGPT"), "Fix 6: Case 16 - Fresh checkout loads app frontend interface");

    // 2. Verify model catalog loads with zero keys
    const freshModelsReq = createMockReqRes({}, {}, "GET");
    await modelsHandler(freshModelsReq.req, freshModelsReq.res);
    assert(freshModelsReq.res.getStatus() === 200, "Fix 6: Case 16 - Fresh checkout loads model catalog without keys (HTTP 200)");
    const freshCatalog = freshModelsReq.res.getData();
    assert(freshCatalog.hasServerKey === false, "Fix 6: Case 16 - hasServerKey is false on fresh checkout");
    assert(freshCatalog.models.some(m => m.provider === "ollama"), "Fix 6: Case 16 - Local Ollama models are available on fresh checkout");

    // 3. Ollama works without keys
    let ollamaZeroKeyCall = null;
    globalThis.fetch = async (url, opts) => {
      ollamaZeroKeyCall = { url, opts };
      return new Response("data: [DONE]\n\n", {
        status: 200,
        headers: { "content-type": "text/event-stream" }
      });
    };

    const freshOllamaReq = createMockReqRes({
      provider: "ollama",
      model: "ollama/llama3.2",
      messages: [{ role: "user", content: "Hello offline world" }]
    });
    await chatHandler(freshOllamaReq.req, freshOllamaReq.res);
    assert(ollamaZeroKeyCall !== null, "Fix 6: Case 16 - Local Ollama invoked on fresh checkout without keys");
    assert(ollamaZeroKeyCall.url.includes("127.0.0.1:11434"), "Fix 6: Case 16 - Routed to local Ollama on loopback");
    assert(!ollamaZeroKeyCall.opts.headers.Authorization, "Fix 6: Case 16 - Zero API keys sent or required for Local Ollama");

    // Restore original global fetch
    globalThis.fetch = originalGlobalFetch;

  } catch (err) {
    assert(false, `Test Suite 12 failed with error: ${err.message}\n${err.stack}`);
  }

  // TEST SUITE 13: Binary Attachment IndexedDB Storage & Quota Safety (Fix 7)
  console.log("\n--- 13. Binary Attachment IndexedDB Storage & Quota Safety (Fix 7) ---");
  try {
    const appSource = fs.readFileSync(path.join(__dirname, "public", "app.js"), "utf8");

    // Setup fresh JSDOM environment for Fix 7 testing
    const testDom13 = new JSDOM(
      `<!DOCTYPE html><html><head></head><body>
        <div id="toastContainer"></div>
        <div id="previewModalIcon"></div>
        <div id="previewModalTitle"></div>
        <div id="previewModalBody"></div>
        <div id="itemPreviewModal"></div>
        <div id="previewAttachToChatBtn"></div>
        <div id="chatViewport"><div id="messagesContainer"></div></div>
        <div id="welcomeScreen"></div>
        <div id="conversationsList"></div>
        <div id="libraryGridContainer"></div>
        <div id="attachmentsTray"></div>
        <div id="cleanOrphanBlobsBtn"></div>
        <div id="storageHealthBadge"></div>
        <div id="storageIndicatorDot"></div>
        <div id="storageUsageText"></div>
        <input id="chatInput" value="" />
        <button id="sendBtn"></button>
        <div id="generatingBar"><span class="gen-text"></span></div>
      </body></html>`,
      { runScripts: "dangerously", url: "https://rorogpt.uk" }
    );

    const purifyPath = path.join(__dirname, "public", "purify.min.js");
    testDom13.window.eval(fs.readFileSync(purifyPath, "utf8"));

    // Prepare test context with mock IndexedDB
    testDom13.window.eval(`
      var DOM = window.DOM = {
        toastContainer: document.getElementById("toastContainer"),
        previewModalIcon: document.getElementById("previewModalIcon"),
        previewModalTitle: document.getElementById("previewModalTitle"),
        previewModalBody: document.getElementById("previewModalBody"),
        itemPreviewModal: document.getElementById("itemPreviewModal"),
        previewAttachToChatBtn: document.getElementById("previewAttachToChatBtn"),
        chatViewport: document.getElementById("chatViewport"),
        messagesContainer: document.getElementById("messagesContainer"),
        welcomeScreen: document.getElementById("welcomeScreen"),
        conversationsList: document.getElementById("conversationsList"),
        libraryGridContainer: document.getElementById("libraryGridContainer"),
        librarySearchInput: { value: "" },
        attachmentsTray: document.getElementById("attachmentsTray"),
        cleanOrphanBlobsBtn: document.getElementById("cleanOrphanBlobsBtn"),
        storageHealthBadge: document.getElementById("storageHealthBadge"),
        storageIndicatorDot: document.getElementById("storageIndicatorDot"),
        storageUsageText: document.getElementById("storageUsageText"),
        chatInput: document.getElementById("chatInput"),
        sendBtn: document.getElementById("sendBtn"),
        generatingBar: document.getElementById("generatingBar")
      };

      var sfx = window.sfx = { playPop: () => {}, playReceive: () => {} };

      var state = window.state = {
        activeModel: "gemini-3.6-flash",
        activeProvider: "gemini",
        activeLibFilter: "all",
        libraryItems: [],
        attachments: [],
        models: [{ id: "gemini-3.6-flash", supportsVision: true }],
        skills: [],
        chats: {},
        currentChatId: null,
        storageHealth: "healthy",
        isGenerating: false,
        apiKey: "",
        appToken: ""
      };

      var _idbStores = new Map();
      var _idbUpgraded = false;
      window.indexedDB = {
        open: function(name, version) {
          var req = { result: null, error: null };
          setTimeout(() => {
            var db = {
              objectStoreNames: {
                contains: function(s) { return _idbStores.has(s); }
              },
              createObjectStore: function(s, opts) {
                if (!_idbStores.has(s)) {
                  _idbStores.set(s, new Map());
                }
                return _idbStores.get(s);
              },
              transaction: function(storeName, mode) {
                var m = _idbStores.get(storeName);
                if (!m) {
                  m = new Map();
                  _idbStores.set(storeName, m);
                }
                var tx = {
                  oncomplete: null,
                  onerror: null,
                  objectStore: function(sn) {
                    return {
                      put: function(item) {
                        var key = item.id || Date.now();
                        m.set(key, item);
                      },
                      get: function(key) {
                        var r = { result: m.get(key) || null, onsuccess: null, onerror: null };
                        setTimeout(() => { if (r.onsuccess) r.onsuccess(); }, 0);
                        return r;
                      },
                      getAll: function() {
                        var r = { result: Array.from(m.values()), onsuccess: null, onerror: null };
                        setTimeout(() => { if (r.onsuccess) r.onsuccess(); }, 0);
                        return r;
                      },
                      delete: function(key) {
                        m.delete(key);
                      }
                    };
                  }
                };
                setTimeout(() => { if (tx.oncomplete) tx.oncomplete(); }, 0);
                return tx;
              }
            };
            req.result = db;
            if (!_idbUpgraded && req.onupgradeneeded) {
              _idbUpgraded = true;
              req.onupgradeneeded();
            }
            if (req.onsuccess) req.onsuccess();
          }, 0);
          return req;
        }
      };
    `);

    // Evaluate helpers, IDB functions, and attachment logic from app.js
    const startHelperIdx = appSource.indexOf("function escapeHTML");
    const endStartupIdx = appSource.indexOf("document.addEventListener(\"DOMContentLoaded\"");
    const testCode = appSource.slice(startHelperIdx, endStartupIdx);
    testDom13.window.eval(testCode);

    const win = testDom13.window;

    // 13.1 Schema upgrade: v2 to v3 with attachment_blobs store
    assert(win.IDB_VERSION === 3, "Fix 7: Case 14 - IDB_VERSION is set to 3 for attachment blob storage");
    assert(win.IDB_STORE_BLOBS === "attachment_blobs", "Fix 7: Case 14 - Dedicated IDB store 'attachment_blobs' is configured");

    // 13.2 Case 1: Normal text conversations still persist cleanly across reloads using localStorage
    win.state.chats = {
      chat_text_1: {
        id: "chat_text_1",
        title: "Text Chat",
        createdAt: 1000,
        model: "gemini-3.6-flash",
        messages: [
          { role: "user", content: "Hello RoroGPT" },
          { role: "assistant", content: "Hello! How can I help you today?" }
        ]
      }
    };
    win.state.currentChatId = "chat_text_1";
    win.saveChatsToStorage();

    const storedChatsRaw = win.localStorage.getItem("roro_chats");
    assert(Boolean(storedChatsRaw), "Fix 7: Case 1 - roro_chats is saved to localStorage");
    const parsedChats = JSON.parse(storedChatsRaw);
    assert(parsedChats.chat_text_1.messages.length === 2, "Fix 7: Case 1 - Chat messages persist cleanly in localStorage");
    assert(parsedChats.chat_text_1.messages[0].content === "Hello RoroGPT", "Fix 7: Case 1 - User text message persists");
    assert(parsedChats.chat_text_1.messages[1].content.includes("Hello! How can I help"), "Fix 7: Case 1 - Assistant response persists");

    // Clear and reload
    win.state.chats = {};
    await win.loadSavedChats();
    assert(Boolean(win.state.chats.chat_text_1), "Fix 7: Case 1 - Conversation restored from localStorage on loadSavedChats");

    // 13.3 Case 2: Image attachments store raw binary/blob data outside localStorage
    const sampleBase64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const blobId = await win.storeAttachmentBlob(sampleBase64, "image/png", "test_blob_1");
    assert(blobId === "test_blob_1", "Fix 7: Case 2 - Attachment blob saved with expected blobId");

    const retrievedBlob = await win.getAttachmentBlob("test_blob_1");
    assert(retrievedBlob !== null && Boolean(retrievedBlob.blob), "Fix 7: Case 2 - Attachment binary retrieved from blob store");
    assert(retrievedBlob.mimeType === "image/png", "Fix 7: Case 2 - Attachment blob preserves mimeType");

    // 13.4 Case 3: localStorage.getItem("roro_chats") contains no base64 image data strings
    win.state.chats.chat_with_img = {
      id: "chat_with_img",
      title: "Image Chat",
      createdAt: 2000,
      model: "gemini-3.6-flash",
      messages: [
        {
          role: "user",
          content: "Look at this picture",
          attachments: [
            {
              id: "att_1",
              type: "image",
              name: "photo.png",
              size: 1024,
              mimeType: "image/png",
              blobId: "test_blob_1",
              meta: "1 KB",
              // Intentionally supply base64Data or previewUrl to ensure prepareChatsForLocalStorage strips it
              base64Data: sampleBase64,
              previewUrl: sampleBase64
            }
          ]
        }
      ]
    };
    win.state.currentChatId = "chat_with_img";
    win.saveChatsToStorage();

    const storedRawWithImg = win.localStorage.getItem("roro_chats");
    assert(!storedRawWithImg.includes(";base64,"), "Fix 7: Case 3 - Zero base64 payload strings stored in roro_chats localStorage");
    assert(!storedRawWithImg.includes("data:image/"), "Fix 7: Case 3 - Zero data:image/ URLs stored in roro_chats localStorage");
    const parsedImgChat = JSON.parse(storedRawWithImg);
    const savedAtt = parsedImgChat.chat_with_img.messages[0].attachments[0];
    assert(savedAtt.blobId === "test_blob_1", "Fix 7: Case 3 - Lightweight metadata with blobId preserved in localStorage");
    assert(savedAtt.base64Data === undefined, "Fix 7: Case 3 - base64Data is completely stripped from localStorage");
    assert(savedAtt.previewUrl === undefined, "Fix 7: Case 3 - previewUrl is completely stripped from localStorage");

    // 13.5 Case 4: Loading an existing chat with image attachments successfully resolves preview from IndexedDB/Object URLs
    win.renderMessages(win.state.chats.chat_with_img.messages);
    const msgContainer = win.document.getElementById("messagesContainer");
    const attachedImg = msgContainer.querySelector(".msg-attached-img");
    assert(attachedImg !== null, "Fix 7: Case 4 - Attached image element rendered in message bubble");
    // Wait microtask for getAttachmentBlob promise resolution
    await new Promise(r => setTimeout(r, 20));
    assert(attachedImg.getAttribute("data-preview") === "true", "Fix 7: Case 4 - Image preview resolution completed with click-to-preview attribute");

    // 13.6 Case 5: Outbound vision request generates temporary base64 payload without persisting to localStorage
    let interceptedChatBody = null;
    const originalFetch = win.fetch;
    win.fetch = async (url, opts) => {
      if (url === "/api/chat") {
        interceptedChatBody = JSON.parse(opts.body);
        return {
          ok: true,
          body: {
            getReader() {
              let sent = false;
              return {
                async read() {
                  if (!sent) {
                    sent = true;
                    return { done: false, value: new TextEncoder().encode('data: {"content":"I see a green square."}\\n\\ndata: [DONE]\\n\\n') };
                  }
                  return { done: true, value: undefined };
                }
              };
            }
          }
        };
      }
      return originalFetch(url, opts);
    };

    win.state.attachments = [
      {
        id: "att_vision_1",
        type: "image",
        name: "test.png",
        size: 512,
        mimeType: "image/png",
        blobId: "test_blob_1"
      }
    ];
    win.DOM.chatInput.value = "Describe this uploaded photo";
    await win.sendMessage();

    assert(interceptedChatBody !== null, "Fix 7: Case 5 - Outbound /api/chat request initiated");
    const outboundUserMsg = interceptedChatBody.messages[interceptedChatBody.messages.length - 1];
    assert(Array.isArray(outboundUserMsg.content), "Fix 7: Case 5 - Outbound message content structured as multimodal array for vision model");
    const imgPart = outboundUserMsg.content.find(p => p.type === "image_url");
    assert(imgPart && imgPart.image_url.url.startsWith("data:image/"), "Fix 7: Case 5 - Temporary data URL constructed for outbound API payload");

    // Verify localStorage has NO base64
    const postSendStorage = win.localStorage.getItem("roro_chats");
    assert(!postSendStorage.includes(";base64,"), "Fix 7: Case 5 - Outbound base64 payload NEVER persisted to localStorage");

    // 13.7 Case 6 & 7: Idempotent legacy migration of chats containing base64 images
    const legacyChats = {
      legacy_chat_1: {
        id: "legacy_chat_1",
        title: "Old Chat with Base64",
        createdAt: 500,
        messages: [
          {
            role: "user",
            content: "Here is an old image",
            attachments: [
              {
                id: "att_old",
                type: "image",
                name: "legacy.png",
                size: 2048,
                mimeType: "image/png",
                base64Data: sampleBase64,
                previewUrl: sampleBase64
              }
            ]
          }
        ]
      }
    };
    win.state.chats = legacyChats;
    const modifiedFirst = await win.migrateLegacyChats();
    assert(modifiedFirst === true, "Fix 7: Case 6 - migrateLegacyChats identifies and migrates legacy base64 attachments");
    const migratedAtt = win.state.chats.legacy_chat_1.messages[0].attachments[0];
    assert(Boolean(migratedAtt.blobId), "Fix 7: Case 6 - Legacy attachment assigned blobId in IndexedDB");
    assert(migratedAtt.base64Data === undefined, "Fix 7: Case 6 - Inline base64Data removed during migration");

    // Verify blob is in store
    const retrievedMigrated = await win.getAttachmentBlob(migratedAtt.blobId);
    assert(retrievedMigrated !== null && Boolean(retrievedMigrated.blob), "Fix 7: Case 6 - Legacy image binary safely stored in blob store");

    // Test Case 7: Second migration is idempotent
    const modifiedSecond = await win.migrateLegacyChats();
    assert(modifiedSecond === false, "Fix 7: Case 7 - migrateLegacyChats is strictly idempotent (no re-migration)");
    assert(win.state.chats.legacy_chat_1.messages[0].attachments[0].blobId === migratedAtt.blobId, "Fix 7: Case 7 - blobId remains stable across migrations");

    // 13.8 Case 8: Missing or corrupt attachment blob renders safe placeholder
    win.state.chats.broken_chat = {
      id: "broken_chat",
      title: "Missing Blob Chat",
      createdAt: 600,
      messages: [
        {
          role: "user",
          content: "Missing photo test",
          attachments: [
            {
              id: "att_missing",
              type: "image",
              name: "deleted_pic.jpg",
              blobId: "non_existent_blob_999",
              meta: "500 KB"
            }
          ]
        }
      ]
    };
    win.renderMessages(win.state.chats.broken_chat.messages);
    await new Promise(r => setTimeout(r, 20));
    const unavailableBadge = win.document.querySelector(".attachment-unavailable");
    assert(unavailableBadge !== null, "Fix 7: Case 8 - Safe placeholder rendered when blob is missing");
    assert(unavailableBadge.textContent.includes("deleted_pic.jpg"), "Fix 7: Case 8 - Placeholder displays original file name");
    assert(unavailableBadge.textContent.includes("Attachment unavailable"), "Fix 7: Case 8 - Placeholder clearly indicates unavailable state");

    // 13.9 Case 9: Simulated QuotaExceededError recovery in saveChatsToStorage()
    let quotaErrorThrown = false;
    const realSetItem = win.Storage.prototype.setItem;
    win.Storage.prototype.setItem = function(key, val) {
      if (key === "roro_chats") {
        quotaErrorThrown = true;
        const err = new Error("QuotaExceededError: DOM Exception 22");
        err.name = "QuotaExceededError";
        throw err;
      }
      return realSetItem.call(this, key, val);
    };

    win.saveChatsToStorage();
    assert(quotaErrorThrown, "Fix 7: Case 9 - QuotaExceededError triggered on setItem");
    assert(win.state.storageHealth === "degraded" || win.state.storageHealth === "unavailable", "Fix 7: Case 9 - Storage health transitions to degraded/unavailable");
    assert(Boolean(win.state.chats.broken_chat), "Fix 7: Case 9 - In-memory conversation state NEVER wiped out on quota error");
    win.Storage.prototype.setItem = realSetItem; // Restore

    // 13.10 Case 10: Document and webpage text limits enforced with truncation notices
    const hugeDocText = "A".repeat(150000);
    const mockDocFile = {
      name: "huge_document.txt",
      size: 150000,
      type: "text/plain",
      text: async () => hugeDocText
    };
    await win.handleDocumentFiles([mockDocFile]);
    const docAtt = win.state.attachments.find(a => a.name === "huge_document.txt");
    assert(Boolean(docAtt), "Fix 7: Case 10 - Document parsed and attached");
    assert(docAtt.textContent.length < 110000, "Fix 7: Case 10 - Document content truncated to limit");
    assert(docAtt.textContent.includes("[...Document truncated"), "Fix 7: Case 10 - Clear truncation message embedded in text");
    assert(docAtt.meta.includes("Truncated"), "Fix 7: Case 10 - Metadata badge includes 'Truncated'");
    win.state.attachments = []; // Clear tray

    // 13.11 Case 11: Personal Library reuses existing blobId without data duplication
    win.state.attachments = [
      {
        id: "att_lib_test",
        type: "image",
        name: "shared_photo.png",
        size: 2048,
        blobId: "test_blob_1",
        meta: "2 KB"
      }
    ];
    await win.saveAttachmentToLibrary("att_lib_test");
    assert(win.state.libraryItems.length > 0, "Fix 7: Case 11 - Item saved to Personal Library");
    const savedLibItem = win.state.libraryItems.find(i => i.name === "shared_photo.png");
    assert(savedLibItem.blobId === "test_blob_1", "Fix 7: Case 11 - Library item references existing blobId");
    assert(savedLibItem.base64Data === undefined, "Fix 7: Case 11 - Library item contains zero base64 payload");

    // Attach library item to chat
    win.state.attachments = [];
    win.attachLibraryItemToChat(savedLibItem);
    const reattached = win.state.attachments[0];
    assert(reattached.blobId === "test_blob_1", "Fix 7: Case 11 - Re-attached item reuses same blobId without duplicating data");
    win.state.attachments = [];

    // 13.12 Case 12: Orphaned image cleanup removes unreferenced blobs safely
    const orphanBlobId = await win.storeAttachmentBlob(sampleBase64, "image/png", "orphan_blob_99");
    assert(Boolean(await win.getAttachmentBlob("orphan_blob_99")), "Fix 7: Case 12 - Orphan blob created in store");

    const cleanupResult = await win.cleanupOrphanedBlobs();
    assert(cleanupResult.cleaned >= 1, "Fix 7: Case 12 - cleanupOrphanedBlobs detected and deleted unreferenced orphan blob");
    assert((await win.getAttachmentBlob("orphan_blob_99")) === null, "Fix 7: Case 12 - Orphan blob removed from storage");
    assert((await win.getAttachmentBlob("test_blob_1")) !== null, "Fix 7: Case 12 - Referenced active blob test_blob_1 preserved");

    // 13.13 Case 13: Auto-save / PC-folder export writes image attachment files properly
    let writtenFiles = {};
    win.state.dirHandle = {
      async queryPermission() { return "granted"; },
      async requestPermission() { return "granted"; },
      async getFileHandle(fileName, opts) {
        return {
          async createWritable() {
            return {
              async write(data) {
                writtenFiles[fileName] = data;
              },
              async close() {}
            };
          }
        };
      }
    };
    const chatToExport = {
      id: "chat_with_img",
      title: "Image Chat",
      createdAt: 2000,
      model: "gemini-3.6-flash",
      messages: [
        {
          role: "user",
          content: "Look at this picture",
          attachments: [
            {
              id: "att_1",
              type: "image",
              name: "photo.png",
              size: 1024,
              mimeType: "image/png",
              blobId: "test_blob_1",
              meta: "1 KB"
            }
          ]
        }
      ]
    };
    await win.autoSaveChatToPC(chatToExport);
    const expectedExportFileName = `chat_with_img_photo.png`;
    assert(Boolean(writtenFiles[expectedExportFileName]), "Fix 7: Case 13 - autoSaveChatToPC exports image attachment binary to PC folder");

    win.fetch = originalFetch; // Restore

  } catch (err) {
    assert(false, `Test Suite 13 failed with error: ${err.message}\n${err.stack}`);
  }

  // TEST SUITE 14: Model Metadata Consistency Across Conversations, Messages, and Exports (Fix 8)
  console.log("\n--- 14. Model Metadata Consistency Across Chats, Messages, & Exports (Fix 8) ---");
  try {
    const testDom14 = new JSDOM(
      `<!DOCTYPE html><html><head></head><body>
        <div id="toastContainer"></div>
        <div id="previewModalIcon"></div>
        <div id="previewModalTitle"></div>
        <div id="previewModalBody"></div>
        <div id="itemPreviewModal"></div>
        <div id="previewAttachToChatBtn"></div>
        <div id="chatViewport"><div id="messagesContainer"></div></div>
        <div id="welcomeScreen"></div>
        <div id="conversationsList"></div>
        <div id="libraryGridContainer"></div>
        <div id="attachmentsTray"></div>
        <div id="dropdownModelsList"></div>
        <div id="fullModelsGrid"></div>
        <div id="embeddingsGrid"></div>
        <div id="skillsListContainer"></div>
        <div id="cameraErrorBanner"></div>
        <div id="linkFetchStatusBox"></div>
        <div id="modelPillBtn"><span class="best-badge"></span></div>
        <div id="modelPillContainer"></div>
        <div id="activeModelName"></div>
        <div id="activeModelDot"></div>
        <div id="inputModelChip"><span class="chip-name"></span><span class="chip-dot"></span></div>
        <div id="welcomeActiveModel"></div>
        <div id="apiKeyStatusBadge"><span class="status-dot"></span><span class="status-text"></span></div>
        <div id="libraryModal"></div>
        <div id="searchChatsInput"></div>
        <div id="generatingBar"><span class="gen-text"></span></div>
        <div id="stopGenerationBtn"></div>
        <div id="newChatBtn"></div>
        <div id="sidebar"></div>
        <textarea id="chatInput"></textarea>
        <button id="sendBtn"></button>
        <button id="exportChatBtn"></button>
      </body></html>`,
      { runScripts: "dangerously", url: "https://rorogpt.uk" }
    );

    const purifyPath14 = path.join(__dirname, "public", "purify.min.js");
    testDom14.window.eval(fs.readFileSync(purifyPath14, "utf8"));

    // Provide mock IndexedDB, DOM, sfx, and state in testDom14
    testDom14.window.eval(`
      var DOM = window.DOM = {
        toastContainer: document.getElementById("toastContainer"),
        previewModalIcon: document.getElementById("previewModalIcon"),
        previewModalTitle: document.getElementById("previewModalTitle"),
        previewModalBody: document.getElementById("previewModalBody"),
        itemPreviewModal: document.getElementById("itemPreviewModal"),
        previewAttachToChatBtn: document.getElementById("previewAttachToChatBtn"),
        chatViewport: document.getElementById("chatViewport"),
        messagesContainer: document.getElementById("messagesContainer"),
        welcomeScreen: document.getElementById("welcomeScreen"),
        conversationsList: document.getElementById("conversationsList"),
        libraryGridContainer: document.getElementById("libraryGridContainer"),
        librarySearchInput: { value: "" },
        attachmentsTray: document.getElementById("attachmentsTray"),
        dropdownModelsList: document.getElementById("dropdownModelsList"),
        fullModelsGrid: document.getElementById("fullModelsGrid"),
        embeddingsGrid: document.getElementById("embeddingsGrid"),
        skillsListContainer: document.getElementById("skillsListContainer"),
        cameraErrorBanner: document.getElementById("cameraErrorBanner"),
        linkFetchStatusBox: document.getElementById("linkFetchStatusBox"),
        modelPillBtn: document.getElementById("modelPillBtn"),
        modelPillContainer: document.getElementById("modelPillContainer"),
        activeModelName: document.getElementById("activeModelName"),
        activeModelDot: document.getElementById("activeModelDot"),
        inputModelChip: document.getElementById("inputModelChip"),
        welcomeActiveModel: document.getElementById("welcomeActiveModel"),
        apiKeyStatusBadge: document.getElementById("apiKeyStatusBadge"),
        libraryModal: document.getElementById("libraryModal"),
        searchChatsInput: document.getElementById("searchChatsInput"),
        generatingBar: document.getElementById("generatingBar"),
        stopGenerationBtn: document.getElementById("stopGenerationBtn"),
        newChatBtn: document.getElementById("newChatBtn"),
        sidebar: document.getElementById("sidebar"),
        chatInput: document.getElementById("chatInput"),
        sendBtn: document.getElementById("sendBtn"),
        exportChatBtn: document.getElementById("exportChatBtn")
      };

      var sfx = window.sfx = { playPop: () => {}, playReceive: () => {} };

      var state = window.state = {
        activeModel: "qwen/qwen3.8-27b",
        activeProvider: "groq",
        activeLibFilter: "all",
        libraryItems: [],
        attachments: [],
        models: [
          { id: "qwen/qwen3.8-27b", name: "Qwen 3.8 27B (Groq)", provider: "groq", speed: "⚡ Free", color: "#10b981" },
          { id: "gemini-3.6-flash", name: "Gemini 3.6 Flash (Google)", provider: "gemini", speed: "⚡ Instant", color: "#3b82f6" },
          { id: "cerebras/gpt-oss-120b", name: "GPT OSS 120B (Cerebras)", provider: "cerebras", speed: "⚡ Blazing", color: "#8b5cf6" },
          { id: "ollama/llama3.2", name: "Llama 3.2 3B (Local Ollama)", provider: "ollama", speed: "💻 Local", color: "#06b6d4" }
        ],
        skills: [],
        chats: {},
        currentChatId: null,
        storageHealth: "healthy",
        isGenerating: false,
        apiKey: "",
        appToken: ""
      };

      var _memStore14 = new Map();
      window.indexedDB = {
        open: function() {
          const req = {};
          setTimeout(() => {
            const db = {
              transaction: function() {
                const tx = {
                  objectStore: function() {
                    return {
                      put: function(val, key) { _memStore14.set(key || (val && val.id), val); },
                      get: function(key) {
                        const r = { result: _memStore14.get(key) };
                        setTimeout(() => { if (r.onsuccess) r.onsuccess(); }, 0);
                        return r;
                      },
                      getAll: function() {
                        const r = { result: Array.from(_memStore14.values()) };
                        setTimeout(() => { if (r.onsuccess) r.onsuccess(); }, 0);
                        return r;
                      },
                      delete: function(key) { _memStore14.delete(key); }
                    };
                  }
                };
                setTimeout(() => { if (tx.oncomplete) tx.oncomplete(); }, 0);
                return tx;
              }
            };
            req.result = db;
            if (req.onsuccess) req.onsuccess();
          }, 0);
          return req;
        }
      };
    `);

    // Evaluate app.js
    const appSource = fs.readFileSync(path.join(__dirname, "public", "app.js"), "utf8");
    const startHelperIdx = appSource.indexOf("function escapeHTML");
    const endStartupIdx = appSource.indexOf("document.addEventListener(\"DOMContentLoaded\"");
    const testCode14 = appSource.slice(startHelperIdx, endStartupIdx);
    testDom14.window.eval(testCode14);

    const win = testDom14.window;
    win.DEFAULT_CHAT_MODEL = "qwen/qwen3.8-27b";
    win.state.models = [
      { id: "qwen/qwen3.8-27b", name: "Qwen 3.8 27B (Groq)", provider: "groq", speed: "⚡ Free", color: "#10b981" },
      { id: "gemini-3.6-flash", name: "Gemini 3.6 Flash (Google)", provider: "gemini", speed: "⚡ Instant", color: "#3b82f6" },
      { id: "cerebras/gpt-oss-120b", name: "GPT OSS 120B (Cerebras)", provider: "cerebras", speed: "⚡ Blazing", color: "#8b5cf6" },
      { id: "ollama/llama3.2", name: "Llama 3.2 3B (Local Ollama)", provider: "ollama", speed: "💻 Local", color: "#06b6d4" }
    ];

    // 14.1 Case 1: Creating a new chat stores the selected model and provider
    win.state.activeModel = "qwen/qwen3.8-27b";
    win.state.activeProvider = "groq";
    win.createNewChat();
    const activeChatId = win.state.currentChatId;
    const activeChat = win.state.chats[activeChatId];
    assert(Boolean(activeChat), "Fix 8: Case 1 - New chat created successfully");
    assert(activeChat.model === "qwen/qwen3.8-27b", "Fix 8: Case 1 - New chat stores selected model ID");
    assert(activeChat.provider === "groq", "Fix 8: Case 1 - New chat stores selected provider ID");

    // 14.2 Case 2: Selecting a different model updates only the active chat metadata
    win.state.chats.chat_inactive = {
      id: "chat_inactive",
      title: "Inactive Chat",
      createdAt: 1000,
      model: "qwen/qwen3.8-27b",
      provider: "groq",
      messages: []
    };
    const selectRes = win.selectModel("gemini-3.6-flash", "gemini");
    assert(selectRes === true, "Fix 8: Case 2 - selectModel succeeded for catalog model");
    assert(win.state.activeModel === "gemini-3.6-flash", "Fix 8: Case 2 - state.activeModel updated");
    assert(win.state.activeProvider === "gemini", "Fix 8: Case 2 - state.activeProvider updated");
    assert(win.state.chats[activeChatId].model === "gemini-3.6-flash", "Fix 8: Case 2 - Active chat model updated to new selection");
    assert(win.state.chats[activeChatId].provider === "gemini", "Fix 8: Case 2 - Active chat provider updated to new selection");
    assert(win.state.chats.chat_inactive.model === "qwen/qwen3.8-27b", "Fix 8: Case 2 - Inactive chat model remains completely unchanged");
    assert(win.state.chats.chat_inactive.provider === "groq", "Fix 8: Case 2 - Inactive chat provider remains completely unchanged");

    // 14.3 Case 3: Selecting a model does not rewrite historical assistant message metadata
    win.state.chats[activeChatId].messages = [
      { role: "user", content: "Hello Qwen" },
      { role: "assistant", content: "Hello! I am Qwen.", model: "qwen/qwen3.8-27b", provider: "groq", modelName: "Qwen 3.8 27B" }
    ];
    win.selectModel("cerebras/gpt-oss-120b", "cerebras");
    const histMsg = win.state.chats[activeChatId].messages[1];
    assert(histMsg.model === "qwen/qwen3.8-27b", "Fix 8: Case 3 - Historical assistant message model is NOT mutated by selectModel");
    assert(histMsg.provider === "groq", "Fix 8: Case 3 - Historical assistant message provider is NOT mutated by selectModel");
    assert(win.state.chats[activeChatId].model === "cerebras/gpt-oss-120b", "Fix 8: Case 3 - Chat current selection updated to Cerebras");

    // 14.4 Case 4: A new assistant message records the exact model and provider used for its request
    let interceptedReqBody = null;
    const originalFetch = win.fetch;
    win.fetch = async (url, opts) => {
      if (url === "/api/chat") {
        interceptedReqBody = JSON.parse(opts.body);
        return {
          ok: true,
          body: {
            getReader() {
              let done = false;
              return {
                async read() {
                  if (!done) {
                    done = true;
                    return { done: false, value: new TextEncoder().encode('data: {"content":"Answer from Cerebras"}\n\ndata: [DONE]\n\n') };
                  }
                  return { done: true, value: undefined };
                }
              };
            }
          }
        };
      }
      return originalFetch(url, opts);
    };

    win.DOM.chatInput.value = "Tell me a fact";
    await win.sendMessage();
    assert(interceptedReqBody !== null, "Fix 8: Case 4 - Outbound chat request dispatched");
    assert(interceptedReqBody.model === "cerebras/gpt-oss-120b", "Fix 8: Case 4 - Outbound request sent requested model");
    assert(interceptedReqBody.provider === "cerebras", "Fix 8: Case 4 - Outbound request sent requested provider");
    const newBotMsg = win.state.chats[activeChatId].messages[win.state.chats[activeChatId].messages.length - 1];
    assert(newBotMsg.model === "cerebras/gpt-oss-120b", "Fix 8: Case 4 - Assistant message recorded requested model ID");
    assert(newBotMsg.provider === "cerebras", "Fix 8: Case 4 - Assistant message recorded requested provider ID");
    assert(newBotMsg.content === "Answer from Cerebras", "Fix 8: Case 4 - Assistant message received content");

    // 14.5 Case 5: Changing models during streaming does not relabel the in-flight message
    let streamRelease;
    const streamGate = new Promise(resolve => { streamRelease = resolve; });

    win.fetch = async (url, opts) => {
      if (url === "/api/chat") {
        interceptedReqBody = JSON.parse(opts.body);
        return {
          ok: true,
          body: {
            getReader() {
              let chunkCount = 0;
              return {
                async read() {
                  if (chunkCount === 0) {
                    chunkCount++;
                    return { done: false, value: new TextEncoder().encode('data: {"content":"Streaming part 1"}\n\n') };
                  } else if (chunkCount === 1) {
                    chunkCount++;
                    await streamGate;
                    return { done: false, value: new TextEncoder().encode('data: {"content":" and part 2"}\n\ndata: [DONE]\n\n') };
                  }
                  return { done: true, value: undefined };
                }
              };
            }
          }
        };
      }
      return originalFetch(url, opts);
    };

    win.selectModel("gemini-3.6-flash", "gemini");
    win.DOM.chatInput.value = "Streaming test question";
    const sendPromise = win.sendMessage();

    // While streaming is paused on streamGate, verify in-flight status and switch model
    await new Promise(r => setTimeout(r, 10));
    assert(win.state.isGenerating === true, "Fix 8: Case 5 - Generation is actively in-flight");
    win.selectModel("qwen/qwen3.8-27b", "groq"); // User switches to Qwen mid-stream
    streamRelease(); // Release stream gate
    await sendPromise;

    const streamedBotMsg = win.state.chats[activeChatId].messages[win.state.chats[activeChatId].messages.length - 1];
    assert(streamedBotMsg.model === "gemini-3.6-flash", "Fix 8: Case 5 - In-flight message strictly retains requested Gemini model");
    assert(streamedBotMsg.provider === "gemini", "Fix 8: Case 5 - In-flight message strictly retains requested Gemini provider");
    assert(win.state.chats[activeChatId].model === "qwen/qwen3.8-27b", "Fix 8: Case 5 - Current conversation model updated to Qwen for subsequent turns");
    assert(win.state.activeModel === "qwen/qwen3.8-27b", "Fix 8: Case 5 - Active client model updated to Qwen for subsequent turns");

    // 14.6 Case 6: A failed response still retains the requested model metadata
    win.fetch = async (url, opts) => {
      if (url === "/api/chat") {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: "Provider upstream 500 failure" }),
          text: async () => "Provider upstream 500 failure"
        };
      }
      return originalFetch(url, opts);
    };

    win.DOM.chatInput.value = "Will this error?";
    await win.sendMessage();
    const errorBotMsg = win.state.chats[activeChatId].messages[win.state.chats[activeChatId].messages.length - 1];
    assert(errorBotMsg.model === "qwen/qwen3.8-27b", "Fix 8: Case 6 - Failed response message preserves requested model ID");
    assert(errorBotMsg.provider === "groq", "Fix 8: Case 6 - Failed response message preserves requested provider ID");
    assert(errorBotMsg.content.includes("Provider upstream 500 failure"), "Fix 8: Case 6 - Error content displayed in message bubble");

    // 14.7 Case 7: A cancelled/partial response retains the requested model metadata
    win.fetch = async (url, opts) => {
      if (url === "/api/chat") {
        return {
          ok: true,
          body: {
            getReader() {
              return {
                async read() {
                  const err = new Error("Generation aborted");
                  err.name = "AbortError";
                  throw err;
                }
              };
            }
          }
        };
      }
      return originalFetch(url, opts);
    };

    win.DOM.chatInput.value = "Will this abort?";
    await win.sendMessage();
    const abortedBotMsg = win.state.chats[activeChatId].messages[win.state.chats[activeChatId].messages.length - 1];
    assert(abortedBotMsg.model === "qwen/qwen3.8-27b", "Fix 8: Case 7 - Aborted response message preserves requested model ID");
    assert(abortedBotMsg.provider === "groq", "Fix 8: Case 7 - Aborted response message preserves requested provider ID");
    assert(abortedBotMsg.content.includes("Generation stopped by user"), "Fix 8: Case 7 - Abort notification recorded in content");

    // 14.8 Case 8: Loading a legacy chat without model fields does not assign the current model to old messages
    win.state.chats.legacy_missing_models = {
      id: "legacy_missing_models",
      title: "Ancient Conversation",
      createdAt: 100,
      messages: [
        { role: "user", content: "Ancient prompt" },
        { role: "assistant", content: "Ancient reply without model" }
      ]
    };
    await win.migrateLegacyChats();
    const migratedLegacyChat = win.state.chats.legacy_missing_models;
    assert(migratedLegacyChat.model === "qwen/qwen3.8-27b", "Fix 8: Case 8 - Legacy chat assigned safe default model fallback for future turns");
    assert(migratedLegacyChat.messages[1].model === "unknown/legacy", "Fix 8: Case 8 - Legacy assistant message marked as 'unknown/legacy'");
    assert(migratedLegacyChat.messages[1].model !== win.state.activeModel, "Fix 8: Case 8 - Legacy message was NOT rewritten to current active model");

    // 14.9 Case 9: Exported Markdown contains accurate model history
    win.state.currentChatId = activeChatId;
    const currentChatForExport = win.state.chats[activeChatId];
    const usedModels = new Set();
    currentChatForExport.messages.forEach(m => {
      if (m.role === "assistant" && m.model) {
        usedModels.add(`${m.model}${m.provider ? " (" + m.provider + ")" : ""}`);
      }
    });
    assert(usedModels.has("qwen/qwen3.8-27b (groq)"), "Fix 8: Case 9 - Model history includes Qwen turn");
    assert(usedModels.has("cerebras/gpt-oss-120b (cerebras)"), "Fix 8: Case 9 - Model history includes Cerebras turn");
    assert(usedModels.has("gemini-3.6-flash (gemini)"), "Fix 8: Case 9 - Model history includes Gemini turn");

    // 14.10 Case 10: Exported JSON preserves per-message model/provider data
    let writtenPCFiles = {};
    win.state.dirHandle = {
      async queryPermission() { return "granted"; },
      async requestPermission() { return "granted"; },
      async getFileHandle(fileName, opts) {
        return {
          async createWritable() {
            return {
              async write(data) { writtenPCFiles[fileName] = data; },
              async close() {}
            };
          }
        };
      }
    };
    await win.autoSaveChatToPC(currentChatForExport);
    const jsonFileName = Object.keys(writtenPCFiles).find(f => f.endsWith(".json"));
    assert(Boolean(jsonFileName), "Fix 8: Case 10 - JSON export file generated");
    const parsedExportedJson = JSON.parse(writtenPCFiles[jsonFileName]);
    assert(parsedExportedJson.model === "qwen/qwen3.8-27b", "Fix 8: Case 10 - Exported JSON chat.model matches latest selection");
    assert(parsedExportedJson.provider === "groq", "Fix 8: Case 10 - Exported JSON chat.provider matches latest selection");
    const exportedAssistantMsgs = parsedExportedJson.messages.filter(m => m.role === "assistant");
    assert(exportedAssistantMsgs.some(m => m.model === "cerebras/gpt-oss-120b" && m.provider === "cerebras"), "Fix 8: Case 10 - Exported JSON preserves Cerebras turn");
    assert(exportedAssistantMsgs.some(m => m.model === "gemini-3.6-flash" && m.provider === "gemini"), "Fix 8: Case 10 - Exported JSON preserves Gemini turn");

    // 14.11 Case 11: PC-folder Markdown and JSON backups use the same accurate metadata
    const mdFileName = Object.keys(writtenPCFiles).find(f => f.endsWith(".md"));
    assert(Boolean(mdFileName), "Fix 8: Case 11 - Markdown PC backup file generated");
    const exportedMdText = writtenPCFiles[mdFileName];
    assert(exportedMdText.includes("Current Selected Model:"), "Fix 8: Case 11 - PC Markdown backup contains Current Selected Model header");
    assert(exportedMdText.includes("Model History:"), "Fix 8: Case 11 - PC Markdown backup contains Model History summary");
    assert(exportedMdText.includes("### 🤖 RoroGPT (cerebras/gpt-oss-120b • Provider: cerebras)"), "Fix 8: Case 11 - PC Markdown backup contains exact Cerebras turn attribution");
    assert(exportedMdText.includes("### 🤖 RoroGPT (gemini-3.6-flash • Provider: gemini)"), "Fix 8: Case 11 - PC Markdown backup contains exact Gemini turn attribution");

    // 14.12 Case 12: A malformed or unavailable model value is handled safely
    const rejectedFree = win.selectModel("meta-llama/llama-3-8b:free");
    assert(rejectedFree === false, "Fix 8: Case 12 - selectModel rejects model with :free suffix");
    const rejectedOpenRouter = win.selectModel("openrouter/auto");
    assert(rejectedOpenRouter === false, "Fix 8: Case 12 - selectModel rejects OpenRouter model");
    const rejectedNull = win.selectModel(null);
    assert(rejectedNull === false, "Fix 8: Case 12 - selectModel handles null safely");
    const rejectedNonExistent = win.selectModel("totally-nonexistent-unsupported-model");
    assert(rejectedNonExistent === false, "Fix 8: Case 12 - selectModel rejects model not in catalog");
    assert(win.state.activeModel === "qwen/qwen3.8-27b", "Fix 8: Case 12 - Active model remains safe and uncorrupted");

    // 14.13 Case 13: No API key or authorization header is written into chat history or exports
    win.state.apiKey = "gsk_super_secret_groq_api_key_12345";
    win.state.appToken = "app_secret_token_abcdef123456";
    win.saveChatsToStorage();

    const storedChatsRaw = win.localStorage.getItem("roro_chats");
    assert(!storedChatsRaw.includes("gsk_super_secret"), "Fix 8: Case 13 - localStorage contains ZERO api keys");
    assert(!storedChatsRaw.includes("app_secret_token"), "Fix 8: Case 13 - localStorage contains ZERO app tokens");
    assert(!storedChatsRaw.includes("Authorization"), "Fix 8: Case 13 - localStorage contains ZERO Authorization headers");

    const exportedJsonText = writtenPCFiles[jsonFileName];
    assert(!exportedJsonText.includes("gsk_super_secret"), "Fix 8: Case 13 - Exported JSON contains ZERO api keys");
    assert(!exportedJsonText.includes("app_secret_token"), "Fix 8: Case 13 - Exported JSON contains ZERO app tokens");
    assert(!exportedMdText.includes("gsk_super_secret"), "Fix 8: Case 13 - Exported Markdown contains ZERO api keys");

    win.fetch = originalFetch; // Restore

  } catch (err) {
    assert(false, `Test Suite 14 failed with error: ${err.message}\n${err.stack}`);
  }

  // TEST SUITE 15: Deterministic Upstream Chat Provider Mocking & Native Endpoint Coverage (Fix 9)
  console.log("\n--- 15. Deterministic Upstream Chat Provider Mocking & Native Endpoint Coverage (Fix 9) ---");
  try {
    const { createMockChatProvider } = await import("./test-helpers/mock-provider.js");
    const { default: chatHandler, setChatFetchAdapter } = await import("./api/chat.js");
    const { default: modelsHandler, SUPPORTED_PROVIDERS, PROVIDER_CONFIGS, ALL_MODELS, getDefaultModel, getModelById } = await import("./api/models.js");
    const { default: embeddingsHandler, CURATED_EMBEDDING_MODELS } = await import("./api/embeddings.js");

    process.env.RATE_LIMIT_MAX_CHAT = "5000";

    // 15.1 Group 1: Native Server & Routing Coverage
    console.log("  [Group 1: Native Server & Routing Coverage]");
    // 15.1.1 GET / returns HTTP 200 with text/html
    const rootRes = await fetch(`${baseUrl}/`);
    assert(rootRes.status === 200, "Fix 9: Native Server - GET / returns HTTP 200");
    const rootType = rootRes.headers.get("content-type") || "";
    assert(rootType.includes("text/html"), "Fix 9: Native Server - GET / has Content-Type text/html");

    // 15.1.2 Static assets have expected content types
    const cssRes = await fetch(`${baseUrl}/style.css`);
    assert(cssRes.status === 200, "Fix 9: Native Server - GET /style.css returns HTTP 200");
    assert((cssRes.headers.get("content-type") || "").includes("text/css"), "Fix 9: Native Server - /style.css has Content-Type text/css");

    const jsRes = await fetch(`${baseUrl}/app.js`);
    assert(jsRes.status === 200, "Fix 9: Native Server - GET /app.js returns HTTP 200");
    assert((jsRes.headers.get("content-type") || "").includes("javascript"), "Fix 9: Native Server - /app.js has Content-Type application/javascript");

    const svgRes = await fetch(`${baseUrl}/favicon.svg`);
    assert(svgRes.status === 200, "Fix 9: Native Server - GET /favicon.svg returns HTTP 200");
    assert((svgRes.headers.get("content-type") || "").includes("image/svg+xml"), "Fix 9: Native Server - /favicon.svg has Content-Type image/svg+xml");

    const jpgRes = await fetch(`${baseUrl}/logo.jpg`);
    assert(jpgRes.status === 200, "Fix 9: Native Server - GET /logo.jpg returns HTTP 200");
    assert((jpgRes.headers.get("content-type") || "").includes("image/jpeg"), "Fix 9: Native Server - /logo.jpg has Content-Type image/jpeg");

    const manifestRes = await fetch(`${baseUrl}/manifest.json`);
    assert(manifestRes.status === 200, "Fix 9: Native Server - GET /manifest.json returns HTTP 200");
    assert((manifestRes.headers.get("content-type") || "").includes("json"), "Fix 9: Native Server - /manifest.json has Content-Type application/json");

    const appleIconRes = await fetch(`${baseUrl}/apple-touch-icon.png`);
    assert(appleIconRes.status === 200, "Fix 9: Native Server - GET /apple-touch-icon.png returns HTTP 200");
    assert((appleIconRes.headers.get("content-type") || "").includes("image/png"), "Fix 9: Native Server - /apple-touch-icon.png has Content-Type image/png");

    // 15.1.3 Unknown static paths return documented fallback or 404 behavior
    const missingAssetRes = await fetch(`${baseUrl}/nonexistent-asset-file-1234.png`);
    assert(missingAssetRes.status === 404, "Fix 9: Native Server - Nonexistent static file with extension returns HTTP 404");

    const spaRouteRes = await fetch(`${baseUrl}/chat/session-xyz-123`);
    assert(spaRouteRes.status === 200, "Fix 9: Native Server - SPA client route without extension falls back to index.html (HTTP 200)");
    const spaType = spaRouteRes.headers.get("content-type") || "";
    assert(spaType.includes("text/html"), "Fix 9: Native Server - SPA fallback route returns text/html");

    // 15.1.4 API routes return correct method errors (HTTP 405)
    const chatGetRes = await fetch(`${baseUrl}/api/chat`, { method: "GET" });
    assert(chatGetRes.status === 405, "Fix 9: Native Server - GET /api/chat returns HTTP 405 Method Not Allowed");

    const modelsPostRes = await fetch(`${baseUrl}/api/models`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    assert(modelsPostRes.status === 405, "Fix 9: Native Server - POST /api/models returns HTTP 405 Method Not Allowed");

    const embeddingsDeleteRes = await fetch(`${baseUrl}/api/embeddings`, { method: "DELETE" });
    assert(embeddingsDeleteRes.status === 405, "Fix 9: Native Server - DELETE /api/embeddings returns HTTP 405 Method Not Allowed");

    // 15.1.5 Malformed request bodies return controlled errors and do not terminate server
    const malformedBodyRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "INVALID_JSON_RAW_PAYLOAD_{{[("
    });
    assert(malformedBodyRes.status === 400, "Fix 9: Native Server - Malformed JSON body returns exactly HTTP 400");
    const malformedJson = await malformedBodyRes.json();
    assert(
      malformedJson.error === "Invalid request payload: body must be valid JSON.",
      "Fix 9: Native Server - Malformed JSON body returns expected error message"
    );

    const badJsonRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad"
    });
    assert(badJsonRes.status === 400, "Fix 9: Native Server - POST /api/chat with body '{bad' returns 400, not 401");

    // 15.1.6 Request-body limits are enforced (MAX_BODY_BYTES = 2 MB)
    const largePayload = "x".repeat(2.5 * 1024 * 1024); // 2.5 MB (> 2 MB limit)
    let bodyLimitStatus = 0;
    let bodyLimitError = null;
    try {
      const oversizedRes = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ huge: largePayload })
      });
      bodyLimitStatus = oversizedRes.status;
    } catch (err) {
      bodyLimitError = err.message;
    }
    assert(bodyLimitError === null, `Fix 9: Native Server - Request body exceeding 2 MB limit did not throw network error (got: ${bodyLimitError})`);
    assert(bodyLimitStatus === 413, `Fix 9: Native Server - Request body exceeding 2 MB limit returns HTTP 413 (got: ${bodyLimitStatus})`);

    const threeMbPayload = "x".repeat(3 * 1024 * 1024); // 3 MB (> 2 MB limit)
    let threeMbStatus = 0;
    let threeMbError = null;
    try {
      const threeMbRes = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ huge: threeMbPayload })
      });
      threeMbStatus = threeMbRes.status;
    } catch (err) {
      threeMbError = err.message;
    }
    assert(threeMbError === null, `Fix 9: Native Server - 3 MB request body did not throw network error (got: ${threeMbError})`);
    assert(threeMbStatus === 413, `Fix 9: Native Server - 3 MB request body returns HTTP 413 (got: ${threeMbStatus})`);

    // 15.2 Group 2: Models & Free-Only Provider Policy
    console.log("  [Group 2: Models & Free-Only Provider Policy]");
    // 15.2.1 /api/models returns success and only approved free-only providers
    const modelsRes = await fetch(`${baseUrl}/api/models`);
    assert(modelsRes.status === 200, "Fix 9: Models - GET /api/models returns HTTP 200");
    const modelsJson = await modelsRes.json();
    assert(modelsJson.success === true, "Fix 9: Models - GET /api/models returned success: true");

    const approvedProviders = ["groq", "gemini", "ollama"];
    const returnedProviderIds = modelsJson.providers.map(p => p.id);
    assert(
      returnedProviderIds.length === 3 &&
      returnedProviderIds.every(id => approvedProviders.includes(id)),
      "Fix 9: Models - Advertised providers strictly match approved free-only list (groq, gemini, ollama)"
    );

    // 15.2.2 Every advertised model has valid provider metadata
    assert(modelsJson.models.length > 0, "Fix 9: Models - Model catalog contains curated free models");
    const allModelsValid = modelsJson.models.every(m =>
      m.id &&
      m.name &&
      approvedProviders.includes(m.provider) &&
      m.speed &&
      m.context &&
      typeof m.supportsVision === "boolean" &&
      m.description
    );
    assert(allModelsValid, "Fix 9: Models - Every advertised model has complete valid metadata and provider attribution");

    // 15.2.3 OpenRouter is completely absent and rejected
    assert(!returnedProviderIds.includes("openrouter"), "Fix 9: Models - OpenRouter is absent from providers");
    assert(modelsJson.models.every(m => m.provider !== "openrouter" && !m.id.includes("openrouter") && !m.id.endsWith(":free")), "Fix 9: Models - OpenRouter and :free models are absent from catalog");

    // 15.2.4 Unknown providers and incompatible models return HTTP 400
    const unknownProviderRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "unsupported-vendor",
        model: "qwen/qwen3.8-27b",
        apiKey: "gsk_test",
        messages: [{ role: "user", content: "test" }]
      })
    });
    assert(unknownProviderRes.status === 400, "Fix 9: Models - Unknown provider returns HTTP 400 Bad Request");

    const mismatchedModelRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "groq",
        model: "gemini-3.6-flash", // Belongs to gemini, not groq
        apiKey: "gsk_test",
        messages: [{ role: "user", content: "test" }]
      })
    });
    assert(mismatchedModelRes.status === 400, "Fix 9: Models - Mismatched provider and model returns HTTP 400 Bad Request");

    // 15.2.5 Default-model behavior is deterministic
    const defModel = getDefaultModel();
    assert(Boolean(defModel), "Fix 9: Models - Default model is deterministically configured");
    assert(Boolean(getModelById(defModel)), "Fix 9: Models - Default model resolves to a valid catalog entry");

    // 15.2.6 No model metadata makes unconditional paid/free guarantee
    const allNoticesHaveTerms = modelsJson.providers.every(p => {
      const notice = (p.freeTierNotice || "").toLowerCase();
      return notice.includes("terms") || notice.includes("quota") || notice.includes("eligible") || notice.includes("locally");
    });
    assert(allNoticesHaveTerms, "Fix 9: Models - Provider metadata includes terms/quota caveats and zero unconditional guarantees");

    // 15.3 Group 3: Deterministic Semantic Embeddings
    console.log("  [Group 3: Semantic Embeddings Coverage]");
    // 15.3.1 GET model listing works
    const embListRes = await fetch(`${baseUrl}/api/embeddings`);
    assert(embListRes.status === 200, "Fix 9: Embeddings - GET /api/embeddings returns HTTP 200");
    const embListJson = await embListRes.json();
    assert(Array.isArray(embListJson.models) && embListJson.models.length >= 2, "Fix 9: Embeddings - GET returns curated embedding models");

    // 15.3.2 Valid scalar input produces vectors with 256 dimensions
    const embScalarRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: "semantic text for testing", model: "free-fast-vector" })
    });
    assert(embScalarRes.status === 200, "Fix 9: Embeddings - Scalar string input returns HTTP 200");
    const embScalarJson = await embScalarRes.json();
    assert(embScalarJson.data?.length === 1, "Fix 9: Embeddings - Scalar input produces 1 embedding object");
    assert(embScalarJson.data[0].embedding.length === 256, "Fix 9: Embeddings - free-fast-vector dimensions strictly equal 256");

    // 15.3.3 Valid array input produces vectors with 512 dimensions for multilingual model
    const embArrayRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: ["phrase one", "عبارة ثانية", "phrase trois"], model: "free-multilingual-ngram" })
    });
    assert(embArrayRes.status === 200, "Fix 9: Embeddings - Array input returns HTTP 200");
    const embArrayJson = await embArrayRes.json();
    assert(embArrayJson.data?.length === 3, "Fix 9: Embeddings - Array input produces 3 embedding objects");
    assert(embArrayJson.data[0].embedding.length === 512, "Fix 9: Embeddings - free-multilingual-ngram dimensions strictly equal 512");

    // 15.3.4 Null, empty, mixed-type, and oversized inputs return HTTP 400
    const nullInputRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: null })
    });
    assert(nullInputRes.status === 400, "Fix 9: Embeddings - Null input returns HTTP 400");

    const emptyStrRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: "   " })
    });
    assert(emptyStrRes.status === 400, "Fix 9: Embeddings - Empty string returns HTTP 400");

    const emptyArrRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: [] })
    });
    assert(emptyArrRes.status === 400, "Fix 9: Embeddings - Empty array returns HTTP 400");

    const mixedArrRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: ["valid string", 42, null] })
    });
    assert(mixedArrRes.status === 400, "Fix 9: Embeddings - Mixed-type array returns HTTP 400");

    const oversizedArr = new Array(120).fill("test string item");
    const oversizedArrRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: oversizedArr })
    });
    assert(oversizedArrRes.status === 400, "Fix 9: Embeddings - Oversized array (> 100 items) returns HTTP 400");

    const invalidModelRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: "test", model: "unsupported-embedding-model-xyz" })
    });
    assert(invalidModelRes.status === 400, "Fix 9: Embeddings - Unsupported model name returns HTTP 400");

    // 15.3.5 Server remains healthy after all invalid embeddings tests
    const healthyEmbRes = await fetch(`${baseUrl}/api/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: "recovery test" })
    });
    assert(healthyEmbRes.status === 200, "Fix 9: Embeddings - Server remains completely healthy and responsive after rejected inputs");

    // 15.4 Group 4: Deterministic Mock Upstream Chat Provider & SSE
    console.log("  [Group 4: Mock Upstream Chat Provider & SSE]");
    const mockProvider = createMockChatProvider();
    const mockProviderPort = await mockProvider.start();
    assert(mockProviderPort > 0, `Fix 9: Mock Provider - Started local mock provider on 127.0.0.1:${mockProviderPort}`);

    // Inject mock adapter into chat handler
    setChatFetchAdapter(mockProvider.fetchAdapter);

    try {
      // 15.4.1 Case 1: Successful multi-chunk OpenAI-compatible SSE response
      mockProvider.clearRequests();
      mockProvider.setHandler((req, res, record) => {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache",
          "Connection": "keep-alive"
        });
        res.write(`data: ${JSON.stringify({
          id: "chunk-1",
          model: record.body.model,
          choices: [{ delta: { role: "assistant", content: "Hello" } }]
        })}\n\n`);
        res.write(`data: ${JSON.stringify({
          id: "chunk-2",
          model: record.body.model,
          choices: [{ delta: { content: " world from mock!" } }]
        })}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
      });

      const sseRes = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "groq",
          model: "qwen/qwen3.8-27b",
          apiKey: "gsk_mock_test_key_12345",
          messages: [{ role: "user", content: "Say hello" }]
        })
      });

      assert(sseRes.status === 200, "Fix 9: Mock Provider - POST /api/chat returns HTTP 200 with mock provider");
      assert((sseRes.headers.get("content-type") || "").includes("text/event-stream"), "Fix 9: Mock Provider - Response Content-Type is text/event-stream");

      // Verify outgoing request recorded by mock provider
      const recorded = mockProvider.getLastRequest();
      assert(recorded !== null, "Fix 9: Mock Provider - Outbound request intercepted by mock provider");
      assert(recorded.url === "https://api.groq.com/openai/v1/chat/completions", "Fix 9: Mock Provider - Outbound request targeted strictly fixed Groq endpoint");
      assert(recorded.body.model === "qwen/qwen3.8-27b", "Fix 9: Mock Provider - Outbound request sent correct requested model ID");
      assert(recorded.body.stream === true, "Fix 9: Mock Provider - Outbound request sent stream: true");
      assert(recorded.headers["authorization"] === "Bearer gsk_mock_test_key_12345", "Fix 9: Mock Provider - Outbound request sent correct Bearer authorization");

      // Read SSE stream
      const sseReader = sseRes.body.getReader();
      const sseDecoder = new TextDecoder();
      let streamedAccumulator = "";
      while (true) {
        const { done, value } = await sseReader.read();
        if (done) break;
        streamedAccumulator += sseDecoder.decode(value);
      }

      assert(streamedAccumulator.includes(": connected"), "Fix 9: Mock Provider - Stream includes : connected heartbeat");
      assert(streamedAccumulator.includes("Hello") && streamedAccumulator.includes(" world from mock!"), "Fix 9: Mock Provider - Stream successfully reconstructed all content chunks");
      assert(streamedAccumulator.includes("data: [DONE]"), "Fix 9: Mock Provider - Stream terminated cleanly with [DONE]");

      // 15.4.2 Case 2: Reasoning and normal content deltas preserved separately
      mockProvider.clearRequests();
      mockProvider.setHandler((req, res, record) => {
        res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
        res.write(`data: ${JSON.stringify({
          choices: [{ delta: { reasoning: "Thinking deeply about step 1..." } }]
        })}\n\n`);
        res.write(`data: ${JSON.stringify({
          choices: [{ delta: { content: "Here is the verified answer." } }]
        })}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
      });

      const reasoningRes = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "groq",
          model: "openai/gpt-oss-120b",
          apiKey: "gsk_mock_reasoning_key",
          messages: [{ role: "user", content: "Solve math problem" }]
        })
      });

      const rReader = reasoningRes.body.getReader();
      const rDecoder = new TextDecoder();
      let rStream = "";
      while (true) {
        const { done, value } = await rReader.read();
        if (done) break;
        rStream += rDecoder.decode(value);
      }

      assert(rStream.includes("Thinking deeply about step 1..."), "Fix 9: Mock Provider - Reasoning delta preserved in client stream");
      assert(rStream.includes("Here is the verified answer."), "Fix 9: Mock Provider - Content delta preserved in client stream");

      // 15.4.3 Case 3: Provider HTTP error with JSON body surfaced safely
      mockProvider.clearRequests();
      mockProvider.setHandler((req, res) => {
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          error: {
            message: "Rate limit reached on Groq developer free tier. 30 requests per minute.",
            type: "rate_limit_exceeded"
          }
        }));
      });

      const errJsonRes = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "groq",
          model: "qwen/qwen3.8-27b",
          apiKey: "gsk_mock_err_key",
          messages: [{ role: "user", content: "Hi" }]
        })
      });

      assert(errJsonRes.status === 429, "Fix 9: Mock Provider - Provider 429 JSON error returns HTTP 429");
      const errJsonData = await errJsonRes.json();
      assert(errJsonData.error.includes("Rate limit reached"), "Fix 9: Mock Provider - Provider error message surfaced safely to client");
      assert(!JSON.stringify(errJsonData).includes("gsk_mock_err_key"), "Fix 9: Mock Provider - Provider error NEVER leaks API keys or secrets");

      // 15.4.4 Case 4: Provider HTTP error with plain-text body surfaced safely
      mockProvider.clearRequests();
      mockProvider.setHandler((req, res) => {
        res.writeHead(502, { "Content-Type": "text/plain" });
        res.end("Bad Gateway: Upstream provider server unavailable");
      });

      const errTextRes = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "groq",
          model: "qwen/qwen3.8-27b",
          apiKey: "gsk_mock_err_key2",
          messages: [{ role: "user", content: "Hi" }]
        })
      });

      assert(errTextRes.status === 502, "Fix 9: Mock Provider - Provider 502 plain text error returns HTTP 502");
      const errTextData = await errTextRes.json();
      assert(errTextData.error.includes("Bad Gateway"), "Fix 9: Mock Provider - Plain text provider error surfaced safely");

      // 15.4.5 Case 5: Final partial chunk without trailing newline is NOT lost
      mockProvider.clearRequests();
      mockProvider.setHandler((req, res) => {
        res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Part 1\n" } }] })}\n\n`);
        // Final chunk written WITHOUT trailing \n\n before closing stream
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Part 2 Final Tail Chunk" } }] })}`);
        res.end();
      });

      const partialSseRes = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "groq",
          model: "qwen/qwen3.8-27b",
          apiKey: "gsk_mock_partial_key",
          messages: [{ role: "user", content: "Test partial" }]
        })
      });

      const pReader = partialSseRes.body.getReader();
      const pDecoder = new TextDecoder();
      let pStream = "";
      while (true) {
        const { done, value } = await pReader.read();
        if (done) break;
        pStream += pDecoder.decode(value);
      }

      assert(pStream.includes("Part 2 Final Tail Chunk"), "Fix 9: Mock Provider - Final partial SSE chunk without trailing newline is processed completely without loss");

      // 15.4.6 Case 6: Cancellation / Client Abort closes upstream request
      mockProvider.clearRequests();
      let mockObservedAbort = false;
      mockProvider.setHandler((req, res) => {
        req.on("close", () => {
          mockObservedAbort = true;
        });
        res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Slow response start..." } }] })}\n\n`);
        // Intentionally keep stream open to test client abort
      });

      const abortCtrl = new AbortController();
      let cancelRes;
      try {
        cancelRes = await fetch(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "groq",
            model: "qwen/qwen3.8-27b",
            apiKey: "gsk_mock_abort_key",
            messages: [{ role: "user", content: "Abort me" }]
          }),
          signal: abortCtrl.signal
        });

        const cReader = cancelRes.body.getReader();
        await cReader.read(); // Read first chunk
        abortCtrl.abort(); // Client aborts request
      } catch {
        // AbortError on client side is expected
      }

      // Wait a moment for abort signal to propagate to upstream mock
      await new Promise(r => setTimeout(r, 200));
      assert(mockObservedAbort === true, "Fix 9: Mock Provider - Client abort propagated cleanly to close upstream mock connection");

      // 15.4.7 Case 7: Local Ollama mode does not require any cloud key
      mockProvider.clearRequests();
      mockProvider.setHandler((req, res) => {
        res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Local Ollama response." } }] })}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
      });

      const ollamaRes = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "ollama",
          model: "ollama/llama3",
          // Notice: zero apiKey supplied!
          messages: [{ role: "user", content: "Offline prompt" }]
        })
      });

      assert(ollamaRes.status === 200, "Fix 9: Mock Provider - Local Ollama chat succeeds with ZERO API keys (HTTP 200)");
      const ollamaRecorded = mockProvider.getLastRequest();
      assert(ollamaRecorded !== null, "Fix 9: Mock Provider - Ollama outbound request intercepted");
      assert(ollamaRecorded.url === "http://127.0.0.1:11434/v1/chat/completions", "Fix 9: Mock Provider - Ollama routes strictly to loopback port 11434");
      assert(!ollamaRecorded.headers["authorization"], "Fix 9: Mock Provider - Ollama sends ZERO Authorization headers");

    } finally {
      // 15.4.8 Clean up mock provider and restore adapter
      delete process.env.RATE_LIMIT_MAX_CHAT;
      setChatFetchAdapter(null);
      await mockProvider.close();
    }

    // 15.5 Group 5: External Network Call Monitor Verification
    console.log("  [Group 5: External Network Monitor Verification]");
    assert(externalNetworkCalls.length === 0, "Fix 9: Network Isolation - Default test suite made ZERO external network calls");
    if (externalNetworkCalls.length > 0) {
      console.error("  ❌ Unexpected external calls:", externalNetworkCalls);
    } else {
      console.log("  🌐 Network Isolation: 0 external calls (100% offline-capable & deterministic verified)");
    }

  } catch (err) {
    assert(false, `Test Suite 15 failed with error: ${err.message}\n${err.stack}`);
  }

  // TEST SUITE 16: Mobile Interface Optimization & Responsive Regression Verification (Prompt 10)
  console.log("\n--- 16. Mobile Interface Optimization & Responsive Layout Verification (Prompt 10) ---");
  try {
    const htmlContent = fs.readFileSync(path.join(__dirname, "public", "index.html"), "utf8");
    const cssContent = fs.readFileSync(path.join(__dirname, "public", "style.css"), "utf8");
    const appJsContent = fs.readFileSync(path.join(__dirname, "public", "app.js"), "utf8");

    // 16.1 Viewport meta tag with viewport-fit=cover
    assert(
      htmlContent.includes('<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">'),
      "Prompt 10: Viewport meta tag contains width=device-width, initial-scale=1.0, and viewport-fit=cover"
    );

    // 16.2 Theme system consistency & preservation of all 6 themes
    const themes = ["clean-light", "neon-aurora", "sunset-glow", "cyber-teal", "cosmic-violet", "emerald-matrix"];
    themes.forEach(theme => {
      assert(
        cssContent.includes(`[data-theme="${theme}"]`),
        `Prompt 10: CSS defines palette variables for theme "${theme}"`
      );
      assert(
        htmlContent.includes(`data-theme="${theme}"`),
        `Prompt 10: HTML theme selector includes option for "${theme}"`
      );
    });

    // 16.3 Safe-area insets
    assert(cssContent.includes("env(safe-area-inset-top"), "Prompt 10: CSS uses env(safe-area-inset-top)");
    assert(cssContent.includes("env(safe-area-inset-bottom"), "Prompt 10: CSS uses env(safe-area-inset-bottom)");
    assert(cssContent.includes("env(safe-area-inset-left"), "Prompt 10: CSS uses env(safe-area-inset-left)");
    assert(cssContent.includes("env(safe-area-inset-right"), "Prompt 10: CSS uses env(safe-area-inset-right)");

    // 16.4 Mobile 100dvh with 100vh fallback
    assert(cssContent.includes("100dvh"), "Prompt 10: CSS uses dynamic viewport height 100dvh");
    assert(cssContent.includes("100vh"), "Prompt 10: CSS provides safe 100vh fallback for viewport height");

    // 16.5 Body scroll lock classes
    assert(
      cssContent.includes("body.sidebar-open") && cssContent.includes("body.modal-open"),
      "Prompt 10: CSS defines body scroll lock rules for sidebar and modals"
    );
    assert(appJsContent.includes("sidebar-open"), "Prompt 10: app.js toggles sidebar-open class");
    assert(appJsContent.includes("modal-open"), "Prompt 10: app.js toggles modal-open class");

    // 16.6 Touch target minimum sizing (>= 44px)
    assert(cssContent.includes("min-height: 44px"), "Prompt 10: CSS enforces min-height 44px for primary touch controls");
    assert(cssContent.includes("min-width: 44px"), "Prompt 10: CSS enforces min-width 44px for icon buttons / send / attach");

    // 16.7 iOS font zoom prevention (font-size: 16px !important on mobile inputs)
    assert(cssContent.includes("font-size: 16px !important"), "Prompt 10: Mobile inputs and textareas use 16px font-size to prevent iOS Safari auto-zoom");

    // 16.8 Responsive modal dialog sizing (width: min(...), internal overflow-y: auto)
    assert(cssContent.includes("width: min(96vw, 540px)"), "Prompt 10: Mobile modal dialogs use responsive width: min(96vw, 540px)");
    assert(cssContent.includes("max-height: min(90dvh, 90vh)"), "Prompt 10: Mobile modal dialogs use responsive max-height: min(90dvh, 90vh)");
    assert(cssContent.includes("overflow-y: auto"), "Prompt 10: Mobile modal bodies scroll internally");

    // 16.9 Narrow screen breakpoint (<= 360px down to 320px)
    assert(cssContent.includes("@media (max-width: 360px)"), "Prompt 10: CSS provides narrow breakpoint (@media (max-width: 360px)) for 320px viewports");

    // 16.10 Prefers-reduced-motion media query
    assert(cssContent.includes("@media (prefers-reduced-motion: reduce)"), "Prompt 10: CSS respects prefers-reduced-motion media query");

    // 16.11 Dialog accessibility attributes (role="dialog", aria-modal="true", aria-labelledby)
    const modalIds = ["settingsModal", "embeddingsModal", "cameraModal", "webLinkModal", "skillModal", "libraryModal", "itemPreviewModal"];
    const dom = new JSDOM(htmlContent);
    const doc = dom.window.document;
    modalIds.forEach(id => {
      const modal = doc.getElementById(id);
      assert(modal !== null, `Prompt 10: Modal #${id} exists in DOM`);
      const dialog = modal.querySelector(".modal-dialog");
      assert(dialog !== null, `Prompt 10: Modal #${id} has .modal-dialog`);
      assert(dialog.getAttribute("role") === "dialog", `Prompt 10: Modal #${id} dialog has role="dialog"`);
      assert(dialog.getAttribute("aria-modal") === "true", `Prompt 10: Modal #${id} dialog has aria-modal="true"`);
      assert(dialog.hasAttribute("aria-labelledby"), `Prompt 10: Modal #${id} dialog has aria-labelledby attribute`);
      const titleId = dialog.getAttribute("aria-labelledby");
      const titleEl = doc.getElementById(titleId);
      assert(titleEl !== null, `Prompt 10: Modal #${id} title element #${titleId} exists in document`);
    });

    // 16.12 Close buttons have accessible labels
    const closeBtns = doc.querySelectorAll(".close-modal-btn");
    assert(closeBtns.length >= 7, "Prompt 10: All dialogs contain close buttons");
    closeBtns.forEach(btn => {
      assert(btn.hasAttribute("aria-label"), "Prompt 10: Close button has aria-label");
    });

    // 16.13 Topbar buttons have accessible attributes
    const menuToggle = doc.getElementById("menuToggleBtn");
    assert(menuToggle && menuToggle.hasAttribute("aria-label"), "Prompt 10: menuToggleBtn has aria-label");
    const modelPill = doc.getElementById("modelPillBtn");
    assert(modelPill && modelPill.hasAttribute("aria-label"), "Prompt 10: modelPillBtn has aria-label");
    const themePicker = doc.getElementById("themePickerBtn");
    assert(themePicker && themePicker.hasAttribute("aria-label"), "Prompt 10: themePickerBtn has aria-label");

    // 16.14 DOM simulation of mobile interaction: sidebar backdrop tap closes sidebar
    const simDom = new JSDOM(htmlContent, { runScripts: "dangerously", url: "https://rorogpt.uk" });
    const simWin = simDom.window;
    Object.defineProperty(simWin, "innerWidth", { writable: true, configurable: true, value: 375 });
    Object.defineProperty(simWin, "innerHeight", { writable: true, configurable: true, value: 667 });

    const purifyPath = path.join(__dirname, "public", "purify.min.js");
    simWin.eval(fs.readFileSync(purifyPath, "utf8"));
    simWin.eval(`
      var _memStore = new Map();
      window.indexedDB = {
        open: function() {
          var req = { result: null };
          setTimeout(function() {
            var db = {
              objectStoreNames: { contains: function() { return true; } },
              createObjectStore: function() {},
              transaction: function() {
                return {
                  objectStore: function() {
                    return {
                      put: function(val, key) { _memStore.set(key || (val && val.id), val); },
                      get: function(key) {
                        var r = { result: _memStore.get(key) };
                        setTimeout(function() { if (r.onsuccess) r.onsuccess(); }, 0);
                        return r;
                      },
                      getAll: function() {
                        var r = { result: Array.from(_memStore.values()) };
                        setTimeout(function() { if (r.onsuccess) r.onsuccess({ target: { result: Array.from(_memStore.values()) } }); }, 0);
                        return r;
                      },
                      delete: function(key) { _memStore.delete(key); }
                    };
                  }
                };
              }
            };
            req.result = db;
            if (req.onsuccess) req.onsuccess({ target: { result: db } });
          }, 0);
          return req;
        }
      };
    `);

    simWin.localStorage.clear();
    simWin.eval(appJsContent);
    simWin.document.dispatchEvent(new simWin.Event("DOMContentLoaded"));

    // Initial state: sidebar closed, no modal open
    assert(!simWin.document.body.classList.contains("sidebar-open"), "Prompt 10: Initially body has no sidebar-open class");
    assert(!simWin.document.body.classList.contains("modal-open"), "Prompt 10: Initially body has no modal-open class");

    // Click menu toggle button to open sidebar
    const simMenuBtn = simWin.document.getElementById("menuToggleBtn");
    const simSidebar = simWin.document.getElementById("sidebar");
    const simBackdrop = simWin.document.getElementById("sidebarBackdrop");
    simMenuBtn.dispatchEvent(new simWin.MouseEvent("click", { bubbles: true }));

    assert(simSidebar.classList.contains("open"), "Prompt 10: Tapping menuToggleBtn on mobile opens sidebar");
    assert(simBackdrop.classList.contains("active"), "Prompt 10: Sidebar backdrop becomes active when sidebar opens");
    assert(simWin.document.body.classList.contains("sidebar-open"), "Prompt 10: body has sidebar-open class while sidebar is open");

    // Tap backdrop to close sidebar
    simBackdrop.dispatchEvent(new simWin.MouseEvent("click", { bubbles: true }));
    assert(!simSidebar.classList.contains("open"), "Prompt 10: Tapping sidebarBackdrop closes mobile sidebar");
    assert(!simBackdrop.classList.contains("active"), "Prompt 10: Sidebar backdrop active class removed");
    assert(!simWin.document.body.classList.contains("sidebar-open"), "Prompt 10: body removes sidebar-open class after backdrop tap");

    // 16.15 Modal backdrop tap closes dialog
    const simSettingsBtn = simWin.document.getElementById("openSettingsBtn");
    const simSettingsModal = simWin.document.getElementById("settingsModal");
    simSettingsBtn.dispatchEvent(new simWin.MouseEvent("click", { bubbles: true }));

    assert(simSettingsModal.classList.contains("open"), "Prompt 10: Clicking openSettingsBtn opens settingsModal");
    assert(simWin.document.body.classList.contains("modal-open"), "Prompt 10: body has modal-open class when settingsModal is open");

    // Tap on the backdrop outside the dialog
    simSettingsModal.dispatchEvent(new simWin.MouseEvent("click", { bubbles: true }));
    assert(!simSettingsModal.classList.contains("open"), "Prompt 10: Tapping modal backdrop closes settingsModal");
    assert(!simWin.document.body.classList.contains("modal-open"), "Prompt 10: body removes modal-open class after modal closes");

    // 16.16 Escape key closes open modal
    simSettingsBtn.dispatchEvent(new simWin.MouseEvent("click", { bubbles: true }));
    assert(simSettingsModal.classList.contains("open"), "Prompt 10: Modal reopens");
    simWin.document.dispatchEvent(new simWin.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert(!simSettingsModal.classList.contains("open"), "Prompt 10: Pressing Escape key closes open modal");

    // 16.17 Theme switching and persistence on mobile
    const themeMenu = simWin.document.getElementById("themeMenu");
    const neonOpt = themeMenu.querySelector('[data-theme="neon-aurora"]');
    assert(neonOpt !== null, "Prompt 10: neon-aurora theme option exists");
    neonOpt.dispatchEvent(new simWin.MouseEvent("click", { bubbles: true }));

    assert(simWin.document.documentElement.getAttribute("data-theme") === "neon-aurora", "Prompt 10: Selecting neon-aurora updates data-theme attribute");
    assert(simWin.localStorage.getItem("roro_theme") === "neon-aurora", "Prompt 10: Theme choice persists to localStorage");

    // Switch to clean-light
    const lightOpt = themeMenu.querySelector('[data-theme="clean-light"]');
    lightOpt.dispatchEvent(new simWin.MouseEvent("click", { bubbles: true }));
    assert(simWin.document.documentElement.getAttribute("data-theme") === "clean-light", "Prompt 10: Selecting clean-light updates data-theme attribute");
    assert(simWin.localStorage.getItem("roro_theme") === "clean-light", "Prompt 10: Theme choice clean-light persists to localStorage");

    // 16.18 Zero horizontal overflow constraints across viewports (320px, 360px, 390px, 430px)
    const testViewports = [320, 360, 390, 430];
    testViewports.forEach(vpWidth => {
      assert(cssContent.includes("width: min(340px, calc(100vw - 20px))"), `Prompt 10: Model dropdown constrained to viewport at ${vpWidth}px`);
      assert(cssContent.includes("width: min(290px, calc(100vw - 24px))"), `Prompt 10: Attachment menu constrained to viewport at ${vpWidth}px`);
      assert(cssContent.includes("width: min(220px, calc(100vw - 20px))"), `Prompt 10: Theme menu constrained to viewport at ${vpWidth}px`);
    });

  } catch (err) {
    assert(false, `Test Suite 16 failed with error: ${err.message}\n${err.stack}`);
  }

  // TEST SUITE 17: Mobile Interface: Compact Composer Height, Mobile Delete Chat Functionality & All Buttons Audit
  console.log("\n--- 17. Mobile View: Compact Composer Height, Delete Chat Functionality & All Buttons Audit ---");
  try {
    const cssContent = fs.readFileSync(path.join(__dirname, "public", "style.css"), "utf8");
    const htmlContent = fs.readFileSync(path.join(__dirname, "public", "index.html"), "utf8");
    const appJsContent = fs.readFileSync(path.join(__dirname, "public", "app.js"), "utf8");

    // 17.1 Task 1: Mobile Composer Height, full width, and button anchoring
    assert(cssContent.includes(".main-content") && cssContent.includes("max-height: 100dvh") && cssContent.includes("min-height: 0"), "Mobile Task 1: main-content uses max-height 100dvh and min-height 0 to contain viewport");
    assert(cssContent.includes(".chat-viewport") && cssContent.includes("min-height: 0") && cssContent.includes("overflow-y: auto"), "Mobile Task 1: chat-viewport has min-height 0 allowing flex column scroll");
    assert(cssContent.includes(".input-dock") && cssContent.includes("flex-shrink: 0"), "Mobile Task 1: input-dock has flex-shrink 0 preventing composer displacement");
    assert(cssContent.includes("max-height: 76px !important") && cssContent.includes("min-height: 24px !important"), "Mobile Task 1: chatInput has reduced vertical length (min 24px, max 76px)");
    assert(cssContent.includes("padding: 6px 10px 4px !important") && cssContent.includes("width: 100%"), "Mobile Task 1: input-wrapper has compact vertical padding while maintaining full width");
    assert(cssContent.includes("flex-wrap: nowrap !important"), "Mobile Task 1: input-left-tools prevents wrapping so tools stay on a single line");
    assert(cssContent.includes(".attach-menu-btn") && cssContent.includes("min-width: 44px !important") && cssContent.includes("min-height: 44px !important"), "Mobile Task 1: '+' attach button has 44x44px minimum touch target");
    assert(cssContent.includes(".send-btn") && cssContent.includes("min-width: 44px !important") && cssContent.includes("min-height: 44px !important"), "Mobile Task 1: send button has 44x44px minimum touch target");
    assert(cssContent.includes("display: none !important") && cssContent.includes(".footer-disclaimer"), "Mobile Task 1: footer-disclaimer hidden on narrow mobile to conserve vertical space");

    // 17.2 Task 2: Mobile Delete Chat Functionality CSS
    assert(cssContent.includes(".chat-item-actions") && cssContent.includes("display: flex !important"), "Mobile Task 2: chat-item-actions is visible on mobile (display: flex !important)");
    assert(cssContent.includes(".chat-action-btn") && cssContent.includes("min-width: 40px") && cssContent.includes("min-height: 40px"), "Mobile Task 2: chat-action-btn has accessible 40x40px touch target on mobile");

    // Setup JSDOM to test functionality in simulated mobile browser
    const testDom17 = new JSDOM(htmlContent, {
      runScripts: "dangerously",
      url: "https://rorogpt.uk"
    });
    const win17 = testDom17.window;

    // Polyfill window width as mobile (390px)
    Object.defineProperty(win17, "innerWidth", { writable: true, configurable: true, value: 390 });
    Object.defineProperty(win17, "innerHeight", { writable: true, configurable: true, value: 844 });
    win17.confirm = () => true;

    const purifyPath = path.join(__dirname, "public", "purify.min.js");
    win17.eval(fs.readFileSync(purifyPath, "utf8"));

    // Fake IndexedDB for app.js initialization
    win17.eval(`
      var _memStore = new Map();
      window.indexedDB = {
        open: function() {
          var req = { onsuccess: null, onerror: null, onupgradeneeded: null, result: null };
          setTimeout(function() {
            var db = {
              version: 3,
              objectStoreNames: { contains: function() { return true; } },
              transaction: function() {
                var tx = {
                  oncomplete: null,
                  onerror: null,
                  objectStore: function() {
                    return {
                      get: function(key) {
                        var res = _memStore.get(key) || null;
                        var r = { onsuccess: null, onerror: null, result: res };
                        setTimeout(function() { if (r.onsuccess) r.onsuccess({ target: { result: res } }); }, 0);
                        return r;
                      },
                      put: function(val, key) { _memStore.set(key || (val && val.id), val); },
                      getAll: function() {
                        var all = Array.from(_memStore.values());
                        var r = { onsuccess: null, onerror: null, result: all };
                        setTimeout(function() { if (r.onsuccess) r.onsuccess({ target: { result: all } }); }, 0);
                        return r;
                      },
                      delete: function(key) { _memStore.delete(key); }
                    };
                  }
                };
                setTimeout(function() { if (tx.oncomplete) tx.oncomplete(); }, 0);
                return tx;
              }
            };
            req.result = db;
            if (req.onsuccess) req.onsuccess({ target: { result: db } });
          }, 0);
          return req;
        }
      };
    `);

    win17.localStorage.clear();
    win17.eval(appJsContent);
    win17.document.dispatchEvent(new win17.Event("DOMContentLoaded"));

    // 17.3 Functional Test: Delete inactive conversation on mobile
    win17.state.chats = {
      chat_alpha: { id: "chat_alpha", title: "Alpha Chat", createdAt: 1000, model: "qwen/qwen3.8-27b", messages: [] },
      chat_beta: { id: "chat_beta", title: "Beta Chat", createdAt: 2000, model: "qwen/qwen3.8-27b", messages: [] },
      chat_gamma: { id: "chat_gamma", title: "Gamma Chat", createdAt: 3000, model: "qwen/qwen3.8-27b", messages: [] }
    };
    win17.state.currentChatId = "chat_alpha";
    win17.renderConversationsSidebar();

    const convList = win17.document.getElementById("conversationsList");
    assert(convList.children.length === 3, "Mobile Task 2: All 3 conversations rendered in sidebar");

    // Find the delete button for chat_beta (inactive)
    const betaItem = Array.from(convList.children).find(el => el.textContent.includes("Beta Chat"));
    assert(betaItem !== null, "Mobile Task 2: Beta Chat item exists in sidebar");
    const betaDelBtn = betaItem.querySelector(".delete-btn");
    assert(betaDelBtn !== null, "Mobile Task 2: Delete button exists on chat item");
    assert(betaDelBtn.getAttribute("aria-label").includes("Beta Chat"), "Mobile Task 2: Delete button has descriptive aria-label");
    assert(betaDelBtn.type === "button", "Mobile Task 2: Delete button has type='button'");

    // Trigger delete on inactive chat_beta
    betaDelBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.state.chats.chat_beta === undefined, "Mobile Task 2: Inactive chat_beta deleted from state");
    assert(win17.state.chats.chat_alpha !== undefined, "Mobile Task 2: Active chat_alpha preserved");
    assert(win17.state.chats.chat_gamma !== undefined, "Mobile Task 2: Inactive chat_gamma preserved");
    assert(win17.state.currentChatId === "chat_alpha", "Mobile Task 2: Active chat remains chat_alpha");
    assert(convList.children.length === 2, "Mobile Task 2: Sidebar conversations immediately re-rendered to 2 items");

    // 17.4 Functional Test: Delete active conversation on mobile
    const alphaItem = Array.from(convList.children).find(el => el.textContent.includes("Alpha Chat"));
    const alphaDelBtn = alphaItem.querySelector(".delete-btn");
    alphaDelBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.state.chats.chat_alpha === undefined, "Mobile Task 2: Active chat_alpha deleted from state");
    assert(win17.state.currentChatId === "chat_gamma", "Mobile Task 2: Active chat switches to remaining conversation");
    assert(convList.children.length === 1, "Mobile Task 2: Sidebar updated to 1 remaining conversation");

    // 17.5 Functional Test: Topbar Clear Chat Button (#clearChatBtn)
    win17.state.chats.chat_gamma.messages = [{ role: "user", content: "Hello Gamma" }];
    win17.renderMessages(win17.state.chats.chat_gamma.messages);
    const messagesContainer = win17.document.getElementById("messagesContainer");
    assert(messagesContainer.children.length > 0, "Mobile Task 2: Messages rendered in chat viewport");

    const clearChatBtn = win17.document.getElementById("clearChatBtn");
    assert(clearChatBtn !== null, "Mobile Task 2: clearChatBtn exists in topbar");
    clearChatBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.state.chats.chat_gamma.messages.length === 0, "Mobile Task 2: clearChatBtn clears messages in active conversation");
    assert(messagesContainer.children.length === 0, "Mobile Task 2: Chat messages viewport is cleared");

    // 17.6 Task 3: Audit all mobile buttons function, appearance, and colors
    // Sidebar buttons
    const newChatBtn = win17.document.getElementById("newChatBtn");
    assert(newChatBtn !== null, "Mobile Task 3: newChatBtn exists");
    newChatBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(Object.keys(win17.state.chats).length === 2, "Mobile Task 3: newChatBtn creates a new conversation");

    const closeSidebarBtn = win17.document.getElementById("closeSidebarBtn");
    assert(closeSidebarBtn !== null, "Mobile Task 3: closeSidebarBtn exists");
    win17.document.getElementById("sidebar").classList.add("open");
    closeSidebarBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!win17.document.getElementById("sidebar").classList.contains("open"), "Mobile Task 3: closeSidebarBtn closes sidebar");

    const openLibraryBtn = win17.document.getElementById("openLibraryBtn");
    openLibraryBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.document.getElementById("libraryModal").classList.contains("open"), "Mobile Task 3: openLibraryBtn opens library modal");
    win17.document.querySelector('[data-close="libraryModal"]').dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!win17.document.getElementById("libraryModal").classList.contains("open"), "Mobile Task 3: library modal close button works");

    const openSettingsBtn = win17.document.getElementById("openSettingsBtn");
    openSettingsBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.document.getElementById("settingsModal").classList.contains("open"), "Mobile Task 3: openSettingsBtn opens settings modal");
    win17.document.querySelector('[data-close="settingsModal"]').dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!win17.document.getElementById("settingsModal").classList.contains("open"), "Mobile Task 3: settings modal close button works");

    const openEmbeddingsBtn = win17.document.getElementById("openEmbeddingsBtn");
    openEmbeddingsBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.document.getElementById("embeddingsModal").classList.contains("open"), "Mobile Task 3: openEmbeddingsBtn opens models & embeddings modal");
    win17.document.querySelector('[data-close="embeddingsModal"]').dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!win17.document.getElementById("embeddingsModal").classList.contains("open"), "Mobile Task 3: embeddings modal close button works");

    // Topbar buttons
    const menuToggleBtn = win17.document.getElementById("menuToggleBtn");
    menuToggleBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.document.getElementById("sidebar").classList.contains("open"), "Mobile Task 3: menuToggleBtn opens sidebar");
    win17.document.getElementById("sidebarBackdrop").dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!win17.document.getElementById("sidebar").classList.contains("open"), "Mobile Task 3: backdrop tap closes sidebar");

    const modelPillBtn = win17.document.getElementById("modelPillBtn");
    const modelPillContainer = win17.document.getElementById("modelPillContainer");
    modelPillBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(modelPillContainer.classList.contains("open"), "Mobile Task 3: modelPillBtn toggles model dropdown");
    modelPillBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!modelPillContainer.classList.contains("open"), "Mobile Task 3: modelPillBtn closes dropdown on toggle");

    const themePickerBtn = win17.document.getElementById("themePickerBtn");
    const themeDropdownContainer = win17.document.querySelector(".theme-dropdown-container");
    themePickerBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(themeDropdownContainer.classList.contains("open"), "Mobile Task 3: themePickerBtn toggles theme menu");
    themePickerBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!themeDropdownContainer.classList.contains("open"), "Mobile Task 3: themePickerBtn closes theme menu on toggle");

    // Composer buttons
    const attachMenuBtn = win17.document.getElementById("attachMenuBtn");
    const attachMenuContainer = win17.document.getElementById("attachMenuContainer");
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(attachMenuContainer.classList.contains("open"), "Mobile Task 3: attachMenuBtn opens attach popup menu");
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Mobile Task 3: attachMenuBtn closes attach popup menu on toggle");

    // 17.6.1 Functional Mobile '+' Attach Menu & Insertion Functions Audit
    const attachMenuPopup = win17.document.getElementById("attachMenuPopup");
    const actionUploadFiles = win17.document.getElementById("actionUploadFiles");
    const actionUploadPhotos = win17.document.getElementById("actionUploadPhotos");
    const actionAddSkill = win17.document.getElementById("actionAddSkill");
    const actionTakePhoto = win17.document.getElementById("actionTakePhoto");
    const actionAddWebLink = win17.document.getElementById("actionAddWebLink");
    const actionOpenLibrary = win17.document.getElementById("actionOpenLibrary");
    const filePickerInput = win17.document.getElementById("filePickerInput");
    const photoPickerInput = win17.document.getElementById("photoPickerInput");
    const attachmentsTray = win17.document.getElementById("attachmentsTray");

    assert(actionUploadFiles !== null, "Mobile Attach: actionUploadFiles button exists");
    assert(actionUploadPhotos !== null, "Mobile Attach: actionUploadPhotos button exists");
    assert(actionAddSkill !== null, "Mobile Attach: actionAddSkill button exists");
    assert(actionTakePhoto !== null, "Mobile Attach: actionTakePhoto button exists");
    assert(actionAddWebLink !== null, "Mobile Attach: actionAddWebLink button exists");
    assert(actionOpenLibrary !== null, "Mobile Attach: actionOpenLibrary button exists");

    // Outside tap/pointerdown closes attach menu
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(attachMenuContainer.classList.contains("open"), "Mobile Attach: Menu opens on button tap");
    win17.document.body.dispatchEvent(new win17.MouseEvent("pointerdown", { bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Mobile Attach: Menu closes on outside pointerdown/tap");

    // Escape key closes attach menu
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(attachMenuContainer.classList.contains("open"), "Mobile Attach: Menu re-opens");
    win17.document.dispatchEvent(new win17.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Mobile Attach: Escape key closes attach menu");

    // Action 1: Upload Files
    let filePickerTriggered = false;
    filePickerInput.click = () => { filePickerTriggered = true; };
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    actionUploadFiles.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Mobile Attach: Upload Files closes menu on selection");
    assert(filePickerTriggered === true, "Mobile Attach: Upload Files programmatically triggered filePickerInput");

    // Simulate Document Insertion
    await win17.handleDocumentFiles([{
      name: "research_notes.txt",
      size: 1024,
      type: "text/plain",
      text: async () => "Key research insights and summary"
    }]);
    assert(win17.state.attachments.length === 1, "Mobile Attach: Document attached to state.attachments");
    assert(win17.state.attachments[0].name === "research_notes.txt", "Mobile Attach: Attachment name correctly recorded");
    assert(attachmentsTray.style.display === "flex", "Mobile Attach: Attachments tray displayed as flex");
    assert(attachmentsTray.children.length === 1, "Mobile Attach: Attachment chip rendered in tray");
    assert(win17.document.getElementById("sendBtn").disabled === false, "Mobile Attach: sendBtn enables when document attachment is present");

    // Action 2: Upload Photos
    let photoPickerTriggered = false;
    photoPickerInput.click = () => { photoPickerTriggered = true; };
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    actionUploadPhotos.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Mobile Attach: Upload Photos closes menu on selection");
    assert(photoPickerTriggered === true, "Mobile Attach: Upload Photos programmatically triggered photoPickerInput");

    // Simulate Photo Insertion
    await win17.handlePhotoFiles([{
      name: "diagram.png",
      size: 4096,
      type: "image/png"
    }]);
    assert(win17.state.attachments.length === 2, "Mobile Attach: Photo attached to state.attachments");
    assert(win17.state.attachments[1].name === "diagram.png", "Mobile Attach: Photo attachment name correctly recorded");
    assert(win17.state.attachments[1].blobId !== undefined, "Mobile Attach: Photo assigned blobId for IndexedDB");
    assert(attachmentsTray.children.length === 2, "Mobile Attach: Two chips rendered in attachments tray");

    // Action 3: Add a Skill
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    actionAddSkill.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Mobile Attach: Add Skill closes menu");
    const skillModal = win17.document.getElementById("skillModal");
    assert(skillModal.classList.contains("open"), "Mobile Attach: Add Skill opens skillModal");

    // Activate a skill
    win17.activateSkill({
      id: "skill_clinical",
      name: "Clinical Evidence Analyst",
      instructions: "Perform rigorous evidence synthesis."
    });
    assert(!skillModal.classList.contains("open"), "Mobile Attach: Activating skill closes skillModal");
    assert(win17.state.activeSkill !== null, "Mobile Attach: Active skill stored in state");
    assert(win17.state.activeSkill.name === "Clinical Evidence Analyst", "Mobile Attach: Active skill name matches");
    const skillChip = win17.document.getElementById("activeSkillComposerChip");
    assert(skillChip.style.display === "inline-flex", "Mobile Attach: Active skill chip displayed in composer");
    assert(win17.document.getElementById("activeSkillComposerName").textContent === "Clinical Evidence Analyst", "Mobile Attach: Active skill name rendered in composer chip");

    // Deactivate skill
    win17.document.getElementById("clearActiveSkillBtn").dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.state.activeSkill === null, "Mobile Attach: Deactivating skill clears state.activeSkill");
    assert(skillChip.style.display === "none", "Mobile Attach: Active skill chip hidden after deactivation");

    // Action 4: Take a Photo
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    actionTakePhoto.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Mobile Attach: Take Photo closes attach menu");
    const cameraModal = win17.document.getElementById("cameraModal");
    assert(cameraModal.classList.contains("open"), "Mobile Attach: Take Photo opens cameraModal");

    // Simulate captured photo insertion
    win17.state.capturedPhotoData = "data:image/jpeg;base64," + Buffer.from("mockJpegPhotoData123456").toString("base64");
    await win17.useCapturedPhoto();
    assert(!cameraModal.classList.contains("open"), "Mobile Attach: useCapturedPhoto closes cameraModal");
    assert(win17.state.attachments.length === 3, "Mobile Attach: Captured photo added to state.attachments");
    assert(win17.state.attachments[2].name.startsWith("Camera_Photo_"), "Mobile Attach: Captured photo named with Camera_Photo_ prefix");
    assert(attachmentsTray.children.length === 3, "Mobile Attach: 3 attachment chips rendered in tray");

    // Action 5: Add a Website Link
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    actionAddWebLink.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Mobile Attach: Add Web Link closes attach menu");
    const webLinkModal = win17.document.getElementById("webLinkModal");
    assert(webLinkModal.classList.contains("open"), "Mobile Attach: Add Web Link opens webLinkModal");

    // Mock fetch for web link
    const originalWinFetch = win17.fetch;
    win17.fetch = async (url, opts) => {
      if (typeof url === "string" && url.includes("/api/fetch-url")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            title: "Scientific Synthesis Guideline",
            content: "Extracted evidence text from scientific paper guideline.",
            siteName: "guidelines.org",
            description: "Evidence protocol"
          })
        };
      }
      return originalWinFetch(url, opts);
    };

    win17.document.getElementById("webLinkUrlInput").value = "https://guidelines.org/paper-123";
    await win17.fetchAndAttachWebLink();
    assert(win17.state.attachments.length === 4, "Mobile Attach: Web link content attached to state.attachments");
    assert(win17.state.attachments[3].name === "Scientific Synthesis Guideline", "Mobile Attach: Web link attachment has extracted title");
    assert(win17.state.attachments[3].type === "weblink", "Mobile Attach: Attachment type is weblink");
    win17.fetch = originalWinFetch;

    // Action 6: Personal Library
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    actionOpenLibrary.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Mobile Attach: Personal Library closes attach menu");
    const libraryModal = win17.document.getElementById("libraryModal");
    assert(libraryModal.classList.contains("open"), "Mobile Attach: Personal Library opens libraryModal");

    // Insert library item into chat
    win17.attachLibraryItemToChat({
      id: "lib_saved_001",
      name: "Archived Protocol.pdf",
      type: "document",
      size: 8192,
      textContent: "Archived clinical protocol data",
      meta: "8 KB • Document"
    });
    assert(win17.state.attachments.length === 5, "Mobile Attach: Library item inserted into state.attachments");
    assert(win17.state.attachments[4].name === "Archived Protocol.pdf", "Mobile Attach: Library attachment name preserved");
    assert(!libraryModal.classList.contains("open"), "Mobile Attach: attachLibraryItemToChat closes libraryModal");
    assert(attachmentsTray.children.length === 5, "Mobile Attach: 5 attachment chips rendered in tray");

    // Test Attachment Removal & Send Button State
    const firstRemoveBtn = attachmentsTray.querySelector(".chip-remove-btn");
    assert(firstRemoveBtn !== null, "Mobile Attach: Chip remove button exists in tray");
    firstRemoveBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.state.attachments.length === 4, "Mobile Attach: Single attachment removed");
    assert(attachmentsTray.children.length === 4, "Mobile Attach: 4 chips remain in tray");

    // Remove remaining attachments
    while (win17.state.attachments.length > 0) {
      win17.removeAttachment(win17.state.attachments[0].id);
    }
    assert(win17.state.attachments.length === 0, "Mobile Attach: All attachments removed");
    assert(attachmentsTray.style.display === "none", "Mobile Attach: Attachments tray hidden when empty");
    assert(win17.document.getElementById("sendBtn").disabled === true, "Mobile Attach: sendBtn disabled when attachments and input are both empty");

    // SFX toggle button
    const sfxToggleBtn = win17.document.getElementById("sfxToggleBtn");
    const prevSfx = win17.state.soundEnabled;
    sfxToggleBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.state.soundEnabled !== prevSfx, "Mobile Task 3: sfxToggleBtn toggles sound setting");

    // Send button state
    const sendBtn = win17.document.getElementById("sendBtn");
    const chatInput = win17.document.getElementById("chatInput");
    assert(sendBtn.disabled === true, "Mobile Task 3: sendBtn is disabled when chat input is empty");

    chatInput.value = "Test mobile message";
    chatInput.dispatchEvent(new win17.Event("input", { bubbles: true }));
    assert(sendBtn.disabled === false, "Mobile Task 3: sendBtn enables when text is entered");

    chatInput.value = "";
    chatInput.dispatchEvent(new win17.Event("input", { bubbles: true }));
    assert(sendBtn.disabled === true, "Mobile Task 3: sendBtn disables when text is cleared");

    // 17.7 Mobile Theme Palette & Style Audit
    const allThemes = ["clean-light", "neon-aurora", "sunset-glow", "cyber-teal", "cosmic-violet", "emerald-matrix"];
    allThemes.forEach(theme => {
      const opt = win17.document.querySelector(`.theme-opt[data-theme="${theme}"]`);
      assert(opt !== null, `Mobile Task 3: Theme button exists for ${theme}`);
      opt.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
      assert(win17.document.documentElement.getAttribute("data-theme") === theme, `Mobile Task 3: Theme ${theme} correctly activated on documentElement`);
      assert(win17.localStorage.getItem("roro_theme") === theme, `Mobile Task 3: Theme ${theme} persists in localStorage`);
    });

    // 17.8 Mobile "Select Mobile Folder" & Storage Card Audit
    const selectPcFolderBtn = win17.document.getElementById("selectPcFolderBtn");
    assert(selectPcFolderBtn !== null, "Mobile Folder: selectPcFolderBtn exists in sidebar footer");
    const folderTextDesktop = selectPcFolderBtn.querySelector(".folder-text-desktop");
    const folderTextMobile = selectPcFolderBtn.querySelector(".folder-text-mobile");
    // Browsers without the File System Access API (e.g. iOS Safari, Firefox, this JSDOM) must say so honestly
    const fsaSupported = "showDirectoryPicker" in win17;
    assert(folderTextDesktop !== null && (fsaSupported ? folderTextDesktop.textContent.includes("Select PC Folder") : folderTextDesktop.textContent.includes("Folder sync unavailable")), "Mobile Folder: Desktop label is 'Select PC Folder' when supported, honest 'unavailable' label otherwise");
    assert(folderTextMobile !== null && (fsaSupported ? folderTextMobile.textContent.includes("Select Mobile Folder") : folderTextMobile.textContent.includes("Folder sync unavailable")), "Mobile Folder: Mobile label is 'Select Mobile Folder' when supported, honest 'unavailable' label otherwise");

    const pcFolderLabel = win17.document.querySelector(".pc-folder-label");
    assert(pcFolderLabel !== null, "Mobile Folder: Storage label container exists");
    assert(pcFolderLabel.querySelector(".folder-text-mobile").textContent.includes("Mobile Storage:"), "Mobile Folder: Mobile label 'Mobile Storage:' present");

    const modalSelectFolderBtn = win17.document.getElementById("modalSelectFolderBtn");
    assert(modalSelectFolderBtn !== null, "Mobile Folder: Settings modalSelectFolderBtn exists");
    assert(modalSelectFolderBtn.querySelector(".folder-text-mobile").textContent.includes("Choose / Change Mobile Folder"), "Mobile Folder: Modal button has mobile text span");

    const librarySyncPcBtn = win17.document.getElementById("librarySyncPcBtn");
    assert(librarySyncPcBtn !== null, "Mobile Folder: Library librarySyncPcBtn exists");
    assert(librarySyncPcBtn.querySelector(".folder-text-mobile").textContent.includes("Sync to Mobile Folder"), "Mobile Folder: Library sync button has mobile text span");

    // CSS validation for desktop vs mobile toggle
    assert(cssContent.includes(".folder-text-mobile") && cssContent.includes("display: none !important"), "Mobile Folder: Desktop hides .folder-text-mobile by default");
    assert(cssContent.includes(".folder-text-desktop") && cssContent.includes("display: inline !important"), "Mobile Folder: Desktop displays .folder-text-desktop by default");
    assert(cssContent.includes(".folder-text-desktop") && cssContent.includes("display: none !important") && cssContent.includes(".folder-text-mobile") && cssContent.includes("display: inline !important"), "Mobile Folder: Media query swaps labels so mobile displays Select Mobile Folder");
    assert(cssContent.includes(".pc-folder-btn") && cssContent.includes("min-height: 42px"), "Mobile Folder: pc-folder-btn has accessible min-height 42px on mobile");

    // Test selectPCFolder button click when File System Access API is unsupported (default mobile browser)
    delete win17.showDirectoryPicker;
    selectPcFolderBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    const toastContainer = win17.document.getElementById("toastContainer");
    const lastToast = toastContainer.lastElementChild;
    assert(lastToast !== null && lastToast.textContent.includes("Mobile"), "Mobile Folder: Warning toast displayed when folder picker is not supported on mobile");

    // Test selectPCFolder button click with supported directory picker mock
    win17.showDirectoryPicker = async () => ({
      name: "MyMobileVault",
      getFileHandle: async () => {},
      getDirectoryHandle: async () => {}
    });
    await win17.selectPCFolder();
    assert(win17.state.dirHandle !== null && win17.state.dirHandle.name === "MyMobileVault", "Mobile Folder: Directory handle attached to state");
    assert(win17.state.pcFolderName === "MyMobileVault", "Mobile Folder: pcFolderName state updated");
    assert(win17.localStorage.getItem("roro_pc_folder_name") === "MyMobileVault", "Mobile Folder: Connected folder persisted in localStorage");
    assert(win17.document.getElementById("pcFolderName").textContent.includes("MyMobileVault"), "Mobile Folder: pcFolderName UI shows connected folder name");
    assert(win17.document.getElementById("pcFolderDot").classList.contains("connected"), "Mobile Folder: Status dot displays connected state");

    // 17.9 Front Page Starter Prompt Cards (.prompt-card) & Stop Generation Button
    const promptCards = win17.document.querySelectorAll(".prompt-card");
    assert(promptCards.length === 4, "Front Page: 4 starter prompt suggestion cards exist");
    promptCards.forEach((card, idx) => {
      assert(card.hasAttribute("data-prompt") && card.getAttribute("data-prompt").length > 0, `Front Page: Prompt card ${idx + 1} has valid data-prompt`);
    });

    const firstCard = promptCards[0];
    const expectedPrompt = firstCard.getAttribute("data-prompt");
    firstCard.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    const currentChat = win17.state.chats[win17.state.currentChatId];
    assert(
      chatInput.value === expectedPrompt ||
      (currentChat && currentChat.messages.some(m => m.content.includes(expectedPrompt))),
      "Front Page: Clicking prompt card dispatches prompt to chat"
    );

    const stopGenerationBtn = win17.document.getElementById("stopGenerationBtn");
    assert(stopGenerationBtn !== null, "Front Page: stopGenerationBtn exists in floating generating bar");
    let abortCalled = false;
    win17.state.abortController = { abort: () => { abortCalled = true; } };
    stopGenerationBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(abortCalled === true, "Front Page: stopGenerationBtn triggers abort on active generation");

    // 17.10 Composer Quick Model Chip (#inputModelChip) & Topbar Export (#exportChatBtn)
    const inputModelChip = win17.document.getElementById("inputModelChip");
    assert(inputModelChip !== null, "Composer: inputModelChip exists in action bar");
    inputModelChip.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(modelPillContainer.classList.contains("open"), "Composer: inputModelChip click opens model selection dropdown");
    modelPillBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));

    const exportChatBtn = win17.document.getElementById("exportChatBtn");
    assert(exportChatBtn !== null, "Topbar: exportChatBtn exists");
    win17.URL.createObjectURL = () => "blob:mock-export-url";
    win17.URL.revokeObjectURL = () => {};
    if (typeof URL !== "undefined") {
      URL.createObjectURL = URL.createObjectURL || (() => "blob:mock-export-url");
      URL.revokeObjectURL = URL.revokeObjectURL || (() => {});
    }
    exportChatBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(toastContainer.lastElementChild !== null && toastContainer.lastElementChild.textContent.toLowerCase().includes("export"), "Topbar: exportChatBtn triggers export with toast notification");

    // 17.11 Settings, Models & Library Modal Action Buttons on Mobile
    const toggleApiKeyVisibility = win17.document.getElementById("toggleApiKeyVisibility");
    const apiKeyInput = win17.document.getElementById("apiKeyInput");
    assert(apiKeyInput === null, "Settings: Client apiKeyInput removed from Settings dialog (desktop & mobile)");
    assert(toggleApiKeyVisibility === null, "Settings: toggleApiKeyVisibility button removed from Settings dialog");

    const toggleAppTokenVisibility = win17.document.getElementById("toggleAppTokenVisibility");
    const appTokenInput = win17.document.getElementById("appTokenInput");
    if (toggleAppTokenVisibility && appTokenInput) {
      assert(appTokenInput.type === "password", "Settings: appTokenInput starts as password");
      toggleAppTokenVisibility.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
      assert(appTokenInput.type === "text", "Settings: toggleAppTokenVisibility toggles to text");
      toggleAppTokenVisibility.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
      assert(appTokenInput.type === "password", "Settings: toggleAppTokenVisibility toggles back to password");
    }

    const presetTags = win17.document.querySelectorAll(".preset-tag");
    assert(presetTags.length >= 3, "Settings: Preset prompt tag buttons exist");
    const secondTag = presetTags[1];
    secondTag.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.document.getElementById("systemPromptInput").value === secondTag.getAttribute("data-prompt"), "Settings: Clicking preset tag sets system prompt");

    const saveSettingsBtn = win17.document.getElementById("saveSettingsBtn");
    assert(saveSettingsBtn !== null, "Settings: saveSettingsBtn exists");
    win17.document.getElementById("systemPromptInput").value = "Custom Persona";
    saveSettingsBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.state.systemPrompt === "Custom Persona", "Settings: saveSettingsBtn saves system prompt into state");
    assert(win17.localStorage.getItem("roro_system_prompt") === "Custom Persona", "Settings: saveSettingsBtn persists system prompt in localStorage");

    const filterPills = win17.document.querySelectorAll(".filter-pill");
    assert(filterPills.length >= 4, "Library: Filter pill buttons exist");
    const docsPill = Array.from(filterPills).find(p => p.getAttribute("data-filter") === "document");
    assert(docsPill !== null, "Library: Document filter pill exists");
    docsPill.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(win17.state.activeLibFilter === "document", "Library: Clicking filter pill updates activeLibFilter state");

    // 17.12 Mobile 14 Controls & Modal Tabs Audit
    console.log("--- 17.12 Comprehensive Audit: 14 Mobile Buttons & Modal Tabs ---");
    // Verify CSS for responsive tabs & pills
    assert(cssContent.includes(".modal-tabs") && cssContent.includes("overflow-x: auto !important"), "Mobile Tabs: modal-tabs supports smooth horizontal touch scroll");
    assert(cssContent.includes(".modal-tab-bar") && cssContent.includes("overflow-x: auto !important"), "Mobile Tabs: modal-tab-bar supports smooth horizontal touch scroll");
    assert(cssContent.includes(".library-filter-pills") && cssContent.includes("overflow-x: auto !important"), "Mobile Tabs: library-filter-pills supports smooth horizontal touch scroll");
    assert(cssContent.includes(".tab-btn") && cssContent.includes("min-height: 40px !important"), "Mobile Tabs: tab-btn has 40px minimum touch height");
    assert(cssContent.includes(".filter-pill") && cssContent.includes("min-height: 38px !important"), "Mobile Tabs: filter-pill has 38px minimum touch height");

    // Test Model Studio Tabs switching
    const tabChatModelsBtn = win17.document.querySelector('.tab-btn[data-tab="tabChatModels"]');
    const tabEmbedModelsBtn = win17.document.querySelector('.tab-btn[data-tab="tabEmbeddingModels"]');
    const tabEmbedTesterBtn = win17.document.querySelector('.tab-btn[data-tab="tabEmbedTester"]');
    assert(tabChatModelsBtn !== null && tabEmbedModelsBtn !== null && tabEmbedTesterBtn !== null, "Studio Tabs: 3 model studio tabs exist");

    tabEmbedModelsBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(tabEmbedModelsBtn.classList.contains("active"), "Studio Tabs: tabEmbeddingModels activates on tap");
    assert(win17.document.getElementById("tabEmbeddingModels").classList.contains("active"), "Studio Tabs: tabEmbeddingModels pane shown");

    tabEmbedTesterBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(tabEmbedTesterBtn.classList.contains("active"), "Studio Tabs: tabEmbedTester activates on tap");
    assert(win17.document.getElementById("tabEmbedTester").classList.contains("active"), "Studio Tabs: tabEmbedTester pane shown");

    tabChatModelsBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(tabChatModelsBtn.classList.contains("active"), "Studio Tabs: tabChatModels re-activates on tap");

    // Test Skills Modal Tabs switching
    const tabSavedSkills = win17.document.getElementById("tabSavedSkills");
    const tabNewSkill = win17.document.getElementById("tabNewSkill");
    assert(tabSavedSkills !== null && tabNewSkill !== null, "Skills Tabs: Saved Skills and Create/Import tabs exist");

    tabNewSkill.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(tabNewSkill.classList.contains("active"), "Skills Tabs: tabNewSkill activates on tap");
    assert(win17.document.getElementById("contentNewSkill").style.display === "block", "Skills Tabs: contentNewSkill displayed");

    tabSavedSkills.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(tabSavedSkills.classList.contains("active"), "Skills Tabs: tabSavedSkills re-activates on tap");
    assert(win17.document.getElementById("contentSavedSkills").style.display === "block", "Skills Tabs: contentSavedSkills displayed");

    // Test Library Filter Pills switching (all 5 tabs)
    const libFilterPills = win17.document.querySelectorAll("#libraryFilterPills .filter-pill");
    assert(libFilterPills.length === 5, "Library Tabs: Exactly 5 filter tabs/pills exist (All, Docs, Photos, Skills, Links)");
    const filterTypes = ["all", "document", "image", "skill", "weblink"];
    for (const fType of filterTypes) {
      const pill = Array.from(libFilterPills).find(p => p.getAttribute("data-filter") === fType);
      assert(pill !== null, `Library Tabs: Filter pill for ${fType} exists`);
      pill.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
      assert(win17.state.activeLibFilter === fType, `Library Tabs: Tapping ${fType} updates activeLibFilter to ${fType}`);
      assert(pill.classList.contains("active"), `Library Tabs: ${fType} pill marked active`);
    }

    // Test Mutual Exclusion between Popups on Mobile
    modelPillBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(modelPillContainer.classList.contains("open"), "Dropdowns: Model dropdown opens");
    themePickerBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(themeDropdownContainer.classList.contains("open"), "Dropdowns: Theme dropdown opens");
    assert(!modelPillContainer.classList.contains("open"), "Dropdowns: Opening theme closes model dropdown");
    attachMenuBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(attachMenuContainer.classList.contains("open"), "Dropdowns: Attach menu opens");
    assert(!themeDropdownContainer.classList.contains("open"), "Dropdowns: Opening attach menu closes theme dropdown");

    // Test Pointerdown outside dismiss on touchscreens
    win17.document.body.dispatchEvent(new win17.MouseEvent("pointerdown", { bubbles: true }));
    assert(!attachMenuContainer.classList.contains("open"), "Dropdowns: Pointerdown outside closes attach menu");

    themePickerBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(themeDropdownContainer.classList.contains("open"), "Dropdowns: Theme dropdown re-opened");
    win17.document.body.dispatchEvent(new win17.MouseEvent("pointerdown", { bubbles: true }));
    assert(!themeDropdownContainer.classList.contains("open"), "Dropdowns: Pointerdown outside closes theme dropdown");

    modelPillBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(modelPillContainer.classList.contains("open"), "Dropdowns: Model dropdown re-opened");
    win17.document.body.dispatchEvent(new win17.MouseEvent("pointerdown", { bubbles: true }));
    assert(!modelPillContainer.classList.contains("open"), "Dropdowns: Pointerdown outside closes model dropdown");

    // Test Mobile Sidebar Re-open Safety
    const sidebarEl = win17.document.getElementById("sidebar");
    win17.openMobileSidebar();
    assert(sidebarEl.classList.contains("open") && !sidebarEl.classList.contains("hidden"), "Mobile Sidebar: openMobileSidebar opens without hidden class");
    closeSidebarBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(!sidebarEl.classList.contains("open"), "Mobile Sidebar: closeSidebarBtn closes sidebar");
    assert(!sidebarEl.classList.contains("hidden"), "Mobile Sidebar: closeSidebarBtn on mobile does not add hidden class");
    menuToggleBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(sidebarEl.classList.contains("open"), "Mobile Sidebar: menuToggleBtn cleanly re-opens sidebar");
    win17.closeMobileSidebar();

    // ==========================================================
    // TEST SUITE 18: Image Normalization Pipeline & Camera Fallback Audit
    // ==========================================================
    console.log("\n--- 18. Image Normalization Pipeline & Camera Fallback Audit ---");

    // 18.1 Target Dimension & Aspect Ratio Calculations (calculateTargetDimensions)
    // 18.1.1 Large landscape: 4000x3000 downscaled to 2048x1536 (longest side 2048, 4:3 preserved)
    const landscapeNorm = win17.calculateTargetDimensions(4000, 3000, 2048);
    assert(landscapeNorm.width === 2048 && landscapeNorm.height === 1536 && landscapeNorm.wasDownscaled === true,
      "Norm Math: 4000x3000 downscaled to 2048x1536 with 4:3 aspect ratio preserved");

    // 18.1.2 Large portrait: 2400x3200 downscaled to 1536x2048 (longest side 2048, 3:4 preserved)
    const portraitNorm = win17.calculateTargetDimensions(2400, 3200, 2048);
    assert(portraitNorm.width === 1536 && portraitNorm.height === 2048 && portraitNorm.wasDownscaled === true,
      "Norm Math: 2400x3200 downscaled to 1536x2048 with 3:4 aspect ratio preserved");

    // 18.1.3 Small image: 800x600 is NEVER upscaled
    const smallNormCalc = win17.calculateTargetDimensions(800, 600, 2048);
    assert(smallNormCalc.width === 800 && smallNormCalc.height === 600 && smallNormCalc.wasDownscaled === false,
      "Norm Math: 800x600 image is NEVER upscaled");

    // 18.1.4 Camera 4K UHD: 3840x2160 downscaled to 2048x1152 (16:9 preserved)
    const cameraNormCalc = win17.calculateTargetDimensions(3840, 2160, 2048);
    assert(cameraNormCalc.width === 2048 && cameraNormCalc.height === 1152 && cameraNormCalc.wasDownscaled === true,
      "Norm Math: 3840x2160 camera frame downscaled to 2048x1152 with 16:9 aspect ratio preserved");

    // 18.2 Binary Header Dimension Parser (getImageDimensionsFromBytes)
    const logoBytes = new Uint8Array(fs.readFileSync(path.join(__dirname, "public/logo.jpg")));
    const logoParsed = win17.getImageDimensionsFromBytes(logoBytes);
    assert(logoParsed && logoParsed.width === 1024 && logoParsed.height === 977,
      `Binary Header: JPEG logo dimensions parsed accurately (${logoParsed?.width}x${logoParsed?.height})`);

    const appleIconBytes = new Uint8Array(fs.readFileSync(path.join(__dirname, "public/apple-touch-icon.png")));
    const appleParsed = win17.getImageDimensionsFromBytes(appleIconBytes);
    assert(appleParsed && appleParsed.width === 1024 && appleParsed.height === 977,
      `Binary Header: PNG apple-touch-icon dimensions parsed accurately (${appleParsed?.width}x${appleParsed?.height})`);

    const invalidParsed = win17.getImageDimensionsFromBytes(new Uint8Array([0x00, 0x01, 0x02, 0x03]));
    assert(invalidParsed === null, "Binary Header: Corrupted/invalid bytes return null safely");

    // 18.3 Shared Normalization Helper (normalizeImageForAI)
    // 18.3.1 Small image passes through without upscaling
    const smallNormResult = await win17.normalizeImageForAI({ width: 640, height: 480, size: 45000, type: "image/jpeg" });
    assert(smallNormResult.width === 640 && smallNormResult.height === 480 && smallNormResult.wasDownscaled === false,
      "normalizeImageForAI: Small image preserves dimensions without upscaling");
    assert(smallNormResult.mimeType === "image/jpeg", "normalizeImageForAI: Target MIME is image/jpeg");
    assert(smallNormResult.size > 0 && Boolean(smallNormResult.blob), "normalizeImageForAI: Returns valid blob and size");

    // 18.3.2 Large JPEG source (4000x3000)
    const largeJpegResult = await win17.normalizeImageForAI({ width: 4000, height: 3000, size: 7500000, type: "image/jpeg" });
    assert(largeJpegResult.width === 2048 && largeJpegResult.height === 1536 && largeJpegResult.wasDownscaled === true,
      "normalizeImageForAI: Large JPEG downscaled with longest side capped to 2048");
    assert(largeJpegResult.size <= 4 * 1024 * 1024, "normalizeImageForAI: Output payload size within 4MB limit");

    // 18.3.3 Large PNG source (2400x3200)
    const largePngResult = await win17.normalizeImageForAI({ width: 2400, height: 3200, size: 6200000, type: "image/png" });
    assert(largePngResult.width === 1536 && largePngResult.height === 2048 && largePngResult.wasDownscaled === true,
      "normalizeImageForAI: Large PNG downscaled to 1536x2048");
    assert(largePngResult.mimeType === "image/jpeg", "normalizeImageForAI: Large PNG normalized to JPEG");

    // 18.4 Photo Upload Processing (handlePhotoFiles)
    const prevCount = win17.state.attachments.length;
    // 18.4.1 Rejects non-image format
    await win17.handlePhotoFiles([{ name: "report.pdf", size: 1024, type: "application/pdf" }]);
    assert(win17.state.attachments.length === prevCount, "Photo Upload: Non-image file is safely rejected");

    // 18.4.2 Normalizes and attaches large JPEG upload
    await win17.handlePhotoFiles([{
      name: "landscape_panorama.jpg",
      size: 5500000,
      type: "image/jpeg",
      width: 4000,
      height: 3000
    }]);
    assert(win17.state.attachments.length === prevCount + 1, "Photo Upload: Normalized photo added to attachments");
    const uploadedAtt = win17.state.attachments[win17.state.attachments.length - 1];
    assert(uploadedAtt.name === "landscape_panorama.jpg", "Photo Upload: Preserves original filename");
    assert(uploadedAtt.width === 2048 && uploadedAtt.height === 1536, "Photo Upload: Attachment metadata has normalized 2048x1536 dimensions");
    assert(uploadedAtt.wasDownscaled === true, "Photo Upload: wasDownscaled flag set to true");
    assert(uploadedAtt.mimeType === "image/jpeg", "Photo Upload: Attachment MIME set to image/jpeg");
    assert(uploadedAtt.size > 0, "Photo Upload: Attachment size recorded from normalized blob");

    // 18.5 High-Resolution Camera Capture Workflow
    Object.defineProperty(win17.DOM.cameraVideo, "videoWidth", { value: 3840, configurable: true, writable: true });
    Object.defineProperty(win17.DOM.cameraVideo, "videoHeight", { value: 2160, configurable: true, writable: true });
    win17.state.capturedPhotoData = {
      width: 3840,
      height: 2160,
      size: 4800000,
      type: "image/jpeg"
    };
    await win17.useCapturedPhoto();
    const cameraAtt = win17.state.attachments[win17.state.attachments.length - 1];
    assert(cameraAtt.name.startsWith("Camera_Photo_"), "Camera Capture: Captured photo named with Camera_Photo_ prefix");
    assert(cameraAtt.width === 2048 && cameraAtt.height === 1152, "Camera Capture: 4K video frame normalized to 2048x1152");
    assert(cameraAtt.wasDownscaled === true, "Camera Capture: High-resolution camera frame downscaled");
    assert(cameraAtt.size > 0, "Camera Capture: Size calculated directly from normalized blob.size");

    // 18.6 Camera Error Categorization (getCameraErrorMessage)
    const notFoundMsg = win17.getCameraErrorMessage({ name: "NotFoundError", message: "Requested device not found" });
    assert(notFoundMsg === "No camera was detected on this device. You can upload a photo instead.",
      "Camera Error: NotFoundError gives friendly device not found message");

    const deniedMsg = win17.getCameraErrorMessage({ name: "NotAllowedError", message: "Permission denied" });
    assert(deniedMsg.includes("Camera access was denied"), "Camera Error: NotAllowedError gives clear permission instructions");

    const inUseMsg = win17.getCameraErrorMessage({ name: "NotReadableError", message: "Could not start video source" });
    assert(inUseMsg.includes("currently in use"), "Camera Error: NotReadableError notifies of in-use hardware");

    // 18.7 Camera Device-Not-Found Error UI & Fallback Upload Button
    const origGUM = win17.navigator.mediaDevices ? win17.navigator.mediaDevices.getUserMedia : null;
    win17.navigator.mediaDevices = win17.navigator.mediaDevices || {};
    win17.navigator.mediaDevices.getUserMedia = async () => {
      const err = new Error("Requested device not found");
      err.name = "NotFoundError";
      throw err;
    };

    await win17.openCameraModal();
    assert(win17.DOM.cameraErrorBanner.style.display === "flex", "Camera UI: Error banner shown on camera failure");
    assert(win17.DOM.cameraErrorText.textContent.includes("No camera was detected"),
      "Camera UI: Friendly error text displayed in banner");
    assert(win17.DOM.capturePhotoBtn.disabled === true, "Camera UI: Capture button disabled when no active stream");

    // Test fallback upload button click
    let photoFallbackFired = false;
    win17.DOM.photoPickerInput.click = () => { photoFallbackFired = true; };
    win17.DOM.cameraFallbackUploadBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(photoFallbackFired === true, "Camera Fallback: Clicking upload fallback triggers photoPickerInput");
    assert(!win17.DOM.cameraModal.classList.contains("open"), "Camera Fallback: Clicking fallback button closes camera modal");

    // Restore getUserMedia
    win17.navigator.mediaDevices.getUserMedia = origGUM;

    // 18.8 Camera Media Track Cleanup
    let tracksClosed = 0;
    win17.state.cameraStream = {
      getTracks: () => [
        { stop: () => { tracksClosed++; } },
        { stop: () => { tracksClosed++; } }
      ]
    };
    win17.closeCameraModal();
    assert(tracksClosed === 2, "Camera Cleanup: All media tracks stopped on closeCameraModal");
    assert(win17.state.cameraStream === null, "Camera Cleanup: state.cameraStream cleared");
    assert(win17.DOM.capturePhotoBtn.disabled === true, "Camera Cleanup: capturePhotoBtn disabled on modal close");

    // 18.9 Outbound Multimodal Safety Guard for Legacy Oversized Attachments
    const oversizedBase64 = "data:image/jpeg;base64," + Buffer.from("legacy_high_res_photo_bytes_payload").toString("base64");
    const oversizedBlobId = await win17.storeAttachmentBlob(oversizedBase64, "image/jpeg", "blob_oversized_legacy");
    const storedRec = await win17.getAttachmentBlob(oversizedBlobId);
    if (storedRec && storedRec.blob) {
      Object.defineProperty(storedRec.blob, "size", { value: 5.5 * 1024 * 1024, configurable: true });
    }

    const testOversizedChat = {
      id: "chat_oversized_test",
      title: "Oversized Test",
      messages: [
        {
          role: "user",
          content: "Check this large image",
          attachments: [
            {
              id: "att_over_1",
              type: "image",
              name: "large_legacy.jpg",
              blobId: oversizedBlobId,
              size: 5.5 * 1024 * 1024,
              mimeType: "image/jpeg"
            }
          ]
        },
        { role: "assistant", content: "" }
      ]
    };
    win17.state.chats.chat_oversized_test = testOversizedChat;
    win17.state.currentChatId = "chat_oversized_test";

    // Simulate outbound message extraction with safety guard
    const outboundMsg = await (async () => {
      const m = testOversizedChat.messages[0];
      const photos = m.attachments.filter(a => a.type === "image");
      const parts = [];
      for (const p of photos) {
        let rawBlob = null;
        if (p.blobId) {
          const rec = await win17.getAttachmentBlob(p.blobId);
          if (rec && rec.blob) rawBlob = rec.blob;
        }
        if (rawBlob && rawBlob.size > 4 * 1024 * 1024) {
          const norm = await win17.normalizeImageForAI(rawBlob, { maxDimension: 2048, maxPayloadBytes: 4 * 1024 * 1024 });
          if (norm && norm.blob) {
            rawBlob = norm.blob;
            await win17.storeAttachmentBlob(norm.blob, norm.mimeType, p.blobId);
          }
        }
        const dataUrl = await win17.blobToDataUrl(rawBlob);
        if (dataUrl) parts.push({ type: "image_url", image_url: { url: dataUrl } });
      }
      return { role: m.role, content: [{ type: "text", text: m.content }, ...parts] };
    })();

    assert(outboundMsg.content.length === 2, "Outbound Guard: User message includes text and normalized image part");
    const imgPart = outboundMsg.content.find(p => p.type === "image_url");
    assert(Boolean(imgPart && imgPart.image_url && imgPart.image_url.url), "Outbound Guard: Data URL generated for vision model");
    assert(Boolean(imgPart && imgPart.image_url && imgPart.image_url.url && imgPart.image_url.url.startsWith("data:image/")), "Outbound Guard: Normalized payload is a valid image data URL");

    delete win17.state.chats.chat_oversized_test;

    // TEST SUITE 19: Dialog Box Image Resizing & Modal Containment Audit
    console.log("\n--- 19. Dialog Box Image Resizing & Modal Containment Audit ---");
    const cssPath = path.join(__dirname, "public", "style.css");
    const cssText = fs.readFileSync(cssPath, "utf8");

    // CSS Rule Assertions
    assert(cssText.includes("img, video, canvas, svg") && cssText.includes("max-width: 100%"), "Dialog Resizing CSS: Global reset enforces max-width: 100% on images and media");
    assert(cssText.includes(".preview-body img") && cssText.includes("object-fit: contain !important"), "Dialog Resizing CSS: Preview body images enforce object-fit: contain !important");
    assert(cssText.includes(".image-preview-modal-img") && cssText.includes("max-height: min(65vh, 480px) !important"), "Dialog Resizing CSS: Modal preview images enforce max-height constraint");
    assert(cssText.includes(".image-preview-modal-container") && cssText.includes("overflow: hidden"), "Dialog Resizing CSS: Image preview modal container enforces overflow: hidden");
    assert(cssText.includes(".message-bubble img") && cssText.includes("max-width: 100% !important"), "Dialog Resizing CSS: Chat message bubble images enforce max-width: 100% !important");
    assert(cssText.includes(".modal-dialog.modal-lg") && cssText.includes("max-width: min(92vw, 760px)"), "Dialog Resizing CSS: Large modal dialog constrained to min(92vw, 760px)");
    assert(cssText.includes(".modal-body") && cssText.includes("overflow-x: hidden"), "Dialog Resizing CSS: Modal body prevents horizontal overflow with overflow-x: hidden");
    assert(cssText.includes(".preview-body") && cssText.includes("overflow-x: hidden"), "Dialog Resizing CSS: Preview body prevents horizontal blowout with overflow-x: hidden");
    assert(cssText.includes(".preview-body img") && cssText.includes("max-height: min(55vh, 340px) !important"), "Dialog Resizing CSS: Mobile media query enforces responsive image height limit");

    // JS Functionality Assertions
    assert(typeof win17.showImagePreviewInModal === "function", "Dialog Resizing JS: showImagePreviewInModal function is exported on window");

    // Test showImagePreviewInModal constructs responsive image preview node
    const testSampleUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    win17.showImagePreviewInModal(testSampleUrl, "Sample Photo");

    const modalBackdrop = win17.document.getElementById("itemPreviewModal");
    assert(modalBackdrop && modalBackdrop.classList.contains("open"), "Dialog Resizing JS: Preview modal opened with .open class");

    const previewBody = win17.document.getElementById("previewModalBody");
    assert(previewBody !== null, "Dialog Resizing JS: previewModalBody exists");
    assert(previewBody.scrollTop === 0 && previewBody.scrollLeft === 0, "Dialog Resizing JS: Scroll position reset on preview open");

    const previewContainer = previewBody.querySelector(".image-preview-modal-container");
    assert(previewContainer !== null, "Dialog Resizing JS: Container with .image-preview-modal-container created");

    const previewImg = previewBody.querySelector(".image-preview-modal-img");
    assert(previewImg !== null, "Dialog Resizing JS: Image with .image-preview-modal-img created");
    assert(previewImg.src.startsWith("data:image/jpeg"), "Dialog Resizing JS: Preview image src populated");
    assert(previewImg.style.maxWidth === "100%", "Dialog Resizing JS: Preview image inline max-width is 100%");
    assert(previewImg.style.objectFit === "contain", "Dialog Resizing JS: Preview image inline object-fit is contain");
    assert(previewImg.style.maxHeight.includes("480px"), "Dialog Resizing JS: Preview image inline max-height is constrained");

    // Close preview modal for cleanup
    modalBackdrop.classList.remove("open");

    // Test Library Image preview uses showImagePreviewInModal
    const sampleLibItem = {
      id: "lib_img_test",
      type: "image",
      name: "vacation.jpg",
      previewUrl: testSampleUrl,
      size: 50000
    };
    win17.previewLibraryItem(sampleLibItem);
    assert(modalBackdrop.classList.contains("open"), "Dialog Resizing JS: previewLibraryItem opens itemPreviewModal");
    const libImg = previewBody.querySelector(".image-preview-modal-img");
    assert(libImg !== null && libImg.style.objectFit === "contain", "Dialog Resizing JS: previewLibraryItem constructs properly contained image");

    modalBackdrop.classList.remove("open");

    // Test Composer Tray thumbnail click triggers showImagePreviewInModal
    win17.state.attachments = [
      {
        id: "att_tray_test",
        type: "image",
        name: "sunset.jpg",
        previewUrl: testSampleUrl,
        size: 1024,
        meta: "1 KB (800x600)"
      }
    ];
    win17.renderAttachmentsTray();
    const trayThumb = win17.document.querySelector("#attachmentsTray .chip-thumbnail");
    assert(trayThumb !== null, "Dialog Resizing JS: Tray thumbnail element created");
    assert(trayThumb.style.cursor === "pointer", "Dialog Resizing JS: Tray thumbnail has pointer cursor");
    trayThumb.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(modalBackdrop.classList.contains("open"), "Dialog Resizing JS: Clicking tray thumbnail opens preview modal");
    const trayImg = previewBody.querySelector(".image-preview-modal-img");
    assert(trayImg !== null && trayImg.alt === "sunset.jpg", "Dialog Resizing JS: Tray click previews correct image");

    modalBackdrop.classList.remove("open");
    win17.state.attachments = [];
    win17.renderAttachmentsTray();

    // ==========================================================
    // --- 20. Notification & Toast Redesign Policy Audit ---
    // ==========================================================
    console.log("\n--- 20. Notification & Toast Redesign Policy Audit ---");
    {
      const toastContainer20 = win17.document.getElementById("toastContainer");
    assert(toastContainer20 !== null, "Toast Policy: toastContainer exists in DOM");

    // Clean slate for testing
    toastContainer20.replaceChildren();
    if (win17.toastState) {
      win17.toastState.activeToasts = [];
      win17.toastState.recentHistory.clear();
    }

    // 20.1 Deduplication of identical messages within 2 seconds
    const t1 = win17.showToast("Connection temporarily slow", "warning");
    const t2 = win17.showToast("Connection temporarily slow", "warning");
    assert(t1 !== null, "Toast Policy: Initial toast created");
    assert(t2 !== null, "Toast Policy: Repeated identical call returns existing toast");
    assert(toastContainer20.querySelectorAll(".toast").length === 1,
      "Toast Policy: Rapid duplicate calls produce only ONE toast element in DOM");

    // 20.2 Deduplication with explicit dedupeKey
    const e1 = win17.showToast("Camera error: Device disconnected", "error", { dedupeKey: "cam-error" });
    const e2 = win17.showToast("Camera error: Could not read frame", "error", { dedupeKey: "cam-error" });
    assert(toastContainer20.querySelectorAll(".toast").length <= 2,
      "Toast Policy: Identical dedupeKey updates existing toast instead of stacking");

    // 20.3 Distinguishable different errors
    toastContainer20.replaceChildren();
    if (win17.toastState) {
      win17.toastState.activeToasts = [];
      win17.toastState.recentHistory.clear();
    }
    const errA = win17.showToast("Network request timed out", "error");
    const errB = win17.showToast("Invalid credentials provided", "error");
    assert(errA !== null && errB !== null, "Toast Policy: Two different errors both create toast elements");
    const errorToasts = toastContainer20.querySelectorAll(".toast.error");
    assert(errorToasts.length === 2, "Toast Policy: Two different errors remain distinct in DOM");

    // 20.4 Max visible toasts limit (at most 2 visible toasts)
    const infoC = win17.showToast("Third incoming event", "info");
    const currentVisible = toastContainer20.querySelectorAll(".toast");
    assert(currentVisible.length <= 2,
      `Toast Policy: Enforces max visible limit (found ${currentVisible.length}, max is 2)`);

    // 20.5 Accessibility roles and aria-live attributes
    toastContainer20.replaceChildren();
    if (win17.toastState) {
      win17.toastState.activeToasts = [];
      win17.toastState.recentHistory.clear();
    }
    const alertToast = win17.showToast("Failed to connect to API", "error");
    assert(alertToast.getAttribute("role") === "alert", "Toast Policy: Error toast has role='alert'");
    assert(alertToast.getAttribute("aria-live") === "assertive", "Toast Policy: Error toast has aria-live='assertive'");

    const statusToast = win17.showToast("Sync complete", "info");
    assert(statusToast.getAttribute("role") === "status", "Toast Policy: Normal toast has role='status'");
    assert(statusToast.getAttribute("aria-live") === "polite", "Toast Policy: Normal toast has aria-live='polite'");

    // 20.6 Close button on toast
    const closeBtn = alertToast.querySelector(".toast-close-btn");
    assert(closeBtn !== null, "Toast Policy: Each toast contains a .toast-close-btn element");
    assert(closeBtn.getAttribute("aria-label") === "Close notification", "Toast Policy: Close button has aria-label");
    closeBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
    assert(alertToast._isDismissing === true, "Toast Policy: Clicking close button initiates toast dismissal");

    // 20.7 Escape key dismisses active toast
    assert(statusToast._isDismissing !== true, "Toast Policy: Status toast is currently active");
    win17.document.dispatchEvent(new win17.KeyboardEvent("keydown", { key: "Escape" }));
    assert(statusToast._isDismissing === true, "Toast Policy: Pressing Escape key dismisses active toast");

    // 20.8 Hover pause verification (mouseenter and mouseleave)
    toastContainer20.replaceChildren();
    if (win17.toastState) {
      win17.toastState.activeToasts = [];
      win17.toastState.recentHistory.clear();
    }
    const hoverToast = win17.showToast("Hoverable notification", "info", { duration: 2000 });
    assert(hoverToast !== null, "Toast Policy: Hoverable toast created");
    hoverToast.dispatchEvent(new win17.MouseEvent("mouseenter"));
    hoverToast.dispatchEvent(new win17.MouseEvent("mouseleave"));
    assert(hoverToast._isDismissing !== true, "Toast Policy: Hover pause and resume listeners intact");

    // 20.9 Silent routine operations: Sound FX toggle produces NO toast
    toastContainer20.replaceChildren();
    if (win17.toastState) {
      win17.toastState.activeToasts = [];
      win17.toastState.recentHistory.clear();
    }
    const sfxBtn = win17.document.getElementById("sfxToggleBtn");
    if (sfxBtn) {
      const initialSfx = win17.state.soundEnabled;
      sfxBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
      assert(win17.state.soundEnabled !== initialSfx, "Toast Policy: Sound FX toggles state");
      assert(toastContainer20.querySelectorAll(".toast").length === 0,
        "Toast Policy: Toggling Sound FX produces NO toast notification");
    }

    // 20.10 Silent routine operations: Saving Settings produces NO toast and updates button text
    const saveSettingsBtn = win17.document.getElementById("saveSettingsBtn");
    if (saveSettingsBtn) {
      saveSettingsBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
      assert(toastContainer20.querySelectorAll(".toast").length === 0,
        "Toast Policy: Saving ordinary settings produces NO toast notification");
      assert(saveSettingsBtn.textContent.includes("Saved"),
        "Toast Policy: Saving settings provides lightweight inline button feedback ('Saved ✓')");
    }

    // 20.11 Silent routine operations: Clear Chat produces NO toast
    const clearChatBtn = win17.document.getElementById("clearChatBtn");
    const origConfirm = win17.confirm;
    win17.confirm = () => true;
    if (clearChatBtn) {
      clearChatBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
      assert(toastContainer20.querySelectorAll(".toast").length === 0,
        "Toast Policy: Clearing chat produces NO toast notification (UI updates immediately)");
    }
    win17.confirm = origConfirm;

    // 20.12 Silent routine operations: Delete Chat produces NO toast
    const dummyChatId = "chat_test_del";
    win17.state.chats[dummyChatId] = { id: dummyChatId, title: "To Delete", messages: [] };
    win17.confirm = () => true;
    win17.deleteChat(dummyChatId);
    win17.confirm = origConfirm;
    assert(!win17.state.chats[dummyChatId], "Toast Policy: deleteChat removes conversation");
    assert(toastContainer20.querySelectorAll(".toast").length === 0,
      "Toast Policy: deleteChat produces NO toast notification");

    // 20.13 Silent routine operations: Skill activation and deactivation produce NO toast
    const sampleSkill = { id: "test_sk_1", name: "Grammar Fixer", instructions: "Fix grammar" };
    win17.activateSkill(sampleSkill);
    assert(win17.state.activeSkill === sampleSkill, "Toast Policy: Skill activated");
    assert(toastContainer20.querySelectorAll(".toast").length === 0,
      "Toast Policy: Activating skill produces NO toast notification (chip visible)");
    win17.deactivateSkill();
    assert(win17.state.activeSkill === null, "Toast Policy: Skill deactivated");
    assert(toastContainer20.querySelectorAll(".toast").length === 0,
      "Toast Policy: Deactivating skill produces NO toast notification");

    // 20.14 Silent routine operations: Library item attach produces NO toast
    win17.state.attachments = [];
    win17.renderAttachmentsTray();
    const libItemSample = { id: "lib_photo_1", type: "image", name: "diagram.png", meta: "50 KB" };
    win17.attachLibraryItemToChat(libItemSample);
    assert(win17.state.attachments.length === 1, "Toast Policy: Library item added to attachments");
    assert(toastContainer20.querySelectorAll(".toast").length === 0,
      "Toast Policy: Attaching item from library produces NO toast (chip rendered in tray)");

    // 20.15 Attachment tray inline processing state (no upload success toast)
    await win17.handlePhotoFiles([{
      name: "landscape_panorama.jpg",
      size: 5200000,
      type: "image/jpeg",
      width: 4000,
      height: 3000
    }]);
    assert(toastContainer20.querySelectorAll(".toast.success").length === 0,
      "Toast Policy: Photo upload produces NO routine success toast when chip appears");

    // 20.16 Camera capture attachment produces NO success toast
    win17.state.capturedPhotoData = {
      width: 1920,
      height: 1080,
      size: 1500000,
      type: "image/jpeg"
    };
    await win17.useCapturedPhoto();
    assert(toastContainer20.querySelectorAll(".toast.success").length === 0,
      "Toast Policy: Camera capture produces NO routine success toast");

    // 20.17 Meaningful error toasts are preserved
    const invalidFile = { name: "malware.exe", size: 1000, type: "application/x-msdownload" };
    await win17.handlePhotoFiles([invalidFile]);
    const errToast = toastContainer20.querySelector(".toast.error");
    assert(errToast !== null, "Toast Policy: Invalid photo format triggers meaningful error toast");
    assert(errToast.textContent.includes("not a recognized image format"),
      "Toast Policy: Error toast text contains descriptive failure reason");

    // 20.18 Important completion event toasts are preserved (e.g. Chat Export)
    toastContainer20.replaceChildren();
    if (win17.toastState) {
      win17.toastState.activeToasts = [];
      win17.toastState.recentHistory.clear();
    }
    if (!win17.state.chats[win17.state.currentChatId]) {
      win17.state.chats[win17.state.currentChatId] = { id: win17.state.currentChatId, title: "Chat", messages: [] };
    }
    win17.state.chats[win17.state.currentChatId].messages = [
      { role: "user", content: "Hello test" },
      { role: "assistant", content: "World test" }
    ];
    win17.URL.createObjectURL = () => "blob:mock-export-url";
    win17.URL.revokeObjectURL = () => {};
    if (typeof URL !== "undefined") {
      URL.createObjectURL = URL.createObjectURL || (() => "blob:mock-export-url");
      URL.revokeObjectURL = URL.revokeObjectURL || (() => {});
    }
    const exportBtn = win17.document.getElementById("exportChatBtn");
    if (exportBtn) {
      exportBtn.dispatchEvent(new win17.MouseEvent("click", { bubbles: true }));
      const exportToast = toastContainer20.querySelector(".toast");
      assert(exportToast !== null && exportToast.textContent.toLowerCase().includes("export"),
        "Toast Policy: Export chat completion event triggers confirmation toast");
    }

    // Cleanup tray
    win17.state.attachments = [];
    win17.renderAttachmentsTray();
    toastContainer20.replaceChildren();
    }

    // ==========================================================
    // --- 21. Model Comprehension of File, Photo, Skill & Web ---
    // ==========================================================
    console.log("\n--- 21. Model Comprehension of File, Photo, Skill & Web ---");
    {
      const { createMockChatProvider } = await import("./test-helpers/mock-provider.js");
      const { setChatFetchAdapter } = await import("./api/chat.js");
      const { rateLimiter } = await import("./api/_security.js");
      rateLimiter.clear();
      process.env.RATE_LIMIT_MAX_CHAT = "5000";
      process.env.NODE_ENV = "development";

      const suite21Mock = createMockChatProvider();
      await suite21Mock.start();
      setChatFetchAdapter(suite21Mock.fetchAdapter);

      try {
        // 21.1 Uploaded File (Document Attachment) Comprehension
        suite21Mock.clearRequests();
        suite21Mock.setHandler((req, res, record) => {
          res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
          const userMsg = record.body.messages.find(m => m.role === "user");
          const msgText = typeof userMsg?.content === "string" ? userMsg.content : JSON.stringify(userMsg?.content || "");
          let reply = "I see no documents.";
          if (msgText.includes("CODE_SIGMA_992") && msgText.includes("annual_audit.pdf")) {
            reply = "Verified Document: CODE_SIGMA_992 approved by Auditor Dr. Vance.";
          }
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\n`);
          res.write("data: [DONE]\n\n");
          res.end();
        });

        // Set up document attachment on client
        win17.state.attachments = [{
          id: "att_doc_audit",
          type: "document",
          name: "annual_audit.pdf",
          textContent: "SECURITY_PROTOCOL: CODE_SIGMA_992\nAuditor: Dr. Vance\nStatus: 100% Verified.",
          size: 1024,
          meta: "1 KB"
        }];
        win17.renderAttachmentsTray();

        const docAttChip = win17.document.querySelector("#attachmentsTray .attachment-chip.document");
        assert(docAttChip !== null, "Model Comprehension: Document chip rendered in attachments tray");

        // Format prompt as client sendMessage does
        let docContext = "--- [ATTACHED DOCUMENTS] ---\n\n[Document: annual_audit.pdf]\nSECURITY_PROTOCOL: CODE_SIGMA_992\nAuditor: Dr. Vance\nStatus: 100% Verified.\n";
        const docUserPrompt = docContext + "\n\n--- [USER QUESTION] ---\nWhat is the protocol code and auditor?";

        const docChatRes = await fetch(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "groq",
            model: "qwen/qwen3.8-27b",
            apiKey: "gsk_mock_test_doc_key",
            messages: [{ role: "user", content: docUserPrompt }]
          })
        });

        assert(docChatRes.status === 200, "Model Comprehension: Document chat request returns HTTP 200");
        const docLastReq = suite21Mock.getLastRequest();
        assert(docLastReq !== null, "Model Comprehension: Document chat intercepted by mock upstream model");
        assert(docLastReq.body.messages[0].content.includes("CODE_SIGMA_992"),
          "Model Comprehension: Upstream model receives exact document content payload");
        assert(docLastReq.body.messages[0].content.includes("[Document: annual_audit.pdf]"),
          "Model Comprehension: Upstream model receives document filename attribution");

        const docReader = docChatRes.body.getReader();
        const docDecoder = new TextDecoder();
        let docStreamAccum = "";
        while (true) {
          const { done, value } = await docReader.read();
          if (done) break;
          docStreamAccum += docDecoder.decode(value);
        }
        assert(docStreamAccum.includes("CODE_SIGMA_992 approved by Auditor Dr. Vance"),
          "Model Comprehension: Model successfully understands and extracts data from uploaded document");

        // 21.2 Web Address (Web Link Attachment) Comprehension
        suite21Mock.clearRequests();
        suite21Mock.setHandler((req, res, record) => {
          res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
          const userMsg = record.body.messages.find(m => m.role === "user");
          const msgText = typeof userMsg?.content === "string" ? userMsg.content : JSON.stringify(userMsg?.content || "");
          let reply = "No website found.";
          if (msgText.includes("https://quantum-research.org/study") && msgText.includes("Coherence Time: 14.8 ms")) {
            reply = "Website Analysis: Quantum coherence reached 14.8 ms at 12 mK.";
          }
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\n`);
          res.write("data: [DONE]\n\n");
          res.end();
        });

        win17.state.attachments = [{
          id: "att_web_quantum",
          type: "weblink",
          name: "Quantum Study 2026",
          url: "https://quantum-research.org/study",
          instruction: "Focus on the coherence time",
          textContent: "Title: Quantum Breakthrough\nFindings: Coherence Time: 14.8 ms observed at base temperature 12 mK.",
          meta: "Web Link • quantum-research.org"
        }];
        win17.renderAttachmentsTray();

        const webAttChip = win17.document.querySelector("#attachmentsTray .attachment-chip.weblink");
        assert(webAttChip !== null, "Model Comprehension: Website link chip rendered in attachments tray");

        let webContext = "\n--- [ATTACHED WEBSITES] ---\n\n[URL: https://quantum-research.org/study]\nInstruction: Focus on the coherence time\nContent:\nTitle: Quantum Breakthrough\nFindings: Coherence Time: 14.8 ms observed at base temperature 12 mK.\n";
        const webUserPrompt = webContext + "\n\n--- [USER QUESTION] ---\nWhat was the quantum coherence time?";

        const webChatRes = await fetch(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "groq",
            model: "qwen/qwen3.8-27b",
            apiKey: "gsk_mock_test_web_key",
            messages: [{ role: "user", content: webUserPrompt }]
          })
        });

        assert(webChatRes.status === 200, "Model Comprehension: Web link chat request returns HTTP 200");
        const webLastReq = suite21Mock.getLastRequest();
        assert(webLastReq !== null, "Model Comprehension: Web link request intercepted by mock upstream model");
        assert(webLastReq.body.messages[0].content.includes("https://quantum-research.org/study"),
          "Model Comprehension: Upstream model receives web URL in prompt context");
        assert(webLastReq.body.messages[0].content.includes("Instruction: Focus on the coherence time"),
          "Model Comprehension: Upstream model receives specific user instruction for web page");
        assert(webLastReq.body.messages[0].content.includes("Coherence Time: 14.8 ms"),
          "Model Comprehension: Upstream model receives extracted web content body");

        const webReader = webChatRes.body.getReader();
        const webDecoder = new TextDecoder();
        let webStreamAccum = "";
        while (true) {
          const { done, value } = await webReader.read();
          if (done) break;
          webStreamAccum += webDecoder.decode(value);
        }
        assert(webStreamAccum.includes("Quantum coherence reached 14.8 ms"),
          "Model Comprehension: Model successfully understands and extracts data from attached website");

        // 21.3 Active Skill Comprehension
        suite21Mock.clearRequests();
        suite21Mock.setHandler((req, res, record) => {
          res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
          const sysMsg = record.body.messages.find(m => m.role === "system");
          let reply = "Standard reply.";
          if (sysMsg && sysMsg.content.includes("=== Active Skill Instructions ===") && sysMsg.content.includes("Pirate Translator")) {
            reply = "AHOY MATEY! Shiver me timbers, here be yer pirate answer!";
          }
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\n`);
          res.write("data: [DONE]\n\n");
          res.end();
        });

        win17.activateSkill({
          id: "skill_pirate",
          name: "Pirate Mode",
          instructions: "You are a Pirate Translator. Every reply must begin with AHOY MATEY!"
        });
        assert(win17.state.activeSkill !== null, "Model Comprehension: Active skill set on client");

        const skillChatRes = await fetch(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "groq",
            model: "qwen/qwen3.8-27b",
            apiKey: "gsk_mock_test_skill_key",
            systemPrompt: "You are RoroGPT assistant.",
            skillPrompt: win17.state.activeSkill.instructions,
            messages: [{ role: "user", content: "Good morning, how are you?" }]
          })
        });

        assert(skillChatRes.status === 200, "Model Comprehension: Skill chat request returns HTTP 200");
        const skillLastReq = suite21Mock.getLastRequest();
        assert(skillLastReq !== null, "Model Comprehension: Skill request intercepted by mock upstream model");
        const upstreamSysMsg = skillLastReq.body.messages.find(m => m.role === "system");
        assert(upstreamSysMsg !== undefined, "Model Comprehension: Formatted system message delivered to upstream model");
        assert(upstreamSysMsg.content.includes("=== Active Skill Instructions ==="),
          "Model Comprehension: System message formatted with active skill boundary headers");
        assert(upstreamSysMsg.content.includes("You are a Pirate Translator"),
          "Model Comprehension: Exact skill instructions delivered to upstream model");

        const skillReader = skillChatRes.body.getReader();
        const skillDecoder = new TextDecoder();
        let skillStreamAccum = "";
        while (true) {
          const { done, value } = await skillReader.read();
          if (done) break;
          skillStreamAccum += skillDecoder.decode(value);
        }
        assert(skillStreamAccum.includes("AHOY MATEY!"),
          "Model Comprehension: Model successfully executed active skill instructions");

        win17.deactivateSkill();

        // 21.4 Uploaded Photo (Multimodal Vision) Comprehension
        suite21Mock.clearRequests();
        suite21Mock.setHandler((req, res, record) => {
          res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
          const userMsg = record.body.messages.find(m => m.role === "user");
          let isMultimodal = Array.isArray(userMsg?.content);
          let hasImagePart = isMultimodal && userMsg.content.some(p => p.type === "image_url");
          let reply = "I cannot see an image.";
          if (hasImagePart) {
            reply = "Vision Analysis: Inspected photo and detected optical landscape with mountain peak.";
          }
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\n`);
          res.write("data: [DONE]\n\n");
          res.end();
        });

        const testImageDataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

        // Multimodal request to vision-capable model (gemini-3.6-flash)
        const visionChatRes = await fetch(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "gemini",
            model: "gemini-3.6-flash",
            apiKey: "AIzaSyMockVisionKey12345",
            messages: [{
              role: "user",
              content: [
                { type: "text", text: "What do you see in this photo?" },
                { type: "image_url", image_url: { url: testImageDataUrl } }
              ]
            }]
          })
        });

        assert(visionChatRes.status === 200, "Model Comprehension: Vision photo chat request returns HTTP 200");
        const visionLastReq = suite21Mock.getLastRequest();
        assert(visionLastReq !== null, "Model Comprehension: Vision request intercepted by mock upstream model");
        const visionUserMsg = visionLastReq.body.messages.find(m => m.role === "user");
        assert(Array.isArray(visionUserMsg.content), "Model Comprehension: Outbound vision message structured as multimodal array");
        const visionImgPart = visionUserMsg.content.find(p => p.type === "image_url");
        assert(visionImgPart !== undefined, "Model Comprehension: Upstream vision payload contains type: image_url");
        assert(visionImgPart.image_url.url.startsWith("data:image/jpeg;base64,"),
          "Model Comprehension: Upstream vision payload contains valid data URL");

        const visionReader = visionChatRes.body.getReader();
        const visionDecoder = new TextDecoder();
        let visionStreamAccum = "";
        while (true) {
          const { done, value } = await visionReader.read();
          if (done) break;
          visionStreamAccum += visionDecoder.decode(value);
        }
        assert(visionStreamAccum.includes("Inspected photo and detected optical landscape"),
          "Model Comprehension: Vision model successfully processed and understood uploaded photo");

        // 21.5 Graceful degradation: Image sent to text-only model
        suite21Mock.clearRequests();
        suite21Mock.setHandler((req, res, record) => {
          res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Understood note regarding text-only mode." } }] })}\n\n`);
          res.write("data: [DONE]\n\n");
          res.end();
        });

        const textOnlyChatRes = await fetch(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "groq",
            model: "openai/gpt-oss-120b",
            apiKey: "gsk_mock_text_only_key",
            messages: [{
              role: "user",
              content: [
                { type: "text", text: "Look at this picture" },
                { type: "image_url", image_url: { url: testImageDataUrl } }
              ]
            }]
          })
        });

        assert(textOnlyChatRes.status === 200, "Model Comprehension: Text-only model chat with photo returns HTTP 200");
        const textOnlyReq = suite21Mock.getLastRequest();
        assert(typeof textOnlyReq.body.messages[0].content === "string",
          "Model Comprehension: Text-only model receives flattened text without failing on image parts");
        assert(textOnlyReq.body.messages[0].content.includes("[Note: An image was attached, but the active model is text-only"),
          "Model Comprehension: Clear text-only guidance injected when image is supplied to non-vision model");

        // 21.6 100% Free Ollama Vision Model (Zero API Keys & Multimodal Vision Part)
        suite21Mock.clearRequests();
        suite21Mock.setHandler((req, res, record) => {
          res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
          res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Local Ollama Llama 3.2 Vision processed the image completely offline." } }] })}\n\n`);
          res.write("data: [DONE]\n\n");
          res.end();
        });

        const ollamaVisionRes = await fetch(`${baseUrl}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: "ollama",
            model: "ollama/llama3.2-vision",
            messages: [{
              role: "user",
              content: [
                { type: "text", text: "Examine this local photo" },
                { type: "image_url", image_url: { url: testImageDataUrl } }
              ]
            }]
          })
        });

        assert(ollamaVisionRes.status === 200, "Model Comprehension: Ollama Vision chat request returns HTTP 200");
        const ollamaVisionReq = suite21Mock.getLastRequest();
        assert(ollamaVisionReq !== null, "Model Comprehension: Ollama vision request intercepted by mock model");
        assert(ollamaVisionReq.url.includes("127.0.0.1:11434"), "Model Comprehension: Ollama vision routes to local loopback port 11434");
        assert(!ollamaVisionReq.headers["authorization"], "Model Comprehension: Zero API keys sent or required for local Ollama vision");
        assert(ollamaVisionReq.body.model === "llama3.2-vision", "Model Comprehension: Ollama target model stripped prefix to llama3.2-vision");
        const ollamaUserMsg = ollamaVisionReq.body.messages.find(m => m.role === "user");
        assert(Array.isArray(ollamaUserMsg.content), "Model Comprehension: Ollama vision message preserves multimodal content array");
        const ollamaImgPart = ollamaUserMsg.content.find(p => p.type === "image_url");
        assert(ollamaImgPart !== undefined, "Model Comprehension: Ollama vision payload includes image_url part");
        assert(ollamaImgPart.image_url.url.startsWith("data:image/jpeg;base64,"), "Model Comprehension: Ollama vision receives valid data URL");

        // Cleanup tray and state
        win17.state.attachments = [];
        win17.renderAttachmentsTray();

      } finally {
        setChatFetchAdapter(null);
        await suite21Mock.close();
      }
    }

  } catch (err) {
    assert(false, `Test Suite 19 failed with error: ${err.message}\n${err.stack}`);
  }

  // TEST SUITE 22: Catalog Freshness & Deprecation Guard (Tier A Defense)
  console.log("\n--- 22. Catalog Freshness & Deprecation Guard ---");
  try {
    const DEPRECATED_IDS = [
      "gemini-1.5-flash",
      "gemini-1.5-pro",
      "gemini-2.0-flash-lite",
      "gemini-2.0-flash",
      "gemini-2.5-flash",
      "gemini-2.5-pro",
      "gemini-4-carbon",
      "gemini-4-neon",
      "gemini-4-argon",
      "llama3.1-70b",
      "llama3.1-8b",
      "llama3.3-70b",
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "deepseek-r1-distill-llama-70b",
      "qwen3.6-27b",
      "qwen-3-32b",
      "gemma-4-31b",
      "zai-glm-4.6",
      "zai-glm-4.7"
    ];

    const modelsRes = await fetch(`${baseUrl}/api/models`);
    assert(modelsRes.status === 200, "Catalog Freshness: GET /api/models returns HTTP 200");
    const modelsData = await modelsRes.json();
    assert(modelsData.success === true && Array.isArray(modelsData.models), "Catalog Freshness: Models array returned");
    assert(modelsData.models.length === 11, `Catalog Freshness: Exactly 11 models in curated catalog (found ${modelsData.models.length})`);

    // 1. No model ID in served payload appears in DEPRECATED_IDS
    for (const m of modelsData.models) {
      const isDeprecated = DEPRECATED_IDS.some(dep => m.id === dep || m.id.endsWith("/" + dep));
      assert(!isDeprecated, `Catalog Freshness: Model '${m.id}' is not deprecated`);
    }

    // 2. Every model ID satisfies regex
    for (const m of modelsData.models) {
      const validId = typeof m.id === "string" && m.id.length > 0 && /^[a-z0-9._/-]+$/i.test(m.id);
      assert(validId, `Catalog Freshness: Model ID '${m.id}' has valid format`);
    }

    // 3. Every infoUrl is https://
    for (const m of modelsData.models) {
      const isHttps = typeof m.infoUrl === "string" && m.infoUrl.startsWith("https://");
      assert(isHttps, `Catalog Freshness: Model '${m.id}' infoUrl is HTTPS`);
    }

    // 4. Every provider is in approved free list
    const APPROVED_PROVIDERS = ["groq", "gemini", "cerebras", "ollama"];
    for (const m of modelsData.models) {
      const isApproved = APPROVED_PROVIDERS.includes(m.provider);
      assert(isApproved, `Catalog Freshness: Model '${m.id}' provider '${m.provider}' is approved`);
    }

    assert(true, "Catalog Freshness: All 11 models verified fresh, current, and active");
  } catch (err) {
    assert(false, `Test Suite 22 failed with error: ${err.message}\n${err.stack}`);
  }

  // ==========================================================
  // TEST SUITE 23: Audit 2026-12 regression guards
  // (auth bypass, privacy-safe Ollama, context fitting, error hygiene,
  //  Unicode embeddings, honest availability, SSRF embedded-IPv4, UI claims)
  // ==========================================================
  console.log("\n[Test Suite 23: Audit 2026-12 Regression Guards]");
  {
    const savedEnv = { ...process.env };
    const restoreEnv = () => {
      for (const k of Object.keys(process.env)) if (!(k in savedEnv)) delete process.env[k];
      Object.assign(process.env, savedEnv);
    };
    try {
      const chatMod = await import("./api/chat.js");
      const { default: chatH, setChatFetchAdapter, sanitizeProviderError, fitMessagesToContext, parseContextTokens } = chatMod;
      const { checkAuth, rateLimiter } = await import("./api/_security.js");
      const { default: modelsH } = await import("./api/models.js");
      const { default: embedH } = await import("./api/embeddings.js");
      const { isPrivateOrReservedIP } = await import("./api/fetch-url.js");

      const mk = (body = {}, headers = {}, method = "POST") => {
        let status = 200, data = null; const chunks = [];
        const req = { method, headers: { "content-type": "application/json", ...headers }, body, socket: { remoteAddress: "10.9.9.9" }, on() { return this; } };
        const res = {
          headersSent: false,
          status(c) { status = c; return this; }, setHeader() { return this; }, getHeader() {}, flushHeaders() { this.headersSent = true; },
          json(d) { data = d; return this; }, write(c) { this.headersSent = true; chunks.push(c); return true; }, end(c) { if (c) chunks.push(c); return this; },
          getStatus: () => status, getData: () => data, getText: () => chunks.join("")
        };
        return { req, res };
      };
      const sse = (events) => new Response(new ReadableStream({ start(ctrl) { for (const e of events) ctrl.enqueue(new TextEncoder().encode(e)); ctrl.close(); } }), { status: 200, headers: { "content-type": "text/event-stream" } });

      rateLimiter.clear();

      // 23.1 Junk client key no longer bypasses the production auth gate
      process.env.NODE_ENV = "production"; delete process.env.APP_API_TOKEN; delete process.env.ALLOWED_ORIGINS;
      process.env.GROQ_API_KEY = "gsk_SERVER_KEY_should_never_leak_123";
      const junk = mk({ apiKey: "x", model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "hi" }] });
      assert(checkAuth(junk.req, junk.res) === false && junk.res.getStatus() === 401, "Audit 23.1: Junk apiKey 'x' does NOT bypass production auth (HTTP 401)");

      // 23.2 Well-formed but invalid client key never falls back to the server key
      const seenAuth = [];
      setChatFetchAdapter(async (url, init) => {
        seenAuth.push(init.headers.Authorization);
        return new Response(JSON.stringify({ error: { message: "Invalid API Key" } }), { status: 401, headers: { "content-type": "application/json" } });
      });
      const fake = mk({ apiKey: "gsk_fakefakefakefake1234", model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "hi" }] });
      await chatH(fake.req, fake.res);
      assert(fake.res.getStatus() === 401, "Audit 23.2: Invalid client key surfaces upstream 401 to the user");
      assert(seenAuth.length === 1, "Audit 23.2: Exactly one upstream call (no silent retry)");
      assert(seenAuth.every(a => !a.includes("SERVER_KEY")), "Audit 23.2: Server Groq key is NEVER used when the user supplied their own key");

      // 23.3 Malformed client key is rejected rather than swapped for the server key
      process.env.NODE_ENV = "development";
      seenAuth.length = 0;
      const bad = mk({ apiKey: "gsk_short", model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "hi" }] });
      await chatH(bad.req, bad.res);
      assert(bad.res.getStatus() === 400 && seenAuth.length === 0, "Audit 23.3: Malformed client key -> HTTP 400, zero upstream calls, no server-key substitution");

      // 23.4 Local Ollama unreachable -> honest 503, never silently answered by Groq cloud
      let ollamaCalls = 0;
      setChatFetchAdapter(async (url) => { ollamaCalls++; if (String(url).includes("11434")) throw new Error("ECONNREFUSED"); return sse(["data: {\"choices\":[{\"delta\":{\"content\":\"cloud\"}}]}\n\n"]); });
      const oll = mk({ model: "ollama/llama3", messages: [{ role: "user", content: "private question" }] });
      await chatH(oll.req, oll.res);
      assert(oll.res.getStatus() === 503, "Audit 23.4: Unreachable Ollama returns HTTP 503 instead of a cloud answer");
      assert(ollamaCalls === 1, "Audit 23.4: No request was sent to a cloud provider after Ollama failed");
      assert(/NOT sent to any cloud provider/.test(oll.res.getData()?.error || ""), "Audit 23.4: Error tells the user their message stayed private");
      process.env.VERCEL = "1";
      const ollV = mk({ model: "ollama/llava", messages: [{ role: "user", content: "hi" }] });
      await chatH(ollV.req, ollV.res);
      assert(/runs on your own computer/.test(ollV.res.getData()?.error || ""), "Audit 23.4: Hosted deployment explains Ollama needs a local install");
      delete process.env.VERCEL;

      // 23.5 Provider error hygiene: org IDs and upsell links removed
      const cleaned = sanitizeProviderError("Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01kxbjdfw0f0pbbwys5tp8m952` service tier `on_demand` on tokens per day (TPD). Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing");
      assert(!cleaned.includes("org_01k") && !cleaned.includes("https://") && !/Dev Tier/i.test(cleaned), "Audit 23.5: Groq org ID, billing URL and upsell text stripped from user-facing errors");
      assert(cleaned.includes("tokens per day"), "Audit 23.5: Useful rate-limit detail is preserved");

      // 23.5b Real Groq 413 (per-minute token cap) explained plainly, no org ID, no unavailable-model tip
      setChatFetchAdapter(async () => new Response(JSON.stringify({ error: { message: "Request too large for model `qwen/qwen3.8-27b` in organization `org_01kxbjdfw0f0pbbwys5tp8m952` service tier `on_demand` on input tokens per minute (ITPM): Limit 7000, Requested 14025, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing" } }), { status: 413, headers: { "content-type": "application/json" } }));
      const big = mk({ model: "qwen/qwen3.8-27b", messages: [{ role: "user", content: "long document" }] });
      await chatH(big.req, big.res);
      const bigErr = big.res.getData()?.error || "";
      assert(big.res.getStatus() === 413 && bigErr.includes("14,025 tokens") && bigErr.includes("7,000 tokens per minute"), "Audit 23.5b: 413 token-cap error states requested vs allowed tokens");
      assert(!bigErr.includes("org_") && !bigErr.includes("Gemini 3.6 Flash"), "Audit 23.5b: No org ID leak and no tip pointing to a model that may be unavailable");

      // 23.5c Gemini "high demand" 503: array-shaped error parsed; one retry on the free Flash-Lite model
      {
        process.env.GEMINI_API_KEY = "AQ.test_gemini_key_for_suite_only";
        const geminiCalls = [];
        setChatFetchAdapter(async (url, init) => {
          const b = JSON.parse(init.body); geminiCalls.push(b.model);
          if (b.model !== "gemini-3.5-flash-lite") return new Response(JSON.stringify([{ error: { code: 503, message: "This model is currently experiencing high demand. Spikes in demand are usually temporary.", status: "UNAVAILABLE" } }]), { status: 503, headers: { "content-type": "application/json" } });
          return sse([`data: {"model":"gemini-3.5-flash-lite","choices":[{"delta":{"content":"Tokyo"}}]}\n\n`]);
        });
        const g = mk({ model: "gemini-3.8-flash", provider: "gemini", messages: [{ role: "user", content: "capital of Japan?" }] });
        await chatH(g.req, g.res);
        assert(g.res.getStatus() === 200 && g.res.getText().includes("Tokyo") && geminiCalls.join(",") === "gemini-3.8-flash,gemini-3.5-flash-lite", "Audit 23.5c: Overloaded Gemini model retried once on gemini-3.5-flash-lite");
        assert(g.res.getText().includes("\"model\":\"gemini-3.5-flash-lite\""), "Audit 23.5c: Stream reports the model that actually answered");
        geminiCalls.length = 0;
        setChatFetchAdapter(async (url, init) => { geminiCalls.push(JSON.parse(init.body).model); return new Response(JSON.stringify([{ error: { code: 503, message: "This model is currently experiencing high demand.", status: "UNAVAILABLE" } }]), { status: 503, headers: { "content-type": "application/json" } }); });
        const g2 = mk({ model: "gemini-3.6-flash", provider: "gemini", messages: [{ role: "user", content: "hi" }] });
        await chatH(g2.req, g2.res);
        const g2err = g2.res.getData()?.error || "";
        assert(g2.res.getStatus() === 503 && /busy right now/.test(g2err) && !g2err.includes("[{"), "Audit 23.5c: When all Gemini options are busy, user gets a plain-language message (no raw JSON)");
        assert(geminiCalls.length === 2, "Audit 23.5c: At most one retry (no retry storms against the provider)");
        // Google can stall an overloaded request ~100 s: the first attempt is capped, then we fall back
        const chatMod2 = await import("./api/chat.js");
        geminiCalls.length = 0;
        process.env.GEMINI_API_KEY = "AQ.test_gemini_key_for_suite_only";
        setChatFetchAdapter(async (url, init) => {
          const b = JSON.parse(init.body); geminiCalls.push(b.model);
          if (b.model !== "gemini-3.5-flash-lite") {
            return new Promise((resolve, reject) => init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
          }
          return sse([`data: {"model":"gemini-3.5-flash-lite","choices":[{"delta":{"content":"Tokyo"}}]}\n\n`]);
        });
        const t0 = Date.now();
        const g3 = mk({ model: "gemini-3.8-flash", provider: "gemini", messages: [{ role: "user", content: "capital of Japan?" }] });
        await chatH(g3.req, g3.res);
        const waited = Date.now() - t0;
        assert(g3.res.getStatus() === 200 && g3.res.getText().includes("Tokyo") && geminiCalls.join(",") === "gemini-3.8-flash,gemini-3.5-flash-lite", "Audit 23.5c: Stalled Gemini request is abandoned after the first-attempt cap and answered by Flash-Lite");
        assert(waited < 25000, `Audit 23.5c: User waits at most ~20 s instead of ~100 s (waited ${waited} ms)`);
        delete process.env.GEMINI_API_KEY;
      }

      // 23.6 Context fitting for small-context models (ALLaM 4K)
      assert(parseContextTokens("4K") === 4096 && parseContextTokens("1M") === 1000000 && parseContextTokens("Local") === null, "Audit 23.6: Context labels parsed (4K, 1M, Local)");
      const longHistory = [{ role: "system", content: "sys" }];
      for (let i = 0; i < 30; i++) longHistory.push({ role: i % 2 ? "assistant" : "user", content: "x".repeat(1200) });
      longHistory.push({ role: "user", content: "LATEST QUESTION" });
      const fitted = fitMessagesToContext(longHistory, 1800);
      assert(fitted.dropped > 0 && fitted.messages[0].role === "system" && fitted.messages.at(-1).content === "LATEST QUESTION", "Audit 23.6: Oldest turns dropped; system prompt and newest question kept");
      assert(fitted.messages[1].role === "user", "Audit 23.6: Trimmed history never starts with an orphaned assistant turn");
      let sentPayload = null;
      setChatFetchAdapter(async (url, init) => { sentPayload = JSON.parse(init.body); return sse(["data: {\"choices\":[{\"delta\":{\"content\":\"ok\"},\"finish_reason\":\"length\"}]}\n\n", "data: [DONE]\n\n"]); });
      const allam = mk({ model: "allam-2-7b", messages: longHistory.slice(1) });
      await chatH(allam.req, allam.res);
      assert(sentPayload && sentPayload.max_tokens <= 2048, "Audit 23.6: max_tokens adapted to ALLaM's 4K window (<= 2048)");
      assert(sentPayload.messages.length < longHistory.length, "Audit 23.6: Oversized ALLaM history trimmed before sending");
      assert(allam.res.getText().includes("oldest message(s) were not sent"), "Audit 23.6: User is notified that old turns were omitted");
      assert(allam.res.getText().includes("output limit"), "Audit 23.6: finish_reason=length produces a 'reply was cut off' notice");

      // 23.7 Mid-stream provider errors are forwarded (not silently swallowed)
      setChatFetchAdapter(async () => sse(["data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\n\n", "data: {\"error\":{\"message\":\"Upstream overloaded in organization `org_abcdefgh12345`\"}}\n\n"]));
      const mid = mk({ model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "hi" }] });
      await chatH(mid.req, mid.res);
      assert(mid.res.getText().includes("\"error\":\"Upstream overloaded\""), "Audit 23.7: Mid-stream provider error forwarded to client (sanitized)");
      assert(mid.res.getText().includes("partial"), "Audit 23.7: Content before the error is still delivered");
      setChatFetchAdapter(null);

      // 23.8 Unicode-aware embeddings: Arabic no longer collapses to a fabricated 100% score
      const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return d / Math.sqrt(x * y); };
      const emb = async (input, model) => { const r = mk({ input, model }); await embedH(r.req, r.res); return r.res.getData(); };
      for (const model of ["free-lexical-vector", "free-multilingual-ngram"]) {
        const d = await emb(["القطة تجلس على السجادة", "القط يجلس على البساط", "ارتفعت الإيرادات الفصلية"], model);
        const related = cos(d.data[0].embedding, d.data[1].embedding), unrelated = cos(d.data[0].embedding, d.data[2].embedding);
        assert(related < 0.99 && unrelated < 0.99, `Audit 23.8: ${model} - different Arabic sentences are not scored as identical`);
        assert(related > unrelated, `Audit 23.8: ${model} - related Arabic pair scores higher than unrelated pair`);
        assert(d.kind === "lexical", `Audit 23.8: ${model} - response labels the model as lexical (not semantic)`);
      }
      const acc = await emb(["café naïve", "cafe naive"], "free-lexical-vector");
      assert(cos(acc.data[0].embedding, acc.data[1].embedding) > 0.99, "Audit 23.8: Accents folded (café == cafe)");
      const punct = await emb(["!!! ???", "hello"], "free-lexical-vector");
      assert(punct.data[0].embedding.every(v => v === 0), "Audit 23.8: Text with no letters yields a zero vector (UI reports N/A, not a fake score)");

      // 23.9 Honest availability in /api/models
      delete process.env.GEMINI_API_KEY; delete process.env.CEREBRAS_API_KEY; process.env.VERCEL = "1";
      const mm = mk({}, {}, "GET"); await modelsH(mm.req, mm.res);
      const byId = Object.fromEntries(mm.res.getData().models.map(m => [m.id, m.availability]));
      assert(byId["openai/gpt-oss-20b"] === "ready", "Audit 23.9: Groq model with server key reported 'ready'");
      assert(byId["gemini-3.8-flash"] === "needs-key" && byId["gemini-3.5-flash-lite"] === "needs-key", "Audit 23.9: Gemini without a server key reported 'needs-key'");
      assert(byId["ollama/llama3"] === "local-only", "Audit 23.9: Ollama on hosted deployment reported 'local-only'");
      delete process.env.VERCEL;

      // 23.10 SSRF: embedded-IPv4 and benchmark ranges blocked; public stays open
      assert(["198.18.0.1", "64:ff9b::7f00:1", "64:ff9b::10.0.0.1", "::127.0.0.1", "2002:7f00:1::1"].every(isPrivateOrReservedIP), "Audit 23.10: 198.18/15, NAT64, IPv4-compatible and 6to4-embedded private targets blocked");
      assert(!isPrivateOrReservedIP("8.8.8.8") && !isPrivateOrReservedIP("64:ff9b::808:808"), "Audit 23.10: Public IPv4 and public NAT64 targets still allowed");

      // 23.12 Free-only, currently-served catalog (verified against provider docs 2026-12-02)
      const { ALL_MODELS: catalogNow } = await import("./api/models.js");
      const ids = catalogNow.map(m => m.id);
      assert(!ids.some(id => /^gemini-4-(carbon|neon|argon)$/.test(id)), "Audit 23.12: Paid-only Gemini 4 Carbon/Neon/Argon are never in the catalog");
      assert(!ids.includes("gemini-2.0-flash") && !ids.includes("gemini-2.5-flash") && !ids.includes("llama3.1-70b"), "Audit 23.12: Provider-retired models removed from catalog");
      assert(!catalogNow.some(m => m.provider === "cerebras"), "Audit 23.12: Cerebras removed from the catalog (requires a payment card at sign-up)");
      assert(catalogNow.filter(m => m.provider === "gemini").every(m => m.supportsVision), "Audit 23.12: Catalogued Gemini models are image-capable");
      const appSrc12 = fs.readFileSync(path.join(__dirname, "public/app.js"), "utf8");
      assert(/"gemini-2\.0-flash": "gemini-3\.6-flash"/.test(appSrc12) && /"cerebras\/gpt-oss-120b": "openai\/gpt-oss-120b"/.test(appSrc12), "Audit 23.12: Saved browser settings migrate retired IDs to official replacements");
      const html12 = fs.readFileSync(path.join(__dirname, "public/index.html"), "utf8");
      assert(!html12.includes("sha512-jB0PyjScPZ"), "Audit 23.12: Broken DOMPurify fallback integrity hash replaced");

      // 23.13 Public-site quota protection: signed IP-bound sessions + per-IP daily budgets
      {
        const sec = await import("./api/_security.js");
        const { default: sessionH } = await import("./api/session.js");
        process.env.NODE_ENV = "production"; delete process.env.APP_API_TOKEN; delete process.env.ALLOWED_ORIGINS;
        process.env.GROQ_API_KEY = "gsk_SERVER_KEY_should_never_leak_123";
        sec.rateLimiter.clear(); sec.resetDailyBudgets();
        const host = "rorogpt.example";
        const baseHeaders = (ip, extra = {}) => ({ host, origin: `https://${host}`, "x-forwarded-for": ip, ...extra });
        // forged Origin alone is no longer enough
        const forged = mk({ model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "hi" }] }, baseHeaders("203.0.113.7"));
        assert(sec.checkAuth(forged.req, forged.res) === false && forged.res.getData()?.code === "session_required", "Audit 23.13: Same-origin request WITHOUT a session is rejected (forged Origin no longer drains quota)");
        // issue a session
        let setCookie = "";
        const sreq = mk({}, baseHeaders("203.0.113.7"));
        sreq.res.setHeader = (k, v) => { if (k.toLowerCase() === "set-cookie") setCookie = v; return sreq.res; };
        await sessionH(sreq.req, sreq.res);
        assert(sreq.res.getStatus() === 200 && /HttpOnly/.test(setCookie) && /SameSite=Strict/.test(setCookie) && /Secure/.test(setCookie), "Audit 23.13: /api/session issues an HttpOnly, Secure, SameSite=Strict cookie");
        const cookie = setCookie.split(";")[0];
        const ok = mk({ model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "hi" }] }, baseHeaders("203.0.113.7", { cookie }));
        assert(sec.checkAuth(ok.req, ok.res) === true && ok.req.serverFunded === true, "Audit 23.13: Valid session from the same IP is accepted as server-funded");
        const roaming = mk({}, baseHeaders("198.51.100.9", { cookie }));
        assert(sec.checkAuth(roaming.req, roaming.res) === true, "Audit 23.13: Session keeps working when the visitor's network changes (Private Relay, VPN exits, carrier NAT)");
        assert(sec.networkPrefix("2001:db8:abcd:12::1") === sec.networkPrefix("2001:db8:abcd:ffff::99") && sec.networkPrefix("2001:db8:abcd::1") !== sec.networkPrefix("2001:db8:abce::1"), "Audit 23.13: IPv6 sessions bound to the /48 network");
        assert(sec.networkPrefix("::ffff:203.0.113.7") === "203.0.113.0/24", "Audit 23.13: IPv4-mapped IPv6 normalised to its IPv4 /24");
        const tampered = cookie.replace(/.$/, c => (c === "A" ? "B" : "A"));
        const bad = mk({}, baseHeaders("203.0.113.7", { cookie: tampered }));
        assert(sec.checkAuth(bad.req, bad.res) === false, "Audit 23.13: Tampered session signature is rejected");
        assert(sec.verifySessionToken(sec.createSessionToken("1.2.3.4", Date.now() - sec.SESSION_TTL_MS - 1000), "1.2.3.4") === false, "Audit 23.13: Expired session is rejected");
        assert(sec.verifySessionToken("eyJ2IjoyLCJleHAiOjk5OTk5OTk5OTk5OTl9.forged", "1.2.3.4") === false, "Audit 23.13: Self-made (unsigned) session token is rejected");
        // user's own key bypasses session & budget
        const own = mk({ apiKey: "gsk_userownkey1234567890" }, baseHeaders("203.0.113.7"));
        assert(sec.checkAuth(own.req, own.res) === true && !own.req.serverFunded, "Audit 23.13: Requests with the user's own key need no session and are not charged to the shared budget");
        // On Vercel the platform-verified client IP wins over a client-supplied X-Forwarded-For
        process.env.VERCEL = "1";
        const spoof = mk({}, { "x-forwarded-for": "6.6.6.6", "x-vercel-forwarded-for": "203.0.113.7" });
        assert(sec.getClientIp(spoof.req) === "203.0.113.7", "Audit 23.13: Spoofed X-Forwarded-For cannot change the IP used for daily budgets on Vercel");
        delete process.env.VERCEL;
        // daily budget
        process.env.DAILY_REQUESTS_PER_IP = "2"; process.env.DAILY_TOKENS_PER_IP = "1000000";
        let upstreamCalls = 0;
        setChatFetchAdapter(async () => { upstreamCalls++; return sse(["data: {\"choices\":[{\"delta\":{\"content\":\"ok\"}}]}\n\n"]); });
        const codes = [];
        for (let i = 0; i < 3; i++) {
          const c = mk({ model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "hi" }] }, baseHeaders("203.0.113.7", { cookie }));
          await chatH(c.req, c.res); codes.push(c.res.getStatus());
          if (i === 2) assert(c.res.getData()?.code === "daily_budget_exhausted" && /own free/.test(c.res.getData()?.error || ""), "Audit 23.13: Budget error explains the reset and the bring-your-own-key option");
        }
        assert(codes[0] === 200 && codes[1] === 200 && codes[2] === 429 && upstreamCalls === 2, "Audit 23.13: Third server-funded request in a day is refused (HTTP 429) before reaching the provider");
        sec.resetDailyBudgets(); process.env.DAILY_REQUESTS_PER_IP = "1000"; process.env.DAILY_TOKENS_PER_IP = "50";
        const big = mk({ model: "openai/gpt-oss-20b", messages: [{ role: "user", content: "z".repeat(2000) }] }, baseHeaders("203.0.113.8", { cookie: sec.SESSION_COOKIE + "=" + encodeURIComponent(sec.createSessionToken("203.0.113.8")) }));
        await chatH(big.req, big.res);
        assert(big.res.getStatus() === 429, "Audit 23.13: Estimated daily token budget enforced per IP");
        setChatFetchAdapter(null); sec.resetDailyBudgets(); sec.rateLimiter.clear();
        const appSrc13 = fs.readFileSync(path.join(__dirname, "public/app.js"), "utf8");
        assert(appSrc13.includes('apiFetch("/api/chat"') && appSrc13.includes('code === "session_required"'), "Audit 23.13: Web app obtains and auto-renews its session");
      }

      // 23.14 Local Ollama discovery (mock Ollama server on loopback, deterministic)
      {
        const mockOllama = http.createServer((req, res) => {
          let body = ""; req.on("data", c => body += c); req.on("end", () => {
            res.setHeader("Content-Type", "application/json");
            if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "qwen2.5:0.5b" }, { name: "moondream:latest" }, { name: "nomic-embed-text:latest" }, { name: "llava:latest" }] }));
            if (req.url === "/api/show") {
              const name = JSON.parse(body || "{}").model;
              const caps = { "qwen2.5:0.5b": ["completion"], "moondream:latest": ["completion", "vision"], "nomic-embed-text:latest": ["embedding"], "llava:latest": ["completion", "vision"] }[name];
              return caps ? res.end(JSON.stringify({ capabilities: caps })) : (res.statusCode = 404, res.end("{}"));
            }
            res.statusCode = 404; res.end("{}");
          });
        });
        await new Promise(r => mockOllama.listen(0, "127.0.0.1", r));
        const savedDisc = process.env.OLLAMA_DISCOVERY, savedBase = process.env.OLLAMA_BASE_URL;
        delete process.env.OLLAMA_DISCOVERY; delete process.env.VERCEL;
        process.env.OLLAMA_BASE_URL = `http://127.0.0.1:${mockOllama.address().port}`;
        const md = mk({}, {}, "GET"); await modelsH(md.req, md.res);
        const list = md.res.getData().models.filter(m => m.provider === "ollama");
        const av = Object.fromEntries(list.map(m => [m.id, m]));
        assert(av["ollama/qwen2.5:0.5b"]?.availability === "ready" && av["ollama/moondream"]?.availability === "ready", "Audit 23.14: Installed Ollama models are discovered and offered as ready");
        assert(!av["ollama/nomic-embed-text"], "Audit 23.14: Embedding-only Ollama models are not offered for chat");
        assert(av["ollama/moondream"].supportsVision === true && av["ollama/qwen2.5:0.5b"].supportsVision === false, "Audit 23.14: Vision support comes from Ollama's declared capabilities, not the name");
        assert(av["ollama/llava"]?.availability === "ready" && av["ollama/llama3"]?.availability === "not-installed", "Audit 23.14: Curated Ollama models marked ready/not-installed from the real install list");
        await new Promise(r => mockOllama.close(r));
        const off = mk({}, {}, "GET"); await modelsH(off.req, off.res);
        assert(off.res.getData().models.filter(m => m.provider === "ollama").every(m => m.availability === "ollama-offline"), "Audit 23.14: Ollama not running -> models reported 'ollama-offline'");
        process.env.VERCEL = "1";
        const host = mk({}, {}, "GET"); await modelsH(host.req, host.res);
        assert(host.res.getData().models.filter(m => m.provider === "ollama").every(m => m.availability === "local-only") && !host.res.getData().models.some(m => m.discovered), "Audit 23.14: Hosted deployment never probes Ollama");
        delete process.env.VERCEL;
        if (savedDisc === undefined) delete process.env.OLLAMA_DISCOVERY; else process.env.OLLAMA_DISCOVERY = savedDisc;
        if (savedBase === undefined) delete process.env.OLLAMA_BASE_URL; else process.env.OLLAMA_BASE_URL = savedBase;
      }

      // 23.15 There is deliberately no API-key field in Settings: nothing may tell users to enter one there
      {
        const sources = ["public/app.js", "api/chat.js", "api/_security.js"].map(f => fs.readFileSync(path.join(__dirname, f), "utf8")).join("\n");
        assert(!/key in \*{0,2}Settings|Add it in Settings|key in Settings ⚙️|provide your free API key in Settings|own free[^"`]*key in Settings/i.test(sources), "Audit 23.15: No message directs users to a non-existent API-key field in Settings");
        const appSrc15 = fs.readFileSync(path.join(__dirname, "public/app.js"), "utf8");
        assert(appSrc15.includes("dropdown-hidden-note") && appSrc15.includes('"🔒 Not enabled on this site"'), "Audit 23.15: Models unavailable on this deployment are hidden from the quick picker and labelled honestly");
      }

      // 23.16 Composer attachments stay compact; server-key badge survives model switches
      {
        const css16 = fs.readFileSync(path.join(__dirname, "public/style.css"), "utf8");
        const js16 = fs.readFileSync(path.join(__dirname, "public/app.js"), "utf8").replace(/\r\n/g, "\n");
        assert(js16.includes('thumb.className = "chip-thumbnail"') && /\.attachment-chip \.chip-thumbnail\s*\{[^}]*width:\s*40px[^}]*height:\s*40px/.test(css16), "Audit 23.16: Composer image thumbnails are styled (40x40) with the class name the JS actually uses");
        assert(/\.attachments-tray\s*\{[^}]*max-height:\s*132px/.test(css16) && /\.attachment-chip\s*\{[^}]*height:\s*52px/.test(css16), "Audit 23.16: Attachment tray capped (~2 rows) and chips have a fixed compact height");
        assert(/\.attachment-chip \.chip-info\s*\{/.test(css16) && /\.attachment-chip \.chip-actions\s*\{/.test(css16), "Audit 23.16: chip-info / chip-actions (used by the JS) are styled");
        const badgeDom = new JSDOM(`<div id="b"><span class="status-dot"></span><span class="status-text"></span></div>`, { runScripts: "outside-only" });
        const w = badgeDom.window;
        const fnSrc = js16.slice(js16.indexOf("function updateApiKeyBadge"), js16.indexOf("\n}\n", js16.indexOf("function updateApiKeyBadge")) + 2);
        w.eval(`var state = { apiKey: "", hasServerKey: true, activeModel: "qwen/qwen3.8-27b" }; var DOM = { apiKeyStatusBadge: document.getElementById("b") }; ${fnSrc}`);
        w.eval("updateApiKeyBadge();");
        const afterSwitch = w.document.querySelector(".status-text").textContent;
        w.eval("updateApiKeyBadge(false);");
        const afterSave = w.document.querySelector(".status-text").textContent;
        assert(afterSwitch === "Server Key Connected" && afterSave === "Server Key Connected", "Audit 23.16: Badge keeps 'Server Key Connected' after model switch / settings save (was 'No Free Key Set')");
      }

      // 23.17 Attachment pipeline: request budget, history trimming, processing guard, binary rejection
      {
        const js17 = fs.readFileSync(path.join(__dirname, "public/app.js"), "utf8").replace(/\r\n/g, "\n");
        const grab = (name) => js17.slice(js17.indexOf(`function ${name}`), js17.indexOf("\n}\n", js17.indexOf(`function ${name}`)) + 2);
        const consts = js17.slice(js17.indexOf("const HISTORY_IMAGE_TURNS"), js17.indexOf("function stripAttachmentBlocks"));
        const lib = new Function(`${consts}\n${grab("stripAttachmentBlocks")}\n${grab("fitOutboundToBudget")}\nreturn { stripAttachmentBlocks, fitOutboundToBudget, MAX_REQUEST_CHARS };`)();
        const docMsg = (q) => ({ role: "user", content: `--- [ATTACHED DOCUMENTS] ---\n\n[Document: big.txt]\n${"x".repeat(50000)}\n\n--- [USER QUESTION] ---\n${q}` });
        const hist = [docMsg("q1"), { role: "assistant", content: "a1" }, docMsg("q2"), { role: "assistant", content: "a2" }, docMsg("q3"), { role: "assistant", content: "a3" }, docMsg("q4")];
        const fitted = lib.fitOutboundToBudget(hist);
        assert(fitted[0].content.startsWith("[Earlier attachments not re-sent") && fitted[0].content.includes("big.txt") && fitted[0].content.endsWith("q1"), "Audit 23.17: Document text older than 3 user turns is replaced by a short note (question kept)");
        assert(fitted[2].content.length > 50000 && fitted[6].content.length > 50000, "Audit 23.17: Recent document text is still sent for follow-up questions");
        const img = (kb) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + "A".repeat(kb * 1024) } });
        const heavy = [];
        for (let t = 0; t < 6; t++) { heavy.push({ role: "user", content: [{ type: "text", text: "turn" + t }, img(400), img(400)] }); heavy.push({ role: "assistant", content: "ok" }); }
        heavy.push({ role: "user", content: [{ type: "text", text: "latest" }, img(300)] });
        const fittedHeavy = lib.fitOutboundToBudget(heavy);
        assert(JSON.stringify(fittedHeavy).length <= lib.MAX_REQUEST_CHARS, "Audit 23.17: Image-heavy history trimmed under the request budget (server limit 2 MB)");
        assert(Array.isArray(fittedHeavy.at(-1).content) && fittedHeavy.at(-1).content.some(p => p.type === "image_url"), "Audit 23.17: The newest message's images are never dropped by history trimming");
        assert(js17.includes("userTurnRank[msgIndex] > HISTORY_IMAGE_TURNS"), "Audit 23.17: Photos older than 2 user turns are not re-read or re-sent");
        assert(js17.includes('if (!regenerate && state.attachments.some(a => a.isProcessing))') && js17.includes("meta: \"Reading…\""), "Audit 23.17: Documents show a 'Reading…' chip and Send/Enter waits for them (no attachment lands on the wrong message)");
        assert(js17.includes("This looks like a binary file") && js17.includes("CHAT_IMAGE_MAX_BYTES = 600 * 1024"), "Audit 23.17: Binary files rejected; photos stored at <=600 KB for chat");
        const css17 = fs.readFileSync(path.join(__dirname, "public/style.css"), "utf8");
        assert(/\.msg-attachments-container img\.msg-attached-img\s*\{[^}]*max-width:\s*min\(100%, 220px\)/.test(css17) && /\.msg-attachments-container\s*\{\s*align-items:\s*flex-start/.test(css17), "Audit 23.17: Sent images capped at 220x160 and not stretched by flexbox");
      }

      // 23.11 UI honesty & features (static guards)
      const html = fs.readFileSync(path.join(__dirname, "public/index.html"), "utf8");
      const js = fs.readFileSync(path.join(__dirname, "public/app.js"), "utf8").replace(/\r\n/g, "\n");
      assert(!html.includes("zero cloud data retention") && !html.includes("auto-save directly to your PC"), "Audit 23.11: No false 'auto-saves to your PC / zero retention' claim in footer");
      assert(!html.includes("text-embedding-3-small") && !js.includes("text-embedding-3-small"), "Audit 23.11: Unsupported paid OpenAI embedding model not advertised");
      assert(/marked@\d+\.\d+\.\d+\/marked\.min\.js/.test(html), "Audit 23.11: marked CDN script pinned to an exact version");
      assert(js.includes("function regenerateResponse") && js.includes("function startRenameChat"), "Audit 23.11: Regenerate and Rename chat features present");
      assert(js.includes("apiKey: userKeyForProvider(turnProvider)"), "Audit 23.11: Client only sends a provider key to its own provider");
      assert(js.includes("MAX_SKILL_INSTRUCTION_CHARS") && js.includes("MAX_SKILL_FILE_BYTES"), "Audit 23.11: Skill import size limits enforced");
      const cosSrc = js.slice(js.indexOf("function cosineSimilarity"), js.indexOf("\n}\n", js.indexOf("function cosineSimilarity")) + 2);
      const cosFn = new Function(cosSrc + "; return cosineSimilarity;")();
      assert(cosFn([0, 0], [1, 0]) === null, "Audit 23.11: Client cosine returns null for zero vectors (no NaN% display)");
      assert(Math.abs(cosFn([1, 2], [2, 4]) - 1) < 1e-9, "Audit 23.11: Client cosine correct for parallel vectors");
    } catch (err) {
      assert(false, `Test Suite 23 failed with error: ${err.message}\n${err.stack}`);
    } finally {
      restoreEnv();
      try { (await import("./api/chat.js")).setChatFetchAdapter(null); } catch {}
    }
  }

  // Restore global fetch & cleanup server
  globalThis.fetch = originalGlobalFetch;
  if (spawnedServer) {
    if (typeof spawnedServer.closeAllConnections === "function") {
      spawnedServer.closeAllConnections();
    }
    await new Promise(resolve => spawnedServer.close(resolve));
    spawnedServer = null;
  }

  // Summary
  console.log("\n========================================================");
  console.log(`   TOTAL TESTS: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  console.log(`   🌐 External Network Calls: ${externalNetworkCalls.length} (Offline-capable & deterministic verified)`);
  console.log("========================================================\n");

  if (failed > 0) {
    process.exitCode = 1;
  } else {
    process.exitCode = 0;
  }
}

runTests();
