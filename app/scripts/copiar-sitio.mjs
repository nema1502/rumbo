// Copies the landing (site/) into app/public/, so that one Next app serves the whole site: the landing at / and
// /numeros (next.config.ts rewrites those two), and the app everywhere else. site/ is still the only source: what this
// leaves in app/public/ is ignored by git, and it is lighter than what is written there (servedText).
//
// It runs before next dev and next build (package.json). Whoever starts Next another way calls copySite() first:
//
//   import { copySite } from "./copiar-sitio.mjs";
//   copySite();
//
// A build uploaded to Vercel from app/ has no ../site: it uses the copy that travelled with it. With neither the
// original nor a whole copy it fails, because the alternative is a site whose front page is a 404.
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * What is copied, and the only names this script ever deletes in app/public/. The same names are in .gitignore.
 * Left out on purpose: vercel.json (the headers are in next.config.ts), og.html (only used to draw assets/og.png)
 * and robots.txt (the one in app/public/ covers the whole site).
 */
export const SITE_ENTRIES = [
  "index.html",
  "numeros.html",
  "styles.css",
  "isla.css",
  "viaje.css",
  "numeros.css",
  "rumbo.js",
  "islas.js",
  "isla.js",
  "viaje.js",
  "numeros.js",
  "favicon.ico",
  "sitemap.xml",
  "assets",
  "datos",
];

/** Comments are for whoever reads the code. In a script, only the ones that have whole lines for themselves: "//" is also in every address. */
const COMMENTS = {
  ".html": /[ \t]*<!--(?:(?!-->)[\s\S])*-->(?:\r?\n)?/g,
  ".css": /[ \t]*\/\*(?:(?!\*\/)[\s\S])*\*\/(?:\r?\n)?/g,
  ".js": /^[ \t]*(?:\/\/.*|\/\*\*(?:(?!\*\/)[\s\S])*\*\/)[ \t]*(?:\r?\n|$)/gm,
};

/**
 * What a phone downloads for one of the files of the landing: without comments and, in a page, with its style sheets inside. A sheet in
 * its own file is one more trip to the server before anything is painted, and on a slow phone that is half a second.
 */
export function servedText(from, name) {
  const text = readFileSync(join(from, name), "utf8").replace(COMMENTS[extname(name)], "");
  return text.replace(/<link rel="stylesheet" href="([\w-]+\.css)">/g, (_, sheet) => `<style>\n${servedText(from, sheet)}</style>`);
}

const missingIn = (dir) => SITE_ENTRIES.filter((name) => !existsSync(join(dir, name)));

/**
 * Copies the landing and says what it did: "copied", "kept" (there is no site/, the copy that was there is used) or
 * "skipped" (the Solana edition has no landing). Throws if the landing cannot be served.
 */
export function copySite({ from = join(APP_DIR, "..", "site"), to = join(APP_DIR, "public"), chain = process.env.RUMBO_CHAIN } = {}) {
  if ((chain ?? "").trim().toLowerCase() === "solana") return "skipped";

  if (!existsSync(from)) {
    const missing = missingIn(to);
    if (missing.length === 0) return "kept";
    throw new Error(
      `The landing is missing: there is no ${from}, and the copy in ${to} lacks ${missing.join(", ")}.\n` +
        "Clone the whole repository, or run node scripts/copiar-sitio.mjs from a full clone before uploading app/.",
    );
  }

  // Look before deleting: a site/ with something missing must not take the last good copy with it.
  const missing = missingIn(from);
  if (missing.length > 0) throw new Error(`The landing is incomplete: ${from} lacks ${missing.join(", ")}.`);

  mkdirSync(to, { recursive: true });
  for (const name of SITE_ENTRIES) {
    rmSync(join(to, name), { recursive: true, force: true, maxRetries: 3 });
    if (extname(name) in COMMENTS) writeFileSync(join(to, name), servedText(from, name));
    else cpSync(join(from, name), join(to, name), { recursive: true });
  }
  // Only the same-origin copy counts visits. The separate site/ deployment stays untouched.
  const index = join(to, "index.html");
  const html = readFileSync(index, "utf8");
  writeFileSync(index, html.replace("</body>", '<script type="module" src="/contar-portada.js" referrerpolicy="no-referrer"></script>\n</body>'));
  return "copied";
}

// Compared by real path: through a linked folder (/tmp on a Mac) the two differ, and this would silently do nothing.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const SAYS = {
    copied: "Landing copied from site/ to app/public/",
    kept: "Landing: there is no site/ here, using the copy in app/public/",
    skipped: "Landing: not needed with RUMBO_CHAIN=solana",
  };
  try {
    console.log(SAYS[copySite()]);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
