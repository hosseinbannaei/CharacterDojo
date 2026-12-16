/** Suggest a violet accent only when it occurs in multiple foreground regions. */
export function estimateVioletAccent(image: ImageData, mask: ImageData): string | undefined {
  const { width, height, data } = image;
  if (width !== mask.width || height !== mask.height) return undefined;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 96));
  const cells = new Set<number>();
  const sums = [0, 0, 0];
  let count = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const at = (y * width + x) * 4;
      if (mask.data[at + 3] < 128 || data[at + 3] < 128) continue;
      const r = data[at], g = data[at + 1], b = data[at + 2];
      if (b < 74 || r < g + 18 || b < g + 28 || r > b + 30) continue;
      cells.add(Math.floor(y * 6 / height) * 6 + Math.floor(x * 6 / width));
      sums[0] += r;
      sums[1] += g;
      sums[2] += b;
      count++;
    }
  }
  if (count < 6 || cells.size < 2) return undefined;
  return '#' + sums.map((total) => Math.round(total / count).toString(16).padStart(2, '0')).join('');
}
