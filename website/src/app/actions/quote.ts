"use server";

import { portalUrl } from "@/lib/content";

/**
 * Sends the quote form to the WAV|S portal, server to server. The portal stores it as a
 * website request (portal: /requests) where the owners turn it into an event.
 * PORTAL_URL overrides the address (e.g. a preview deployment of the portal).
 */

export type QuoteState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; error: string; fields: Record<string, string>; needs: string[] };

const FIELDS = ["name", "organization", "email", "phone", "event", "startDate", "endDate", "venue", "attendance", "notes"] as const;

export async function sendQuoteRequest(_prev: QuoteState, form: FormData): Promise<QuoteState> {
  const fields: Record<string, string> = {};
  for (const k of FIELDS) {
    const v = form.get(k);
    fields[k] = typeof v === "string" ? v.trim() : "";
  }
  const needs = form.getAll("needs").filter((n): n is string => typeof n === "string");
  const fail = (error: string): QuoteState => ({ status: "error", error, fields, needs });

  if (!fields.name || !fields.email) return fail("Please add your name and email so we can reply.");
  if (fields.startDate && fields.endDate && fields.endDate < fields.startDate) {
    return fail("The end date is before the start date.");
  }

  const base = (process.env.PORTAL_URL || portalUrl).replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/api/website-request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...fields, needs, website: form.get("website") ?? "" }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && body?.ok) return { status: "sent", email: fields.email };
    return fail(body?.error ?? "Something went wrong sending that.");
  } catch {
    return fail("Something went wrong sending that.");
  }
}
