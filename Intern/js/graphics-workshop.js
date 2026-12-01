import { imageFrom, pixelsFrom, laserImage, traceContours, pngWithDpi } from "./graphics-raster.js?v=8.1-logo";
import { identity, node, rounded, pathData, roundedContour, fitImage, shapeNodes, splitPathSegment } from "./graphics-geometry.js?v=8.1-logo";
import { noteLabels, noteMarkup, notationPreset } from "./graphics-notes.js?v=8.1-logo";
import { listDrafts, putDraft, removeDraft } from "./graphics-drafts.js?v=8.1";

const $ = id => document.getElementById(id);
const board = $("board");
const ns = "http://www.w3.org/2000/svg";
const selected = new Set();
const undo = [], redo = [];
const shapeLabels = { free: "Freihand", line: "Linie", rect: "Rechteck", ellipse: "Ellipse",
  triangle: "Dreieck", pen: "Bézierpfad", staff: "Notensystem" };
const toolHelp = {
  select: "Ziehen verschiebt die Auswahl. Umschalt oder Strg ergänzt die Auswahl.",
  node: "Pfad wählen, dann Knoten oder Griffe ziehen. Wähle einen Knoten für weitere Aktionen.",
  pen: "Klicken setzt Knoten. Beim Setzen ziehen, um Béziergriffe zu erzeugen.",
  note: "Klicke auf die Arbeitsfläche, um das gewählte Symbol zu setzen.",
  staff: "Ziehe von links nach rechts. Die Höhe bestimmt den Abstand der fünf Linien.",
  free: "Zeichne mit Maus, Stift oder Finger."
};
let api, draft, drafts = [], tool = "select", gesture, pending, activeNode, timerStart = 0, savedSignature = "";

function el(tag, attrs = {}) {
  const item = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
  return item;
}

function number(id) {
  const input = $(id);
  const value = input.valueAsNumber;
  const min = input.min ? Number(input.min) : -Infinity;
  const max = input.max ? Number(input.max) : Infinity;
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0));
}

function fresh() {
  return { id: crypto.randomUUID(), title: "Neuer Entwurf", width: 200, height: 120, grid: 5, snap: false,
    objects: [], background: null, opacity: .4, projectId: "", seconds: 0 };
}

function status(message) { $("status").textContent = message; }

function action(id, handler) {
  $(id).onclick = async () => {
    const button = $(id);
    if (button.disabled) return;
    button.disabled = true;
    try { await handler(); }
    catch (error) { status(error?.message || "Die Aktion ist fehlgeschlagen."); }
    finally { button.disabled = false; }
  };
}

function seconds() {
  return draft.seconds + (timerStart ? Math.floor((Date.now() - timerStart) / 1000) : 0);
}

function stopTimer() {
  draft.seconds = seconds();
  timerStart = 0;
  renderTime();
}

