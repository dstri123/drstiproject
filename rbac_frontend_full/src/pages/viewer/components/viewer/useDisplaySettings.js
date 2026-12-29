import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { getOriginalIndex, refreshHiddenEdges } from "./elementVisibility";
import { setViewerTheme, useViewerTheme } from "../../styles/viewerTheme";

// "Display Model" settings (gear icon on the right rail): viewport background
// colour / image, shadows and BIM edge lines. The choices are kept per browser.

const STORAGE_KEY = "viewer.displaySettings";

export const DEFAULT_EDGE_COLOR = "#334155";
// Crease angle useModelLoader builds its edge lines with.
const LOADED_EDGE_ANGLE = 30;

// Background until the user picks a colour of their own.
export const THEME_BACKGROUND = { light: "#F3F4F6", dark: "#1E1F22" };

export const DEFAULT_SETTINGS = {
  backgroundColor: null, // #RRGGBB, #RRGGBBAA, or null to follow the theme
  backgroundImage: null, // preset id, "upload" or null
  shadow: false,
  edges: true,
  edgeColor: DEFAULT_EDGE_COLOR,
  edgeAngle: LOADED_EDGE_ANGLE, // 0–90°: only sharper creases are drawn
};

// 360° photos from polyhaven.com (CC0 / public domain).
const asset = (file) =>
  `${process.env.PUBLIC_URL || ""}/viewer-backgrounds/${file}`;
export const BACKGROUND_PRESETS = [
  ["hills", "Hills"],
  ["countryside", "Countryside"],
  ["sky", "Sky"],
  ["city", "City"],
  ["sunset", "Sunset"],
].map(([id, label]) => ({
  id,
  label,
  url: asset(`${id}.jpg`),
  thumb: asset(`${id}-thumb.jpg`),
}));

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

export function loadSettings() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    // unreadable → defaults
  }
  const out = { ...DEFAULT_SETTINGS };
  if (!saved || typeof saved !== "object") return out;
  // Before themes existed the light default was saved as a plain colour.
  if (
    HEX.test(saved.backgroundColor) &&
    saved.backgroundColor !== THEME_BACKGROUND.light
  ) {
    out.backgroundColor = saved.backgroundColor;
  }
  if (BACKGROUND_PRESETS.some((p) => p.id === saved.backgroundImage)) {
    out.backgroundImage = saved.backgroundImage;
  }
  if (typeof saved.shadow === "boolean") out.shadow = saved.shadow;
  if (typeof saved.edges === "boolean") out.edges = saved.edges;
  if (HEX.test(saved.edgeColor)) out.edgeColor = saved.edgeColor.slice(0, 7);
  if (saved.edgeAngle >= 0 && saved.edgeAngle <= 90) {
    out.edgeAngle = Number(saved.edgeAngle);
  }
  return out;
}

// The canvas itself is opaque, so a translucent colour is mixed with white.
export function flattenColor(hex) {
  const n = (i) => parseInt(hex.slice(i, i + 2), 16);
  const a = hex.length === 9 ? n(7) / 255 : 1;
  const mix = (v) =>
    Math.round(v * a + 255 * (1 - a)).toString(16).padStart(2, "0");
  return `#${mix(n(1))}${mix(n(3))}${mix(n(5))}`;
}

// Scale/crop a flat photo so it fills the viewport without distortion.
export function fitCover(texture, viewAspect) {
  const imageAspect = texture.image.width / texture.image.height;
  if (!viewAspect || !imageAspect) return;
  const x = Math.min(1, viewAspect / imageAspect);
  const y = Math.min(1, imageAspect / viewAspect);
  texture.repeat.set(x, y);
  texture.offset.set((1 - x) / 2, (1 - y) / 2);
}

const MAX_IMAGE_WIDTH = 4096;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = MAX_IMAGE_WIDTH / Math.max(img.width, img.height);
      if (k >= 1) return resolve(img);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * k);
      canvas.height = Math.round(img.height * k);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      return resolve(canvas);
    };
    img.onerror = () => reject(new Error("Could not load the background image."));
    img.src = url;
  });
}

const eachEdgeLine = (bimModel, fn) =>
  bimModel?.traverse((o) => {
    if (o.name === "__bim_edges") fn(o);
  });

