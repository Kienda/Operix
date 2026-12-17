/**
 * Shrinks a picture until its data URL fits the size the server accepts, so a
 * photo straight from a phone works. Decoding to a bitmap needs no blob: URL,
 * which the site's content security policy refuses.
 */
export async function fitImage(file, { type, side, limit }) {
  const bitmap = await createImageBitmap(file);
  try {
    for (let size = side; size >= 80; size = Math.round(size * 0.8)) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height)),
        canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (type === "image/jpeg") {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL(type, 0.78);
      if (url.length <= limit) return url;
    }
  } finally {
    bitmap.close();
  }
  throw new Error("image too large");
}
const LOGO = { type: "image/png", side: 480, limit: 90000 };
export const fitLogo = (file) => fitImage(file, LOGO);
export const fitPhoto = (file) =>
  fitImage(file, { type: "image/jpeg", side: 420, limit: 40000 });
/** Logos saved before this limit existed are brought under it when next saved. */
export function shrinkLogo(url) {
  if (!url || url.length <= LOGO.limit) return url;
  const bytes = Uint8Array.from(atob(url.split(",")[1]), (c) =>
    c.charCodeAt(0),
  );
  return fitLogo(new Blob([bytes], { type: "image/png" }));
}
