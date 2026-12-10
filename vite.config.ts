import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, runnerImport } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { viteStaticCopy } from "vite-plugin-static-copy";

const VIRTUAL_MODEL_ID = "virtual:basic-pitch-model";
const RESOLVED_VIRTUAL_MODEL_ID = `\0${VIRTUAL_MODEL_ID}`;

function inlineBasicPitchModel(): Plugin {
  return {
    name: "inline-basic-pitch-model",
    resolveId(id) {
      return id === VIRTUAL_MODEL_ID ? RESOLVED_VIRTUAL_MODEL_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_MODEL_ID) {
        return null;
      }

      const modelJsonUrl = new URL(
        "./node_modules/@spotify/basic-pitch/model/model.json",
        import.meta.url,
      );
      const modelWeightsUrl = new URL(
        "./node_modules/@spotify/basic-pitch/model/group1-shard1of1.bin",
        import.meta.url,
      );

      return Promise.all([
        import("node:fs/promises").then(({ readFile }) =>
          readFile(modelJsonUrl, "utf8"),
        ),
        import("node:fs/promises").then(({ readFile }) =>
          readFile(modelWeightsUrl),
        ),
      ]).then(([modelJson, modelWeights]) => {
        if (modelWeights.byteLength % 4 !== 0) {
          throw new Error("Basic Pitch model weights are not 32-bit aligned.");
        }

        return [
          `export const modelJson = ${JSON.stringify(modelJson)};`,
          `export const modelWeightsBase64 = ${JSON.stringify(modelWeights.toString("base64"))};`,
        ].join("\n");
      });
    },
  };
}

/**
 * Size of the separation model shipped with this build, or 0 when the build
 * has none. The page uses it to show download progress even when the server
 * leaves out Content-Length.
 */
function separationModelBytes() {
  try {
    return statSync(new URL("./models/htdemucs_embedded.onnx", import.meta.url)).size;
  } catch {
    return 0;
  }
}

/** Raw bytes per part; about 5MB of text each once written as base64. */
const TEXT_PART_BYTES = 4 * 1024 * 1024;

/**
 * Large binaries the separation needs, and where their parts are published.
 * Filtered connections (NetFree, for one) hold back or damage big binary
 * downloads — the pitch model above is inlined into the JS for the same
 * reason — so each file also ships as a set of small JSON files holding
 * base64 text, with a manifest next to them. See `src/lib/textParts.ts`.
 */
const TEXT_PART_ASSETS = [
  { name: "htdemucs", src: "./models/htdemucs_embedded.onnx" },
  {
    name: "ort-wasm",
    src: "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm",
  },
  // The how-to videos too: the filter blocks a video file, but a video the
  // page puts together itself from these parts plays.
  ...readdirSync(new URL("./public/videos", import.meta.url))
    .filter((file) => file.endsWith(".mp4"))
    .map((file) => ({ name: `video-${file.slice(0, -4)}`, src: `./public/videos/${file}` })),
];

function binaryAsTextParts(): Plugin {
  return {
    name: "binary-as-text-parts",
    apply: "build",
    generateBundle() {
      for (const { name, src } of TEXT_PART_ASSETS) {
        let bytes: Buffer;
        try {
          bytes = readFileSync(new URL(src, import.meta.url));
        } catch {
          // A build without the model (no prebuild) keeps the page's
          // fallback to the direct download.
          continue;
        }
        // The hash in the names keeps a stale part from an older deploy out
        // of a newer file.
        const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
        const parts: string[] = [];
        for (let offset = 0; offset < bytes.byteLength; offset += TEXT_PART_BYTES) {
          const fileName = `parts/${name}/${hash}-${parts.length}.json`;
          const slice = bytes.subarray(offset, offset + TEXT_PART_BYTES);
          this.emitFile({
            type: "asset",
            fileName,
            source: JSON.stringify(slice.toString("base64")),
          });
          parts.push(fileName.slice(`parts/${name}/`.length));
        }
        this.emitFile({
          type: "asset",
          fileName: `parts/${name}/manifest.json`,
          source: JSON.stringify({ bytes: bytes.byteLength, parts }),
        });
      }
    },
  };
}

const SITE_URL = "https://shmuel-lamed.github.io/SongToNotes/";
const SITE_NAME = "כלי מוזיקה";

