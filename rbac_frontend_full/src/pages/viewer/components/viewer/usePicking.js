import { useEffect, useRef, useState, useCallback } from "react";
import * as THREE from "three";
import {
  categorizeIfcType,
  categorizeElementName,
  getSafeIfcType,
} from "./useModelLoader";
import { getOriginalIndex, isElementHidden } from "./elementVisibility";

// Pointer travel (px) above which a press-release is a drag, not a click.
const DRAG_THRESHOLD = 5;

// An IFC model is loaded as ONE merged mesh, so the clicked mesh's own
// name/transform belong to the whole model (empty name, identity rotation).
// The per-element values live in the IFC data: the Name attribute and the
// IfcLocalPlacement chain. These helpers read them.

// web-ifc converts IFC's Z-up space to three.js Y-up: (x, y, z) -> (x, z, -y).
const IFC_TO_THREE = new THREE.Matrix4().set(
  1, 0, 0, 0,
  0, 0, 1, 0,
  0, -1, 0, 0,
  0, 0, 0, 1,
);
const THREE_TO_IFC = IFC_TO_THREE.clone().invert();

const ifcValue = (v) => (v && typeof v === "object" && "value" in v ? v.value : v);

// Resolves an IFC reference ({type: 5, value: id}) or an already-expanded
// entity to the entity itself.
async function resolveIfcRef(mgr, modelID, ref) {
  if (!ref) return null;
  if (ref.expressID != null) return ref;
  const id = ifcValue(ref);
  if (typeof id !== "number") return null;
  try {
    return await mgr.getItemProperties(modelID, id, false);
  } catch {
    return null;
  }
}

async function readIfcVector(mgr, modelID, ref, key) {
  const entity = await resolveIfcRef(mgr, modelID, ref);
  const list = entity?.[key];
  if (!Array.isArray(list)) return null;
  const nums = list.map((n) => Number(ifcValue(n)));
  return nums.every(Number.isFinite) ? nums : null;
}

// Rotation-only matrix of one IfcAxis2Placement3D (in IFC Z-up space).
async function axisPlacementRotation(mgr, modelID, placementRef) {
  const m = new THREE.Matrix4();
  const placement = await resolveIfcRef(mgr, modelID, placementRef);
  if (!placement) return m;
  const axis = await readIfcVector(mgr, modelID, placement.Axis, "DirectionRatios");
  const ref = await readIfcVector(mgr, modelID, placement.RefDirection, "DirectionRatios");
  const z = axis
    ? new THREE.Vector3(axis[0] ?? 0, axis[1] ?? 0, axis[2] ?? 0)
    : new THREE.Vector3(0, 0, 1);
  if (z.lengthSq() < 1e-12) z.set(0, 0, 1);
  z.normalize();
  const x = ref
    ? new THREE.Vector3(ref[0] ?? 1, ref[1] ?? 0, ref[2] ?? 0)
    : new THREE.Vector3(1, 0, 0);
  x.addScaledVector(z, -x.dot(z));
  if (x.lengthSq() < 1e-12) {
    x.set(1, 0, 0).addScaledVector(z, -z.x);
    if (x.lengthSq() < 1e-12) x.set(0, 1, 0).addScaledVector(z, -z.y);
  }
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  return m.makeBasis(x, y, z);
}

// Reads an IFC element's Name and its world rotation (from the full
// IfcLocalPlacement chain), expressed in the model's three.js space.
export async function readIfcElementInfo(bimModel, expressID) {
  const mgr = bimModel?.ifcManager;
  const modelID = bimModel?.modelID;
  if (!mgr || modelID == null || expressID == null) return null;
  let props;
  try {
    props = await mgr.getItemProperties(modelID, expressID, false);
  } catch {
    return null;
  }
  if (!props) return null;

  const name = ifcValue(props.Name) || ifcValue(props.LongName) || null;

  // Walk ObjectPlacement -> PlacementRelTo -> ... collecting rotations.
  const chain = [];
  let placement = await resolveIfcRef(mgr, modelID, props.ObjectPlacement);
  const seen = new Set();
  while (placement && !seen.has(placement.expressID) && chain.length < 64) {
    seen.add(placement.expressID);
    chain.push(
      await axisPlacementRotation(mgr, modelID, placement.RelativePlacement),
    );
    placement = await resolveIfcRef(mgr, modelID, placement.PlacementRelTo);
  }
  let rotation = null;
  if (chain.length) {
    const ifcRot = new THREE.Matrix4();
    // parent rotations apply first: R = R_root * ... * R_element
    for (let i = chain.length - 1; i >= 0; i--) ifcRot.multiply(chain[i]);
    rotation = IFC_TO_THREE.clone().multiply(ifcRot).multiply(THREE_TO_IFC);
  }
  return { name, rotation };
}

