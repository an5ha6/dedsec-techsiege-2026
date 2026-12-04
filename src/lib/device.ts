"use client";
// Browser helpers shared by /field and /citizen.

const DEVICE_KEY = "mng-field-device";

/** Stable per-browser reporter ID. shortcut: clearing storage resets it; production needs OTP-verified phone numbers. */
export function getDeviceId(): string {
  if (typeof window === "undefined") return "dev-ssr";
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = `dev-${crypto.randomUUID()}`;
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

/** Downscale to a compact JPEG so photo evidence streams cleanly over LAN/SSE. */
export async function thumbnail(file: File, max = 320): Promise<string> {
  const img = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * s);
  c.height = Math.round(img.height * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}
