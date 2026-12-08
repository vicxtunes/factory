// My Studio's navigation, defined once: the studio workspace is its own app,
// separate from the Aming marketplace (../../nav.ts). The desktop sidebar shows
// the top section's links, then each other section as a group that opens
// (a dropdown beside its icon when the sidebar is collapsed); the phone home bar puts the first four on the bar and the
// rest in "More". To add, move or rename a studio page, edit this file only.

import type { HomeBarIcon } from "@repo/ui/HomeBar";
import { canUse, type Area, type StudioAccess } from "@repo/lib/team/core";

export interface StudioNavItem {
  href: string;
  label: string;
  icon: HomeBarIcon;
  /** Match only this exact path (the dashboard). */
  exact?: boolean;
  /** Who sees it besides the owner: team members with this area, or "anyone" on the team. None: the owner only. */
  need?: Area | "anyone";
}

export interface StudioNavSection {
  id: string;
  /** Null for the top section, which has no heading. */
  label: string | null;
  /** The group's icon in the sidebar (sections with a heading). */
  icon?: HomeBarIcon;
  items: StudioNavItem[];
}

export const STUDIO_NAV: StudioNavSection[] = [
  {
    id: "main",
    label: null,
    items: [
      { href: "/studio", label: "Dashboard", icon: "dashboard", exact: true, need: "anyone" },
      // The business's drive, on its own. Everyone on the team: without the Files area, a member sees only the folders shared with them.
      { href: "/studio/files", label: "Drive", icon: "files", need: "anyone" },
    ],
  },
  {
    id: "work",
    label: "Work",
    icon: "tasks",
    items: [
      { href: "/studio/bookings", label: "Bookings", icon: "calendar", need: "bookings" },
      { href: "/studio/projects", label: "Projects", icon: "studio", need: "projects" },
      { href: "/studio/tasks", label: "Tasks", icon: "tasks", need: "anyone" },
      // Vendors to hire on projects (hired from a project, in its folder).
      { href: "/studio/vendors", label: "Vendors", icon: "designers", need: "projects" },
      // Everyone hired, on a project or not, and equipment hired.
      { href: "/studio/jobs", label: "Vendor jobs", icon: "tasks", need: "projects" },
      { href: "/studio/team", label: "Team", icon: "agents" },
    ],
  },
  {
    id: "clients",
    label: "Clients & money",
    icon: "payment",
    items: [
      { href: "/studio/wallet", label: "Wallet", icon: "payment", need: "money" },
      { href: "/studio/accounts", label: "Accounts", icon: "accounts", need: "money" },
      { href: "/studio/books", label: "Books", icon: "accounts", need: "money" },
      { href: "/studio/employees", label: "Employees", icon: "agents", need: "money" },
      { href: "/studio/clients", label: "Clients", icon: "clients", need: "clients" },
      // Pro: WhatsApp-style chats with clients (packages/lib/business-messages).
      { href: "/studio/messages", label: "Messages", icon: "chat", need: "clients" },
      // With Messages: people who wrote from the page or an ad, New → Talking → Booked → Lost.
      { href: "/studio/leads", label: "Leads", icon: "marketing", need: "clients" },
      // Teach Alexis the business's facts, rename her (packages/lib/business-messages/training.ts).
      { href: "/studio/assistant", label: "Train Sales Ai Agent", icon: "chat", need: "clients" },
      { href: "/studio/quotations", label: "Quotations", icon: "invoice", need: "money" },
      { href: "/studio/invoices", label: "Invoices", icon: "payment", need: "money" },
      { href: "/studio/documents", label: "Document settings", icon: "settings" },
    ],
  },
  {
    id: "studio",
    label: "Business",
    icon: "studio",
    items: [
      { href: "/studio/offerings", label: "Packages & Services", icon: "products", need: "catalog" },
      { href: "/studio/products", label: "Products", icon: "placeOrder", need: "catalog" },
      { href: "/studio/showroom", label: "Showroom", icon: "showroom", need: "catalog" },
      // Designed pop-ups for the business's clients, on its page.
      { href: "/studio/announcements", label: "Announcements", icon: "announcements", need: "catalog" },
      // Aming Pro and the public page's look (templates).
      { href: "/studio/pro", label: "Pro & page look", icon: "showroom", need: "catalog" },
      // The owner's plan, space and metered-tool use (no need: owner only).
      { href: "/studio/billing", label: "Usage & billing", icon: "payment" },
    ],
  },
  {
    // Pro: posting and scheduling to the business's social pages, their comments and messages, and results (packages/lib/social, through Zernio).
    id: "social",
    label: "Social Media",
    icon: "marketing",
    items: [
      { href: "/studio/social", label: "Posts", icon: "marketing", exact: true, need: "catalog" },
      { href: "/studio/social/inbox", label: "Inbox", icon: "chat", need: "catalog" },
      { href: "/studio/social/results", label: "Results", icon: "accounts", need: "catalog" },
      // Ads from Aming's Page leading to the business's page (packages/lib/ads).
      { href: "/studio/social/ads", label: "Ads", icon: "marketing", need: "catalog" },
      // Ready-made ad designs, like the price list flyer (owner, 2026-12-01).
      { href: "/studio/social/templates", label: "Ads templates", icon: "showroom", need: "catalog" },
      { href: "/studio/social/pages", label: "Pages", icon: "settings", need: "catalog" },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    icon: "settings",
    items: [{ href: "/studio/profile", label: "Business profile", icon: "settings" }],
  },
];

/** The menu as `access` sees it: the owner all of it, a team member what they were given (empty sections left out); `hide`: pages this business doesn't have. */
export function studioNavFor(access: StudioAccess, hide: string[] = []): StudioNavSection[] {
  return STUDIO_NAV.map((s) => ({ ...s, items: s.items.filter((i) => !hide.includes(i.href) && (i.need === "anyone" || canUse(access, i.need))) })).filter((s) => s.items.length > 0);
}

/** On the phone's bar (those the person can use); everything else is in "More". */
export const STUDIO_TABS = ["/studio", "/studio/wallet", "/studio/projects", "/studio/clients"];

const TITLES: Record<string, string> = {
  "/studio/bookings/new": "New booking",
  "/studio/projects/new": "New project",
  "/studio/clients/new": "New client",
  "/studio/quotations/new": "New quotation",
  "/studio/invoices/new": "New invoice",
};

/** The topbar title: the page's own, else its menu item's (the longest one it sits under). */
export function studioPageTitle(pathname: string): string {
  if (TITLES[pathname]) return TITLES[pathname];
  const item = STUDIO_NAV.flatMap((s) => s.items)
    .filter((i) => isCurrentStudioPage(pathname, { href: i.href }))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return item?.label ?? "My Business";
}

/** Whether `item` is the current page (or a page under it, unless `exact`). */
export function isCurrentStudioPage(pathname: string, item: Pick<StudioNavItem, "href" | "exact">): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
