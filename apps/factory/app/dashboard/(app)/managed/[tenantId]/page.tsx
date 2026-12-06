import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { DataTable } from "@repo/ui/DataTable";
import { SectionLabel } from "@repo/ui/SectionLabel";
import { AdControls, AssistantToggle, ReplyBox } from "@repo/ui/managed/ConsoleBits";
import { NewAdButton, NewLinkAdButton } from "@repo/ui/managed/NewAdForm";
import { AD_STATUS_LABEL } from "@repo/lib/ads/core";
import { requireDashboard } from "@repo/lib/auth/session";
import { LEAD_STATUSES, type LeadStatus } from "@repo/lib/business-messages/core";
import { managedDetail, managedThread } from "@repo/lib/managed/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Managed business" };

const LEAD_LABEL = Object.fromEntries(LEAD_STATUSES.map((s) => [s.value, s.label])) as Record<LeadStatus, string>;
const ugx = (n: number) => `UGX ${Math.round(n).toLocaleString("en-UG")}`;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Kampala" }) : "");

// One managed business (packages/lib/managed): the team answers its leads and
// runs its ads here. Boss only. ?c=<chatId> opens a lead's chat.
export default async function ManagedBusinessPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ c?: string }> }) {
  const session = await requireDashboard();
  if (!session.isBoss) redirect("/dashboard");
  const { tenantId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(tenantId)) notFound();
  const { c } = await searchParams;

  const detail = await managedDetail(tenantId).catch(() => null);
  if (!detail) notFound();
  const { studio, leads, ads, pro } = detail;
  const chat = c ? await managedThread(tenantId, c).catch(() => null) : null;

  return (
    <div className="space-y-6">
      <Link href="/dashboard/managed" className="text-xs font-medium text-brand-600 hover:underline">← Managed businesses</Link>
      <h1 className="text-xl font-semibold text-foreground">{studio.name}</h1>

      {chat ? (
        <section>
          <div className="mb-2 flex items-center justify-between gap-3">
            <SectionLabel>Chat · {chat.chat.title}</SectionLabel>
            <AssistantToggle tenantId={tenantId} chatId={c!} paused={chat.chat.assistantPaused} />
          </div>
          <div className="space-y-2 rounded-[var(--radius)] border border-border bg-white p-4 dark:bg-gray-900">
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {chat.messages.length === 0 ? <p className="text-sm text-muted">No messages yet.</p> : null}
              {chat.messages.map((m) => {
                const mine = m.sender?.id?.startsWith("business:");
                return (
                  <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${mine ? "bg-brand-50 dark:bg-brand-500/15" : "bg-gray-100 dark:bg-white/5"}`}>
                      <p className="text-[11px] text-muted">{m.senderName} · {when(m.createdAt)}</p>
                      <p className="whitespace-pre-wrap text-foreground">{m.deletedAt ? <span className="italic text-muted">Message deleted</span> : m.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <ReplyBox tenantId={tenantId} chatId={c!} />
          </div>
        </section>
      ) : null}

      <section>
        <SectionLabel>Leads</SectionLabel>
        <DataTable
          rows={leads}
          rowKey={(r) => r.id}
          emptyMessage="No leads yet."
          columns={[
            { key: "name", header: "Who", render: (r) => <Link href={`/dashboard/managed/${tenantId}?c=${r.chatId}`} className="font-medium text-brand-600 hover:underline">{r.name}{r.waiting ? <span className="ml-1 text-error-600">•</span> : null}</Link> },
            { key: "status", header: "Status", render: (r) => LEAD_LABEL[r.status] },
            { key: "source", header: "From", render: (r) => <span className="text-muted">{r.external ? "Link" : r.source === "ad" ? "Ad" : "Page"}</span> },
            { key: "last", header: "Last message", render: (r) => <span className="max-w-64 truncate text-muted">{r.lastPreview ?? "–"}</span> },
            { key: "at", header: "When", render: (r) => <span className="whitespace-nowrap text-muted">{when(r.lastMessageAt)}</span> },
          ]}
        />
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-3">
          <SectionLabel>Ads</SectionLabel>
          <div className="flex gap-2">
            <NewLinkAdButton tenantId={tenantId} />
            <NewAdButton tenantId={tenantId} />
          </div>
        </div>
        <DataTable
          rows={ads}
          rowKey={(r) => r.id}
          emptyMessage="No ads yet."
          columns={[
            { key: "title", header: "Ad", render: (r) => <span className="max-w-56 truncate font-medium">{r.title}</span> },
            { key: "status", header: "Status", render: (r) => AD_STATUS_LABEL[r.status] },
            { key: "spend", header: "Spent", align: "right", render: (r) => (r.kind === "link" ? <span className="text-muted">Link</span> : `${ugx(r.spend)} / ${ugx(r.budget)}`) },
            { key: "leads", header: "Wrote", align: "right", render: (r) => r.leads },
            { key: "booked", header: "Booked", align: "right", render: (r) => r.booked },
            { key: "controls", header: "", render: (r) => <AdControls tenantId={tenantId} adId={r.id} status={r.status} kind={r.kind} link={r.link} pro={pro} /> },
          ]}
        />
      </section>
    </div>
  );
}