function escapeAttr(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** Sets the content of the first tag matching `pattern`'s attribute. */
function setAttr(html: string, pattern: RegExp, value: string) {
  return html.replace(pattern, (tag) =>
    tag.replace(/(content|href)="[^"]*"/, (_, name: string) => `${name}="${escapeAttr(value)}"`),
  );
}

type ToolPage = { id: string; title: string; tagline: string; description: string; tags: string[]; category: string; related: string[] };

const CATEGORY_NAMES: Record<string, string> = {
  create: "יצירה והמרה",
  practice: "תרגול ונגינה",
  analyze: "ניתוח והאזנה",
};

function escapeText(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** JSON for a <script> block: a closing tag inside a string would end the block early. */
function jsonLd(data: unknown) {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

/**
 * What a crawler that does not run scripts reads inside #root, until React
 * paints over it: the page's heading, what it does and links onward. The
 * same words the app shows, so nothing is said to search engines that
 * visitors do not see.
 */
function prerenderBlock(inner: string) {
  return `<div class="prerender" style="max-width:760px;margin:40px auto;padding:0 20px;font-family:system-ui,sans-serif;line-height:1.6;opacity:.85">${inner}</div>`;
}

function toolPrerender(tool: ToolPage, tools: ToolPage[]) {
  const related = tool.related
    .map((id) => tools.find((item) => item.id === id))
    .filter((item): item is ToolPage => Boolean(item))
    .map((item) => `<li><a href="/SongToNotes/${item.id}/">${escapeText(item.title)}</a> — ${escapeText(item.tagline)}</li>`)
    .join("");
  return prerenderBlock(
    `<nav aria-label="מיקום"><a href="/SongToNotes/">${SITE_NAME}</a> › ${escapeText(CATEGORY_NAMES[tool.category] ?? "")}</nav>` +
      `<h1>${escapeText(tool.title)} — ${escapeText(tool.tagline)}</h1>` +
      `<p>${escapeText(tool.description)}</p>` +
      `<p>חינם, בעברית, בלי הרשמה ובלי התקנה — עובד בדפדפן בטלפון ובמחשב.</p>` +
      (related ? `<h2>כלים קשורים</h2><ul>${related}</ul>` : ""),
  );
}

function homePrerender(tools: ToolPage[], count: number) {
  const groups = Object.entries(CATEGORY_NAMES)
    .map(([id, name]) => {
      const items = tools.filter((tool) => tool.category === id);
      if (!items.length) return "";
      return `<h2>${escapeText(name)}</h2><ul>${items
        .map((tool) => `<li><a href="/SongToNotes/${tool.id}/">${escapeText(tool.title)}</a> — ${escapeText(tool.tagline)}</li>`)
        .join("")}</ul>`;
    })
    .join("");
  return prerenderBlock(
    `<h1>${SITE_NAME} — הסטודיו המוזיקלי שלך בדפדפן</h1><p>${count} כלי מוזיקה חינמיים בעברית: תווים, אקורדים, קריוקי, צלצולים, תופים, תרגול שמיעה ושירה, קריאת תווים ועוד. הכול רץ במכשיר שלכם.</p>${groups}`,
  );
}

function toolJsonLd(tool: ToolPage, url: string) {
  return jsonLd({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: tool.title,
        alternateName: `${tool.title} — ${tool.tagline}`,
        description: tool.description,
        url,
        applicationCategory: "MultimediaApplication",
        applicationSubCategory: CATEGORY_NAMES[tool.category],
        operatingSystem: "Any",
        browserRequirements: "דפדפן מודרני עם JavaScript",
        inLanguage: "he",
        isAccessibleForFree: true,
        keywords: tool.tags.join(", "),
        offers: { "@type": "Offer", price: "0", priceCurrency: "ILS" },
        isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: SITE_URL },
          { "@type": "ListItem", position: 2, name: tool.title, item: url },
        ],
      },
    ],
  });
}

