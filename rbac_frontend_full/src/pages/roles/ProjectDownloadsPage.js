import React, { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Cloud,
  FileText,
  Folder,
  Image as ImageIcon,
  Loader2,
} from "lucide-react";
import { API_BASE } from "@/config";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BackButton,
  DownloadButton,
  ViewButton,
} from "@/components/ui/action-buttons";
import { createProjectSlug } from "@/lib/utils";
import API from "../../api/axios";
import { useToast } from "../../components/ToastContainer";

// Read-only view of what data contributors uploaded to a project, for
// project managers / engineers. Same layout as the contributor's data page
// (ProjectDetailsPage) but each row only has a Download button, so they can
// fetch just the files they need.

const GAUSSIAN_KINDS = [
  {
    kind: "points3d",
    title: "COLMAP points3D.txt",
    description: "Sparse points used to train Gaussian splats in the 3D viewer",
  },
  {
    kind: "cameras",
    title: "COLMAP cameras.txt",
    description: "Camera intrinsics used to train Gaussian splats in the 3D viewer",
  },
  {
    kind: "trained_ply",
    title: "Trained Gaussian Splat",
    description: "An already-trained Gaussian .ply, shown directly in the 3D viewer",
  },
];

export const absoluteUrl = (url) =>
  !url ? "" : /^https?:\/\//i.test(url) ? url : `${API_BASE}${url}`;

const baseName = (url) =>
  decodeURIComponent((url || "").split("?")[0].split("/").pop() || "");

export const fileName = (row, field = "file") =>
  row.original_name || baseName(row[field]) || "file";

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// The browser ignores <a download> for another origin (the media server), so
// fetch the file and save it under its name. If the request itself fails
// (network / CORS), open the file URL so the user can still save it. If the
// server answers with an error (e.g. 404: the file is missing on disk), throw
// so the caller can tell the user.
export class MissingFileError extends Error {}

async function downloadUrl(url, name) {
  const href = absoluteUrl(url);
  if (!href) throw new MissingFileError(name);
  let res;
  try {
    res = await fetch(href);
  } catch {
    window.open(href, "_blank", "noopener");
    return;
  }
  if (!res.ok) throw new MissingFileError(name);
  saveBlob(await res.blob(), name);
}

const csvCell = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Same CSV the contributor uploaded: camera_id + one column per measurement.
export function environmentalCsv(env) {
  const columns = env.columns || [];
  const lines = [["camera_id", ...columns]];
  Object.entries(env.rows || {}).forEach(([cameraId, values]) => {
    lines.push([cameraId, ...columns.map((c) => (values || {})[c] ?? "")]);
  });
  return lines.map((line) => line.map(csvCell).join(",")).join("\n");
}

const safeGet = (url, config) =>
  API.get(url, config)
    .then((res) => (Array.isArray(res.data) ? res.data : []))
    .catch((err) => {
      console.error(`Failed to load ${url}:`, err);
      return [];
    });

function SectionCard({ title, description, children }) {
  return (
    <Card>
      <CardHeader className="pb-2 bg-slate-50/50 rounded-t-xl border-b mb-4">
        <CardTitle className="text-lg font-bold text-black">{title}</CardTitle>
        {description && (
          <p className="text-xs text-gray-600 mt-1 font-medium">{description}</p>
        )}
      </CardHeader>
      <CardContent className="pt-2">{children}</CardContent>
    </Card>
  );
}

function EmptyState({ icon: Icon = FileText, text }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 border-2 border-dashed border-gray-300 rounded-lg bg-gray-50/50">
      <Icon className="w-10 h-10 text-gray-400 mb-3" />
      <p className="text-sm font-medium text-gray-700">{text}</p>
    </div>
  );
}

function LatestBadge() {
  return (
    <span className="text-xs font-semibold rounded-full px-3 py-1.5 bg-green-100 text-green-700 border border-green-300">
      ✓ LATEST
    </span>
  );
}

function ReadOnlyField({ children, className = "", muted = false }) {
  return (
    <div
      className={`h-10 px-4 flex items-center rounded-md border border-gray-200 text-sm truncate ${
        muted ? "bg-gray-50 text-gray-500" : "bg-white text-black"
      } ${className}`}
    >
      <span className="truncate">{children}</span>
    </div>
  );
}

