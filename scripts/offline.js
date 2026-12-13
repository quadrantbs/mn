import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Only cache known public app files. Never cache sign-in callbacks, requests
// to the backend, or file/blob URLs containing a user's records.
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => (f.parentPath + "/" + f.name).replaceAll("\\", "/").replace(/^dist\//, ""))
  .filter((x) => x !== "sw.js" && x !== ".nojekyll")
  .sort();
const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
const hash = createHash("sha256")
  .update(readFileSync(new URL(import.meta.url)))
  .update(worker);
for (const path of files) hash.update(path).update(readFileSync("dist/" + path));
const version = hash.digest("hex").slice(0, 16);
const index = readFileSync("dist/index.html", "utf8");
writeFileSync(
  "dist/index.html",
  index.replace("</head>", `<meta name="mn-version" content="${version}">\n  </head>`)
);
writeFileSync(
  "dist/sw.js",
  `const version=${JSON.stringify(version)};\nconst files=${JSON.stringify(files)};\n${worker}`
);
