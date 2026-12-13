import { receiptFields } from "./receiptFields.js";

// Flatten to a bounded JPEG, removing the source file's EXIF metadata.
export async function compress(file) {
  if (file.size > 20 * 1024 * 1024) throw Error("Choose a photo under 20 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.84));
    if (!jpeg) throw Error();
    return jpeg;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function scanReceipt(photo, signal) {
  const { createWorker } = await import("tesseract.js");
  if (signal.aborted) return;
  const base = new URL(import.meta.env.BASE_URL + "ocr/", location.origin).href;
  const worker = await createWorker("ind", 1, {
    workerPath: base + "worker.min.js",
    corePath: base,
    langPath: base,
    workerBlobURL: false,
    cacheMethod: "none",
    errorHandler: () => {},
  });
  const stop = () => worker.terminate();
  if (signal.aborted) {
    stop();
    return;
  }
  signal.addEventListener("abort", stop, { once: true });
  try {
    const { data } = await worker.recognize(photo);
    return receiptFields(data.text);
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
  }
}
