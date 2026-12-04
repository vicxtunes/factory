// The "Book a Session" flyer's drawing (./BookSessionDesigner): a dark, pro
// services flyer — a full-bleed business photo in black & white with a warm
// glow, a heavy headline, a services checklist in a dark card, the business's
// contact numbers in a pill, and a drawn camera lens. One 1080×1350 layout,
// drawn at any size. Sister to ./flyer.ts (the price-list flyer).

import { ACCENTS, cleanLogo, wrap, H, W } from "./flyer";

/** The editable parts of a Book-a-Session flyer. */
export type BookSessionValues = {
  headline: string;
  /** The services shown with a tick (up to 7). */
  services: string[];
  /** Contact numbers shown in the pill at the foot. */
  phones: string[];
  /** Accent colour (hex) — the ticks, pill icon and lens rim. Defaults to the business's brand colour. */
  accent: string;
  /** The name beside the logo (off when the logo already says it). */
  showName: boolean;
  /** Moves the photo across (0 left … 1 right). */
  focus: number;
  /** How much bigger than just covering (1–2). */
  zoom: number;
};

/** Everything the drawing needs: the editable values plus the business's name and the fonts. */
export type BookSessionSpec = BookSessionValues & {
  studioName: string;
  /** The UI font (names, checklist, numbers). */
  font: string;
  /** The heavy display font for the headline (--font-flyer). */
  headFont: string;
};

const BG = "#0b0b0d";

/** A warm gold, used when the business has set no brand colour. */
export const DEFAULT_ACCENT = ACCENTS.Gold[0];

/** The business's defaults for a new flyer: its services, its numbers, its brand colour. */
export function bookSessionDefaults(data: { serviceNames: string[]; phones: string[]; brandColor?: string | null }): BookSessionValues {
  const fallback = ["Birthdays", "Weddings", "Special Ceremonies", "Photoshoots", "Business Shoots", "Trips & Tours Shoots"];
  const services = (data.serviceNames.length ? data.serviceNames : fallback).slice(0, 6);
  const accent = data.brandColor?.trim() || DEFAULT_ACCENT;
  return { headline: "Book a Session With Us", services, phones: data.phones, accent, showName: true, focus: 0.55, zoom: 1.15 };
}

