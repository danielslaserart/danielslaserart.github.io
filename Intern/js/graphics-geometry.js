export const identity = [1, 0, 0, 1, 0, 0];
export const node = (x, y) => ({ x, y, in: [0, 0], out: [0, 0] });
export const rounded = number => Math.round(number * 1000) / 1000;

export function pathData(parts) {
  const format = (x, y) => `${rounded(x)} ${rounded(y)}`;
  return parts.filter(part => part.nodes.length).map(({ nodes, closed }) => {
    let path = 'M ' + format(nodes[0].x, nodes[0].y);
    const count = closed ? nodes.length + 1 : nodes.length;
    for (let i = 1; i < count; i++) {
      const from = nodes[i - 1], to = nodes[i % nodes.length];
      if ([...from.out, ...to.in].some(Boolean)) {
        path += ' C ' + format(from.x + from.out[0], from.y + from.out[1]) + ' '
          + format(to.x + to.in[0], to.y + to.in[1]) + ' ' + format(to.x, to.y);
      } else {
        path += ' L ' + format(to.x, to.y);
      }
    }
    return path + (closed ? ' Z' : '');
  }).join(' ');
}

export function roundedContour(points, fit, smoothing) {
  const pointsInMm = points.map(([x, y]) => [fit.x + x * fit.unit, fit.y + y * (fit.unitY ?? fit.unit)]);
  const nodes = [];
  for (let i = 0; i < pointsInMm.length; i++) {
    const [x, y] = pointsInMm[i];
    if (!smoothing) {
      nodes.push(node(x, y));
      continue;
    }
    const before = pointsInMm[(i + pointsInMm.length - 1) % pointsInMm.length];
    const after = pointsInMm[(i + 1) % pointsInMm.length];
    const fraction = Math.min(.38, smoothing * .10);
    const incoming = [(before[0] - x) * fraction, (before[1] - y) * fraction];
    const outgoing = [(after[0] - x) * fraction, (after[1] - y) * fraction];
    const entry = node(x + incoming[0], y + incoming[1]);
    const exit = node(x + outgoing[0], y + outgoing[1]);
    entry.out = incoming.map(value => -value * .67);
    exit.in = outgoing.map(value => -value * .67);
    nodes.push(entry, exit);
  }
  return { closed: true, nodes };
}

export function fitImage(width, height, imageWidth, imageHeight) {
  const unit = Math.min(width / imageWidth, height / imageHeight);
  const w = imageWidth * unit, h = imageHeight * unit;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h, unit };
}

export function shapeNodes(tool, start, end) {
  const { x, y } = start, { x: right, y: bottom } = end;
  const midX = (right + x) / 2, midY = (bottom + y) / 2;
  if (tool === "rect") return [node(x, y), node(right, y), node(right, bottom), node(x, bottom)];
  if (tool === "triangle") return [node(midX, y), node(right, bottom), node(x, bottom)];
  if (tool !== "ellipse") return [node(x, y), node(right, bottom)];
  const dx = (right - x) * .2761424, dy = (bottom - y) * .2761424;
  return [
    { ...node(midX, y), in: [-dx, 0], out: [dx, 0] },
    { ...node(right, midY), in: [0, -dy], out: [0, dy] },
    { ...node(midX, bottom), in: [dx, 0], out: [-dx, 0] },
    { ...node(x, midY), in: [0, dy], out: [0, -dy] }
  ];
}

export function splitPathSegment(part, index) {
  const start = part.nodes[index], end = part.nodes[index + 1] || (part.closed ? part.nodes[0] : null);
  if (!end) return false;
  const p0 = [start.x, start.y], p3 = [end.x, end.y];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const vector = (a, b) => [b[0] - a[0], b[1] - a[1]];
  let added = node(...mid(p0, p3));
  if ([...start.out, ...end.in].some(Boolean)) {
    const p1 = [start.x + start.out[0], start.y + start.out[1]];
    const p2 = [end.x + end.in[0], end.y + end.in[1]];
    const a = mid(p0, p1), b = mid(p1, p2), c = mid(p2, p3);
    const d = mid(a, b), e = mid(b, c), middle = mid(d, e);
    start.out = vector(p0, a);
    end.in = vector(p3, c);
    added = { ...node(...middle), in: vector(middle, d), out: vector(middle, e) };
  }
  part.nodes.splice(index + 1, 0, added);
  return true;
}
