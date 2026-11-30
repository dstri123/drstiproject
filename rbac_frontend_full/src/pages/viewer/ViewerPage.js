import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import ReactDOM from "react-dom";
import { useParams, useLocation } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Merge,
  LoaderCircle,
  X,
} from "lucide-react";
import { createProjectSlug, getProjectIdFromSlug } from "@/lib/utils";
import API from "../../api/axios";
import Layout from "./layout/Layout";
import ThreeViewer from "./components/viewer/ThreeViewer";
import { applyHiddenElements } from "./components/viewer/elementVisibility";
import useIssues from "./issues/useIssues";
import IssueFormModal from "./issues/IssueFormModal";
import { useToast } from "../../components/ToastContainer";
import MergePointCloudsDialog from "./merge/MergePointCloudsDialog";
import useMonthlyMerge, {
  isActiveMerge,
  monthLabel,
} from "./merge/useMonthlyMerge";

export default function ViewerPage({
  projectSlug: projectSlugProp,
  onDateChange,
} = {}) {
  // Accepts projectSlug as a prop (from PersistentWorkspace, which keeps this
  // page mounted across navigation to Analytics/Progress) — falls back to the
  // route param so ViewerPage still works if ever rendered directly by a
  // matched <Route>.
  const params = useParams();
  const location = useLocation();
  const projectSlug = projectSlugProp ?? params.projectSlug;
  const [resolvedProjectId, setResolvedProjectId] = useState(() =>
    getProjectIdFromSlug(projectSlug),
  );
  const id = resolvedProjectId ?? getProjectIdFromSlug(projectSlug);
  const role = localStorage.getItem("role") || "viewer";
  const toast = useToast();

  // -------- FILE STATES --------
  const [bimFile, setBimFile] = useState(null);
  const [pointFile, setPointFile] = useState(null);
  const [latestBimItem, setLatestBimItem] = useState(null);
  const [latestPointItem, setLatestPointItem] = useState(null);
  const [bimModel, setBimModel] = useState(null);
  const [pcModel, setPcModel] = useState(null);
  const [saveStatus, setSaveStatus] = useState(null);
  const [uploadsByDate, setUploadsByDate] = useState({});
  const [selectedDate, setSelectedDate] = useState("");
  // Lat/Lng the user entered when creating the project — seeds the map panel.
  const [projectGeo, setProjectGeo] = useState({
    latitude: null,
    longitude: null,
    altitude: null,
    scale: null,
    zoom: null,
    footprint_area: null,
  });

  // -------- PICKED POINTS --------
  const [bimPoints, setBimPoints] = useState([]);
  const [pcPoints, setPcPoints] = useState([]);

  // -------- MATRIX --------
  const [matrix, setMatrix] = useState(null);

  // -------- VISIBILITY --------
  const [bimVisible, setBimVisible] = useState(true);
  const [pcVisible, setPcVisible] = useState(true);

  // -------- CAMERA --------
  const [cameraPositionsFile, setCameraPositionsFile] = useState(null);
  // Display name for the loaded camera TXT (set from server filename or user upload name)
  const [cameraFileName, setCameraFileName] = useState(null);
  const [cameraImages, setCameraImages] = useState([]);

  // Matrix File (.json) uploaded alongside a photo batch — a raw 4x4
  // transform applied to both the imported camera positions and the point
  // cloud, so the BIM model and point cloud line up.
  const [uploadedAlignmentMatrix, setUploadedAlignmentMatrix] = useState(null);
  const [showCameras, setShowCameras] = useState(true);
  const [calOpen, setCalOpen] = useState(false);
  const calBtnRef = useRef(null);

  // -------- MONTHLY MERGE --------
  // Merging is a separate, explicit action (calendar "Merge Point Clouds"):
  // picking a date never merges. A merged result is shown only when the user
  // asks for it, and never replaces the date-wise uploads.
  const [projectName, setProjectName] = useState("");
  const [mergeDialog, setMergeDialog] = useState(null); // { year, month }
  const [mergedView, setMergedView] = useState(null); // merge record on screen
  const [dismissedMerges, setDismissedMerges] = useState(() => new Set());
  // What was on screen before opening a merged cloud, to restore on exit.
  const preMergePointRef = useRef(null);
  const monthlyMerge = useMonthlyMerge({ projectId: id, toast });

  const resolveRemoteUrl = (fileUrl) => {
    if (!fileUrl) return null;
    if (fileUrl.startsWith("http://") || fileUrl.startsWith("https://")) {
      return fileUrl;
    }
    if (fileUrl.startsWith("/") && !fileUrl.startsWith("//")) {
      // baseURL is ".../api/v1/" — strip the whole API prefix (not just a
      // bare "/api") so "/media/x" resolves to the server root.
      const apiBase = API.defaults.baseURL.replace(/\/api(\/v\d+)?\/?$/, "");
      return `${apiBase}${fileUrl}`;
    }
    return fileUrl;
  };

  // The viewer fires ~50 concurrent map-tile requests to the same origin on
  // load, which can starve other fetches past the browser's per-host
  // connection cap and drop them with a raw "Failed to fetch". Retry small
  // metadata fetches (camera/matrix) a couple of times before giving up.
  const fetchWithRetry = async (url, attempts = 6) => {
    let lastErr;
    for (let i = 0; i < attempts; i++) {
      try {
        return await fetch(url);
      } catch (err) {
        lastErr = err;
        console.warn(
          `fetchWithRetry: attempt ${i + 1}/${attempts} failed for ${url}`,
          err,
        );
        if (i < attempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 800 * (i + 1)));
        }
      }
    }
    throw lastErr;
  };

  const createRemoteSource = (fileUrl, transform = null) => {
    const url = resolveRemoteUrl(fileUrl);
    if (!url) return null;
    const name = url.split("/").pop().split("?")[0];
    return { url, name, transform };
  };

  const applyCameraItem = async (cameraItem) => {
    if (!cameraItem?.file) {
      setCameraPositionsFile(null);
      setCameraFileName(null);
      return;
    }
    try {
      // Pass the remote source through instead of downloading it as a blob:
      // images.txt can be hundreds of MB, and a blob that size can blow
      // Chrome's blob-storage quota (net::ERR_FAILED 200). Consumers read
      // { url } sources as text/ArrayBuffer directly.
      const source = createRemoteSource(cameraItem.file);
      if (!source) throw new Error("Invalid camera file URL.");
      setCameraPositionsFile(source);
      const rawName = cameraItem.file.split("?")[0].split("/").pop();
      setCameraFileName(decodeURIComponent(rawName) || "camera.txt");
    } catch (camErr) {
      console.error("Failed to load camera positions file", camErr);
      setCameraPositionsFile(null);
      setCameraFileName(null);
    }
  };

  const applyMatrixItem = async (matrixItem) => {
    if (!matrixItem?.file) {
      setUploadedAlignmentMatrix(null);
      return;
    }
    try {
      const matResp = await fetchWithRetry(resolveRemoteUrl(matrixItem.file));
      const matJson = await matResp.json();
      const isValid4x4 =
        Array.isArray(matJson) &&
        matJson.length === 4 &&
        matJson.every((row) => Array.isArray(row) && row.length === 4);
      setUploadedAlignmentMatrix(isValid4x4 ? matJson : null);
      if (!isValid4x4) {
        console.warn("Matrix file is not a 4x4 array", matJson);
      }
    } catch (matErr) {
      console.warn("Failed to load matrix file", matErr);
      setUploadedAlignmentMatrix(null);
    }
  };

  const getLatestBatchImages = (images) => {
    if (!Array.isArray(images) || images.length === 0) return [];
    const batches = images.reduce((map, item) => {
      const batch = item.batch_name || "default";
      map[batch] = map[batch] || [];
      map[batch].push(item);
      return map;
    }, {});

    const sortedBatches = Object.values(batches).sort((a, b) => {
      const aDate = new Date(a[0]?.uploaded_at || a[0]?.date || 0).getTime();
      const bDate = new Date(b[0]?.uploaded_at || b[0]?.date || 0).getTime();
      return bDate - aDate;
    });

    return sortedBatches[0] || [];
  };

  const toDateStr = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const getItemDateValue = (item) => {
    // Prefer the user-set "date" field (the one shown/edited in the data
    // admin table) over the server's auto-recorded upload timestamp — camera
    // and matrix files carry both, and grouping by the real upload instant
    // instead of the logical date would silently split them from the BIM/PC
    // uploads they're meant to line up with.
    return (
      item.date || item.uploaded_at || item.created_at || item.updated_at || ""
    );
  };

  const buildUploadsByDate = (bimItems, pcItems, cameraItems, matrixItems) => {
    const groups = {};

    const addToGroup = (type, item) => {
      const dateKey = toDateStr(getItemDateValue(item));
      if (!dateKey) return;
      groups[dateKey] = groups[dateKey] || {
        bim: [],
        pc: [],
        camera: [],
        matrix: [],
      };
      groups[dateKey][type].push(item);
    };

    (bimItems || []).forEach((item) => addToGroup("bim", item));
    (pcItems || []).forEach((item) => addToGroup("pc", item));
    (cameraItems || []).forEach((item) => addToGroup("camera", item));
    (matrixItems || []).forEach((item) => addToGroup("matrix", item));

    return groups;
  };

  const loadDateUploads = async (dateKey, grouped) => {
    const uploads = grouped[dateKey] || {
      bim: [],
      pc: [],
      camera: [],
      matrix: [],
    };

    const pickByExtension = (items, exts) =>
      (items || []).find((item) => {
        const filePath = item.file?.split("?")[0] || "";
        return exts.some((ext) => filePath.toLowerCase().endsWith(ext));
      });

    const latestByFlag = (items) =>
      (items || []).find((item) => item.is_latest === true) ||
      pickByExtension(items, [".fbx", ".ifc", ".ply"]) ||
      items?.[0];

    // This is the calendar's explicit "browse a specific date" view — it
    // shows only what was actually uploaded on that exact day (no carry-
    // forward from other dates), so it accurately reflects that day's
    // upload history. The default/current view (loadProjectAssets) is
    // handled separately and always follows each type's LATEST flag.
    const bimItem = latestByFlag(uploads.bim);
    const pointItem = latestByFlag(uploads.pc);
    const cameraItem = latestByFlag(uploads.camera);
    const matrixItem = latestByFlag(uploads.matrix);

    setLatestBimItem(bimItem || null);
    setLatestPointItem(pointItem || null);

    if (bimItem?.file) {
      const source = createRemoteSource(bimItem.file, bimItem.transform);
      setBimFile(source ? { ...source, id: bimItem.id } : null);
    } else {
      setBimFile(null);
    }

    if (pointItem?.file) {
      const source = createRemoteSource(pointItem.file, pointItem.transform);
      setPointFile(source ? { ...source, id: pointItem.id } : null);
    } else {
      setPointFile(null);
    }

    await Promise.all([
      applyCameraItem(cameraItem),
      applyMatrixItem(matrixItem),
    ]);
  };

  const loadProjectAssets = async () => {
    if (!projectSlug) return;

    try {
      const projectsRes = await API.get("projects/");
      const project = (projectsRes.data || []).find(
        (p) =>
          String(p.id) === String(projectSlug) ||
          p.slug === projectSlug ||
          createProjectSlug(p) === projectSlug,
      );

      const resolvedId = project?.id ?? getProjectIdFromSlug(projectSlug);
      if (!resolvedId) return;
      setResolvedProjectId(resolvedId);
      // Reloading shows the latest uploads again, not a merged cloud.
      setMergedView(null);
      preMergePointRef.current = null;

      // One failing list (e.g. images/) must not blank the whole viewer:
      // treat it as empty, keep loading the rest, and tell the user.
      const failed = [];
      const settle = (label, request) =>
        request.catch((err) => {
          console.error(`Failed to load ${label}`, err);
          failed.push(label);
          return { data: [] };
        });
      const [bimRes, pointRes, imageRes, cameraRes, matrixRes] =
        await Promise.all([
          settle("BIM models", API.get(`projects/${resolvedId}/bim/`)),
          settle("point clouds", API.get(`projects/${resolvedId}/pointcloud/`)),
          settle("images", API.get(`projects/${resolvedId}/images/`)),
          settle("camera files", API.get(`projects/${resolvedId}/camera/`)),
          settle("matrix files", API.get(`projects/${resolvedId}/matrix/`)),
        ]);
      if (failed.length) {
        toast.error(`Could not load ${failed.join(", ")} for this project.`);
      }

      // Pull the project's creation-time latitude/longitude for the map panel.
      const proj = (projectsRes.data || []).find(
        (p) =>
          String(p.id) === String(resolvedId) ||
          p.slug === projectSlug ||
          createProjectSlug(p) === projectSlug,
      );
      if (proj) {
        setProjectName(proj.project_name || "");
        setProjectGeo({
          latitude: proj.latitude ?? null,
          longitude: proj.longitude ?? null,
          altitude: proj.altitude ?? null,
          scale: proj.scale ?? null,
          zoom: proj.zoom ?? null,
          footprint_area: proj.footprint_area ?? null,
        });
      }

      const images = imageRes.data || [];
      const latestImages = getLatestBatchImages(images);
      setCameraImages(latestImages.length ? latestImages : images);

      const pickByExtension = (items, exts) =>
        (items || []).find((item) => {
          const filePath = item.file?.split("?")[0] || "";
          return exts.some((ext) => filePath.toLowerCase().endsWith(ext));
        });

      const latestByFlag = (items) =>
        (items || []).find((item) => item.is_latest === true);

      const bimItems = bimRes.data || [];
      const pcItems = pointRes.data || [];
      const cameraItems = cameraRes.data || [];
      const matrixItems = matrixRes.data || [];
      const groupedByDate = buildUploadsByDate(
        bimItems,
        pcItems,
        cameraItems,
        matrixItems,
      );
      setUploadsByDate(groupedByDate);

      const dateKeys = Object.keys(groupedByDate).sort();
      const defaultDate = dateKeys.length ? dateKeys[dateKeys.length - 1] : "";
      setSelectedDate(defaultDate);

      // The default view always shows whichever upload is flagged LATEST for
      // each type, independent of the other types' upload dates — a BIM
      // model, point cloud, camera-positions file, or alignment matrix
      // uploaded on a different day than its siblings must still load.
      // Date-bucketed browsing (loadDateUploads) only kicks in when the user
      // explicitly picks a day from the calendar.
      const bimItem =
        latestByFlag(bimItems) ||
        pickByExtension(bimItems, [".fbx", ".ifc"]) ||
        bimItems?.[0];
      const pointItem =
        latestByFlag(pcItems) ||
        pickByExtension(pcItems, [".ply"]) ||
        pcItems?.[0];
      const cameraItem = latestByFlag(cameraItems) || cameraItems?.[0];
      const matrixItem = latestByFlag(matrixItems) || matrixItems?.[0];

      setLatestBimItem(bimItem || null);
      setLatestPointItem(pointItem || null);

      if (bimItem?.file) {
        const source = createRemoteSource(bimItem.file, bimItem.transform);
        setBimFile(source ? { ...source, id: bimItem.id } : null);
      } else {
        setBimFile(null);
      }

      if (pointItem?.file) {
        const source = createRemoteSource(pointItem.file, pointItem.transform);
        setPointFile(source ? { ...source, id: pointItem.id } : null);
      } else {
        setPointFile(null);
      }

      await Promise.all([
        applyCameraItem(cameraItem),
        applyMatrixItem(matrixItem),
      ]);
    } catch (err) {
      console.error("Failed to load project assets", err);
      toast.error("Failed to load project data. Please try again.");
    }
  };

  useEffect(() => {
    // PersistentWorkspace keeps this page mounted forever (so switching to
    // Analytics/Progress doesn't reload the point cloud), which means it
    // never remounts when the user edits BIM/point-cloud data on the
    // separate /project/:slug/data admin page and navigates back here — so
    // refetch whenever this viewer's own route becomes active again, not
    // just once on first mount.
    if (!location.pathname.startsWith(`/viewer/${projectSlug}`)) return;
    loadProjectAssets();
    // loadProjectAssets re-derives the project id from projectSlug itself and
    // calls setResolvedProjectId(...) — depending on `id` here would make this
    // effect re-trigger itself on that very state update, silently doubling
    // every request it makes (including the multi-hundred-MB point cloud
    // fetch), which is enough concurrent load to make the browser drop one of
    // the duplicate large fetches ("Failed to fetch").
  }, [projectSlug, location.pathname]);

  // Report the project/date currently loaded here up to PersistentWorkspace,
  // so the Analytics page (a separate, single-mount-per-project component)
  // can auto-load the same date on first visit instead of starting blank.
  useEffect(() => {
    onDateChange?.(projectSlug, selectedDate);
  }, [projectSlug, selectedDate, onDateChange]);

  const handleDateSelect = useCallback(
    (dateKey) => {
      // Picking a date always shows only that date's uploads (leaving any
      // merged view) — it never triggers a merge.
      setMergedView(null);
      preMergePointRef.current = null;
      setSelectedDate(dateKey);
      loadDateUploads(dateKey, uploadsByDate);
      setCalOpen(false);
    },
    [uploadsByDate],
  );

  const openMergeDialog = useCallback((year, month) => {
    setCalOpen(false);
    setMergeDialog({ year, month });
  }, []);

  // Open a merged result in the existing viewer. It is loaded as a plain
  // remote PLY (with its viewer placement when the sources had saved
  // alignments). latestPointItem is cleared so Save position / alignment
  // pair / progress actions can never write onto an original upload.
  const handleViewMerged = useCallback(
    (merge) => {
      const source = createRemoteSource(merge?.file_url, merge?.transform || null);
      if (!source) {
        toast.error("The merged point cloud file is not available.");
        return;
      }
      if (!preMergePointRef.current) {
        preMergePointRef.current = { pointFile, latestPointItem };
      }
      setPointFile({ ...source, merged: true, mergeId: merge.id });
      setLatestPointItem(null);
      setMergedView(merge);
      setDismissedMerges((prev) => new Set(prev).add(merge.id));
      setMergeDialog(null);
    },
    // createRemoteSource is a pure helper (no state), so it isn't listed.
    [pointFile, latestPointItem, toast],
  );

  const exitMergedView = useCallback(() => {
    const prev = preMergePointRef.current;
    preMergePointRef.current = null;
    setMergedView(null);
    setPointFile(prev?.pointFile ?? null);
    setLatestPointItem(prev?.latestPointItem ?? null);
  }, []);

  const dismissMerge = useCallback((mergeId) => {
    setDismissedMerges((prev) => new Set(prev).add(mergeId));
  }, []);

  // Merge jobs of this project to surface beside the calendar button:
  // running ones (progress) and finished ones not yet opened/dismissed.
  const mergeChips = Object.values(monthlyMerge.jobs).filter(
    (m) =>
      String(m.project_id) === String(id) &&
      (isActiveMerge(m) ||
        (!dismissedMerges.has(m.id) &&
          (m.status === "completed" || m.status === "failed"))),
  );

  const getTransformState = (model) => {
    if (!model) return null;
    model.updateMatrixWorld(true);
    return {
      position: model.position.toArray(),
      quaternion: model.quaternion.toArray(),
      scale: model.scale.toArray(),
    };
  };

  const saveModelTransform = async (item, type, model) => {
    if (!item || !model) return null;
    const transform = getTransformState(model);
    if (!transform) return null;
    const endpoint =
      type === "bim"
        ? `bim/${item.id}/update/`
        : `pointcloud/${item.id}/update/`;
    const res = await API.put(endpoint, { transform });
    return res.data;
  };

  const handleSavePosition = async () => {
    if (!latestBimItem && !latestPointItem) {
      toast.info("No uploaded models available to save.");
      return;
    }

    if (!bimModel && !pcModel) {
      toast.info("Load the latest BIM or PointCloud model before saving.");
      return;
    }

    setSaveStatus("saving");
    try {
      const saves = [];
      const savedTypes = [];
      if (latestBimItem && bimModel) {
        saves.push(saveModelTransform(latestBimItem, "bim", bimModel));
        savedTypes.push("BIM");
      }
      if (latestPointItem && pcModel) {
        saves.push(saveModelTransform(latestPointItem, "point", pcModel));
        savedTypes.push("Point Cloud");
      }

      if (!saves.length) {
        toast.info("Nothing to save — load a model first.");
        setSaveStatus("idle");
        return;
      }

      await Promise.all(saves);
      setSaveStatus("saved");
      // Name exactly which data types had their position/orientation saved.
      toast.success(
        `Saved position & orientation for ${savedTypes.join(" and ")}.`,
      );
    } catch (err) {
      console.error("Failed to save position", err);
      setSaveStatus("error");
      toast.error("Failed to save model position. Please try again.");
    }
  };

  // Explicit, user-initiated: record the current BIM↔PointCloud as a registered
  // alignment pair (with each file's date) so Progress Assessment can pick it.
  const handleSaveAlignmentPair = useCallback(async () => {
    if (!latestBimItem || !latestPointItem) {
      toast.info(
        "Load both a BIM and a Point Cloud to save an alignment pair.",
      );
      return;
    }
    try {
      const res = await API.post("processing/alignment/pair/", {
        project_id: id,
        bim_id: latestBimItem.id,
        pointcloud_id: latestPointItem.id,
        method: "manual",
      });
      const { bim_date, pointcloud_date, created } = res.data || {};
      toast.success(
        `${created ? "Created" : "Updated"} alignment pair — BIM ${
          bim_date || latestBimItem.date || "?"
        } ↔ Point Cloud ${pointcloud_date || latestPointItem.date || "?"}.`,
      );
    } catch (e) {
      console.error("alignment pair save failed", e);
      toast.error(e.response?.data?.error || "Could not save alignment pair.");
    }
  }, [id, latestBimItem, latestPointItem, toast]);

  // Expose to the sidebar "Save Alignment Pair" button.
  useEffect(() => {
    window.saveAlignmentPair = handleSaveAlignmentPair;
    return () => {
      delete window.saveAlignmentPair;
    };
  }, [handleSaveAlignmentPair]);


  // Persist the geolocation a contributor sets via the Map Location panel
  // ("Place Models") back to the project record.
  const handleSaveGeo = async ({
    latitude,
    longitude,
    altitude,
    scale,
    zoom,
    footprint_area,
  }) => {
    try {
      await API.put(`projects/${id}/`, {
        latitude,
        longitude,
        altitude,
        scale,
        zoom,
        footprint_area,
      });
      setProjectGeo({
        latitude,
        longitude,
        altitude,
        scale,
        zoom,
        footprint_area,
      });
      toast.success("Project location saved.");
    } catch (err) {
      console.error("Failed to save project location", err);
      toast.error("Failed to save project location.");
    }
  };

  // -------- MANUAL CAMERAS --------
  const [manualCameras, setManualCameras] = useState([]);
  const [onDeleteManualCamera, setOnDeleteManualCamera] = useState(null);
  const [onToggleManualCamera, setOnToggleManualCamera] = useState(null);

  const handleManualCamerasChange = useCallback(
    ({ manualCameras, onDeleteManualCamera, onToggleManualCamera }) => {
      setManualCameras(manualCameras);
      setOnDeleteManualCamera(() => onDeleteManualCamera);
      setOnToggleManualCamera(() => onToggleManualCamera);
    },
    [],
  );

  // -------- SEGMENTATION --------
  const [toggleSegmentation, setToggleSegmentation] = useState(null);
  const [isSegmented, setIsSegmented] = useState(false);
  const [isSegmenting, setIsSegmenting] = useState(false);
  const [wasCompressed, setWasCompressed] = useState(false);

  const [toggleSemanticSegmentation, setToggleSemanticSegmentation] =
    useState(null);
  const [isSemanticActive, setIsSemanticActive] = useState(false);
  const [isSamRunning, setIsSamRunning] = useState(false);
  const [samProgress, setSamProgress] = useState(null);
  const [semanticSummary, setSemanticSummary] = useState(null);
  const [runBuiltDetection, setRunBuiltDetection] = useState(null);
  const [isBuiltDetecting, setIsBuiltDetecting] = useState(false);
  const [builtDetectProgress, setBuiltDetectProgress] = useState(null);
  const handleModelDataChange = useCallback(
    (update) => {
      // ThreeViewer reports from two effects with different fields (RANSAC
      // vs SAM/built-detection), so only touch the state whose fields are
      // actually included — otherwise each report wipes the other's state.
      if ("runBuiltDetection" in update) {
        setRunBuiltDetection(() => update.runBuiltDetection);
        setIsBuiltDetecting(!!update.isBuiltDetecting);
        setBuiltDetectProgress(update.builtDetectProgress || null);
      }
      if ("toggleSegmentation" in update) {
        setToggleSegmentation(() => update.toggleSegmentation);
        setIsSegmented(update.isSegmented);
        setIsSegmenting(update.isSegmenting);
        setWasCompressed(update.wasCompressed);
      }
      if ("toggleSemanticSegmentation" in update) {
        setToggleSemanticSegmentation(() => update.toggleSemanticSegmentation);
        setIsSemanticActive(update.isSemanticActive);
        setIsSamRunning(update.isSamRunning);
        setSamProgress(update.samProgress);
        setSemanticSummary(update.semanticSummary || null);
      }
    },
    [],
  );

  // "Auto-detect Built Elements": label the cloud with SAM from the posed
  // photos, count labelled overlap per BIM element, and hand it to Progress
  // Assessment, whose Analyze then marks elements built automatically.
  const handleAutoDetectBuilt = useCallback(async () => {
    if (!runBuiltDetection) return;
    if (!latestBimItem || !latestPointItem) {
      toast.info("Load both a BIM and a Point Cloud first.");
      return;
    }
    try {
      const res = await runBuiltDetection();
      const n = Object.keys(res.elements).length;
      if (!n) {
        toast.info(
          "No point-cloud points overlap the BIM — align the models first.",
        );
        return;
      }
      await API.post("processing/progress/sam-snapshot/", {
        project_id: id,
        bim_id: latestBimItem.id,
        pointcloud_id: latestPointItem.id,
        bim_element_count: res.bimElementCount,
        cameras_used: res.photosUsed,
        elements: res.elements,
      });
      toast.success(
        `SAM labelled ${res.labeledPoints.toLocaleString()} points from ${res.photosUsed} photo(s) across ${n} elements. Open Progress Assessment and click Analyze to mark built elements (applies to the next Analyze only).`,
      );
    } catch (e) {
      console.error("built detection failed", e);
      toast.error(
        e.response?.data?.error || e.message || "Built detection failed.",
      );
    }
  }, [id, latestBimItem, latestPointItem, runBuiltDetection, toast]);

  const [sectionBoxActive, setSectionBoxActive] = useState(false);
  const handleSectionBoxChange = useCallback(({ enabled }) => {
    setSectionBoxActive(enabled);
  }, []);

  // -------- METADATA --------
  // -------- METADATA --------
  const [selectedElement, setSelectedElement] = useState(null);
  const [highlightOverlap, setHighlightOverlap] = useState(false);
  const [bimElementCount, setBimElementCount] = useState(0);
  const [bimCategories, setBimCategories] = useState({}); // NEW
  // IFC spatial hierarchy (Project > Site > Building > Storey > elements)
  // for the Blender-style outliner; null for FBX / until it resolves.
  const [bimSpatialTree, setBimSpatialTree] = useState(null);
  const [overlapElementCount, setOverlapElementCount] = useState(0);
  const [overlapElementNames, setOverlapElementNames] = useState([]); // NEW
  // Per-element overlap point counts ({byUuid, byExpressID}) reported by
  // useOverlap — the sidebar looks up the selected element's count here.
  const [overlapCounts, setOverlapCounts] = useState(null);

  // Per-element show/hide, toggled by the eye icon on each row of the
  // sidebar's BIM Element Categories list. Keyed by the same display label
  // shown there (see useModelLoader.js / usePicking.js for how it's built).
  const [hiddenElementNames, setHiddenElementNames] = useState(() => new Set());
  const toggleElementVisibility = useCallback((name) => {
    setHiddenElementNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }, []);
  // Bulk show/hide for an outliner branch (a whole storey, IfcStair, etc.).
  const setElementsVisibility = useCallback((names, visible) => {
    setHiddenElementNames((prev) => {
      const next = new Set(prev);
      names.forEach((n) => (visible ? next.delete(n) : next.add(n)));
      return next;
    });
  }, []);
  // A newly loaded model starts with everything visible — old hidden names
  // may not even mean the same element (express IDs are reused per file), so
  // don't carry them over.
  useEffect(() => {
    setHiddenElementNames(new Set());
  }, [bimModel]);
  useEffect(() => {
    applyHiddenElements(bimModel, hiddenElementNames);
  }, [bimModel, hiddenElementNames]);

  // Explicit, user-initiated: send the viewer's own live voxel-hash overlap
  // check (the same numbers shown as "Overlapping Elements" / "Overlap by
  // Category") to the backend, so the Progress Assessment page can use these
  // browser-verified per-element point counts instead of re-deriving overlap
  // from the saved bim/pc position transforms (which can disagree with what
  // the viewer visually shows if that saved alignment isn't accurate).
  const handleSendOverlapSnapshot = useCallback(async () => {
    if (!latestBimItem || !latestPointItem) {
      toast.info("Load both a BIM and a Point Cloud to send overlap data.");
      return;
    }
    if (!overlapElementNames.length) {
      toast.info(
        'Turn on "Overlapping PointCloud Points" for a selected element first, so there\'s overlap data to send.',
      );
      return;
    }
    // overlapElementNames entries look like {name: "IFCBEAM #101193", count}.
    // The trailing "#<expressID>" is the same STEP express ID ifcopenshell
    // uses server-side, so it's a stable key to match elements across both.
    const overlapPointsByExpressId = {};
    overlapElementNames.forEach((item) => {
      const name = typeof item === "string" ? item : item?.name;
      const count = typeof item === "string" ? null : item?.count;
      const m = /#(\d+)\s*$/.exec(name || "");
      if (m && count != null) overlapPointsByExpressId[m[1]] = count;
    });
    if (!Object.keys(overlapPointsByExpressId).length) {
      toast.info(
        "No IFC element IDs found in the current overlap data (non-IFC models aren't supported yet).",
      );
      return;
    }
    try {
      await API.post("processing/progress/overlap-snapshot/", {
        project_id: id,
        bim_id: latestBimItem.id,
        pointcloud_id: latestPointItem.id,
        bim_element_count: bimElementCount,
        overlap_element_count: overlapElementCount,
        overlap_points_by_express_id: overlapPointsByExpressId,
      });
      toast.success(
        `Sent overlap data for ${Object.keys(overlapPointsByExpressId).length} elements to Progress Assessment.`,
      );
    } catch (e) {
      console.error("overlap snapshot save failed", e);
      toast.error(e.response?.data?.error || "Could not send overlap data.");
    }
  }, [
    id,
    latestBimItem,
    latestPointItem,
    overlapElementNames,
    bimElementCount,
    overlapElementCount,
    toast,
  ]);

  // Expose to the sidebar "Send Overlap to Progress Assessment" button.
  useEffect(() => {
    window.sendOverlapSnapshot = handleSendOverlapSnapshot;
    return () => {
      delete window.sendOverlapSnapshot;
    };
  }, [handleSendOverlapSnapshot]);

  // ── Issues pinned in 3D ─────────────────────────────────────────────────
  // Pin mode → click on the model → draft (new issue form); clicking a pin
  // or a list row opens the existing issue and flies the camera to it.
  const issueData = useIssues(id);
  const [issuePinMode, setIssuePinMode] = useState(false);
  const [issueDraft, setIssueDraft] = useState(null);
  const [openIssue, setOpenIssue] = useState(null);
  // Issues whose pin the user switched off with the eye icon (this session).
  const [hiddenIssueIds, setHiddenIssueIds] = useState(() => new Set());
  const toggleIssueVisible = useCallback((issueId) => {
    setHiddenIssueIds((prev) => {
      const next = new Set(prev);
      if (next.has(issueId)) next.delete(issueId);
      else next.add(issueId);
      return next;
    });
  }, []);
  const visibleIssues = useMemo(
    () => issueData.issues.filter((i) => !hiddenIssueIds.has(i.id)),
    [issueData.issues, hiddenIssueIds],
  );

  const handleIssuePick = useCallback((draft) => {
    setIssuePinMode(false);
    setIssueDraft(draft);
  }, []);
  const handleOpenIssue = useCallback((issue) => {
    setIssuePinMode(false);
    setOpenIssue(issue);
    window.flyToIssue?.(issue);
  }, []);
  const closeIssueForm = useCallback(() => {
    setIssueDraft(null);
    setOpenIssue(null);
  }, []);
  const saveIssue = useCallback(
    async (fields, files) => {
      const saved = await issueData.save(openIssue?.id ?? null, fields, files);
      toast.success(
        openIssue ? `Issue #${saved.number} updated.` : `Issue #${saved.number} created.`,
      );
      closeIssueForm();
    },
    [issueData, openIssue, toast, closeIssueForm],
  );
  const deleteIssue = useCallback(async () => {
    await issueData.remove(openIssue.id);
    toast.success(`Issue #${openIssue.number} deleted.`);
    closeIssueForm();
  }, [issueData, openIssue, toast, closeIssueForm]);
  const exportIssuesBcf = useCallback(
    async (params) => {
      try {
        await issueData.exportBcf(params);
      } catch (e) {
        toast.error("BCF export failed.");
      }
    },
    [issueData, toast],
  );

  return (
    <Layout
      projectSlug={projectSlug}
      sidebarProps={{
        bimFile,
        pointFile,
        setBimFile,
        setPointFile,
        bimVisible,
        pcVisible,
        setBimVisible,
        setPcVisible,
        setCameraPositionsFile: (file) => {
          setCameraPositionsFile(file);
          setCameraFileName(file?.name ?? null);
        },
        cameraPositionsFile,
        cameraFileName,
        onClearCameraFile: () => {
          setCameraPositionsFile(null);
          setCameraFileName(null);
        },
        setCameraImages,
        showCameras,
        setShowCameras,
        selectedElement,
        highlightOverlap,
        setHighlightOverlap,
        bimElementCount,
        bimCategories, // NEW
        hiddenElementNames,
        onToggleElementVisibility: toggleElementVisibility,
        bimSpatialTree,
        onSetElementsVisibility: setElementsVisibility,
        onSelectBimElement: (expressID) =>
          window.selectBimElementById?.(expressID),
        overlapElementCount,
        overlapElementNames, // NEW
        overlapCounts,
        bimPoints,
        pcPoints,
        manualCameras,
        onDeleteManualCamera,
        onToggleManualCamera,
        sectionBoxActive,
        // ── segmentation ──
        toggleSegmentation,
        isSegmented,
        isSegmenting,
        wasCompressed,
        toggleSemanticSegmentation,
        isSemanticActive,
        isSamRunning,
        samProgress,
        onAutoDetectBuilt: runBuiltDetection ? handleAutoDetectBuilt : null,
        isBuiltDetecting,
        builtDetectProgress,
        issuesPanelProps: {
          issues: issueData.issues,
          loading: issueData.loading,
          pinMode: issuePinMode,
          hasBim: !!bimModel,
          onTogglePinMode: () => setIssuePinMode((on) => !on),
          onOpen: handleOpenIssue,
          onExport: exportIssuesBcf,
          hiddenIds: hiddenIssueIds,
          onToggleVisible: toggleIssueVisible,
        },
      }}
    >
      <div style={{ width: "100%", height: "100%", position: "relative" }}>
        <div
          style={{
            position: "absolute",
            top: 8,
            left: 8,
            zIndex: 20,

            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 6,
            maxWidth: "calc(100% - 16px)",

            background: "transparent",
            border: "none",
            padding: 0,
            boxShadow: "none",
          }}
        >
          <button
            ref={calBtnRef}
            onClick={() => setCalOpen((o) => !o)}
            title="Pick a date"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,

              padding: "4px 8px",
              borderRadius: 6,

              border: "1px solid #cbd5e1",
              background: calOpen ? "#3b82f6" : "#fff",
              color: calOpen ? "#fff" : "#111827",

              cursor: "pointer",
              fontSize: 11,
              fontWeight: 600,

              whiteSpace: "nowrap",
              width: "auto",
              minHeight: 28,
            }}
          >
            <CalendarDays size={12} />
            {selectedDate ? selectedDate : "Pick date"}
          </button>
          {mergedView && (
            <span style={chipStyle("#eff6ff", "#93c5fd", "#1d4ed8")}>
              <Merge size={12} />
              Merged · {monthLabel(mergedView.year, mergedView.month)}
              <button
                onClick={exitMergedView}
                title="Back to the date-wise point cloud"
                aria-label="Back to the date-wise point cloud"
                style={chipIconButton}
              >
                <X size={12} />
              </button>
            </span>
          )}
          {mergeChips.map((m) => {
            const label = monthLabel(m.year, m.month);
            if (isActiveMerge(m)) {
              return (
                <button
                  key={m.id}
                  onClick={() => setMergeDialog({ year: m.year, month: m.month })}
                  title={`Merging point clouds for ${label}: show progress`}
                  style={{ ...chipStyle("#fff", "#cbd5e1", "#111827"), cursor: "pointer" }}
                >
                  <LoaderCircle size={12} className="animate-spin" />
                  Merging {label} · {Math.round((m.progress || 0) * 100)}%
                </button>
              );
            }
            const ok = m.status === "completed";
            return (
              <span
                key={m.id}
                style={
                  ok
                    ? chipStyle("#ecfdf5", "#6ee7b7", "#065f46")
                    : chipStyle("#fef2f2", "#fca5a5", "#b91c1c")
                }
              >
                <button
                  onClick={() =>
                    ok
                      ? handleViewMerged(m)
                      : setMergeDialog({ year: m.year, month: m.month })
                  }
                  style={{ ...chipIconButton, gap: 4, fontWeight: 600 }}
                >
                  <Merge size={12} />
                  {ok ? `View merged ${label}` : `Merge failed · ${label}`}
                </button>
                <button
                  onClick={() => dismissMerge(m.id)}
                  title="Dismiss"
                  aria-label="Dismiss"
                  style={chipIconButton}
                >
                  <X size={12} />
                </button>
              </span>
            );
          })}
          {calOpen && (
            <MonthCalendar
              uploadsByDate={uploadsByDate}
              selectedDate={selectedDate}
              onDateSelect={handleDateSelect}
              onClose={() => setCalOpen(false)}
              accent="#3b82f6"
              anchorEl={calBtnRef.current}
              onMerge={openMergeDialog}
              mergeJobFor={monthlyMerge.jobFor}
            />
          )}
        </div>
        {mergeDialog && (
          <MergePointCloudsDialog
            key={`${mergeDialog.year}-${mergeDialog.month}`}
            year={mergeDialog.year}
            month={mergeDialog.month}
            projectName={projectName}
            job={monthlyMerge.jobFor(mergeDialog.year, mergeDialog.month)}
            starting={monthlyMerge.isStarting(mergeDialog.year, mergeDialog.month)}
            loadPreview={monthlyMerge.loadPreview}
            onStart={({ force, dates }) =>
              monthlyMerge.startMerge(mergeDialog.year, mergeDialog.month, { force, dates })
            }
            onView={handleViewMerged}
            onClose={() => setMergeDialog(null)}
          />
        )}

        <ThreeViewer
          projectId={id}
          selectedDate={selectedDate}
          bimFile={bimFile}
          pointFile={pointFile}
          onBimPointsChange={setBimPoints}
          onPcPointsChange={setPcPoints}
          onMatrixChange={setMatrix}
          bimVisible={bimVisible}
          pcVisible={pcVisible}
          cameraPositionsFile={cameraPositionsFile}
          cameraImages={cameraImages}
          uploadedCameraMatrix={uploadedAlignmentMatrix}
          uploadedAlignmentMatrix={uploadedAlignmentMatrix}
          showCameras={showCameras}
          onElementSelect={setSelectedElement}
          highlightOverlap={highlightOverlap}
          setBimElementCount={setBimElementCount}
          setBimCategories={setBimCategories} // NEW
          setBimSpatialTree={setBimSpatialTree}
          setOverlapElementCount={setOverlapElementCount}
          setOverlapElementNames={setOverlapElementNames} // NEW
          setOverlapCounts={setOverlapCounts}
          onManualCamerasChange={handleManualCamerasChange}
          onModelsChanged={({ bimModel, pcModel }) => {
            setBimModel(bimModel);
            setPcModel(pcModel);
          }}
          onSectionBoxChange={handleSectionBoxChange}
          initialLatitude={projectGeo.latitude}
          initialLongitude={projectGeo.longitude}
          initialAltitude={projectGeo.altitude}
          initialScale={projectGeo.scale}
          initialZoom={projectGeo.zoom}
          initialFootprintArea={projectGeo.footprint_area}
          onSavePosition={
            role === "data_contributor" ? handleSavePosition : undefined
          }
          onSaveGeo={role === "data_contributor" ? handleSaveGeo : undefined}
          saveStatus={saveStatus}
          // ── segmentation ──
          onModelDataChange={handleModelDataChange}
          // ── issues ──
          issues={visibleIssues}
          issuePinMode={issuePinMode}
          selectedIssueId={openIssue?.id}
          onIssuePick={handleIssuePick}
          onIssueSelect={handleOpenIssue}
          onCancelIssuePin={() => setIssuePinMode(false)}
        />
      </div>
      {(issueDraft || openIssue) && (
        <IssueFormModal
          key={openIssue?.id ?? "new"}
          draft={issueDraft}
          issue={openIssue}
          bimId={latestBimItem?.id}
          assignees={issueData.assignees}
          onSave={saveIssue}
          onDelete={deleteIssue}
          onClose={closeIssueForm}
        />
      )}
    </Layout>
  );
}