function homeJsonLd(tools: ToolPage[]) {
  return jsonLd({
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${SITE_NAME} — כל הכלים`,
    numberOfItems: tools.length,
    itemListElement: tools.map((tool, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: tool.title,
      url: `${SITE_URL}${tool.id}/`,
    })),
  });
}

const ROOT_TAG = '<div id="root"></div>';

/**
 * The tools live behind hash routes, which search engines fold into the one
 * home page. This writes a real page for every visible tool —
 * `<tool>/index.html`, the same app with its own title, description,
 * canonical address, structured data and readable text — and lists them all
 * in sitemap.xml, so each tool can be found on its own. The router reads the
 * tool from the path on these pages.
 */
function toolPages(): Plugin {
  let outDir = "dist";
  return {
    name: "tool-pages",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async writeBundle() {
      const { module } = await runnerImport<{ TOOLS: ToolPage[]; MENU_TOOLS: ToolPage[] }>("./src/lib/tools.tsx");
      const tools = module.TOOLS;
      const count = module.MENU_TOOLS.length;
      // The tool count in the home page's texts follows the registry.
      const original = readFileSync(join(outDir, "index.html"), "utf8").replace(/\b24 (כלי|כלים)/g, `${count} $1`);
      if (!original.includes(ROOT_TAG)) throw new Error("tool-pages: #root not found in index.html");
      writeFileSync(
        join(outDir, "index.html"),
        original
          .replace(ROOT_TAG, `<div id="root">${homePrerender(tools, count)}</div>`)
          .replace("</head>", `    ${homeJsonLd(tools)}\n  </head>`),
      );
      const shell = original
        // Relative links would point inside the tool's folder.
        .replace(/(href|src)="\.\//g, '$1="/SongToNotes/')
        // The site-wide description of the app belongs to the home page.
        .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, "");

      for (const tool of tools) {
        const url = `${SITE_URL}${tool.id}/`;
        const title = `${tool.title} — ${tool.tagline} | ${SITE_NAME}`;
        let html = shell.replace(/<title>[^<]*<\/title>/, `<title>${escapeAttr(title)}</title>`);
        html = setAttr(html, /<meta\s+name="description"[^>]*>/, tool.description);
        html = setAttr(html, /<link rel="canonical"[^>]*>/, url);
        html = setAttr(html, /<meta property="og:title"[^>]*>/, title);
        html = setAttr(html, /<meta\s+property="og:description"[^>]*>/, tool.description);
        html = setAttr(html, /<meta property="og:url"[^>]*>/, url);
        html = setAttr(html, /<meta\s+property="og:image:alt"[^>]*>/, `${tool.title} — ${SITE_NAME}`);
        html = html
          .replace(ROOT_TAG, `<div id="root">${toolPrerender(tool, tools)}</div>`)
          .replace("</head>", `    ${toolJsonLd(tool, url)}\n  </head>`);
        mkdirSync(join(outDir, tool.id), { recursive: true });
        writeFileSync(join(outDir, tool.id, "index.html"), html);
      }

      const today = new Date().toISOString().slice(0, 10);
      const urls = [SITE_URL, ...tools.map((tool) => `${SITE_URL}${tool.id}/`)];
      const sitemap = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urls.map(
          (loc, index) =>
            `  <url><loc>${loc}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>${index === 0 ? "1.0" : "0.8"}</priority></url>`,
        ),
        "</urlset>",
        "",
      ].join("\n");
      writeFileSync(join(outDir, "sitemap.xml"), sitemap);
    },
  };
}

// Existing tools are deliberately excluded. New IDs get their first main-branch
// introduction timestamp from Git, rather than resetting on every deployment.
const EXISTING_TOOL_IDS = new Set(["recorder","denoise","joiner","melody","visualizer","voice","speechsong","songcard","drumkit","pads","notes","ringtone","beats","convert","video","vocals","mixer","lyrics","tts","speed","metronome","tuner","piano","progressions","theory","changes","rhythm","ear","sing","reading","chordbook","calculator","songbook","transcript","chords","identify","analyze"]);
function toolAddedDates(): Record<string, number> {
  const source = readFileSync(new URL("./src/lib/tools.tsx", import.meta.url), "utf8");
  const dates: Record<string, number> = {};
  for (const match of source.matchAll(/^    id: "([^"]+)",/gm)) {
    const id = match[1];
    if (EXISTING_TOOL_IDS.has(id)) continue;
    try {
      const history = execFileSync("git", ["log", "--first-parent", "--reverse", "--format=%ct", "-S", 'id: "' + id + '"', "--", "src/lib/tools.tsx"], { encoding: "utf8" }).trim();
      const timestamp = Number(history.split("\n")[0]);
      if (timestamp > 0) dates[id] = timestamp * 1000;
    } catch {
      // Local builds without Git history can still run.
    }
  }
  return dates;
}

export default defineConfig({
  base: "/SongToNotes/",
  define: {
    __TOOL_ADDED_AT__: JSON.stringify(toolAddedDates()),
    __SEPARATION_MODEL_BYTES__: JSON.stringify(separationModelBytes()),
  },
  plugins: [
    react(),
    inlineBasicPitchModel(),
    binaryAsTextParts(),
    toolPages(),
    viteStaticCopy({
      targets: [
        {
          src: "node_modules/@spotify/basic-pitch/model/*",
          dest: "model",
        },
        // The vocal-separation network ships with the site rather than being
        // fetched from a third-party host by every visitor. `npm run build`
        // downloads it first (scripts/fetch-separation-model.mjs); a dev
        // server without it falls back to the upstream URL.
        {
          src: "models/htdemucs_embedded.onnx",
          dest: "model",
        },
      ],
    }),
  ],
  // Workers are bundled in their own pass, which does not inherit the plugins
  // above. The transcription worker is what imports the inlined model, so the
  // plugin has to be registered here too.
  worker: {
    format: "es",
    plugins: () => [inlineBasicPitchModel()],
  },
  build: {
    chunkSizeWarningLimit: 1800,
  },
});
