// Issues the signed, IP-bound HttpOnly session cookie the RoroGPT web app needs for server-funded chat.
import { handleCors, enforceRateLimit, issueSessionCookie, getDailyLimits, getClientIp, networkPrefix } from "./_security.js";

export default async function handler(req, res) {
  if (!handleCors(req, res, "POST, OPTIONS")) return;
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }
  if (!enforceRateLimit(req, res, "session")) return;
  res.setHeader("Cache-Control", "no-store");
  issueSessionCookie(req, res);
  return res.status(200).json({ success: true, dailyLimits: getDailyLimits(), network: networkPrefix(getClientIp(req)) });
}
