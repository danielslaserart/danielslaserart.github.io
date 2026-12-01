export function imageFrom(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Das Bild konnte nicht gelesen werden."));
    image.src = source;
  });
}

export function pixelsFrom(image, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height) };
}

export function luminance(data, index) {
  return .2126 * data[index] + .7152 * data[index + 1] + .0722 * data[index + 2];
}

export function laserImage(image, { mode, threshold, brightness, contrast, invert }) {
  const { canvas, ctx, pixels } = pixelsFrom(image, 2400);
  const { width, height, data } = pixels;
  const values = new Float32Array(width * height);
  const gain = 2 ** (contrast / 50);
  for (let i = 0; i < values.length; i++) {
    const tone = Math.max(0, Math.min(255, (luminance(data, i * 4) - 128) * gain + 128 + brightness * 2.55));
    values[i] = invert ? 255 - tone : tone;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const tone = mode === "gray" ? values[i] : values[i] < threshold ? 0 : 255;
      data.fill(tone, i * 4, i * 4 + 3);
      if (mode !== "dither") continue;
      const error = (values[i] - tone) / 16;
      if (x + 1 < width) values[i + 1] += 7 * error;
      if (y + 1 === height) continue;
      if (x > 0) values[i + width - 1] += 3 * error;
      values[i + width] += 5 * error;
      if (x + 1 < width) values[i + width + 1] += error;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL("image/png");
}

function simplify(points, tolerance) {
  if (tolerance === 0 || points.length < 5) return points;
  const ends = [...points, points[0]];
  const keep = new Set([0, points.length]);
  const pending = [[0, points.length]];
  while (pending.length) {
    const [start, end] = pending.pop();
    const [ax, ay] = ends[start], [bx, by] = ends[end];
    const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
    let split = 0, farthest = tolerance ** 2;
    for (let i = start + 1; i < end; i++) {
      const [x, y] = ends[i];
      const ratio = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
      const distance = (x - ax - ratio * dx) ** 2 + (y - ay - ratio * dy) ** 2;
      if (distance > farthest) {
        farthest = distance;
        split = i;
      }
    }
    if (!split) continue;
    keep.add(split);
    pending.push([start, split], [split, end]);
  }
  const simplified = points.filter((_, index) => keep.has(index));
  return simplified.length < 3 ? points : simplified;
}

// Four-connected foreground labels keep each shape together with its interior holes.
function labelDarkPixels(dark, width, height) {
  const labels = new Int32Array(dark.length);
  const queue = new Int32Array(dark.length);
  let label = 0;
  for (let start = 0; start < dark.length; start++) {
    if (!dark[start] || labels[start]) continue;
    labels[start] = ++label;
    queue[0] = start;
    let length = 1;
    const enqueue = pixel => {
      if (!dark[pixel] || labels[pixel]) return;
      labels[pixel] = label;
      queue[length++] = pixel;
    };
    for (let i = 0; i < length; i++) {
      const pixel = queue[i], x = pixel % width;
      if (x > 0) enqueue(pixel - 1);
      if (x + 1 < width) enqueue(pixel + 1);
      if (pixel >= width) enqueue(pixel - width);
      if (pixel < width * (height - 1)) enqueue(pixel + width);
    }
  }
  return labels;
}

export function traceContours(data, width, height, threshold, smoothing, separateShapes = false) {
  const stride = width + 1;
  const dark = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i++) dark[i] = +(luminance(data, i * 4) < threshold);
  const edges = new Uint8Array(stride * (height + 1));
  const offsets = [1, stride, -1, -stride];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!dark[i]) continue;
      const vertex = y * stride + x;
      if (!y || !dark[i - width]) edges[vertex] |= 1;
      if (x + 1 === width || !dark[i + 1]) edges[vertex + 1] |= 2;
      if (y + 1 === height || !dark[i + width]) edges[vertex + stride + 1] |= 4;
      if (!x || !dark[i - 1]) edges[vertex + stride] |= 8;
    }
  }
  const contours = [], shapes = new Map();
  const labels = separateShapes ? labelDarkPixels(dark, width, height) : null;
  let totalNodes = 0;
  for (let start = 0; start < edges.length; start++) {
    while (edges[start]) {
      let vertex = start, direction = Math.log2(edges[start] & -edges[start]);
      const points = [];
      // The foreground is on the right of each directed edge.
      const x = start % stride, y = Math.floor(start / stride);
      const component = labels?.[y * width + x - [0, 1, width + 1, width][direction]];
      do {
        points.push([vertex % stride, Math.floor(vertex / stride)]);
        edges[vertex] &= ~(1 << direction);
        vertex += offsets[direction];
        direction = [1, 0, 3, 2].map(turn => (direction + turn) % 4)
          .find(next => edges[vertex] & (1 << next));
      } while (vertex !== start && direction !== undefined);
      if (vertex !== start || points.length < 4) continue;
      const corners = points.filter(([x, y], i) => {
        const before = points[(i + points.length - 1) % points.length];
        const after = points[(i + 1) % points.length];
        return (x - before[0]) * (after[1] - y) !== (y - before[1]) * (after[0] - x);
      });
      const simplified = simplify(corners, smoothing * .55);
      totalNodes += simplified.length;
      if (totalNodes > 18000) throw new Error("Zu viele Konturen. Erhöhe die Glättung oder passe die Schwarzschwelle an.");
      if (!labels) contours.push(simplified);
      else {
        if (!shapes.has(component)) shapes.set(component, []);
        shapes.get(component).push(simplified);
      }
    }
  }
  return labels ? [...shapes.values()] : contours;
}

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

export async function pngWithDpi(blob, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const chunk = new Uint8Array(21), fields = new DataView(chunk.buffer);
  fields.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4);
  fields.setUint32(8, Math.round(dpi / .0254));
  fields.setUint32(12, Math.round(dpi / .0254));
  chunk[16] = 1;
  fields.setUint32(17, crc32(chunk.subarray(4, 17)));
  const parts = [bytes.subarray(0, 33), chunk];
  for (let i = 33; i < bytes.length;) {
    const end = i + view.getUint32(i) + 12;
    if (view.getUint32(i + 4) !== 0x70485973) parts.push(bytes.subarray(i, end));
    i = end;
  }
  return new Blob(parts, { type: "image/png" });
}
