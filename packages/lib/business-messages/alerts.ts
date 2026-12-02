import "server-only";

// Loud alerts to the business (owner, 2026-12-01: "aggressive notification for a lead received
// and those converted … use both notifications and emails"): the owner and every team member with
// Clients get an app notification (kept in their inbox) and an email. Booking reminders use it too,
// for the owner and the team with Bookings.

import { clientUrl } from "@repo/lib/client-portal/paths";
import { notifyActor } from "@repo/lib/push/send";
import { resendMailer } from "@repo/lib/studio-access/adapters/resend/mailer";
import { escape, layout, LOGO_CID, paragraphs } from "@repo/lib/studio-access/core/emails";
import { studioScope, type Studio } from "@repo/lib/studios/core";
import { createAdminClient } from "@repo/lib/supabase/admin";
import type { Area } from "@repo/lib/team/core";
import { team } from "@repo/lib/team/server";

export async function alertTeam(studio: Studio, alert: { title: string; body: string; url: string; button: string }, area: Area = "clients"): Promise<void> {
  try {
    const members = await team.active(studioScope(studio)).catch(() => []);
    const people = [...new Set([studio.ownerClientId, ...members.filter((m) => m.accountId && m.access[area] !== "none").map((m) => m.accountId!)])];
    const { data: accounts } = await createAdminClient().from("clients").select("id, email").in("id", people).returns<{ id: string; email: string | null }[]>();
    const href = clientUrl(alert.url);
    const html = layout({ workspace: clientUrl("/studio"), logo: `cid:${LOGO_CID}` }, `<p style="margin:0 0 6px;font-size:13px;color:#6b7280">${escape(studio.name)}</p><h1 style="margin:0 0 14px;font-size:20px;color:#111827">${escape(alert.title)}</h1>${paragraphs(alert.body)}`, { label: alert.button, href });
    await Promise.all([
      ...people.map((id) => notifyActor({ type: "client", id }, { title: alert.title, body: alert.body, url: alert.url }).catch(() => {})),
      ...(accounts ?? [])
        .filter((a) => a.email)
        .map((a) =>
          resendMailer
            .send({ to: a.email!, subject: `${alert.title} · ${studio.name}`, text: `${alert.title}\n\n${alert.body}\n\n${alert.button}: ${href}`, html })
            .catch((err) => console.error("team alert email failed:", err)),
        ),
    ]);
  } catch (err) {
    console.error("team alert failed:", err);
  }
}
