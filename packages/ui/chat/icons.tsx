// Chat icons: Lucide (lucide.dev, owner 2026-11-28), matching the rest of the app.

import { ChevronLeft, CircleAlert, ClipboardList, File, Info, LifeBuoy, MessageCircle, Mic, Paperclip, Pause, Play, Plus, Search, SendHorizontal, Trash2, Users, type LucideIcon } from "lucide-react";

type IconProps = { className?: string };
const line = (Icon: LucideIcon, { className }: IconProps) => <Icon className={className} strokeWidth={1.6} aria-hidden />;
const solid = (Icon: LucideIcon, { className }: IconProps) => <Icon className={className} strokeWidth={1.6} fill="currentColor" aria-hidden />;

export function ChatIcon(p: IconProps) {
  return line(MessageCircle, p);
}
export function PaperclipIcon(p: IconProps) {
  return line(Paperclip, p);
}
export function SendIcon(p: IconProps) {
  return line(SendHorizontal, p);
}
export function BackIcon(p: IconProps) {
  return line(ChevronLeft, p);
}
export function InfoIcon(p: IconProps) {
  return line(Info, p);
}
export function PlusIcon(p: IconProps) {
  return line(Plus, p);
}
export function FileIcon(p: IconProps) {
  return line(File, p);
}
export function GroupIcon(p: IconProps) {
  return line(Users, p);
}
export function OrderIcon(p: IconProps) {
  return line(ClipboardList, p);
}
export function SupportIcon(p: IconProps) {
  return line(LifeBuoy, p);
}
export function MicIcon(p: IconProps) {
  return line(Mic, p);
}
export function TrashIcon(p: IconProps) {
  return line(Trash2, p);
}
export function SearchIcon(p: IconProps) {
  return line(Search, p);
}
export function PlayIcon(p: IconProps) {
  return solid(Play, p);
}
export function PauseIcon(p: IconProps) {
  return solid(Pause, p);
}
export function IssueIcon(p: IconProps) {
  return line(CircleAlert, p);
}
