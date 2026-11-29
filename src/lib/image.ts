/**
 * Converts any browser-decodable photo (including HEIC on devices that can
 * decode it) into JPEG, the format Gemini Nano accepts, downscaled to keep
 * on-device inference fast.
 */
async function toJpeg(file: Blob, maxSide: number, quality: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not available');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function preparePhoto(file: Blob): Promise<{ inferenceJpeg: string; thumb: string }> {
  const [inferenceJpeg, thumbB64] = await Promise.all([toJpeg(file, 1024, 0.85), toJpeg(file, 320, 0.7)]);
  return { inferenceJpeg, thumb: `data:image/jpeg;base64,${thumbB64}` };
}
