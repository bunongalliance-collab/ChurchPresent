// Vercel serverless function: Facebook Page posting for the church app (see api/_facebook-core.js and docs/facebook-setup.md).
// Server settings (Vercel > Settings > Environment Variables, never VITE_): FB_APP_ID, FB_APP_SECRET and
// SUPABASE_SERVICE_ROLE_KEY. Optional: FB_GRAPH_VERSION. Page access tokens stay on the server.
import { handleFacebook } from "./_facebook-core.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ code: "method", error: "method not allowed" });
    return;
  }
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = null; } }
  const { status, body: out } = await handleFacebook({
    headers: req.headers,
    body,
    env: {
      SUPABASE_URL: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
      FB_APP_ID: process.env.FB_APP_ID,
      FB_APP_SECRET: process.env.FB_APP_SECRET,
      FB_GRAPH_VERSION: process.env.FB_GRAPH_VERSION,
    },
  });
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json(out);
}
