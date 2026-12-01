// The app's line icons: Lucide (lucide.dev, owner 2026-11-28: "wherever we
// need icons, use real Lucide icons"). The names are the ones screens already
// use; each is a Lucide icon at one stroke weight, sized by className, its
// colour from the text.

import {
  ArrowLeft as LArrowLeft,
  ArrowRight as LArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  AudioLines,
  Blend,
  Calendar as LCalendar,
  Check as LCheck,
  ChevronLeft,
  CircleCheck,
  CircleX,
  Copy as LCopy,
  Download as LDownload,
  ExternalLink,
  Eye as LEye,
  FileText as LFileText,
  FlaskConical,
  Globe as LGlobe,
  Info,
  LayoutTemplate,
  Megaphone as LMegaphone,
  MessageCircle,
  MousePointerClick,
  Music as LMusic,
  Paintbrush,
  Pause as LPause,
  Pencil,
  Phone as LPhone,
  Play as LPlay,
  Plus as LPlus,
  Ratio as LRatio,
  Receipt as LReceipt,
  Redo2,
  Replace as LReplace,
  Scissors as LScissors,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquareSplitHorizontal,
  Sticker as LSticker,
  Timer as LTimer,
  Trash2,
  TriangleAlert,
  Type,
  Undo2,
  User,
  Volume2,
  VolumeX,
  Wallet as LWallet,
  WandSparkles,
  X,
  ZoomIn as LZoomIn,
  ZoomOut as LZoomOut,
  type LucideProps,
} from "lucide-react";

type P = { className?: string };
const line = ({ className = "size-5" }: P): LucideProps => ({ className, strokeWidth: 1.75, "aria-hidden": true });
const solid = (p: P): LucideProps => ({ ...line(p), fill: "currentColor" });

export const Close = (p: P) => <X {...line(p)} />;
export const Back = (p: P) => <ChevronLeft {...line(p)} />;
export const Check = (p: P) => <LCheck {...line(p)} />;
export const Play = (p: P) => <LPlay {...solid(p)} />;
export const Pause = (p: P) => <LPause {...solid(p)} />;
export const Undo = (p: P) => <Undo2 {...line(p)} />;
export const Redo = (p: P) => <Redo2 {...line(p)} />;
export const Scissors = (p: P) => <LScissors {...line(p)} />;
export const Split = (p: P) => <SquareSplitHorizontal {...line(p)} />;
export const Trash = (p: P) => <Trash2 {...line(p)} />;
export const Copy = (p: P) => <LCopy {...line(p)} />;
export const Volume = (p: P) => <Volume2 {...line(p)} />;
export const Mute = (p: P) => <VolumeX {...line(p)} />;
export const Music = (p: P) => <LMusic {...line(p)} />;
export const Text = (p: P) => <Type {...line(p)} />;
export const Filters = (p: P) => <Blend {...line(p)} />;
export const Adjust = (p: P) => <SlidersHorizontal {...line(p)} />;
export const Ratio = (p: P) => <LRatio {...line(p)} />;
export const Sticker = (p: P) => <LSticker {...line(p)} />;
export const Edit = (p: P) => <Pencil {...line(p)} />;
export const Transition = (p: P) => <ArrowRightLeft {...line(p)} />;
export const Animate = (p: P) => <WandSparkles {...line(p)} />;
export const Style = (p: P) => <Paintbrush {...line(p)} />;
export const ArrowLeft = (p: P) => <LArrowLeft {...line(p)} />;
export const ArrowRight = (p: P) => <LArrowRight {...line(p)} />;
export const SendUp = (p: P) => <ArrowUpRight {...line(p)} />;
export const Plus = (p: P) => <LPlus {...line(p)} />;
export const Download = (p: P) => <LDownload {...line(p)} />;
export const Extract = (p: P) => <AudioLines {...line(p)} />;
export const Timer = (p: P) => <LTimer {...line(p)} />;
export const Replace = (p: P) => <LReplace {...line(p)} />;
export const ZoomIn = (p: P) => <LZoomIn {...line(p)} />;
export const ZoomOut = (p: P) => <LZoomOut {...line(p)} />;

// Business screens (Ads, Leads, Messages, toasts).
export const Megaphone = (p: P) => <LMegaphone {...line(p)} />;
export const Template = (p: P) => <LayoutTemplate {...line(p)} />;
export const LinkOut = (p: P) => <ExternalLink {...line(p)} />;
export const Phone = (p: P) => <LPhone {...line(p)} />;
export const Sparkle = (p: P) => <Sparkles {...line(p)} />;
export const Wallet = (p: P) => <LWallet {...line(p)} />;
export const Globe = (p: P) => <LGlobe {...line(p)} />;
export const UserIcon = (p: P) => <User {...line(p)} />;
export const Chat = (p: P) => <MessageCircle {...line(p)} />;
export const Beaker = (p: P) => <FlaskConical {...line(p)} />;
export const FileText = (p: P) => <LFileText {...line(p)} />;
export const Receipt = (p: P) => <LReceipt {...line(p)} />;
export const Stop = (p: P) => <Square {...solid(p)} />;
export const CheckCircle = (p: P) => <CircleCheck {...line(p)} />;
export const Eye = (p: P) => <LEye {...line(p)} />;
export const Pointer = (p: P) => <MousePointerClick {...line(p)} />;
export const Calendar = (p: P) => <LCalendar {...line(p)} />;
export const XCircle = (p: P) => <CircleX {...line(p)} />;
export const InfoCircle = (p: P) => <Info {...line(p)} />;
export const AlertTriangle = (p: P) => <TriangleAlert {...line(p)} />;
