import { copyFileSync, mkdirSync } from "node:fs";
const out = "public/ocr/";
mkdirSync(out, { recursive: true });
function copy(from, to) {
  copyFileSync("node_modules/" + from, out + to);
}
for (const name of ["worker.min.js", "worker.min.js.LICENSE.txt"])
  copy("tesseract.js/dist/" + name, name);
for (const variant of ["", "simd-", "relaxedsimd-"]) {
  const name = "tesseract-core-" + variant + "lstm.wasm.js";
  copy("tesseract.js-core/" + name, name);
}
copy("@tesseract.js-data/ind/4.0.0_best_int/ind.traineddata.gz", "ind.traineddata.gz");
copy("tesseract.js-core/LICENSE", "Apache-2.0.txt");
copy("@fontsource-variable/manrope/LICENSE", "Manrope-LICENSE.txt");
for (const pkg of ["lucide-react", "react", "react-dom", "idb"])
  copy(pkg + "/LICENSE", pkg + "-LICENSE.txt");