// Small status pills beside the calendar button (merged view / merge jobs).
const chipStyle = (background, border, color) => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  padding: "4px 8px",
  borderRadius: 6,
  border: `1px solid ${border}`,
  background,
  color,
  fontSize: 11,
  fontWeight: 600,
  whiteSpace: "nowrap",
  minHeight: 28,
  boxSizing: "border-box",
});

const chipIconButton = {
  display: "inline-flex",
  alignItems: "center",
  background: "transparent",
  border: "none",
  padding: 0,
  margin: 0,
  color: "inherit",
  font: "inherit",
  cursor: "pointer",
};

function MonthCalendar({
  uploadsByDate,
  selectedDate,
  onDateSelect,
  onClose,
  accent,
  anchorEl,
  onMerge,
  mergeJobFor,
}) {
  const popupRef = useRef(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const dates = Object.keys(uploadsByDate).sort();
  const initialViewMonth = (() => {
    if (selectedDate) {
      const [y, m] = selectedDate.split("-").map(Number);
      return new Date(y, m - 1, 1);
    }
    if (dates.length) {
      const [y, m] = dates[dates.length - 1].split("-").map(Number);
      return new Date(y, m - 1, 1);
    }
    return new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  })();

  const [viewMonth, setViewMonth] = useState(initialViewMonth);

  useEffect(() => {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const calH = onMerge ? 320 : 280;
    const top =
      rect.bottom + 6 + calH > window.innerHeight
        ? rect.top - calH - 6
        : rect.bottom + 6;
    setPos({ top, left: rect.left });
  }, [anchorEl, onMerge]);

  useEffect(() => {
    const onDown = (e) => {
      if (
        popupRef.current &&
        !popupRef.current.contains(e.target) &&
        anchorEl &&
        !anchorEl.contains(e.target)
      ) {
        onClose();
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose, anchorEl]);

  const year = viewMonth.getFullYear();
  const monthIdx = viewMonth.getMonth();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const firstDow = (() => {
    const d = new Date(year, monthIdx, 1).getDay();
    return d === 0 ? 6 : d - 1;
  })();

  const cells = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const monthLabel = viewMonth.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const dateKeyForDay = (day) =>
    `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(day).padStart(
      2,
      "0",
    )}`;

  const dateToStr = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const hasUploads = (day) => uploadsByDate[dateKeyForDay(day)];
  const todayStr = dateToStr(new Date());

  // One merge button for the whole viewed month (never per date).
  const monthPrefix = `${year}-${String(monthIdx + 1).padStart(2, "0")}-`;
  const monthPcCount = Object.entries(uploadsByDate).reduce(
    (sum, [key, uploads]) =>
      key.startsWith(monthPrefix) ? sum + (uploads?.pc?.length || 0) : sum,
    0,
  );
  const monthJob = mergeJobFor?.(year, monthIdx + 1);
  const merging = isActiveMerge(monthJob);
  const mergeDisabled = merging || monthPcCount === 0;
  const mergeTitle = merging
    ? `Merging point clouds for ${monthLabel}…`
    : monthPcCount === 0
      ? `No point clouds uploaded in ${monthLabel}`
      : `Merge the ${monthPcCount} point cloud${monthPcCount === 1 ? "" : "s"} of ${monthLabel} into one`;

  return ReactDOM.createPortal(
    <div
      ref={popupRef}
      style={{
        position: "fixed",
        top: pos.top,
        left: pos.left,
        zIndex: 9999,
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderRadius: 14,
        boxShadow: "0 16px 40px rgba(15, 23, 42, 0.16)",
        padding: "14px 12px 12px",
        width: 260,
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
        }}
      >
        <button
          onClick={() =>
            setViewMonth(new Date(year, monthIdx - 1, 1))
          }
          aria-label="Previous month"
          style={{
            background: "none",
            border: "1px solid #e2e8f0",
            borderRadius: 6,
            cursor: "pointer",
            padding: "3px 6px",
            color: "#64748b",
            display: "flex",
            alignItems: "center",
          }}
        >
          <ChevronLeft size={13} />
        </button>
        <span style={{ fontSize: 12, fontWeight: 700, color: "#0f172a" }}>
          {monthLabel}
        </span>
        <button
          onClick={() =>
            setViewMonth(new Date(year, monthIdx + 1, 1))
          }
          aria-label="Next month"
          style={{
            background: "none",
            border: "1px solid #e2e8f0",
            borderRadius: 6,
            cursor: "pointer",
            padding: "3px 6px",
            color: "#64748b",
            display: "flex",
            alignItems: "center",
          }}
        >
          <ChevronRight size={13} />
        </button>
      </div>

      {onMerge && (
        <button
          onClick={() => !mergeDisabled && onMerge(year, monthIdx + 1)}
          disabled={mergeDisabled}
          title={mergeTitle}
          aria-busy={merging}
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            minHeight: 30,
            marginBottom: 10,
            borderRadius: 8,
            border: `1px solid ${mergeDisabled ? "#e2e8f0" : accent}`,
            background: mergeDisabled ? "#f8fafc" : "#eff6ff",
            color: mergeDisabled ? "#94a3b8" : "#1d4ed8",
            fontSize: 11,
            fontWeight: 700,
            cursor: mergeDisabled ? "default" : "pointer",
          }}
        >
          {merging ? (
            <LoaderCircle size={13} className="animate-spin" />
          ) : (
            <Merge size={13} />
          )}
          {merging
            ? `Merging… ${Math.round((monthJob.progress || 0) * 100)}%`
            : "Merge Point Clouds"}
          {!merging && monthPcCount > 0 && (
            <span
              style={{
                background: accent,
                color: "#fff",
                borderRadius: 999,
                padding: "0 6px",
                fontSize: 10,
                lineHeight: "16px",
              }}
            >
              {monthPcCount}
            </span>
          )}
        </button>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
          gap: 4,
          marginBottom: 8,
          color: "#94a3b8",
          fontSize: 10,
          fontWeight: 700,
        }}
      >
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <div key={d} style={{ textAlign: "center" }}>
            {d}
          </div>
        ))}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
          gap: 6,
        }}
      >
        {cells.map((day, index) => {
          if (!day) {
            return <div key={`empty-${index}`} />;
          }
          const dateKey = dateKeyForDay(day);
          const selected = dateKey === selectedDate;
          const dayUploads = uploadsByDate[dateKey];
          const available = Boolean(dayUploads);
          const hasBim = Boolean(dayUploads?.bim?.length);
          const hasPc = Boolean(dayUploads?.pc?.length);
          const isToday = dateKey === todayStr;
          return (
            <button
              key={dateKey}
              onClick={() => available && onDateSelect(dateKey)}
              style={{
                width: "100%",
                minHeight: 32,
                borderRadius: 8,
                border: selected
                  ? `1px solid ${accent}`
                  : "1px solid transparent",
                background: selected
                  ? accent
                  : isToday
                    ? "#eef2ff"
                    : "transparent",
                color: selected ? "#fff" : "#0f172a",
                opacity: available ? 1 : 0.32,
                cursor: available ? "pointer" : "default",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 12,
                fontWeight: 600,
                padding: "6px 0",
              }}
              disabled={!available}
            >
              {day}
              {available && (
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 3,
                    marginTop: 4,
                  }}
                >
                  <span
                    style={{
                      display: "block",
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: hasBim ? accent : "transparent",
                      border: hasBim ? "none" : `1px solid ${accent}`,
                    }}
                  />
                  {hasPc && (
                    <span
                      style={{
                        display: "block",
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        background: accent,
                      }}
                    />
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}
