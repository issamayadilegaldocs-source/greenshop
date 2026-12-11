import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { safeEqual } from "@/lib/secure-compare.server";

async function handleBackupReport({ request }: { request: Request }) {
  const expectedSecret = process.env["BACKUP_REPORT_TOKEN"] || process.env["CRON_SECRET"];
  const url = process.env["VITE_SUPABASE_URL"] || process.env["NEXT_PUBLIC_SUPABASE_URL"];
  const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];

  if (!expectedSecret || !url || !serviceKey) {
    return new Response(JSON.stringify({ ok: false, error: "not_configured" }), {
      status: 503,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }

  const auth = request.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${expectedSecret}`)) {
    return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }

  let body: { status?: string; size_bytes?: number; note?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "invalid_json" }), {
      status: 400,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }

  const status = body.status === "success" ? "success" : "failed";
  const sizeBytes = Number.isFinite(Number(body.size_bytes))
    ? Math.max(0, Number(body.size_bytes))
    : 0;

  const admin = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = admin as any;

  await sb.from("backup_runs").insert({
    status,
    size_bytes: sizeBytes,
    note: typeof body.note === "string" ? body.note.slice(0, 300) : null,
  });

  if (status === "failed") {
    await sb.rpc("raise_ops_incident", {
      _category: "backup",
      _severity: "critical",
      _title: "Échec de la sauvegarde automatique nocturne",
      _details: { note: body.note ?? null },
      _dedupe_key: "backup:stale",
      _source_key: "backup_stale",
    });
  } else {
    await sb.rpc("resolve_ops_incident_by_key", { _dedupe_key: "backup:stale" });
  }

  return new Response(JSON.stringify({ ok: true, status, size_bytes: sizeBytes }), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/ops/backup-report")({
  server: {
    handlers: {
      POST: handleBackupReport,
    },
  },
});
