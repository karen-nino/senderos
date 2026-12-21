import { createHash, timingSafeEqual } from "crypto";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { STRAPI_CACHE_TAG } from "@/lib/strapi";

export const dynamic = "force-dynamic";

/** Compara en tiempo constante; el hash iguala las longitudes. */
function safeEqual(a: string, b: string): boolean {
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

/**
 * Webhook de Strapi (Settings → Webhooks): al publicar, despublicar o eliminar una entrada, marca como vencido todo
 * lo que viene de Strapi, en los dos idiomas. Cada página se regenera en su siguiente visita.
 * Requiere la cabecera `Authorization: Bearer <STRAPI_REVALIDATE_SECRET>`.
 */
export async function POST(request: Request) {
  const secret = process.env.STRAPI_REVALIDATE_SECRET?.trim();
  if (!secret) {
    console.error("[revalidate] Falta STRAPI_REVALIDATE_SECRET");
    return NextResponse.json({ error: "Not configured" }, { status: 500 });
  }
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  revalidateTag(STRAPI_CACHE_TAG);
  return NextResponse.json({ revalidated: true });
}