// World-space centre of one IFC element's vertices inside the merged mesh.
function elementWorldCenter(mesh, expressID) {
  const ids = mesh?.geometry?.attributes?.expressID?.array;
  const position = mesh?.geometry?.attributes?.position;
  if (!ids || !position) return null;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  let found = false;
  for (let i = 0; i < position.count; i++) {
    if (ids[i] !== expressID) continue;
    box.expandByPoint(v.fromBufferAttribute(position, i));
    found = true;
  }
  if (!found) return null;
  return box.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
}

// Builds a highlight mesh containing only the triangles of one IFC element,
// using the geometry's per-vertex expressID attribute. Shares the source
// position/normal buffers and is parented to the source mesh so it follows
// every transform. Returns null when the element can't be isolated.
function buildElementHighlight(mesh, expressID, material) {
  const geometry = mesh?.geometry;
  const ids = geometry?.attributes?.expressID?.array;
  const position = geometry?.attributes?.position;
  if (!ids || !position) return null;

  // Hidden elements have collapsed triangles in the live index.
  const src = getOriginalIndex(geometry) || geometry.index?.array;
  const triCount = src ? src.length : position.count;
  const picked = [];
  for (let i = 0; i + 2 < triCount; i += 3) {
    const a = src ? src[i] : i;
    if (ids[a] === expressID) {
      picked.push(a, src ? src[i + 1] : i + 1, src ? src[i + 2] : i + 2);
    }
  }
  if (!picked.length) return null;

  const highlightGeom = new THREE.BufferGeometry();
  highlightGeom.setAttribute("position", position);
  if (geometry.attributes.normal) {
    highlightGeom.setAttribute("normal", geometry.attributes.normal);
  }
  highlightGeom.setIndex(picked);

  const highlight = new THREE.Mesh(highlightGeom, material);
  highlight.renderOrder = 999;
  // Don't let the highlight intercept later clicks.
  highlight.raycast = () => {};
  mesh.add(highlight);
  return highlight;
}