/** `#rgb`/`#rrggbb` → an `rgba(…)` string at alpha `a`; falls back to a warm tone. */
function hexA(hex: string, a: number): string {
  const h = hex.trim().replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = Number.parseInt(full, 16);
  if (full.length !== 6 || Number.isNaN(n)) return `rgba(248,176,86,${a})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** A small check in a filled circle. */
function tick(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, accent: string): void {
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#0b0b0d";
  ctx.lineWidth = r * 0.28;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.42, cy + r * 0.02);
  ctx.lineTo(cx - r * 0.08, cy + r * 0.36);
  ctx.lineTo(cx + r * 0.45, cy - r * 0.34);
  ctx.stroke();
}

/** The Material "call" handset, filled, in a 24×24 box scaled to `s`. */
function handset(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 24, s / 24);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(6.6, 10.8);
  ctx.bezierCurveTo(8, 13.6, 10.4, 16, 13.2, 17.4);
  ctx.lineTo(15.4, 15.2);
  ctx.bezierCurveTo(15.7, 14.9, 16.1, 14.8, 16.5, 14.9);
  ctx.bezierCurveTo(17.7, 15.3, 19, 15.5, 20.3, 15.5);
  ctx.bezierCurveTo(20.9, 15.5, 21.3, 15.9, 21.3, 16.5);
  ctx.lineTo(21.3, 20);
  ctx.bezierCurveTo(21.3, 20.6, 20.9, 21, 20.3, 21);
  ctx.bezierCurveTo(11, 21, 3.3, 13.3, 3.3, 4);
  ctx.bezierCurveTo(3.3, 3.4, 3.7, 3, 4.3, 3);
  ctx.lineTo(7.8, 3);
  ctx.bezierCurveTo(8.4, 3, 8.8, 3.4, 8.8, 4);
  ctx.bezierCurveTo(8.8, 5.3, 9, 6.6, 9.4, 7.8);
  ctx.bezierCurveTo(9.5, 8.2, 9.4, 8.6, 9.1, 8.9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function draw(canvas: HTMLCanvasElement, width: number, spec: BookSessionSpec, photo: ImageBitmap | null, logo: ImageBitmap | null, camera: ImageBitmap | null): void {
  const height = Math.round((width * H) / W);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw that size.");
  const u = width / W;
  ctx.scale(u, u);
  ctx.textBaseline = "alphabetic";
  const accent = spec.accent;
  const f = (weight: number, size: number) => `${weight} ${size}px ${spec.font}`;
  const head = (weight: number, size: number) => `${weight} ${size}px ${spec.headFont}`;

  // Base, then the photo in black & white, covering, its focus where asked.
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  if (photo) {
    const scale = Math.max(W / photo.width, H / photo.height) * Math.min(2, Math.max(1, spec.zoom));
    const pw = photo.width * scale;
    const ph = photo.height * scale;
    ctx.save();
    ctx.imageSmoothingQuality = "high";
    try {
      ctx.filter = "grayscale(100%) brightness(0.92) contrast(1.06)";
    } catch {
      // Older canvas: the dark washes below still carry the look.
    }
    ctx.drawImage(photo, (W - pw) * (1 - spec.focus), (H - ph) * 0.18, pw, ph);
    ctx.restore();
  }

  // Darken: a strong foot (for the card and pill) and a left wash (for the headline).
  const foot = ctx.createLinearGradient(0, H * 0.3, 0, H);
  foot.addColorStop(0, "rgba(8,8,10,0)");
  foot.addColorStop(0.62, "rgba(8,8,10,0.82)");
  foot.addColorStop(1, "rgba(5,5,7,0.96)");
  ctx.fillStyle = foot;
  ctx.fillRect(0, 0, W, H);
  const side = ctx.createLinearGradient(0, 0, W * 0.8, 0);
  side.addColorStop(0, "rgba(8,8,10,0.72)");
  side.addColorStop(1, "rgba(8,8,10,0)");
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, W, H);

  // A restrained warm rim off the right edge — like the reference, not a flare.
  // Centres sit well off-canvas so only the edge catches the light.
  ctx.save();
  ctx.globalCompositeOperation = "soft-light";
  for (const [gx, gy, gr, a] of [
    [W * 1.12, H * 0.2, 560, 0.5],
    [W * 1.16, H * 0.78, 500, 0.4],
  ] as const) {
    const g = ctx.createRadialGradient(gx, gy, 40, gx, gy, gr);
    g.addColorStop(0, `rgba(248,176,86,${a})`);
    g.addColorStop(1, "rgba(248,176,86,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();

  const x0 = 72;
  // Text lives in the left column; the camera graphic fills the right.
  const colR = Math.round(W * 0.56);
  // The services card and the contact pill share this width (and left edge).
  const boxW = colR - x0;
  const boxR = 16; // modest corner radius, like the reference

  // The camera lens, bottom-right — bleeding off the corner on a soft accent glow
  // (drawn before the foot text so the pill can sit over it).
  if (camera) {
    const dw = W * 0.6;
    const dh = (camera.height / camera.width) * dw;
    const cxImg = W - dw + dw * 0.3; // bleed ~30% off the right edge
    const cyImg = H - dh + dh * 0.06; // slight bleed past the foot
    // Glow sits behind the lens (upper-right), so the barrel itself stays neutral.
    const gcx = cxImg + dw * 0.58;
    const gcy = cyImg + dh * 0.22;
    const gr = dw * 0.62;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createRadialGradient(gcx, gcy, 20, gcx, gcy, gr);
    glow.addColorStop(0, hexA(accent, 0.22));
    glow.addColorStop(1, hexA(accent, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(gcx, gcy, gr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Flipped horizontally so the glass faces the text, like the reference.
    ctx.save();
    ctx.translate(cxImg + dw, cyImg);
    ctx.scale(-1, 1);
    ctx.drawImage(camera, 0, 0, dw, dh);
    ctx.restore();
  }

  // Logo and name, top-right.
  ctx.fillStyle = "#ffffff";
  if (logo) {
    const mark = cleanLogo(logo);
    const lh = 72;
    const lw = Math.min(300, (mark.width / mark.height) * lh);
    ctx.drawImage(mark, W - x0 - lw, 78, lw, (lw / mark.width) * mark.height);
    if (spec.showName) {
      ctx.font = f(500, 26);
      ctx.textAlign = "right";
      ctx.fillText(spec.studioName.toUpperCase(), W - x0, 78 + lh + 34);
      ctx.textAlign = "left";
    }
  } else if (spec.showName) {
    ctx.font = f(700, 34);
    ctx.textAlign = "right";
    ctx.fillText(spec.studioName, W - x0, 112);
    ctx.textAlign = "left";
  }

  // Headline, left column, heavy, shrinking to fit up to 3 lines. Tight tracking
  // like the reference (set with the font, so wrapping measures it too).
  const canTrack = "letterSpacing" in ctx;
  const setHead = (s: number) => {
    ctx.font = head(700, s);
    if (canTrack) ctx.letterSpacing = `${(-s * 0.03).toFixed(1)}px`;
  };
  const maxW = colR - x0;
  let size = 158;
  setHead(size);
  while (size > 70 && (wrap(ctx, spec.headline, maxW, 0).length > 3 || wrap(ctx, spec.headline, maxW, 0).some((l) => ctx.measureText(l).width > maxW))) {
    setHead((size -= 4));
  }
  const hlines = wrap(ctx, spec.headline, maxW, 0).slice(0, 3);
  const lineH = size * 0.88; // tight leading, like the reference
  const headTop = 560 - ((hlines.length - 1) * lineH) / 2;
  ctx.fillStyle = "#ffffff";
  hlines.forEach((l, i) => ctx.fillText(l, x0, headTop + size * 0.74 + i * lineH));
  if (canTrack) ctx.letterSpacing = "0px"; // the body text below is not tracked
  const headBottom = headTop + size * 0.74 + (hlines.length - 1) * lineH;

  // Contact pill at the very foot.
  const phones = spec.phones.filter((p) => p && p.trim());
  const pillH = 76;
  const pillY = H - 70 - pillH;
  let pillBottom = H - 70;
  // The services text matches the contact numbers' size (set below).
  let contactSize = 34;
  if (phones.length) {
    const label = phones.join("   /   ");
    const iconS = 36;
    const gap = 16;
    const sidePad = 28;
    // Shrink the numbers until the icon + text fit inside the fixed-width pill.
    let ps = 34;
    ctx.font = f(600, ps);
    while (ps > 18 && iconS + gap + ctx.measureText(label).width + sidePad * 2 > boxW) {
      ctx.font = f(600, (ps -= 1));
    }
    contactSize = ps;
    const contentW = iconS + gap + ctx.measureText(label).width;
    const startX = x0 + (boxW - contentW) / 2; // centre the icon + numbers
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2;
    ctx.fillStyle = "rgba(10,10,12,0.5)";
    ctx.beginPath();
    ctx.roundRect(x0, pillY, boxW, pillH, boxR);
    ctx.fill();
    ctx.stroke();
    handset(ctx, startX, pillY + (pillH - iconS) / 2, iconS, accent);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, startX + iconS + gap, pillY + pillH / 2 + ps * 0.35);
    pillBottom = pillY;
  }

  // Services checklist in a dark card, filling the space between headline and pill.
  const services = spec.services.map((s) => s.trim()).filter(Boolean).slice(0, 7);
  if (services.length) {
    const cardTop = headBottom + 44;
    const cardBottom = pillBottom - 34;
    const cardW = boxW;
    const pad = 30;
    const room = cardBottom - cardTop;
    // Roomy rows like the reference; shrink only if the space is tight.
    let rowH = 72;
    while (rowH > 46 && services.length * rowH + pad * 2 > room) rowH -= 2;
    const cardH = services.length * rowH + pad * 2 - (rowH - 46);
    ctx.fillStyle = "rgba(10,10,12,0.6)";
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x0, cardTop, cardW, cardH, boxR);
    ctx.fill();
    ctx.stroke();
    const tickR = 14;
    const fontSize = contactSize; // same size as the contact numbers
    ctx.font = f(300, fontSize); // semi-light
    services.forEach((s, i) => {
      const cy = cardTop + pad + rowH / 2 + i * rowH - (rowH - 46) / 2;
      tick(ctx, x0 + pad + tickR, cy, tickR, accent);
      ctx.fillStyle = "#ffffff";
      const textX = x0 + pad + tickR * 2 + 20;
      const text = wrap(ctx, s, cardW - (textX - x0) - pad, 0)[0] ?? s;
      ctx.fillText(text, textX, cy + fontSize * 0.36);
    });
  }
}