function DownloadRow({ index, description, name, date, latest, downloading, onDownload }) {
  return (
    <div
      data-testid="download-row"
      className="flex flex-col md:flex-row gap-4 items-center p-4 mb-4 rounded-lg border border-gray-200 bg-white hover:shadow-md transition-all"
    >
      <div className="font-bold text-black text-sm w-8 h-8 text-center bg-gray-200 rounded-full flex items-center justify-center shrink-0">
        {index}
      </div>
      {description !== undefined && (
        <ReadOnlyField muted className="flex-1 w-full">
          {description || "—"}
        </ReadOnlyField>
      )}
      <ReadOnlyField className="flex-1 w-full min-w-[200px]">
        <span title={name}>{name}</span>
      </ReadOnlyField>
      <ReadOnlyField muted className="w-full md:w-40 shrink-0">
        {date || "—"}
      </ReadOnlyField>
      <div className="flex gap-2 shrink-0 items-center md:w-36 md:justify-end">
        {latest && <LatestBadge />}
        <DownloadButton
          size="sm"
          showLabel={false}
          loading={downloading}
          onClick={onDownload}
          title={`Download ${name}`}
          aria-label={`Download ${name}`}
        />
      </div>
    </div>
  );
}

// Newest date wins when the backend keeps no "latest" flag.
const newestId = (rows) =>
  [...rows].sort(
    (a, b) => (b.date || "").localeCompare(a.date || "") || b.id - a.id,
  )[0]?.id;

