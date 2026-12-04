// The price-list flyer's drawing (./PriceListDesigner): one 1080 × 1350 layout drawn at any size.

type Service = { name: string; packages: { name: string; price: string; inclusions: string[]; note: string | null }[] };

export const W = 1080;
export const H = 1350;
export const ACCENTS = {
  Orange: ["#FBB04B", "#F2842A"],
  Gold: ["#F6D27A", "#C9962E"],
  Rose: ["#F7A1B5", "#E0567B"],
  Teal: ["#6FE3D2", "#16A394"],
  White: ["#FFFFFF", "#E5E7EB"],
} as const;
export type Accent = keyof typeof ACCENTS;

export type Spec = {
  studioName: string;
  service: Service;
  note: string;
  accent: Accent;
  /** Moves the photo across: 1 slides it (and the person in it) as far right as it goes, 0 as far left. */
  focus: number;
  /** How much bigger than just covering (1–2), so a photo can be pushed to the right. */
  zoom: number;
  /** The name beside the logo (off when the logo already says it). */
  showName: boolean;
  font: string;
};

/** Text with even letter spacing, drawn letter by letter (canvas spacing isn't in every browser); returns its width. */
export function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number, draw = true): number {
  let at = x;
  for (const ch of text) {
    if (draw) ctx.fillText(ch, at, y);
    at += ctx.measureText(ch).width + gap;
  }
  return at - x - (text ? gap : 0);
}

export function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, gap: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && spaced(ctx, next, 0, 0, gap, false) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** A package name on its tab: one line, or two balanced ones when long ("STUDIO" / "PACKAGE 1"). */
function tabLines(ctx: CanvasRenderingContext2D, name: string, max: number, gap: number): string[] {
  const up = name.toUpperCase();
  if (spaced(ctx, up, 0, 0, gap, false) <= max) return [up];
  const words = up.split(/\s+/);
  let best: string[] = [up];
  let worst = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const w = Math.max(spaced(ctx, a, 0, 0, gap, false), spaced(ctx, b, 0, 0, gap, false));
    if (w < worst) {
      worst = w;
      best = [a, b];
    }
  }
  return best;
}

const cleaned = new WeakMap<ImageBitmap, HTMLCanvasElement>();

/**
 * The logo white, on a see-through background (owner, 2026-12-01: never a white box). A PNG with
 * see-through parts keeps its shape; a logo on a plain background loses it and the rest turns white.
 */
