// Vercel Serverless Function — Keeps Supabase Postgres active on the Free Tier
// Scheduled via vercel.json every 3 days so the database never pauses due to 7-day inactivity.

export default async function handler(req: any, res: any) {
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({
      ok: false,
      error: "Missing SUPABASE_URL or SUPABASE_ANON_KEY environment variables",
    });
  }

  try {
    // Query a real table row (frames) so Supabase registers genuine Postgres activity
    const endpoint = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/frames?select=id&limit=1`;
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
    });

    const text = await response.text();

    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        status: response.status,
        body: text,
        timestamp: new Date().toISOString(),
      });
    }

    return res.status(200).json({
      ok: true,
      message: "Supabase keep-alive query succeeded",
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Unknown error",
      timestamp: new Date().toISOString(),
    });
  }
}
