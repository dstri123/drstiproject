import { IFCLoader } from "web-ifc-three/IFCLoader";
import { API_BASE } from "@/config";

// Shared model-fetching helpers for pages that load uploaded BIM / point cloud
// files themselves (Analytics compare view, Dashboard 4D view). The Viewer
// keeps its own loader in useModelLoader.js.

export const MEDIA_BASE = API_BASE;

// Build a full URL for a Django media file.
// Django DRF FileField serialises to the upload_to-relative path
// e.g. "bim_files/As_Planned.ifc" → must become
//      http://127.0.0.1:8000/media/bim_files/As_Planned.ifc
export function getFileUrl(filePath) {
  if (!filePath) return null;
  if (filePath.startsWith("http://") || filePath.startsWith("https://"))
    return filePath;
  const withSlash = filePath.startsWith("/") ? filePath : `/${filePath}`;
  const withMedia = withSlash.startsWith("/media/")
    ? withSlash
    : `/media${withSlash}`;
  return `${MEDIA_BASE}${withMedia}`;
}

// Downloads a media file straight into an ArrayBuffer (with the auth token),
// for every model type. Point clouds can be hundreds of MB, and buffering
// files as Blobs blows Chrome's blob-storage quota, which surfaces as
// net::ERR_FAILED 200 / "Failed to fetch" / "Could not load".
export async function fetchAsArrayBuffer(url) {
  const token = localStorage.getItem("token") || localStorage.getItem("access");
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Server returned ${res.status} for ${url}`);
  return res.arrayBuffer();
}

let ifcLoaderSingleton = null;
// Serialise parses on the shared IFCLoader (as the Viewer does): overlapping
// parses — e.g. an auto-picked load still running when the user switches to
// another model — corrupt web-ifc-three's model registry and the second load
// fails.
let ifcLoadQueue = Promise.resolve();

function getIfcLoader() {
  if (!ifcLoaderSingleton) {
    ifcLoaderSingleton = new IFCLoader();
    ifcLoaderSingleton.ifcManager.ifcAPI.SetWasmPath("/wasm/", true);
  }
  return ifcLoaderSingleton;
}

// web-ifc prints INFO lines ("Parsing Model using IFC2X3 Schema") on every
// parse. Initialise its API ourselves (web-ifc-three skips Init when the wasm
// module is already loaded) and keep only errors. 3 = LogLevel.LOG_LEVEL_ERROR.
const WEB_IFC_LOG_LEVEL_ERROR = 3;
async function quietIfcApi(loader) {
  const api = loader?.ifcManager?.ifcAPI;
  if (!api || api.wasmModule !== undefined || typeof api.Init !== "function") return;
  await api.Init();
  api.SetLogLevel?.(WEB_IFC_LOG_LEVEL_ERROR);
}

// Parse an IFC file's bytes into a web-ifc-three IFCModel mesh, one at a time.
export function parseIfc(buffer) {
  const run = ifcLoadQueue.then(async () => {
    const loader = getIfcLoader();
    await quietIfcApi(loader);
    return loader.parse(buffer);
  });
  ifcLoadQueue = run.catch(() => {});
  return run;
}
