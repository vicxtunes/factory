"use client";

// The flyer templates on offer. Each is a card (its own live preview) in the
// Ads-templates gallery (business: ./AdTemplates; Aming team: packages/ui/managed/
// FlyerWorkspace), and opens its own designer. A template draws from and saves to
// a flyer source — the business's own session by default, or a managed business
// when the team passes a tenant-scoped one (./PriceListDesigner, packages/lib/managed).

import type { FC } from "react";

import { BookSessionDesigner, BookSessionPreview } from "./BookSessionDesigner";
import { PriceListDesigner, PriceListPreview } from "./PriceListDesigner";
import type { FlyerForAd, FlyerSource } from "./PriceListDesigner";

export interface FlyerTemplateDef {
  id: string;
  name: string;
  blurb: string;
  Preview: FC<{ source?: FlyerSource }>;
  Designer: FC<{ source?: FlyerSource; onClose: () => void; onUseAsAd?: (flyer: FlyerForAd) => void }>;
}

export const FLYER_TEMPLATES: FlyerTemplateDef[] = [
  { id: "price-list", name: "Price list flyer", blurb: "Packages and prices", Preview: PriceListPreview, Designer: PriceListDesigner },
  { id: "book-session", name: "Book a session", blurb: "Services checklist, dark and bold", Preview: BookSessionPreview, Designer: BookSessionDesigner },
];
