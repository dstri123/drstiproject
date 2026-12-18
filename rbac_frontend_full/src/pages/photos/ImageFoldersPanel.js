import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  FolderOpen,
  Image as ImageIcon,
} from "lucide-react";
import FileRowsCard from "../roles/FileRowsCard";
import API from "../../api/axios";

// Camera / matrix files, each attached to one image folder (batch).
const FILE_KINDS = [
  {
    kind: "camera",
    title: "Image File (.txt)",
    description: "Camera parameters for the images in this folder",
    accept: ".txt",
    addLabel: "Add Image File",
  },
  {
    kind: "matrix",
    title: "Matrix File (.json)",
    description: "Transformation matrix for the images in this folder",
    accept: ".json",
    addLabel: "Add Matrix File",
  },
];

// The project's uploaded image folders (batches), newest first, each with
// its image count, last upload time and a cover image.
async function fetchFolders(projectId) {
  const res = await API.get(`projects/${projectId}/images/`);
  const rows = Array.isArray(res.data) ? res.data : [];
  const byName = new Map();
  rows.forEach((row) => {
    const name = row.batch_name || "default";
    const t = new Date(row.uploaded_at || row.date || 0).getTime() || 0;
    const folder = byName.get(name) || { name, count: 0, uploadedAt: 0, cover: null };
    folder.count += 1;
    folder.uploadedAt = Math.max(folder.uploadedAt, t);
    if (!folder.cover && row.image) folder.cover = row.image;
    byName.set(name, folder);
  });
  return [...byName.values()].sort((a, b) => b.uploadedAt - a.uploadedAt);
}

const formatDate = (ms) =>
  ms
    ? new Date(ms).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";

// Images section of the project page: the uploaded image folders as cards,
// and the Camera (.txt) / Matrix (.json) files of the selected folder.
export default function ImageFoldersPanel({ projectId }) {
  const [folders, setFolders] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    setLoaded(false);
    if (!projectId) {
      setFolders([]);
      setSelected(null);
      return;
    }
    let cancelled = false;
    fetchFolders(projectId)
      .then((list) => {
        if (cancelled) return;
        setFolders(list);
        setSelected((prev) =>
          list.some((f) => f.name === prev) ? prev : list[0]?.name ?? null,
        );
      })
      .catch((err) => console.error("Failed to load image folders:", err))
      .finally(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (folders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 border-2 border-dashed border-gray-300 rounded-lg bg-gray-50/50">
        <ImageIcon className="w-10 h-10 text-gray-400 mb-3" />
        <p className="text-sm font-medium text-gray-700">
          {projectId && !loaded
            ? "Loading image folders…"
            : "No image folders uploaded yet"}
        </p>
        <p className="text-xs text-gray-600 mt-1 text-center max-w-xs">
          Click "Upload Images" to upload a ZIP of photos. Camera and matrix
          files can be added once a folder is uploaded.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-black">
            Uploaded Image Folders
            <span className="ml-2 inline-flex items-center justify-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
              {folders.length}
            </span>
          </h4>
          <p className="text-xs text-gray-500">
            Select a folder to manage its camera &amp; matrix files
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {folders.map((folder, index) => {
            const isSelected = folder.name === selected;
            return (
              <button
                key={folder.name}
                type="button"
                onClick={() => setSelected(folder.name)}
                aria-pressed={isSelected}
                className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-all ${
                  isSelected
                    ? "border-black ring-1 ring-black bg-white shadow-sm"
                    : "border-gray-200 bg-white hover:border-gray-400"
                }`}
              >
                <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-md bg-gray-100 flex items-center justify-center">
                  {folder.cover ? (
                    <img
                      src={folder.cover}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <FolderOpen className="w-6 h-6 text-gray-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p
                      className="truncate text-sm font-semibold text-black"
                      title={folder.name}
                    >
                      {folder.name}
                    </p>
                    {index === 0 && (
                      <span className="flex-shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700 border border-green-300">
                        LATEST
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-gray-600">
                    {folder.count} image{folder.count === 1 ? "" : "s"}
                  </p>
                  <p className="text-xs text-gray-500">
                    Uploaded {formatDate(folder.uploadedAt)}
                  </p>
                </div>
                {isSelected && (
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-black" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <h4 className="text-sm font-semibold text-black">
          Camera &amp; Matrix Files
          <span className="ml-2 text-xs font-normal text-gray-500">
            for folder <strong className="text-gray-700">{selected}</strong>
          </span>
        </h4>
        <div className="space-y-4">
          {FILE_KINDS.map((k) => (
            <FileRowsCard
              key={`${k.kind}-${selected}`}
              title={k.title}
              description={k.description}
              accept={k.accept}
              addLabel={k.addLabel}
              projectId={projectId}
              disabled={!selected}
              listUrl={`projects/${projectId}/${k.kind}/`}
              listParams={{ batch_name: selected }}
              createUrl={`projects/${projectId}/${k.kind}/`}
              createFields={{ batch_name: selected }}
              updateUrl={(id) => `${k.kind}/${id}/update/`}
              deleteUrl={(id) => `${k.kind}/${id}/delete/`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
