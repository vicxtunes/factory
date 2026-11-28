// Navigation icons shared by every portal's sidebar and the mobile home bar
// (packages/ui/HomeBar.tsx): Lucide (lucide.dev, owner 2026-11-28), one stroke
// weight, colour from the text. Plain functions with no hooks, so they work in
// both server and client components.

import {
  ArrowLeft,
  Calendar,
  Camera,
  ClipboardList,
  CreditCard,
  Factory,
  FileText,
  Folder,
  Handshake,
  HardHat,
  History,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  Megaphone,
  Monitor,
  Package,
  Palette,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";

type P = { className?: string };
const draw = (Icon: LucideIcon, { className }: P) => <Icon className={className} strokeWidth={1.6} aria-hidden />;

export function DashboardIcon(p: P) {
  return draw(LayoutDashboard, p);
}
export function OrdersIcon(p: P) {
  return draw(ClipboardList, p);
}
export function WorkersIcon(p: P) {
  return draw(HardHat, p);
}
export function AdminsIcon(p: P) {
  return draw(ShieldCheck, p);
}
export function ClientsIcon(p: P) {
  return draw(Users, p);
}
export function AgentsIcon(p: P) {
  return draw(Handshake, p);
}
export function ProductsIcon(p: P) {
  return draw(Package, p);
}
export function DesignersIcon(p: P) {
  return draw(Palette, p);
}
export function AnnouncementIcon(p: P) {
  return draw(Megaphone, p);
}
export function SupportIcon(p: P) {
  return draw(LifeBuoy, p);
}
export function MarketingIcon(p: P) {
  return draw(TrendingUp, p);
}
export function AccountsIcon(p: P) {
  return draw(Landmark, p);
}
export function DisplayIcon(p: P) {
  return draw(Monitor, p);
}
export function HistoryIcon(p: P) {
  return draw(History, p);
}
export function PaymentIcon(p: P) {
  return draw(CreditCard, p);
}
export function PlaceOrderIcon(p: P) {
  return draw(ShoppingBag, p);
}
export function ShowroomIcon(p: P) {
  return draw(Store, p);
}
export function StudioIcon(p: P) {
  return draw(Camera, p);
}
export function FilesIcon(p: P) {
  return draw(Folder, p);
}
export function InvoiceIcon(p: P) {
  return draw(FileText, p);
}
export function SettingsIcon(p: P) {
  return draw(Settings, p);
}
export function CalendarIcon(p: P) {
  return draw(Calendar, p);
}
export function TasksIcon(p: P) {
  return draw(ListChecks, p);
}
export function BackIcon(p: P) {
  return draw(ArrowLeft, p);
}
export function ProductionIcon(p: P) {
  return draw(Factory, p);
}
