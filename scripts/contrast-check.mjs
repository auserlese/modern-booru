// WCAG contrast of the theme tokens in apps/web/src/app/styles/theme.css, per theme. Every text tier (--foreground,
// --muted-foreground, --subtle) and the accent, destructive and tag colours must reach AA (4.5:1) on the three
// surfaces they are drawn on (--background, --card, --muted). The design's fourth tier (text-4) is a decoration
// and placeholder tier that the app does not use for text, so it has no token. Exits 1 on a failure.
//
//   node scripts/contrast-check.mjs
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../apps/web/src/app/styles/theme.css", import.meta.url), "utf8");
const themes = {};

for (const match of css.matchAll(/((?::root,\s*)?\.theme-(\w+))\s*\{([^}]*)\}/g)) {
  themes[match[2]] = Object.fromEntries(
    [...match[3].matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])
  );
}

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function parse(value) {
  let m = /^#([0-9a-f]{6})$/i.exec(value);

  if (m) {
    const n = parseInt(m[1], 16);

    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255), a: 1 };
  }

  m = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/.exec(value);

  if (m) {
    return { rgb: [m[1], m[2], m[3]].map((v) => Number(v) / 255), a: m[4] === undefined ? 1 : Number(m[4]) };
  }

  m = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(value);

  if (m) {
    const [L, C, h] = [Number(m[1]), Number(m[2]), (Number(m[3]) * Math.PI) / 180];
    const a = C * Math.cos(h);
    const b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
    ].map((v) => Math.min(1, Math.max(0, gamma(v))));

    return { rgb, a: m[4] === undefined ? 1 : Number(m[4]) };
  }

  throw new Error(`cannot parse colour ${value}`);
}

const over = (top, under) => ({
  rgb: top.rgb.map((c, i) => c * top.a + under.rgb[i] * (1 - top.a)),
  a: 1,
});
const luminance = ({ rgb }) => {
  const [r, g, b] = rgb.map(lin);

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (fg, bg) => {
  const [hi, lo] = [luminance(fg), luminance(bg)].toSorted((x, y) => y - x);

  return (hi + 0.05) / (lo + 0.05);
};

const surfaces = ["background", "card", "muted"];
const text = ["foreground", "muted-foreground", "subtle", "primary", "destructive"];
const tags = ["tag-artist", "tag-character", "tag-copyright", "tag-meta", "tag-general"];
let failed = false;

for (const [name, tokens] of Object.entries(themes)) {
  const token = (key) => parse(tokens[key]);
  const rows = [];

  for (const key of [...text, ...tags]) {
    const cells = surfaces.map((surface) => {
      const bg = token(surface);
      const value = ratio(over(token(key), bg), bg);
      const need = 4.5;

      if (value < need) {
        failed = true;
      }

      return `${value.toFixed(2)}${value < need ? "!" : " "}`;
    });

    rows.push(`  ${key.padEnd(18)}${cells.join("  ")}`);
  }

  const button = ratio(token("primary-foreground"), token("primary"));

  if (button < 4.5) {
    failed = true;
  }

  process.stdout.write(
    `${name}\n  ${"".padEnd(18)}${surfaces.map((s) => s.padEnd(6)).join("  ")}\n${rows.join("\n")}\n  primary-foreground on primary  ${button.toFixed(2)}${button < 4.5 ? "!" : ""}\n`
  );
}

process.stdout.write(failed ? "\ncontrast: FAIL (! marks a pair under its floor)\n" : "\ncontrast: ok\n");
process.exit(failed ? 1 : 0);
