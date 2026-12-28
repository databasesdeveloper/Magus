export async function comprimirImagen(file) {
  if (!file.type.startsWith('image/')) throw new Error('Selecciona una imagen válida.');
  if (file.size > 20 * 1024 * 1024) throw new Error('La imagen original debe pesar menos de 20 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280 / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No fue posible procesar la imagen.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.75));
    if (!blob || blob.type !== 'image/webp') throw new Error('Tu navegador no puede crear imágenes WebP.');
    if (blob.size > 5 * 1024 * 1024) throw new Error('La imagen procesada supera 5 MB.');
    return blob;
  } finally {
    bitmap.close();
  }
}
