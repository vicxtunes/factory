"use client";

import { usePathname } from "next/navigation";

import type { NotificationRow } from "@repo/lib/types";

import { ChatLauncher } from "@repo/ui/chat/ChatLauncher";
import { BackButton } from "@repo/ui/navigation/back";

import { NotificationMenu } from "./notification-menu";
import { UserMenu } from "./user-menu";

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/dashboard/orders": "Office Orders",
  "/dashboard/orders/new": "New order",
  "/dashboard/order-approvals": "Client Orders",
  "/dashboard/marketing": "Marketing",
  "/dashboard/workers": "Workers & stations",
  "/dashboard/designers": "Graphics designers",
  "/dashboard/admins": "Dashboard admins",
  "/dashboard/support": "Support reports",
  "/dashboard/announcements": "Announcements",
  "/dashboard/accounts": "Accounts",
  "/dashboard/accounts/payments": "Payments",
  "/dashboard/accounts/today": "Today",
  "/dashboard/accounts/expenses": "Expenses",
  "/dashboard/accounts/sales": "Sales",
  "/dashboard/accounts/clients": "Client accounts",
  "/dashboard/accounts/owed": "Money we owe",
  "/dashboard/production": "Production",
  "/dashboard/production/materials": "Materials",
  "/dashboard/production/products": "Product costs",
  "/dashboard/production/speed": "Production speed",
  "/dashboard/studios": "Businesses",
  "/dashboard/ads": "Ads",
  "/dashboard/social": "Social media",
  "/dashboard/music": "Music library",
  "/dashboard/service-templates": "Service templates",
  "/support": "Support",
  "/chat": "Chat",
};

// A page without its own title (e.g. one client's account) takes its
// section's: the longest listed path it sits under.
function sectionTitle(pathname: string): string {
  const parent = Object.keys(PAGE_TITLES)
    .filter((path) => pathname.startsWith(`${path}/`))
    .sort((a, b) => b.length - a.length)[0];
  return parent ? PAGE_TITLES[parent] : "Dashboard";
}

export function DashboardTopbar({
  email,
  fullName,
  avatarUrl,
  role,
  notifications,
}: {
  email: string | null;
  fullName: string | null;
  avatarUrl: string | null;
  role: string;
  notifications: NotificationRow[];
}) {
  const pathname = usePathname();
  const title = PAGE_TITLES[pathname] ?? sectionTitle(pathname);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-4 border-b border-border bg-surface px-4 sm:px-6">
      <span className="flex min-w-0 items-center gap-1">
        <BackButton />
        <h1 className="truncate text-base font-semibold">{title}</h1>
      </span>
      <div className="relative ml-auto flex items-center gap-3">
        <ChatLauncher />
        <NotificationMenu initial={notifications} />
        <UserMenu email={email} fullName={fullName} avatarUrl={avatarUrl} role={role} />
      </div>
    </header>
  );
}
