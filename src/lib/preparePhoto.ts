const MAX_SIDE = 1600;
const TARGET_BYTES = 700_000;

/**
 * Redraws a photo at a sensible size. Redrawing also drops its location and camera
 * details before it leaves the phone. The server strips them again to be sure.
 */
export async function preparePhoto(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error("That photo couldn't be opened. Try another one.");
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  let result: Blob | null = null;
  for (const quality of [0.82, 0.65, 0.45]) {
    result = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
    if (result && result.size <= TARGET_BYTES) break;
  }
  if (!result) throw new Error("That photo couldn't be opened. Try another one.");
  return result;
}