function renderTime() {
  const elapsed = seconds();
  $("time").textContent = [Math.floor(elapsed / 3600), Math.floor(elapsed / 60) % 60, elapsed % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
  $("timer").textContent = timerStart ? "Zeit stoppen" : "Zeit starten";
}

function options(select, choices) {
  select.replaceChildren(...choices.map(([value, name]) => new Option(name, value)));
}

function renderProjects() {
  const projects = api.projects();
  const missing = draft.projectId && !projects.some(project => project.id === draft.projectId);
  options($("project"), [["", "Ohne Projekt"], ...projects.map(project => [project.id, project.title]),
    ...(missing ? [[draft.projectId, "Projekt nicht verfügbar"]] : [])]);
  $("project").value = draft.projectId;
}

function loadDraft(next) {
  draft = structuredClone(next);
  delete draft.owner;
  savedSignature = JSON.stringify(draft);
  timerStart = 0;
  pending = gesture = activeNode = null;
  selected.clear();
  undo.length = redo.length = 0;
  $("title").value = draft.title;
  $("drafts").value = drafts.some(item => item.id === draft.id) ? draft.id : "";
  renderProjects();
  renderTime();
  render();
  status("");
}

async function refreshDrafts() {
  drafts = (await listDrafts(api.owner)).sort((a, b) => b.savedAt - a.savedAt);
  options($("drafts"), [["", "Neuer Entwurf"], ...drafts.map(item => [item.id, item.title])]);
}

async function saveDraft() {
  draft.title = $("title").value.trim() || "Unbenannter Entwurf";
  finishPath(false);
  const previous = draft;
  const snapshot = { ...draft, seconds: seconds(), savedAt: Date.now() };
  await putDraft(api.owner, snapshot);
  await refreshDrafts();
  if (draft !== previous) return;
  draft.savedAt = snapshot.savedAt;
  savedSignature = JSON.stringify(snapshot);
  $("title").value = draft.title;
  $("drafts").value = draft.id;
  status("Entwurf in diesem Browser gespeichert.");
}

function dirty() {
  return pending?.parts[0].nodes.length || JSON.stringify({ ...draft, seconds: seconds() }) !== savedSignature;
}

function mayDiscard() {
  return !dirty() || confirm("Ungespeicherte Änderungen verwerfen?");
}

function record() {
  undo.push({ objects: structuredClone(draft.objects), background: draft.background, opacity: draft.opacity,
    width: draft.width, height: draft.height, grid: draft.grid, snap: draft.snap });
  if (undo.length > 35) undo.shift();
  redo.length = 0;
}

function restore(from, to) {
  if (!from.length) return;
  to.push({ objects: draft.objects, background: draft.background, opacity: draft.opacity,
    width: draft.width, height: draft.height, grid: draft.grid, snap: draft.snap });
  Object.assign(draft, from.pop());
  activeNode = null;
  selected.clear();
  render();
}

function svgObject(object) {
  const group = el("g", { transform: "matrix(" + object.matrix.join(" ") + ")" });
  if (object.type === "path") {
    const path = el("path", { d: pathData(object.parts), fill: object.fill ? "#000" : "none",
      "fill-rule": "evenodd", stroke: object.stroke ? "#000" : "none", "stroke-width": object.stroke,
      "stroke-linecap": "round", "stroke-linejoin": "round" });
    group.append(path);
  } else if (object.type === "note") {
    const glyph = el("g", { transform: "scale(" + object.size / 100 + ")", fill: "#000" });
    if (Object.hasOwn(noteLabels, object.symbol)) glyph.innerHTML = noteMarkup(object.symbol, object.stemDown);
    group.append(glyph);
  } else if (object.type === "image") {
    const { x, y, width, height, href } = object;
    group.append(el("image", { x, y, width, height, href }));
  }
  return group;
}

function selectionObjects() {
  return draft.objects.filter(object => selected.has(object.id));
}

function pointInBoard(event) {
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(board.getScreenCTM().inverse());
  const snap = draft.snap && !event.altKey ? draft.grid : .001;
  return { x: rounded(Math.round(point.x / snap) * snap), y: rounded(Math.round(point.y / snap) * snap) };
}

function selectedBounds() {
  const box = $("selectionGeometry")?.getBBox();
  return box && selectionObjects().length ? box : null;
}

function pathObject(label, nodes = [], closed = false) {
  return { id: crypto.randomUUID(), name: label, type: "path", matrix: [...identity],
    stroke: number("stroke"), fill: closed && $("filled").checked, parts: [{ nodes, closed }] };
}

function add(object, undoable = true) {
  if (undoable) record();
  draft.objects.push(object);
  selected.clear();
  selected.add(object.id);
  render();
}

function templateFit() {
  const { width, height, position } = draft.background;
  if (!position) return fitImage(draft.width, draft.height, width, height);
  return { ...position, height: position.width * height / width };
}

function addNotationPreset() {
  finishPath(false);
  record();
  const fit = draft.background ? templateFit() : fitImage(draft.width, draft.height, 1200, 240);
  const unitX = fit.width / 1200, unitY = fit.height / 240;
  const x = value => fit.x + value * unitX;
  const y = value => fit.y + value * unitY;
  const staff = pathObject("Notensystem der Originalvorlage");
  staff.stroke = 2 * unitY;
  staff.parts = [80, 100, 120, 140, 160].map(line => ({
    nodes: [node(x(12), y(line)), node(x(1188), y(line))], closed: false
  }));
  const symbols = notationPreset.map(([symbol, left, top, size = 1, stemDown = false, width = 1, height = 1]) => ({
    type: "note", id: crypto.randomUUID(), name: noteLabels[symbol], symbol, stemDown,
    size: 100 * unitY * size, matrix: [width * unitX / unitY, 0, 0, height, x(left), y(top)]
  }));
  draft.objects.push(staff, ...symbols);
  selected.clear();
  setTool("select");
  status("Originalvorlage nachgebaut. Klicke ein Zeichen an, um es einzeln zu bearbeiten.");
}

function renderNodes(layer, object) {
  const matrix = new DOMMatrix(object.matrix);
  const visual = Math.max(.18, Math.min(draft.width, draft.height) / 170);
  for (const [partIndex, part] of object.parts.entries()) {
    for (const [index, item] of part.nodes.entries()) {
      const anchor = new DOMPoint(item.x, item.y).matrixTransform(matrix);
      for (const handle of ["in", "out"]) {
        const [dx, dy] = item[handle];
        if (!dx && !dy) continue;
        const end = new DOMPoint(item.x + dx, item.y + dy).matrixTransform(matrix);
        layer.append(el("line", { x1: anchor.x, y1: anchor.y, x2: end.x, y2: end.y,
          stroke: "#1370c3", "stroke-width": visual * .45, "pointer-events": "none" }));
        layer.append(el("circle", { cx: end.x, cy: end.y, r: visual * .8, fill: "#1370c3",
          "data-node": index, "data-part": partIndex, "data-handle": handle }));
      }
      layer.append(el("circle", { cx: anchor.x, cy: anchor.y, r: visual, fill: activeNode?.part === partIndex && activeNode.index === index ? "#1370c3" : "#fff",
        stroke: "#1370c3", "stroke-width": visual * .45, "data-node": index, "data-part": partIndex, "data-handle": "anchor" }));
    }
  }
}

function render() {
  const { width, height, grid, snap, background, opacity } = draft;
  board.setAttribute("viewBox", [0, 0, width, height].join(" "));
  board.style.aspectRatio = width + " / " + height;
  board.replaceChildren();
  $("templatePosition").hidden = !background;
  if (background) {
    const fit = templateFit();
    const visible = background.visible !== false;
    $("showTemplate").checked = visible;
    $("templateX").value = rounded(fit.x);
    $("templateY").value = rounded(fit.y);
    $("templateWidth").value = rounded(fit.width);
    board.append(el("image", { x: fit.x, y: fit.y, width: fit.width, height: fit.height,
      href: background.href, opacity: visible ? opacity : 0, "pointer-events": "none" }));
  }
  const visibleGrid = grid * Math.max(1, Math.ceil(Math.max(width, height) / grid / 160));
  const defs = el("defs");
  const pattern = el("pattern", { id: "gridPattern", width: visibleGrid, height: visibleGrid, patternUnits: "userSpaceOnUse" });
  pattern.append(el("path", { d: "M " + visibleGrid + " 0 H 0 V " + visibleGrid, fill: "none",
    stroke: "#a9a19a", "stroke-width": Math.min(.13, visibleGrid / 10) }));
  defs.append(pattern);
  board.append(defs, el("rect", { width, height, fill: "url(#gridPattern)", "pointer-events": "none" }));

  for (const object of draft.objects) {
    const element = svgObject(object);
    element.dataset.object = object.id;
    board.append(element);
  }
  if (pending) board.append(svgObject(pending));
  if (gesture?.preview) board.append(svgObject(gesture.preview));

  const selection = selectionObjects();
  const geometry = el("g", { id: "selectionGeometry", visibility: "hidden", "pointer-events": "none" });
  geometry.append(...selection.map(svgObject));
  board.append(geometry);
  const box = selectedBounds();
  const overlay = el("g");
  if (box) overlay.append(el("rect", { x: box.x, y: box.y, width: box.width, height: box.height,
    fill: "none", stroke: "#1370c3", "stroke-dasharray": "4 3", "stroke-width": 1.2,
    "vector-effect": "non-scaling-stroke", "pointer-events": "none" }));
  const nodeObject = pending || (selection.length === 1 && selection[0].type === "path" ? selection[0] : null);
  if (nodeObject && (tool === "node" || tool === "pen" && pending)) renderNodes(overlay, nodeObject);
  board.append(overlay);
  const currentNode = tool === "node" && activeNode && nodeObject?.parts[activeNode.part]?.nodes[activeNode.index];
  $("nodeActions").hidden = !currentNode;
  if (currentNode) {
    const part = nodeObject.parts[activeNode.part];
    $("deleteNode").disabled = part.nodes.length <= (part.closed ? 3 : 2);
    $("insertNode").disabled = !part.closed && activeNode.index === part.nodes.length - 1;
  }
  for (const id of ["width", "height", "grid"]) $(id).value = draft[id];
  $("snap").checked = snap;
  $("opacity").value = Math.round(opacity * 100);
  if (!gesture) {
    options($("objects"), draft.objects.map(object => [object.id, (object.group ? "Gruppe · " : "") + object.name]));
  }
  for (const option of $("objects").options) option.selected = selected.has(option.value);
  $("selectionInfo").textContent = box
    ? selection.length + " ausgewählt · " + rounded(box.width) + " × " + rounded(box.height) + " mm" : "";
  $("undo").disabled = undo.length === 0;
  $("redo").disabled = redo.length === 0;
  $("remove").disabled = !selection.length;
  $("finishPath").disabled = !pending || pending.parts[0].nodes.length < 2;
  $("closePath").disabled = !pending || pending.parts[0].nodes.length < 3;
}

function selectObject(id, additive) {
  if (!additive) selected.clear();
  const object = draft.objects.find(item => item.id === id);
  if (!object) return;
  const members = object.group && tool !== "node"
    ? draft.objects.filter(item => item.group === object.group) : [object];
  const remove = additive && members.every(item => selected.has(item.id));
  for (const item of members) {
    if (remove) selected.delete(item.id);
    else selected.add(item.id);
  }
}

function finishPath(closed) {
  if (!pending) return;
  const object = pending;
  pending = null;
  if (object.parts[0].nodes.length < (closed ? 3 : 2)) {
    render();
    return;
  }
  object.parts[0].closed = closed;
  object.fill = closed && $("filled").checked;
  add(object);
}

function setTool(next) {
  if (next !== "pen") finishPath(false);
  tool = next;
  activeNode = null;
  for (const button of document.querySelectorAll("[data-tool]")) {
    button.setAttribute("aria-pressed", String(button.dataset.tool === tool));
  }
  $("toolHelp").textContent = toolHelp[tool] || "Ziehe die Form auf der Arbeitsfläche auf.";
  render();
}

function previewShape(start, end) {
  if (tool !== "staff") {
    return pathObject(shapeLabels[tool], shapeNodes(tool, start, end), tool !== "line");
  }
  const item = pathObject("Notensystem");
  const x = Math.min(start.x, end.x), right = Math.max(start.x, end.x);
  const y = Math.min(start.y, end.y), spread = Math.max(4, Math.abs(start.y - end.y));
  item.parts = Array.from({ length: 5 }, (_, i) => ({
    nodes: [node(x, y + i * spread / 4), node(right, y + i * spread / 4)], closed: false
  }));
  return item;
}

board.onpointerdown = event => {
  if (event.button !== 0 || gesture) return;
  event.preventDefault();
  board.focus();
  const start = pointInBoard(event);
  const id = event.target.closest("[data-object]")?.dataset.object;
  const hit = event.target.dataset;
  if (tool === "note") {
    const symbol = $("symbol").value;
    add({ type: "note", id: crypto.randomUUID(), name: noteLabels[symbol], symbol,
      size: number("noteSize"), matrix: [1, 0, 0, 1, start.x, start.y] });
    return;
  }
  if (tool === "node" && hit.node !== undefined) {
    const [object] = selectionObjects();
    activeNode = { part: Number(hit.part), index: Number(hit.node) };
    const item = object.parts[activeNode.part].nodes[activeNode.index];
    gesture = { start, object, item, handle: hit.handle, kind: "node" };
  } else if (tool === "select" || tool === "node") {
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    activeNode = null;
    if (tool === "node" || additive || !selected.has(id)) selectObject(id, additive && tool === "select");
    if (tool === "select" && !additive && id) {
      gesture = { start, kind: "move", objects: selectionObjects().map(object => [object, object.matrix.slice()]) };
    }
  } else if (tool === "pen") {
    pending ||= pathObject("Bézierpfad");
    const item = node(start.x, start.y);
    pending.parts[0].nodes.push(item);
    gesture = { start, item, kind: "pen" };
  } else if (tool === "free") {
    gesture = { start, kind: "free", preview: pathObject("Freihand", [node(start.x, start.y)]) };
  } else {
    gesture = { start, kind: "shape", preview: previewShape(start, start) };
  }
  if (gesture) {
    gesture.pointerId = event.pointerId;
    board.setPointerCapture(event.pointerId);
  }
  render();
};

board.onpointermove = event => {
  const point = pointInBoard(event);
  $("coords").textContent = "X " + point.x + " · Y " + point.y + " mm";
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  const { start, kind, item } = gesture;
  const dx = point.x - start.x, dy = point.y - start.y;
  if (!gesture.changed && !dx && !dy) return;
  if (!gesture.changed && (kind === "move" || kind === "node")) record();
  gesture.changed = true;
  if (kind === "move") {
    for (const [object, matrix] of gesture.objects) {
      object.matrix = [matrix[0], matrix[1], matrix[2], matrix[3], matrix[4] + dx, matrix[5] + dy];
    }
  } else if (kind === "node") {
    const local = new DOMPoint(point.x, point.y).matrixTransform(new DOMMatrix(gesture.object.matrix).inverse());
    if (gesture.handle === "anchor") {
      item.x = local.x;
      item.y = local.y;
    } else item[gesture.handle] = [local.x - item.x, local.y - item.y];
  } else if (kind === "pen") {
    item.out = [dx, dy];
    item.in = [-dx, -dy];
  } else if (kind === "free") {
    const points = gesture.preview.parts[0].nodes;
    const last = points.at(-1);
    if (Math.hypot(last.x - point.x, last.y - point.y) >= .15) points.push(node(point.x, point.y));
  } else gesture.preview = previewShape(start, point);
  render();
};

board.onpointerup = event => {
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  const { preview, changed, kind } = gesture;
  gesture = null;
  if (preview && changed && (kind !== "free" || preview.parts[0].nodes.length > 1)) add(preview);
  else render();
};

board.onpointercancel = event => {
  if (gesture?.pointerId !== event.pointerId) return;
  const { kind, changed } = gesture;
  gesture = null;
  if (changed && (kind === "move" || kind === "node")) restore(undo, redo);
  else if (kind === "pen") pending.parts[0].nodes.pop();
  render();
};

function currentPart() {
  const [object] = selectionObjects();
  return activeNode && object?.parts?.[activeNode.part];
}

function removeSelection() {
  if (!selected.size) return;
  record();
  draft.objects = draft.objects.filter(item => !selected.has(item.id));
  selected.clear();
  render();
}

function transformSelected(makeMatrix) {
  const box = selectedBounds();
  if (!box) return;
  record();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const matrix = makeMatrix(new DOMMatrix().translate(x, y)).translate(-x, -y);
  for (const object of selectionObjects()) {
    const m = matrix.multiply(new DOMMatrix(object.matrix));
    object.matrix = [m.a, m.b, m.c, m.d, m.e, m.f];
  }
  render();
}

function setGroup(group) {
  if (!selected.size) return;
  record();
  for (const object of selectionObjects()) object.group = group;
  render();
}

function svgDocument(vectorsOnly = false) {
  const root = el("svg", { width: draft.width + "mm", height: draft.height + "mm",
    viewBox: [0, 0, draft.width, draft.height].join(" ") });
  const objects = vectorsOnly ? draft.objects.filter(object => object.type !== "image") : draft.objects;
  root.append(...objects.map(svgObject));
  return new XMLSerializer().serializeToString(root);
}

function svgBlob(vectorsOnly = false) {
  return new Blob([svgDocument(vectorsOnly)], { type: "image/svg+xml;charset=utf-8" });
}

function download(blob, extension) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = ($("title").value.trim().replace(/[^\p{L}\p{N}_. -]/gu, "-") || "Entwurf") + "." + extension;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function exportPng() {
  finishPath(false);
  const dpi = number("dpi");
  const canvas = document.createElement("canvas");
  const width = Math.max(1, Math.round(draft.width / 25.4 * dpi));
  const height = Math.max(1, Math.round(draft.height / 25.4 * dpi));
  if (width > 16000 || height > 16000 || width * height > 36000000) {
    throw new Error("PNG ist zu groß. Verringere die Arbeitsfläche oder DPI.");
  }
  canvas.width = width;
  canvas.height = height;
  const source = URL.createObjectURL(svgBlob());
  try {
    const image = await imageFrom(source);
    canvas.getContext("2d").drawImage(image, 0, 0, width, height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Das PNG konnte nicht erzeugt werden.");
    download(await pngWithDpi(blob, dpi), "png");
    status("PNG mit " + dpi + " DPI exportiert.");
  } finally { URL.revokeObjectURL(source); }
}

async function useTemplate(handler) {
  if (!draft.background) throw new Error("Lade zuerst eine Bildvorlage.");
  const current = draft, background = draft.background;
  const image = await imageFrom(background.href);
  if (draft === current && draft.background === background) handler(image);
}

function wire() {
  for (const button of document.querySelectorAll("[data-tool]")) button.onclick = () => setTool(button.dataset.tool);
  options($("symbol"), Object.entries(noteLabels));
  $("title").oninput = () => { draft.title = $("title").value; };
  $("project").onchange = () => { draft.projectId = $("project").value; };
  $("project").onfocus = renderProjects;
  $("drafts").onchange = () => {
    if (mayDiscard()) loadDraft(drafts.find(item => item.id === $("drafts").value) || fresh());
    else $("drafts").value = drafts.some(item => item.id === draft.id) ? draft.id : "";
  };
  action("new", () => { if (mayDiscard()) loadDraft(fresh()); });
  action("save", saveDraft);
  action("deleteDraft", async () => {
    if (!drafts.some(item => item.id === draft.id) || !confirm("Diesen gespeicherten Entwurf löschen?")) return;
    const id = draft.id;
    await removeDraft(api.owner, id);
    await refreshDrafts();
    if (draft.id === id) loadDraft(fresh());
  });
  for (const id of ["width", "height", "grid", "snap", "opacity"]) {
    $(id).onchange = () => {
      record();
      draft[id] = id === "snap" ? $(id).checked : id === "opacity" ? number(id) / 100 : number(id);
      render();
    };
  }
  $("notationPreset").onclick = addNotationPreset;
  $("showTemplate").onchange = () => {
    if (!draft.background) return;
    record();
    draft.background = { ...draft.background, visible: $("showTemplate").checked };
    render();
  };
  for (const [id, key] of Object.entries({ templateX: "x", templateY: "y", templateWidth: "width" })) {
    $(id).onchange = () => {
      if (!draft.background) return;
      const fit = templateFit();
      record();
      draft.background = { ...draft.background, position: {
        x: fit.x, y: fit.y, width: fit.width, [key]: number(id)
      }};
      render();
    };
  }
  $("fitTemplate").onclick = () => {
    if (!draft.background?.position) return;
    record();
    const { position, ...background } = draft.background;
    draft.background = background;
    render();
  };
  $("opacity").oninput = () => {
    const layer = board.querySelector(":scope > image");
    if (layer && draft.background.visible !== false) layer.setAttribute("opacity", number("opacity") / 100);
  };
  $("objects").onchange = () => {
    activeNode = null;
    const ids = [...$("objects").selectedOptions].map(option => option.value);
    selected.clear();
    for (const id of ids) {
      if (!selected.has(id)) selectObject(id, true);
    }
    render();
  };
  $("addHandles").onclick = () => {
    const item = currentPart()?.nodes[activeNode?.index];
    if (!item) return;
    record();
    const length = Math.min(draft.width, draft.height) * .025;
    item.in = [-length, 0];
    item.out = [length, 0];
    render();
  };
  $("insertNode").onclick = () => {
    const part = currentPart();
    if (!part || !part.closed && activeNode.index === part.nodes.length - 1) return;
    record();
    splitPathSegment(part, activeNode.index);
    activeNode.index++;
    render();
  };
  $("deleteNode").onclick = () => {
    const part = currentPart();
    if (!part || part.nodes.length <= (part.closed ? 3 : 2)) return;
    record();
    part.nodes.splice(activeNode.index, 1);
    activeNode = null;
    render();
  };
  $("undo").onclick = () => restore(undo, redo);
  $("redo").onclick = () => restore(redo, undo);
  $("remove").onclick = removeSelection;
  $("finishPath").onclick = () => finishPath(false);
  $("closePath").onclick = () => finishPath(true);
  $("group").onclick = () => { if (selected.size > 1) setGroup(crypto.randomUUID()); };
  $("ungroup").onclick = () => {
    const groups = selectionObjects().map(object => object.group).filter(Boolean);
    if (!groups.length) return;
    record();
    for (const object of draft.objects) if (groups.includes(object.group)) delete object.group;
    render();
  };
  $("flipX").onclick = () => transformSelected(matrix => matrix.scale(-1, 1));
  $("flipY").onclick = () => transformSelected(matrix => matrix.scale(1, -1));
  $("rotate").onclick = () => transformSelected(matrix => matrix.rotate(number("angle")));
  $("resize").onclick = () => transformSelected(matrix => matrix.scale(number("scale") / 100));
  $("applyStyle").onclick = () => {
    const paths = selectionObjects().filter(object => object.type === "path");
    if (!paths.length) return;
    record();
    for (const object of paths) {
      object.stroke = number("stroke");
      object.fill = $("filled").checked && object.parts.every(part => part.closed);
    }
    render();
  };
  $("imageFile").onchange = async () => {
    const [file] = $("imageFile").files, current = draft;
    $("imageFile").value = "";
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif|bmp|x-ms-bmp)$/.test(file.type) || file.size > 24 * 1024 ** 2) {
      status("Wähle ein Rasterbild bis 24 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const image = await imageFrom(url);
      const canvas = document.createElement("canvas");
      const factor = Math.min(1, 3200 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * factor));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      if (current !== draft) return;
      record();
      draft.background = { href: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
      render();
      status("Vorlage geladen und gesperrt.");
    } catch (error) { status(error.message); }
    finally { URL.revokeObjectURL(url); }
  };
  action("removeTemplate", () => {
    if (!draft.background) return;
    record();
    draft.background = null;
    render();
  });
  const traceTemplate = separateShapes => useTemplate(image => {
    const { width, height, data } = pixelsFrom(image, 1000).pixels;
    const smoothing = number("smooth");
    const contours = traceContours(data, width, height, number("threshold"), smoothing, separateShapes);
    if (!contours.length) throw new Error("Keine dunklen Konturen erkannt. Passe die Schwarzschwelle an.");
    const placement = templateFit();
    const fit = { ...placement, unit: placement.width / width, unitY: placement.height / height };
    const shapes = separateShapes ? contours : [contours];
    const objects = shapes.map((parts, index) => {
      const path = pathObject(separateShapes ? "Form " + (index + 1) : "Vektorisierte Vorlage");
      path.parts = parts.map(points => roundedContour(points, fit, smoothing));
      path.stroke = 0;
      path.fill = true;
      return path;
    });
    if (separateShapes) finishPath(false);
    record();
    draft.objects.push(...objects);
    selected.clear();
    if (separateShapes) {
      draft.background = { ...draft.background, visible: true };
      setTool("select");
      status(objects.length + " einzeln bearbeitbare Formen nachgebaut.");
    } else {
      selected.add(objects[0].id);
      render();
      status(contours.length + " geschlossene Konturen eingefügt.");
    }
  });
  action("trace", () => traceTemplate(false));
  action("rebuildGraphic", () => traceTemplate(true));
  action("processImage", () => useTemplate(image => {
    const href = laserImage(image, { mode: $("imageMode").value, threshold: number("threshold"),
      brightness: number("brightness"), contrast: number("contrast"), invert: $("invert").checked });
    add({ id: crypto.randomUUID(), type: "image", name: "Laserbild", matrix: [...identity], ...templateFit(), href });
    status("Laserbild eingefügt. Exportiere es als PNG.");
  }));
  action("exportSvg", () => {
    finishPath(false);
    if (!draft.objects.some(object => object.type !== "image")) throw new Error("Für den SVG-Export brauchst du mindestens ein Vektorobjekt.");
    download(svgBlob(true), "svg");
    status("Vektoren exportiert. Laserbilder sind im PNG-Export enthalten.");
  });
  action("exportPng", exportPng);
  $("timer").onclick = () => {
    if (timerStart) stopTimer();
    else {
      timerStart = Date.now();
      renderTime();
    }
  };
  action("transfer", async () => {
    if (!draft.projectId) throw new Error("Wähle ein Projekt aus.");
    stopTimer();
    const current = draft, projectId = draft.projectId, elapsed = draft.seconds;
    if (!elapsed) throw new Error("Für diesen Entwurf wurde noch keine Zeit erfasst.");
    await saveDraft();
    if (current !== draft) return;
    const result = await api.transfer(projectId, draft.id, elapsed);
    status(result ? result + " Sekunden zur Projekt-Arbeitszeit gebucht." : "Die aufgezeichnete Zeit wurde bereits vollständig gebucht.");
  });
  $("back").onclick = event => {
    event.preventDefault();
    if (mayDiscard()) api.close();
  };
  board.onkeydown = event => {
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removeSelection();
    } else if (event.key === "Enter" && tool === "pen") finishPath(false);
    else if (event.key === "Escape") {
      pending = null;
      selected.clear();
      render();
    }
  };
}

async function start() {
  if (window.parent === window) return;
  api = window.parent.dlaGraphicsWorkshopAccess?.(window);
  if (!api) return;
  wire();
  await refreshDrafts();
  loadDraft(drafts.find(item => item.projectId === api.projectId) || { ...fresh(), projectId: api.projectId || "" });
  setTool("select");
  $("gate").hidden = true;
  $("workshop").hidden = false;
  setInterval(renderTime, 1000);
}
start().catch(error => { $("gate").textContent = error.message || "Die Grafikwerkstatt konnte nicht geöffnet werden."; });