export function cleanLogo(logo: ImageBitmap): HTMLCanvasElement {
  const done = cleaned.get(logo);
  if (done) return done;
  const c = document.createElement("canvas");
  c.width = logo.width;
  c.height = logo.height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(logo, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const at = (x: number, y: number) => (y * c.width + x) * 4;
  // The background: the commonest colour round the edge (a corner can be part of the logo).
  const edge: number[] = [];
  for (let x = 0; x < c.width; x++) edge.push(at(x, 0), at(x, c.height - 1));
  for (let y = 1; y < c.height - 1; y++) edge.push(at(0, y), at(c.width - 1, y));
  const seeThrough = edge.filter((i) => d[i + 3]! < 128).length > edge.length / 4;
  const counts = new Map<string, number[]>();
  for (const i of edge) {
    const key = `${d[i]! >> 4},${d[i + 1]! >> 4},${d[i + 2]! >> 4}`;
    counts.set(key, [...(counts.get(key) ?? []), i]);
  }
  const common = [...counts.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  const bg = [0, 1, 2].map((k) => common.reduce((sum, i) => sum + d[i + k]!, 0) / Math.max(1, common.length));
  for (let i = 0; i < d.length; i += 4) {
    let a: number;
    if (seeThrough) a = d[i + 3]!;
    else {
      // How far from the background colour: near it is background, far is the logo; a soft edge between.
      const dist = Math.hypot(d[i]! - bg[0]!, d[i + 1]! - bg[1]!, d[i + 2]! - bg[2]!);
      a = Math.max(0, Math.min(255, ((dist - 40) / 50) * 255));
    }
    d[i] = d[i + 1] = d[i + 2] = 255;
    d[i + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  // Trimmed to the logo itself: an upload with wide empty margins would draw tiny.
  let [x1, y1, x2, y2] = [c.width, c.height, -1, -1];
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (d[at(x, y) + 3]! > 24) {
        x1 = Math.min(x1, x);
        y1 = Math.min(y1, y);
        x2 = Math.max(x2, x);
        y2 = Math.max(y2, y);
      }
  const out = document.createElement("canvas");
  if (x2 < x1) {
    cleaned.set(logo, c);
    return c;
  }
  out.width = x2 - x1 + 1;
  out.height = y2 - y1 + 1;
  out.getContext("2d")!.drawImage(c, x1, y1, out.width, out.height, 0, 0, out.width, out.height);
  cleaned.set(logo, out);
  return out;
}

/** A logo that's only a symbol (about as wide as tall) needs the name beside it; a wide one usually says it. */
export const logoIsSymbol = (logo: ImageBitmap) => {
  const mark = cleanLogo(logo);
  return mark.width / mark.height < 1.8;
};

export function draw(canvas: HTMLCanvasElement, width: number, spec: Spec, photo: ImageBitmap | null, logo: ImageBitmap | null): void {
  const height = Math.round((width * H) / W);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw that size.");
  const u = width / W;
  ctx.scale(u, u);
  ctx.textBaseline = "alphabetic";
  const [light, deep] = ACCENTS[spec.accent];
  const f = (weight: number, size: number, italic = false) => `${italic ? "italic " : ""}${weight} ${size}px ${spec.font}`;

  // The photo, covering, its focus where asked; a warm dark wash on the left and at the foot for the words.
  ctx.fillStyle = "#1c0b04";
  ctx.fillRect(0, 0, W, H);
  if (photo) {
    const scale = Math.max(W / photo.width, H / photo.height) * Math.min(2, Math.max(1, spec.zoom));
    const pw = photo.width * scale;
    const ph = photo.height * scale;
    ctx.imageSmoothingQuality = "high";
    // Across where asked; up and down, kept nearer the top so heads stay in.
    ctx.drawImage(photo, (W - pw) * (1 - spec.focus), (H - ph) * 0.3, pw, ph);
  }
  const left = ctx.createLinearGradient(0, 0, W * 0.72, 0);
  left.addColorStop(0, "rgba(28,10,4,0.9)");
  left.addColorStop(0.55, "rgba(28,10,4,0.55)");
  left.addColorStop(1, "rgba(28,10,4,0)");
  ctx.fillStyle = left;
  ctx.fillRect(0, 0, W, H);
  const foot = ctx.createLinearGradient(0, H * 0.74, 0, H);
  foot.addColorStop(0, "rgba(20,8,3,0)");
  foot.addColorStop(1, "rgba(20,8,3,0.8)");
  ctx.fillStyle = foot;
  ctx.fillRect(0, H * 0.74, W, H * 0.26);

  // Logo and name.
  const x0 = 72;
  ctx.fillStyle = "#ffffff";
  let nameX = x0;
  if (logo) {
    const mark = cleanLogo(logo);
    const lh = 96;
    const lw = Math.min(260, (mark.width / mark.height) * lh);
    const drawnH = (lw / mark.width) * mark.height;
    ctx.drawImage(mark, x0, 80 + (lh - drawnH) / 2, lw, drawnH);
    nameX = x0 + lw + 22;
  }
  if (!logo || spec.showName) {
    // Small and light (owner, 2026-12-01: "smaller, minimal"): the service's name is what reads first.
    const size = logo ? 32 : 38;
    const lineH = size * 1.2;
    ctx.font = f(300, size);
    const nameLines = wrap(ctx, spec.studioName, 400, 0).slice(0, 2);
    nameLines.forEach((l, i) => ctx.fillText(l, nameX, 128 + size * 0.35 - ((nameLines.length - 1) * lineH) / 2 + i * lineH));
  }

  // The service it's for (owner, 2026-12-01: "how do people know which pack is this"), big, in the colour; shrinks to fit two lines.
  let size = 76;
  ctx.font = f(800, size);
  while (size > 44 && wrap(ctx, spec.service.name, 470, 0).length > 2) ctx.font = f(800, (size -= 4));
  const titleLines = wrap(ctx, spec.service.name, 470, 0).slice(0, 2);
  ctx.fillStyle = light;
  titleLines.forEach((l, i) => ctx.fillText(l, x0, 236 + size * 0.8 + i * size * 1.05));
  const top = 236 + titleLines.length * size * 1.05 + 30;

  // The note at the foot: "Note:" in the colour, then the words, the first line sharing its row.
  const noteGap = 1.6;
  const noteText = spec.note.trim();
  ctx.font = f(700, 24, true);
  const labelW = spaced(ctx, "Note: ", 0, 0, noteGap, false);
  ctx.font = f(400, 24, true);
  const first = noteText ? (wrap(ctx, noteText, 780 - labelW, noteGap)[0] ?? "") : "";
  const rows = noteText ? [first, ...wrap(ctx, noteText.slice(first.length).trim(), 780, noteGap)].slice(0, 4) : [];
  const noteTop = H - 70 - (rows.length - 1) * 38;
  if (rows.length) {
    ctx.font = f(700, 24, true);
    ctx.fillStyle = light;
    spaced(ctx, "Note: ", x0, noteTop, noteGap);
    ctx.font = f(400, 24, true);
    ctx.fillStyle = "#ffffff";
    rows.forEach((r, i) => spaced(ctx, r, i === 0 ? x0 + labelW : x0, noteTop + i * 38, noteGap));
  }
  const bottom = rows.length ? noteTop - 24 - 40 : H - 70;

  // The packages: shrink together until they fit between the name and the note.
  // A package's short note goes after its price ("30 mins"); a longer one leads its list instead.
  const packs = spec.service.packages.slice(0, 3).map((p) => (p.note && p.note.length > 24 ? { ...p, inclusions: [p.note, ...p.inclusions].slice(0, 4), note: null } : p));
  const heightAt = (k: number) =>
    packs.reduce((sum, p) => sum + (92 + 20 + Math.min(p.inclusions.length, 4) * 36 + 8 + 104 + 30) * k, 0);
  let k = 1;
  const room = bottom - top;
  while (k > 0.5 && heightAt(k) > room) k -= 0.04;
  let y = top;
  for (const p of packs) {
    // The tab: a pill, square-ish on the left, round on the right.
    const tw = 340 * k;
    const th = 92 * k;
    const tab = ctx.createLinearGradient(x0, 0, x0 + tw, 0);
    tab.addColorStop(0, light);
    tab.addColorStop(1, deep);
    ctx.fillStyle = tab;
    ctx.beginPath();
    ctx.roundRect(x0, y, tw, th, [10 * k, th / 2, th / 2, 10 * k]);
    ctx.fill();
    ctx.font = f(600, 25 * k);
    const tabGap = 6 * k;
    const lines = tabLines(ctx, p.name, tw - 70 * k, tabGap).slice(0, 2);
    ctx.fillStyle = spec.accent === "White" ? "#1c0b04" : "#ffffff";
    const lineH = 32 * k;
    const firstBase = y + th / 2 - ((lines.length - 1) * lineH) / 2 + 9 * k;
    lines.forEach((l, i) => spaced(ctx, l, x0 + 30 * k, firstBase + i * lineH, tabGap));
    y += th + 20 * k;

    // What it includes.
    ctx.fillStyle = "#ffffff";
    ctx.font = f(400, 26 * k);
    for (const inc of p.inclusions.slice(0, 4)) {
      const ty = y + 22 * k;
      ctx.beginPath();
      ctx.moveTo(x0 + 2 * k, ty - 17 * k);
      ctx.lineTo(x0 + 14 * k, ty - 10 * k);
      ctx.lineTo(x0 + 2 * k, ty - 3 * k);
      ctx.closePath();
      ctx.fill();
      const fit = wrap(ctx, inc, 560 * k, 1.5 * k)[0] ?? inc;
      spaced(ctx, fit, x0 + 26 * k, ty, 1.5 * k);
      y += 36 * k;
    }
    y += 8 * k;

    // The price: the currency small, the number big; a short note after it, like "(30 mins)".
    const [cur, ...num] = p.price.split(" ");
    const big = num.join(" ") || cur;
    const base = y + 88 * k;
    let px = x0;
    if (num.length) {
      ctx.font = f(700, 36 * k);
      ctx.fillText(cur, px, base - 46 * k);
      px += ctx.measureText(cur).width + 10 * k;
    }
    ctx.font = f(800, 104 * k);
    px += spaced(ctx, big, px, base, -2 * k) + 14 * k;
    if (p.note && p.note.length <= 24) {
      ctx.font = f(400, 26 * k);
      spaced(ctx, `(${p.note})`, px, base - 4 * k, 1.5 * k);
    }
    y += 104 * k + 30 * k;
  }
}