// Rebuild the edge lines for a new crease angle.
export function setEdgeAngle(bimModel, angle) {
  const lines = [];
  eachEdgeLine(bimModel, (line) => lines.push(line));
  let changed = false;
  lines.forEach((line) => {
    const built = line.geometry.userData.edgeAngle ?? LOADED_EDGE_ANGLE;
    if (built === angle) return;
    const source = line.parent.geometry;
    // Hidden elements have collapsed triangles in the live index.
    const original = getOriginalIndex(source);
    let from = source;
    if (original) {
      from = new THREE.BufferGeometry();
      from.setAttribute("position", source.attributes.position);
      from.setIndex(new THREE.BufferAttribute(original, 1));
    }
    const next = new THREE.EdgesGeometry(from, angle);
    next.userData.edgeAngle = angle;
    line.geometry.dispose();
    line.geometry = next;
    changed = true;
  });
  if (changed) refreshHiddenEdges(bimModel);
}

// "Fit models in view" looks from (1, 1, 1); a sun from the left of that view
// throws the shadow to its right, where it can be seen.
const SUN_DIRECTION = new THREE.Vector3(-8, 20, 14).normalize();

// Adds a shadow-casting sun and an invisible ground that only shows the
// shadow. Returns a function that removes both again.
export function addShadows({ scene, renderer, bimModel }) {
  const size = Math.min(4096, renderer.capabilities?.maxTextureSize || 4096);

  // The sun replaces the viewer's own directional lights, so the overall
  // brightness stays the same and shadowed faces are not lit from elsewhere.
  const replaced = scene.children.filter(
    (o) => o.isDirectionalLight && o.visible,
  );
  const intensity = replaced.reduce((sum, l) => sum + l.intensity, 0) || 2;
  replaced.forEach((l) => {
    l.visible = false;
  });

  const sun = new THREE.DirectionalLight(0xffffff, intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.bias = -0.0002;

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ opacity: 0.35, depthWrite: false }),
  );
  ground.receiveShadow = true;
  ground.raycast = () => {}; // never intercept clicks

  const group = new THREE.Group();
  group.name = "__display_shadows";
  group.userData.isHelper = true;
  group.add(sun, sun.target, ground);
  scene.add(group);

  const meshes = [];
  bimModel.traverse((o) => {
    if (!o.isMesh || o.userData.isIfcSelectionSubset) return;
    meshes.push(o);
    o.castShadow = true;
    o.receiveShadow = true;
  });

  const { shadowMap } = renderer;
  shadowMap.enabled = true;
  shadowMap.type = THREE.PCFShadowMap;
  // Large models: redraw the shadow only when something changed, not on
  // every frame.
  shadowMap.autoUpdate = false;

  const fit = () => {
    const box = new THREE.Box3();
    meshes.forEach((m) => {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));
    });
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() / 2 || 1;
    sun.position.copy(center).addScaledVector(SUN_DIRECTION, r * 2);
    sun.target.position.copy(center);
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.near = r * 0.5;
    cam.far = r * 5;
    cam.updateProjectionMatrix();
    sun.shadow.normalBias = ((2 * r) / size) * 1.5;
    ground.scale.setScalar(r * 6);
    ground.position.set(center.x, box.min.y + r * 0.0005, center.z);
    group.updateMatrixWorld(true);
  };

  let last = null;
  const refresh = () => {
    bimModel.updateMatrixWorld(true);
    const state = [bimModel.visible, ...bimModel.matrixWorld.elements];
    // Changes when elements are hidden/shown.
    meshes.forEach((m) =>
      state.push(m.visible ? (m.geometry.index?.version ?? 0) : -1),
    );
    const signature = state.join();
    if (signature === last) return;
    last = signature;
    fit();
    shadowMap.needsUpdate = true;
  };
  refresh();
  const timer = setInterval(refresh, 300);

  return () => {
    clearInterval(timer);
    scene.remove(group);
    sun.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    replaced.forEach((l) => {
      l.visible = true;
    });
    meshes.forEach((m) => {
      m.castShadow = false;
      m.receiveShadow = false;
    });
    shadowMap.enabled = false;
    shadowMap.autoUpdate = true;
  };
}

