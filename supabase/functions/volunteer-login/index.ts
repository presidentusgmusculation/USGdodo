import { createClient } from "npm:@supabase/supabase-js@2.89.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function reply(status: number, body: object) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") return reply(405, { error: "Méthode non autorisée." });

  const ip = request.headers.get("cf-connecting-ip");
  const url = Deno.env.get("SUPABASE_URL");
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (!ip || !url || !keys) {
    console.error("Configuration Supabase ou adresse IP indisponible.");
    return reply(503, { error: "Connexion momentanément indisponible." });
  }

  let name: unknown;
  let password: unknown;
  try {
    ({ name, password } = await request.json());
  } catch {
    return reply(400, { error: "Requête invalide." });
  }
  if (typeof name !== "string" || !name || name.length > 100 ||
      typeof password !== "string" || !password || password.length > 1024) {
    return reply(400, { error: "Requête invalide." });
  }

  let secretKey: string;
  try {
    secretKey = JSON.parse(keys).default;
  } catch {
    console.error("Clés secrètes Supabase invalides.");
    return reply(503, { error: "Connexion momentanément indisponible." });
  }
  if (typeof secretKey !== "string" || !secretKey.startsWith("sb_secret_")) {
    console.error("Clé secrète Supabase absente.");
    return reply(503, { error: "Connexion momentanément indisponible." });
  }

  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const admin = createClient(url, secretKey, options);
  const { data: email, error: lookupError } = await admin.rpc("volunteer_login_email", {
    volunteer_name: name,
  });
  if (lookupError) {
    console.error("Recherche du compte bénévole impossible.", lookupError.message);
    return reply(503, { error: "Connexion momentanément indisponible." });
  }
  if (!email) return reply(401, { error: "Prénom ou mot de passe incorrect." });

  const auth = createClient(url, secretKey, {
    ...options,
    global: { headers: { "sb-forwarded-for": ip } },
  });
  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429) return reply(429, { error: "Trop de tentatives. Réessayez plus tard." });
    if (error.status === 400 || error.status === 401) {
      return reply(401, { error: "Prénom ou mot de passe incorrect." });
    }
    console.error("Authentification Supabase indisponible.", error.message);
    return reply(503, { error: "Connexion momentanément indisponible." });
  }
  if (!data.session) {
    console.error("Authentification réussie sans session.");
    return reply(503, { error: "Connexion momentanément indisponible." });
  }
  return reply(200, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
});
