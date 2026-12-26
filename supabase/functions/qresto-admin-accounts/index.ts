import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function collectStorageFiles(admin: ReturnType<typeof createClient>, prefix: string): Promise<string[]> {
  const files: string[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await admin.storage.from("qresto-assets").list(prefix, { limit: 100, offset });
    if (error) throw new Error("Impossible de parcourir les photos du restaurant : " + error.message);
    for (const item of data ?? []) {
      const path = prefix ? prefix + "/" + item.name : item.name;
      if (item.id === null) files.push(...await collectStorageFiles(admin, path));
      else files.push(path);
    }
    if (!data || data.length < 100) break;
    offset += 100;
  }
  return files;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = req.headers.get("Authorization");
  if (!url || !anonKey || !serviceKey || !authorization) {
    return json({ error: "Configuration serveur ou authentification manquante." }, 500);
  }

  const callerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser();
  if (callerError || !callerData.user) return json({ error: "Session invalide. Reconnecte-toi." }, 401);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: permission, error: permissionError } = await admin
    .from("platform_admins")
    .select("role,is_active")
    .eq("user_id", callerData.user.id)
    .maybeSingle();

  if (permissionError || !permission || permission.role !== "super_admin" || !permission.is_active) {
    return json({ error: "Action réservée au Super Admin actif." }, 403);
  }

  let body: { action?: string; userId?: string };
  try { body = await req.json(); } catch { return json({ error: "Requête invalide." }, 400); }

  if (body.action === "list") {
    const allUsers = [];
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return json({ error: "Impossible de charger les comptes : " + error.message }, 500);
      allUsers.push(...data.users);
      if (data.users.length < 1000) break;
    }
    const { data: restaurants, error: restaurantError } = await admin
      .from("restaurants")
      .select("id,name,created_by");
    if (restaurantError) return json({ error: "Impossible de charger les établissements." }, 500);
    const { data: adminRows, error: adminsError } = await admin
      .from("platform_admins")
      .select("user_id");
    if (adminsError) return json({ error: "Impossible de vérifier les comptes administrateurs." }, 500);

    const adminIds = new Set((adminRows ?? []).map((row: { user_id: string }) => row.user_id));
    const users = allUsers.map((user: any) => {
      const owned = (restaurants ?? []).filter((restaurant: any) => restaurant.created_by === user.id);
      return {
        id: user.id,
        email: user.email ?? "",
        full_name: user.user_metadata?.full_name ?? user.user_metadata?.name ?? "",
        created_at: user.created_at,
        last_sign_in_at: user.last_sign_in_at ?? null,
        restaurant_names: owned.map((restaurant: any) => restaurant.name),
        is_admin: adminIds.has(user.id),
      };
    }).sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return json({ users });
  }

  if (body.action !== "delete" || !body.userId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.userId)) {
    return json({ error: "Action ou identifiant de compte invalide." }, 400);
  }

  const targetId = body.userId;
  if (targetId === callerData.user.id) {
    return json({ error: "Tu ne peux pas supprimer ton propre compte Super Admin." }, 400);
  }

  const { data: targetAdmin, error: targetAdminError } = await admin
    .from("platform_admins").select("user_id").eq("user_id", targetId).maybeSingle();
  if (targetAdminError) return json({ error: "Impossible de vérifier le compte ciblé." }, 500);
  if (targetAdmin) return json({ error: "Les comptes administrateurs sont protégés et ne peuvent pas être supprimés depuis cette page." }, 403);

  const { data: targetData, error: targetError } = await admin.auth.admin.getUserById(targetId);
  if (targetError || !targetData.user) return json({ error: "Ce compte n’existe plus." }, 404);
  const email = targetData.user.email ?? "";

  const { data: ownedRestaurants, error: ownedError } = await admin
    .from("restaurants").select("id,name").eq("created_by", targetId);
  if (ownedError) return json({ error: "Impossible de préparer la suppression des établissements." }, 500);

  const restaurantIds = (ownedRestaurants ?? []).map((restaurant: any) => restaurant.id);
  const { error: auditError } = await admin.from("admin_audit_logs").insert({
    admin_user_id: callerData.user.id,
    action: "delete_user_account",
    target_type: "auth_user",
    target_id: targetId,
    details: {
      email,
      restaurant_names: (ownedRestaurants ?? []).map((restaurant: any) => restaurant.name),
      note: "Suppression définitive demandée depuis QRESTO Super Admin.",
    },
  });
  if (auditError) return json({ error: "La suppression a été bloquée car le journal d’audit n’a pas pu être enregistré." }, 500);

  for (const restaurant of ownedRestaurants ?? []) {
    try {
      const files = await collectStorageFiles(admin, restaurant.id);
      for (let i = 0; i < files.length; i += 100) {
        const { error } = await admin.storage.from("qresto-assets").remove(files.slice(i, i + 100));
        if (error) throw new Error(error.message);
      }
    } catch (error) {
      return json({ error: "Suppression interrompue pendant le nettoyage des photos : " + String(error) }, 500);
    }
  }

  for (const restaurantId of restaurantIds) {
    const { error: itemsError } = await admin.from("order_items").delete().eq("restaurant_id", restaurantId);
    if (itemsError) return json({ error: "Impossible de supprimer les lignes de commande de l’établissement." }, 500);
    const { error: ordersError } = await admin.from("orders").delete().eq("restaurant_id", restaurantId);
    if (ordersError) return json({ error: "Impossible de supprimer les commandes de l’établissement." }, 500);
    const { error: restaurantDeleteError } = await admin.from("restaurants").delete().eq("id", restaurantId);
    if (restaurantDeleteError) return json({ error: "Impossible de supprimer l’établissement " + restaurantId + " : " + restaurantDeleteError.message }, 500);
  }

  const { error: deleteUserError } = await admin.auth.admin.deleteUser(targetId);
  if (deleteUserError) return json({ error: "Les établissements ont été traités, mais le compte Auth n’a pas pu être supprimé : " + deleteUserError.message }, 500);

  return json({
    success: true,
    deletedUserId: targetId,
    deletedRestaurants: (ownedRestaurants ?? []).length,
    message: "Compte et établissements associés supprimés. Les paiements et factures sont conservés dans l’historique comptable.",
  });
});
