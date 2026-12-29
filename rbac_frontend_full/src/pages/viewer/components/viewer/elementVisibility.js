import * as THREE from "three";

// Per-element show/hide toggled from the sidebar's "BIM Element Categories"
// list. IFC elements are merged into one mesh per material (see
// setupBimObject in useModelLoader.js) — there's no separate Object3D per
// element to hide, so instead we degenerate that element's triangles in the
// shared index buffer (collapse each to a single point, so it rasterizes to
// zero area) and restore the original indices when it's shown again.
// Non-IFC (FBX) elements each keep their own child mesh, so those just
// toggle `.visible` directly.

// geometry -> original index array, captured the first time any element on
// it is hidden, so later toggles (including showing it again) always start
// from the untouched triangle list instead of compounding edits.
const ORIGINAL_INDEX_CACHE = new WeakMap();

// bimModel -> Set of express IDs currently hidden.
const HIDDEN_IDS = new WeakMap();

// edge-line geometry -> per-segment list of the express IDs it outlines.
const EDGE_OWNERS_CACHE = new WeakMap();

// The untouched triangle list of a geometry that has had elements hidden, or
// null when its live index was never modified.
export function getOriginalIndex(geometry) {
  return ORIGINAL_INDEX_CACHE.get(geometry) || null;
}

export function isElementHidden(bimModel, expressID) {
  return HIDDEN_IDS.get(bimModel)?.has(expressID) ?? false;
}

// Sidebar labels for IFC elements are built as `${ifcType} #${expressID}`
// (see useModelLoader.js / usePicking.js) — pull the id back out of that.
function expressIdFromLabel(name) {
  const m = /#(\d+)\s*$/.exec(name || "");
  return m ? Number(m[1]) : null;
}

// Which elements each outline segment belongs to. EdgesGeometry copies vertex
// positions verbatim from the triangles, so a segment can be matched to its
// triangle edge by position. Built once per model, on the first hide.
function getEdgeOwners(edgeGeometry, geometry, triangles) {
  const cached = EDGE_OWNERS_CACHE.get(edgeGeometry);
  if (cached) return cached;

  const position = geometry.attributes.position;
  const ids = geometry.attributes.expressID.array;
  const pointIds = new Map();
  const pointId = (attr, i) => {
    const key = `${attr.getX(i)},${attr.getY(i)},${attr.getZ(i)}`;
    let id = pointIds.get(key);
    if (id === undefined) {
      id = pointIds.size;
      pointIds.set(key, id);
    }
    return id;
  };
  const edgePositions = edgeGeometry.attributes.position;
  const stride = position.count + edgePositions.count + 1;
  const edgeKey = (a, b) => (a < b ? a * stride + b : b * stride + a);

  const vertexPoint = new Uint32Array(position.count);
  for (let i = 0; i < position.count; i++) vertexPoint[i] = pointId(position, i);

  // Only edges that are actually drawn need an owner list.
  const owners = new Map();
  const segments = [];
  for (let i = 0; i + 1 < edgePositions.count; i += 2) {
    const key = edgeKey(pointId(edgePositions, i), pointId(edgePositions, i + 1));
    let list = owners.get(key);
    if (!list) {
      list = [];
      owners.set(key, list);
    }
    segments.push(list);
  }
  for (let t = 0; t + 2 < triangles.length; t += 3) {
    const id = ids[triangles[t]];
    for (let e = 0; e < 3; e++) {
      const list = owners.get(
        edgeKey(
          vertexPoint[triangles[t + e]],
          vertexPoint[triangles[t + ((e + 1) % 3)]],
        ),
      );
      if (list && !list.includes(id)) list.push(id);
    }
  }
  EDGE_OWNERS_CACHE.set(edgeGeometry, segments);
  return segments;
}

// Draw only the outline segments that still belong to a visible element.
function applyHiddenEdges(mesh, triangles, hiddenExpressIds) {
  const edgeGeometry = mesh.children.find(
    (c) => c.name === "__bim_edges",
  )?.geometry;
  if (!edgeGeometry?.attributes?.position) return;
  const segments = getEdgeOwners(edgeGeometry, mesh.geometry, triangles);
  if (!edgeGeometry.index) {
    edgeGeometry.setIndex(
      new THREE.BufferAttribute(new Uint32Array(segments.length * 2), 1),
    );
  }
  const arr = edgeGeometry.index.array;
  let n = 0;
  segments.forEach((ownerIds, s) => {
    if (ownerIds.length && ownerIds.every((id) => hiddenExpressIds.has(id))) {
      return;
    }
    arr[n++] = s * 2;
    arr[n++] = s * 2 + 1;
  });
  edgeGeometry.index.needsUpdate = true;
  edgeGeometry.setDrawRange(0, n);
}

// Re-apply hiding to edge lines that were rebuilt while elements are hidden.
export function refreshHiddenEdges(bimModel) {
  const hidden = HIDDEN_IDS.get(bimModel);
  if (!hidden?.size) return;
  bimModel.traverse((child) => {
    const original = child.isMesh && ORIGINAL_INDEX_CACHE.get(child.geometry);
    if (original) applyHiddenEdges(child, original, hidden);
  });
}

export function applyHiddenElements(bimModel, hiddenNames) {
  if (!bimModel) return;

  const hiddenExpressIds = new Set();
  const hiddenMeshNames = new Set();
  hiddenNames.forEach((name) => {
    const id = expressIdFromLabel(name);
    if (id != null) hiddenExpressIds.add(id);
    else hiddenMeshNames.add(name);
  });

  HIDDEN_IDS.set(bimModel, hiddenExpressIds);

  bimModel.traverse((child) => {
    if (!child.isMesh) return;
    // The red selection overlay follows the element it highlights.
    if (child.userData.isIfcSelectionSubset) {
      child.visible = !hiddenExpressIds.has(child.userData.expressID);
      return;
    }
    const geometry = child.geometry;
    const expressIDAttr = geometry?.attributes?.expressID;
    const index = geometry?.index;

    if (!expressIDAttr || !index) {
      // Non-IFC element: its own mesh, named after the element (or its
      // parent group) the same way the sidebar list names it.
      const elementName = child.name || child.parent?.name;
      if (elementName) child.visible = !hiddenMeshNames.has(elementName);
      return;
    }

    let original = ORIGINAL_INDEX_CACHE.get(geometry);
    if (!original) {
      if (hiddenExpressIds.size === 0) return; // nothing hidden yet, nothing to restore
      original = index.array.slice();
      ORIGINAL_INDEX_CACHE.set(geometry, original);
    }

    const arr = index.array;
    const faceCount = original.length / 3;
    for (let f = 0; f < faceCount; f++) {
      const base = f * 3;
      const i0 = original[base];
      const id = expressIDAttr.array[i0];
      if (hiddenExpressIds.has(id)) {
        arr[base] = i0;
        arr[base + 1] = i0;
        arr[base + 2] = i0;
      } else {
        arr[base] = i0;
        arr[base + 1] = original[base + 1];
        arr[base + 2] = original[base + 2];
      }
    }
    index.needsUpdate = true;
    applyHiddenEdges(child, original, hiddenExpressIds);
  });
}