export default function usePicking(sceneData, modelData, props) {
  const { sceneRef, cameraRef, rendererRef } = sceneData;
  const { bimModel, pcModel } = modelData;

  const { onBimPointsChange, onPcPointsChange, onElementSelect } = props;

  const raycaster = useRef(new THREE.Raycaster());
  const mouse = useRef(new THREE.Vector2());
  // Ignores async IFC lookups from a selection that has since changed.
  const selectionTokenRef = useRef(0);
  const spritesRef = useRef([]);

  const [bimPoints, setBimPoints] = useState([]);
  const [pcPoints, setPcPoints] = useState([]);
  const [pickingMode, setPickingMode] = useState(null);

  const highlightedRef = useRef(null);
  const selectedIfcSubsetRef = useRef(null);
  const role = localStorage.getItem("role");

  const clearIfcSubset = useCallback(() => {
    if (!sceneRef.current || !selectedIfcSubsetRef.current) return;
    const oldSubset = selectedIfcSubsetRef.current;
    if (bimModel && typeof bimModel.removeSubset === "function") {
      try {
        bimModel.removeSubset(oldSubset.material, "selectedIfcElement");
      } catch (e) {
        console.warn("Failed to remove previous IFC subset", e);
      }
    }
    if (oldSubset.parent) {
      oldSubset.parent.remove(oldSubset);
    }
    oldSubset.geometry?.dispose();
    if (Array.isArray(oldSubset.material)) {
      oldSubset.material.forEach((mat) => mat.dispose());
    } else {
      oldSubset.material?.dispose();
    }
    selectedIfcSubsetRef.current = null;
  }, [sceneRef, bimModel]);

  const clearHighlight = useCallback(() => {
    clearIfcSubset();
    if (highlightedRef.current) {
      highlightedRef.current.material =
        highlightedRef.current.userData.originalMaterial;
      highlightedRef.current = null;
    }
  }, [clearIfcSubset]);

  // A selection belongs to one model: drop it when that model is replaced or
  // removed, so the sidebar doesn't keep describing an element that is gone.
  const onElementSelectRef = useRef(onElementSelect);
  onElementSelectRef.current = onElementSelect;
  useEffect(() => {
    if (!bimModel) return undefined;
    return () => {
      selectionTokenRef.current++;
      clearHighlight();
      onElementSelectRef.current?.(null);
    };
  }, [bimModel, clearHighlight]);

  // Draws (or redraws) the marker's circle + number onto an existing canvas.
  const drawMarkerCanvas = (canvas, color, labelNum) => {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.beginPath();
    ctx.arc(32, 32, 28, 0, Math.PI * 2);
    ctx.fillStyle = "white";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(32, 32, 22, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    if (labelNum != null) {
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 30px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(labelNum), 32, 34);
    }
  };

  // ✅ memoized
  const addMarker = useCallback(
    (position, color = "lime", size = 2, labelNum = null) => {
      if (!sceneRef.current) return null;

      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;

      drawMarkerCanvas(canvas, color, labelNum);

      const texture = new THREE.CanvasTexture(canvas);

      const material = new THREE.SpriteMaterial({
        map: texture,
        depthTest: false,
        depthWrite: false,
      });

      const sprite = new THREE.Sprite(material);

      sprite.position.copy(position);
      sprite.scale.set(size, size, size);
      sprite.renderOrder = 999;

      sprite.userData = {
        isPickingMarker: true,
        type: color === "lime" ? "bim" : "pc",
        // 0-based index into bimPoints/pcPoints — kept in sync via relabelMarkers
        pointIndex: labelNum != null ? labelNum - 1 : null,
      };

      sceneRef.current.add(sprite);
      spritesRef.current.push(sprite);

      return sprite;
    },
    [sceneRef],
  );

  // Renumbers all remaining markers of a given type (1, 2, 3…) after a
  // deletion, so on-model labels and pointIndex stay in sync with the array.
  const relabelMarkers = useCallback((type) => {
    const markers = spritesRef.current.filter((m) => m.userData.type === type);
    markers.forEach((marker, i) => {
      const canvas = marker.material.map?.image;
      const color = type === "bim" ? "lime" : "red";
      if (canvas) {
        drawMarkerCanvas(canvas, color, i + 1);
        marker.material.map.needsUpdate = true;
      }
      marker.userData.pointIndex = i;
    });
  }, []);

  const clearMarkers = useCallback(() => {
    if (!sceneRef.current) return;

    spritesRef.current.forEach((marker) => {
      sceneRef.current.remove(marker);
    });

    spritesRef.current = [];

    setBimPoints([]);
    setPcPoints([]);

    onBimPointsChange?.([]);
    onPcPointsChange?.([]);
  }, [sceneRef, onBimPointsChange, onPcPointsChange]);

  // expose globally
  useEffect(() => {
    window.clearMarkers = clearMarkers;
  }, [clearMarkers]);

  // marker scaling
  useEffect(() => {
    let frame;

    const update = () => {
      if (!cameraRef.current) return;

      spritesRef.current.forEach((marker) => {
        const d = cameraRef.current.position.distanceTo(marker.position);
        marker.scale.setScalar(d * 0.03);
      });

      frame = requestAnimationFrame(update);
    };

    update();
    return () => cancelAnimationFrame(frame);
  }, [cameraRef]);

  // ✅ FIXED click handler
  useEffect(() => {
    const canvas = rendererRef.current?.domElement;
    if (!canvas) return;

    // Highlights one BIM element and reports it via onElementSelect. Shared
    // by canvas clicks and by the outliner tree (window.selectBimElementById).
    const applySelection = (selectedMesh, expressID) => {
      let subset = null;
      if (expressID != null) {
        const subsetMaterial = new THREE.MeshStandardMaterial({
          color: 0xff0000,
          transparent: true,
          opacity: 0.8,
          depthTest: false,
          depthWrite: false,
        });
        // createSubset copies triangles from the live index, which is
        // collapsed for hidden elements — once anything has been hidden, use
        // our own highlight (built from the original index) instead.
        if (!getOriginalIndex(selectedMesh.geometry)) {
          try {
            subset = bimModel.createSubset({
              ids: [expressID],
              material: subsetMaterial,
              customID: "selectedIfcElement",
            });
            subset.userData = {
              isIfcSelectionSubset: true,
              expressID,
            };
            // Don't let the highlight intercept later clicks.
            subset.raycast = () => {};
            selectedIfcSubsetRef.current = subset;
          } catch (err) {
            console.warn("IFC subset selection failed", err);
            subset = null;
          }
        }

        // web-ifc-three's createSubset depends on its internal model
        // registry, which can get out of sync with the mesh on screen
        // (e.g. overlapping loads on the shared IFCLoader). Build the
        // highlight straight from the clicked mesh's per-vertex expressID
        // instead, so only the clicked element lights up — never the
        // whole merged IFC mesh.
        if (!subset) {
          subset = buildElementHighlight(
            selectedMesh,
            expressID,
            subsetMaterial,
          );
          if (subset) {
            subset.userData = { isIfcSelectionSubset: true, expressID };
            selectedIfcSubsetRef.current = subset;
          } else {
            subsetMaterial.dispose();
          }
        }
        if (subset) subset.visible = !isElementHidden(bimModel, expressID);
      }

      if (!subset) {
        if (!selectedMesh.userData.originalMaterial && selectedMesh.material) {
          selectedMesh.userData.originalMaterial = selectedMesh.material;
        }
        if (selectedMesh.material) {
          selectedMesh.material = new THREE.MeshStandardMaterial({
            color: 0xff0000,
            transparent: true,
            opacity: 0.8,
          });
        }
        highlightedRef.current = selectedMesh;
      }

      const elementType =
        expressID != null && typeof bimModel?.getIfcType === "function"
          ? getSafeIfcType(bimModel, expressID)
          : selectedMesh.type;

      selectedMesh.updateMatrixWorld(true);
      const worldPos = new THREE.Vector3();
      const worldQuat = new THREE.Quaternion();
      const worldScale = new THREE.Vector3();
      selectedMesh.matrixWorld.decompose(worldPos, worldQuat, worldScale);
      const worldEuler = new THREE.Euler().setFromQuaternion(
        worldQuat,
        "XYZ",
      );

      const expressOverlapCount =
        expressID != null
          ? window.__overlapCountsByExpressID?.get(expressID)
          : undefined;
      const meshOverlapCount = window.__overlapCountsByUuid?.get(
        selectedMesh.uuid,
      );

      // Same category + display-name derivation the sidebar's "BIM
      // Element Categories" breakdown uses when it builds its lists
      // (see setupBimObject in useModelLoader.js) — so the sidebar can
      // expand the right category and highlight this exact list entry.
      const category =
        expressID != null
          ? categorizeIfcType(elementType)
          : categorizeElementName(selectedMesh.name);
      const elementLabel =
        expressID != null
          ? `${elementType || "IFC"} #${expressID}`
          : selectedMesh.name || "Unnamed";

      // For an IFC element, report the element's own centre instead of the
      // merged model mesh's origin.
      const elementCenter =
        expressID != null ? elementWorldCenter(selectedMesh, expressID) : null;

      const baseInfo = {
        name:
          selectedMesh.name ||
          (expressID != null ? elementLabel : null) ||
          "Unnamed",
        type: elementType,
        expressID,
        // Overlap-count key for non-IFC meshes. All IFC elements share one
        // merged mesh, so its uuid would give another element's count.
        uuid: expressID == null ? selectedMesh.uuid : null,
        category,
        elementLabel,
        position: (elementCenter || worldPos).toArray(),
        rotation: [worldEuler.x, worldEuler.y, worldEuler.z],
        scale: worldScale.toArray(),
        visible: selectedMesh.visible,
        overlappingPoints:
          expressOverlapCount != null
            ? expressOverlapCount
            : meshOverlapCount ?? 0,
      };
      const token = ++selectionTokenRef.current;
      onElementSelect?.(baseInfo);

      // Then fill in the IFC Name and the element's real rotation, which
      // have to be read asynchronously from the IFC data.
      if (expressID != null) {
        readIfcElementInfo(bimModel, expressID).then((info) => {
          if (!info || token !== selectionTokenRef.current) return;
          const next = { ...baseInfo };
          if (info.name) next.name = String(info.name);
          if (info.rotation) {
            const q = new THREE.Quaternion().setFromRotationMatrix(
              info.rotation,
            );
            const e = new THREE.Euler().setFromQuaternion(
              worldQuat.clone().multiply(q),
              "XYZ",
            );
            next.rotation = [e.x, e.y, e.z];
          }
          onElementSelect?.(next);
        });
      }
    };

    let downAt = null;
    const handlePointerDown = (e) => {
      downAt = { x: e.clientX, y: e.clientY };
    };

    const handleClick = (e) => {
      if (!cameraRef.current) return;

      // Browsers also fire "click" after an orbit/pan drag; that must not
      // change the selection or drop an alignment point.
      const start = downAt;
      downAt = null;
      if (
        start &&
        Math.hypot(e.clientX - start.x, e.clientY - start.y) > DRAG_THRESHOLD
      ) {
        return;
      }

      const rect = canvas.getBoundingClientRect();

      mouse.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.current.setFromCamera(mouse.current, cameraRef.current);

      // marker remove — click an existing marker again to delete it
      const markerHits = raycaster.current.intersectObjects(spritesRef.current);

      if (markerHits.length > 0) {
        const marker = markerHits[0].object;
        const type = marker.userData.type;
        const removedIndex = marker.userData.pointIndex;

        sceneRef.current.remove(marker);
        spritesRef.current = spritesRef.current.filter((m) => m !== marker);

        if (type === "bim") {
          setBimPoints((prev) => {
            const updated = prev.filter((_, i) => i !== removedIndex);
            onBimPointsChange?.(updated);
            return updated;
          });
        } else if (type === "pc") {
          setPcPoints((prev) => {
            const updated = prev.filter((_, i) => i !== removedIndex);
            onPcPointsChange?.(updated);
            return updated;
          });
        }

        // Renumber the remaining markers of this type so labels/list line up
        relabelMarkers(type);
        return;
      }

      // metadata
      if (!pickingMode && bimModel) {
        const hits = raycaster.current.intersectObject(bimModel, true);

        clearHighlight();

        if (hits.length === 0) {
          selectionTokenRef.current++;
          onElementSelect?.(null);
        } else {
          const rawHit = hits[0].object;
          const faceIndex = hits[0].faceIndex;
          const selectedMesh =
            rawHit.isMesh || rawHit.isPoints
              ? rawHit
              : rawHit.getObjectByProperty("isMesh", true) ||
                rawHit.getObjectByProperty("isPoints", true) ||
                rawHit;

          const getExpressID = (mesh, faceIdx) => {
            if (!mesh || faceIdx == null) return null;
            const geometry = mesh.geometry;
            const expressIDAttr = geometry?.attributes?.expressID;
            if (!expressIDAttr) return null;

            const indexArray = geometry.index?.array;
            const resolveId = (idx) => expressIDAttr.array[idx];
            if (indexArray) {
              const i0 = indexArray[faceIdx * 3];
              const i1 = indexArray[faceIdx * 3 + 1];
              const i2 = indexArray[faceIdx * 3 + 2];
              const ids = [resolveId(i0), resolveId(i1), resolveId(i2)];
              return ids[0] === ids[1] && ids[1] === ids[2]
                ? ids[0]
                : ids.find((id) => id != null) ?? null;
            }

            const i0 = faceIdx * 3;
            const i1 = i0 + 1;
            const i2 = i0 + 2;
            const ids = [resolveId(i0), resolveId(i1), resolveId(i2)];
            return ids[0] === ids[1] && ids[1] === ids[2]
              ? ids[0]
              : ids.find((id) => id != null) ?? null;
          };

          let expressID = getExpressID(selectedMesh, faceIndex);

          if (
            expressID == null &&
            selectedMesh.geometry?.attributes?.expressID &&
            typeof bimModel?.getExpressId === "function" &&
            typeof bimModel?.createSubset === "function" &&
            faceIndex != null
          ) {
            try {
              expressID = bimModel.getExpressId(selectedMesh.geometry, faceIndex);
            } catch (err) {
              console.warn("Failed to resolve IFC expressID", err);
            }
          }

          applySelection(selectedMesh, expressID);
        }

        return;
      }

      if (role === "viewer") return;

      if (pickingMode === "bim" && bimModel) {
        const hits = raycaster.current.intersectObject(bimModel, true);
        if (hits.length > 0) {
          const p = hits[0].point.clone();
          addMarker(p, "lime", 2, bimPoints.length + 1);

          const updated = [...bimPoints, p];
          setBimPoints(updated);
          onBimPointsChange?.(updated);
        }
      }

      if (pickingMode === "pc" && pcModel) {
        // Point picking only registers if the ray's Points threshold roughly
        // matches the cloud's point spacing/scale; the default (1) misses
        // entirely on large clouds. Derive it from the cloud's world size.
        pcModel.geometry.computeBoundingSphere?.();
        const sphere = pcModel.geometry.boundingSphere;
        const worldScale = pcModel.scale?.x || 1;
        raycaster.current.params.Points.threshold = sphere
          ? Math.max(sphere.radius * worldScale * 0.02, 0.05)
          : 1;
        const hits = raycaster.current.intersectObject(pcModel, true);
        if (hits.length > 0) {
          const p = hits[0].point.clone();
          addMarker(p, "red", 2, pcPoints.length + 1);

          const updated = [...pcPoints, p];
          setPcPoints(updated);
          onPcPointsChange?.(updated);
        }
      }
    };

    // Select an IFC element by express ID (outliner tree row click): find the
    // merged mesh that carries it and run the same highlight + metadata path
    // as a canvas click.
    const selectById = (expressID) => {
      if (!bimModel || expressID == null) return false;
      let target = null;
      bimModel.traverse((child) => {
        if (target || !child.isMesh) return;
        const ids = child.geometry?.attributes?.expressID?.array;
        if (ids && ids.includes(expressID)) target = child;
      });
      if (!target) return false;
      clearHighlight();
      applySelection(target, expressID);
      return true;
    };
    window.selectBimElementById = selectById;

    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("click", handleClick);
    return () => {
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("click", handleClick);
      if (window.selectBimElementById === selectById) {
        delete window.selectBimElementById;
      }
    };
  }, [
    cameraRef,
    rendererRef,
    bimModel,
    pcModel,
    pickingMode,
    bimPoints,
    pcPoints,
    addMarker,
    relabelMarkers,
    onBimPointsChange,
    onPcPointsChange,
    onElementSelect,
    sceneRef,
    role,
    clearHighlight,
  ]);

  useEffect(() => {
    window.setPickingMode = setPickingMode;
  }, []);

  // Expose the active picking mode so click-to-select (useObjectSelection) can
  // stand down while the user is picking alignment points.
  useEffect(() => {
    window.__pickingMode = pickingMode;
    return () => {
      window.__pickingMode = null;
    };
  }, [pickingMode]);

  useEffect(() => {
    const canvas = rendererRef.current?.domElement;
    if (!canvas) return;

    // Crosshair while picking alignment points (precise clicks); otherwise the
    // grab hand for orbit/pan navigation — including over the BIM/point-cloud.
    canvas.style.cursor =
      pickingMode === "bim" || pickingMode === "pc" ? "crosshair" : "grab";
  }, [pickingMode, rendererRef]);

  return { bimPoints, pcPoints, pickingMode, clearMarkers };
}