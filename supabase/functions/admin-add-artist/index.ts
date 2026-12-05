import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { requireAdmin, guardCors } from "../_shared/guard.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...guardCors, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: guardCors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireAdmin(req);
  if (auth.response) return auth.response;

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Account service unavailable" }, 503);

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ error: "Invalid request body" }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const state = typeof body.state === "string" ? body.state.trim() : "";
  const studioName = typeof body.studio_name === "string" ? body.studio_name.trim() : "";
  const specialty = typeof body.specialty === "string" ? body.specialty.trim() : "";
  const bio = typeof body.bio === "string" ? body.bio.trim() : "";
  const hourlyRate = Number(body.hourly_rate ?? 1500);
  const experienceYears = Number(body.experience_years ?? 0);

  if (!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email) || email.length > 255) {
    return json({ error: "Enter a valid email address" }, 400);
  }
  if (password.length < 8 || password.length > 72) {
    return json({ error: "Password must be between 8 and 72 characters" }, 400);
  }
  if (name.length < 2 || name.length > 80) return json({ error: "Name must be between 2 and 80 characters" }, 400);
  if (state.length < 2 || state.length > 100) return json({ error: "Choose a valid state or union territory" }, 400);
  if (studioName.length > 80 || specialty.length > 60 || bio.length > 1500) {
    return json({ error: "Artist profile details exceed the allowed length" }, 400);
  }
  if (!Number.isInteger(hourlyRate) || hourlyRate < 100 || hourlyRate > 50000) {
    return json({ error: "Hourly rate must be between ₹100 and ₹50,000" }, 400);
  }
  if (!Number.isInteger(experienceYears) || experienceYears < 0 || experienceYears > 70) {
    return json({ error: "Experience years must be between 0 and 70" }, 400);
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (createError || !created.user) {
    console.error("Admin artist account creation failed", createError?.message);
    return json({ error: "Could not create artist account. Check whether the email is already registered." }, 400);
  }

  const userId = created.user.id;
  const { error: roleError } = await admin.from("user_roles").insert({ user_id: userId, role: "artist" });
  if (roleError) {
    await admin.auth.admin.deleteUser(userId);
    console.error("Admin artist role creation failed", roleError.message);
    return json({ error: "Could not assign artist access" }, 500);
  }

  const { data: artist, error: artistError } = await admin.from("artists").insert({
    user_id: userId,
    name,
    state,
    studio_name: studioName || null,
    specialty: specialty || null,
    bio: bio || null,
    hourly_rate: hourlyRate,
    experience_years: experienceYears,
    status: "pending",
    available: false,
  }).select("id,name,state,og_state_rank,status").single();

  if (artistError || !artist) {
    await admin.auth.admin.deleteUser(userId);
    console.error("Admin artist profile creation failed", artistError?.message);
    return json({ error: "Could not create artist profile" }, 500);
  }

  return json({ success: true, artist }, 201);
});