export default function useDisplaySettings(
  { sceneRef, rendererRef, sceneReady },
  { bimModel, bimOpacity = 1, onError },
) {
  const [settings, setSettings] = useState(loadSettings);
  // Object URL of the user's own image; lives for this session only.
  const [uploadUrl, setUploadUrl] = useState(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const update = useCallback(
    (patch) => setSettings((prev) => ({ ...prev, ...patch })),
    [],
  );
  const reset = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    setViewerTheme("light");
  }, []);

  const uploadBackground = useCallback(
    (file) => {
      if (!file) return;
      if (!file.type?.startsWith("image/")) {
        onErrorRef.current?.("Please choose an image file (JPG or PNG).");
        return;
      }
      setUploadUrl(URL.createObjectURL(file));
      update({ backgroundImage: "upload" });
    },
    [update],
  );
  useEffect(
    () => () => {
      if (uploadUrl) URL.revokeObjectURL(uploadUrl);
    },
    [uploadUrl],
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // storage unavailable: settings just last for this session
    }
  }, [settings]);

  // ── Background ──
  const { theme } = useViewerTheme();
  const { backgroundImage } = settings;
  const backgroundColor = settings.backgroundColor ?? THEME_BACKGROUND[theme];
  const imageUrl =
    backgroundImage === "upload"
      ? uploadUrl
      : (BACKGROUND_PRESETS.find((p) => p.id === backgroundImage)?.url ?? null);

  useEffect(() => {
    const scene = sceneRef?.current;
    if (!sceneReady || !scene || imageUrl) return;
    scene.background = new THREE.Color(flattenColor(backgroundColor));
  }, [sceneReady, sceneRef, backgroundColor, imageUrl]);

  useEffect(() => {
    const scene = sceneRef?.current;
    if (!sceneReady || !scene || !imageUrl) return undefined;
    let cancelled = false;
    let texture = null;
    let observer = null;
    loadImage(imageUrl)
      .then((image) => {
        if (cancelled) return;
        texture = new THREE.Texture(image);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        if (Math.abs(image.width / image.height - 2) < 0.05) {
          // 2:1 → 360° panorama that turns with the camera
          texture.mapping = THREE.EquirectangularReflectionMapping;
        } else {
          const canvas = rendererRef.current?.domElement;
          const fit = () => {
            if (canvas?.clientHeight) {
              fitCover(texture, canvas.clientWidth / canvas.clientHeight);
            }
          };
          fit();
          if (canvas && window.ResizeObserver) {
            observer = new ResizeObserver(fit);
            observer.observe(canvas);
          }
        }
        scene.background = texture;
      })
      .catch((e) => {
        if (cancelled) return;
        onErrorRef.current?.(e.message);
        update({ backgroundImage: null });
      });
    return () => {
      cancelled = true;
      observer?.disconnect();
      if (texture) {
        if (scene.background === texture) scene.background = null;
        texture.dispose();
      }
    };
  }, [sceneReady, sceneRef, rendererRef, imageUrl, update]);

  // ── Edges ──
  const { edges, edgeColor, edgeAngle } = settings;
  useEffect(() => {
    if (edges && bimModel) setEdgeAngle(bimModel, edgeAngle);
  }, [bimModel, edges, edgeAngle]);

  useEffect(() => {
    // The default look is a faint outline; a colour the user picks is drawn
    // at full strength so it matches the swatch.
    const strength =
      edgeColor.toLowerCase() === DEFAULT_EDGE_COLOR ? 0.35 : 1;
    eachEdgeLine(bimModel, (line) => {
      line.visible = edges;
      line.material.color.set(edgeColor);
      line.material.opacity = strength * bimOpacity;
      line.material.transparent = line.material.opacity < 1;
      line.material.needsUpdate = true;
    });
  }, [bimModel, edges, edgeColor, bimOpacity]);

  // ── Shadow ──
  const { shadow } = settings;
  useEffect(() => {
    const scene = sceneRef?.current;
    const renderer = rendererRef?.current;
    if (!shadow || !sceneReady || !scene || !renderer?.shadowMap || !bimModel) {
      return undefined;
    }
    return addShadows({ scene, renderer, bimModel });
  }, [shadow, sceneReady, sceneRef, rendererRef, bimModel]);

  return {
    settings: { ...settings, backgroundColor }, // with the colour in use
    update,
    reset,
    uploadBackground,
    uploadUrl,
  };
}