export default function ProjectDownloadsPage() {
  const { slug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { error } = useToast();

  const [loading, setLoading] = useState(true);
  const [project, setProject] = useState(null);
  const [bim, setBim] = useState([]);
  const [points, setPoints] = useState([]);
  const [images, setImages] = useState([]);
  const [gaussian, setGaussian] = useState([]);
  const [environmental, setEnvironmental] = useState([]);
  const [openFolder, setOpenFolder] = useState(null);
  const [busyKey, setBusyKey] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await API.get("projects/");
        const found = (res.data || []).find(
          (p) => p.slug === slug || createProjectSlug(p) === slug,
        );
        if (!found) return;
        const [b, p, i, g, e] = await Promise.all([
          safeGet(`projects/${found.id}/bim/`),
          safeGet(`projects/${found.id}/pointcloud/`),
          safeGet(`projects/${found.id}/images/`),
          safeGet(`projects/${found.id}/gaussian-files/`),
          safeGet(`projects/${found.id}/environmental/`),
        ]);
        if (cancelled) return;
        setProject(found);
        setBim(b);
        setPoints(p);
        setImages(i);
        setGaussian(g);
        setEnvironmental(e);
      } catch (err) {
        console.error(err);
        if (!cancelled) error("Failed to load project data");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const download = async (key, url, name) => {
    setBusyKey(key);
    try {
      await downloadUrl(url, name);
    } catch (err) {
      error(
        err instanceof MissingFileError
          ? `"${name}" is no longer available on the server. Ask a data contributor to upload it again.`
          : `Failed to download "${name}".`,
      );
    } finally {
      setBusyKey(null);
    }
  };

  const downloadEnvironmental = (env) =>
    saveBlob(
      new Blob([environmentalCsv(env)], { type: "text/csv;charset=utf-8;" }),
      `environmental-${env.date}.csv`,
    );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-3">
        <Loader2 className="w-8 h-8 text-black animate-spin" />
        <p className="text-sm text-gray-500">Loading project data…</p>
      </div>
    );
  }

  const projectName =
    project?.project_name || location.state?.projectName || "Selected Project";

  if (!project) {
    return (
      <div className="max-w-7xl mx-auto py-8 space-y-4">
        <BackButton onClick={() => navigate(-1)}>Back</BackButton>
        <EmptyState text="Project not found" />
      </div>
    );
  }

  const renderFileRows = (rows, type, emptyText, emptyIcon) => {
    if (rows.length === 0) return <EmptyState icon={emptyIcon} text={emptyText} />;
    return rows.map((row, i) => {
      const name = fileName(row);
      const key = `${type}-${row.id}`;
      return (
        <DownloadRow
          key={row.id}
          index={i + 1}
          description={row.description ?? ""}
          name={name}
          date={row.date}
          latest={row.is_latest === true}
          downloading={busyKey === key}
          onDownload={() => download(key, row.file, name)}
        />
      );
    });
  };

  // Image folders (batches), newest first.
  const folders = Object.values(
    images.reduce((acc, img) => {
      const name = img.batch_name || "default";
      (acc[name] ||= { name, items: [], date: img.date || "" }).items.push(img);
      if ((img.date || "") > acc[name].date) acc[name].date = img.date || "";
      return acc;
    }, {}),
  ).sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const latestEnvId = newestId(environmental);

  return (
    // Cancel DashboardLayout <main> padding, same as ProjectDetailsPage.
    <div className="-mt-4 -mx-4 sm:-mx-6 -mb-6 min-h-[calc(100vh-4rem)] bg-white">
      <div className="px-4 sm:px-6 py-8 max-w-7xl mx-auto space-y-6">
        <BackButton className="mb-4" onClick={() => navigate(-1)}>
          Back
        </BackButton>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <h1 className="text-3xl font-bold text-black mb-2">{projectName}</h1>
            <p className="text-gray-600 mb-4 whitespace-pre-line break-words">
              {project.description?.trim() ||
                "Download the BIM, Point Cloud and Image data uploaded for this project"}
            </p>
            <ViewButton
              showLabel
              size="default"
              onClick={() => navigate(`/viewer/${createProjectSlug(project)}`)}
            >
              Open 3D Viewer
            </ViewButton>
          </div>
          <div className="lg:col-span-1">
            <Card className="h-full overflow-hidden">
              <CardContent className="p-0">
                <div className="h-40 bg-gray-100 flex items-center justify-center rounded-lg">
                  {project.image ? (
                    <img
                      src={absoluteUrl(project.image)}
                      alt={projectName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center">
                      <ImageIcon className="w-12 h-12 text-gray-400 mx-auto mb-2" />
                      <p className="text-xs text-gray-500">Project Cover</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <SectionCard
          title="BIM Data"
          description="Supported formats: RVT, IFC, DWG, NWD, NWC, FBX"
        >
          {renderFileRows(bim, "bim", "No BIM data uploaded yet", FileText)}
        </SectionCard>

        <SectionCard
          title="Point Cloud Data"
          description="Supported formats: E57, LAS, LAZ, PTS, XYZ, PLY"
        >
          {renderFileRows(points, "point", "No Point Cloud data uploaded yet", Cloud)}
        </SectionCard>

        <SectionCard title="Images" description="Project images and photos, by folder">
          {folders.length === 0 ? (
            <EmptyState icon={ImageIcon} text="No images uploaded yet" />
          ) : (
            folders.map((folder) => {
              const isOpen = openFolder === folder.name;
              return (
                <div key={folder.name} className="space-y-2 mb-4">
                  <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-4 rounded-lg border border-gray-200 bg-white">
                    <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                      <Folder className="w-5 h-5 text-gray-500 shrink-0" />
                      <div>
                        <div className="font-semibold text-base">{folder.name}</div>
                        <div className="text-sm text-muted-foreground">
                          {folder.items.length} image
                          {folder.items.length !== 1 ? "s" : ""} - {folder.date || "No date"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpenFolder(isOpen ? null : folder.name)}
                      className="text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-full px-3 py-2"
                    >
                      {isOpen ? "Hide folder" : "Open folder"}
                    </button>
                  </div>
                  {isOpen && (
                    <div className="ml-0 md:ml-6">
                      {folder.items.map((img, i) => {
                        const name = fileName(img, "image");
                        const key = `image-${img.id}`;
                        return (
                          <DownloadRow
                            key={img.id}
                            index={i + 1}
                            name={name}
                            date={img.date}
                            downloading={busyKey === key}
                            onDownload={() => download(key, img.image, name)}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </SectionCard>

        {GAUSSIAN_KINDS.map(({ kind, title, description }) => {
          const rows = gaussian.filter((g) => g.kind === kind);
          const latestId = newestId(rows);
          return (
            <SectionCard key={kind} title={title} description={description}>
              {rows.length === 0 ? (
                <EmptyState text={`No ${title} uploaded yet`} />
              ) : (
                rows.map((row, i) => {
                  const name = fileName(row);
                  const key = `gaussian-${row.id}`;
                  return (
                    <DownloadRow
                      key={row.id}
                      index={i + 1}
                      name={name}
                      date={row.date}
                      latest={row.id === latestId}
                      downloading={busyKey === key}
                      onDownload={() => download(key, row.file, name)}
                    />
                  );
                })
              )}
            </SectionCard>
          );
        })}

        <SectionCard
          title="Environmental Data"
          description="Per-camera environmental readings, one CSV per date"
        >
          {environmental.length === 0 ? (
            <EmptyState text="No environmental data uploaded yet" />
          ) : (
            environmental.map((env, i) => (
              <DownloadRow
                key={env.id}
                index={i + 1}
                name={`environmental-${env.date}.csv`}
                date={env.date}
                latest={env.id === latestEnvId}
                onDownload={() => downloadEnvironmental(env)}
              />
            ))
          )}
        </SectionCard>
      </div>
    </div>
  );
}
