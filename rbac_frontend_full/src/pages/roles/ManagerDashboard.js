import { useState } from "react";
import { DownloadButton } from "@/components/ui/action-buttons";

import API from "../../api/axios";
import { createProjectSlug } from "@/lib/utils";
import { useToast } from "../../components/ToastContainer";
import ProjectsDashboard from "./ProjectsDashboard";

// Only these roles may download the data contributors uploaded (the backend
// enforces the same rule).
const DOWNLOAD_ROLES = ["project_manager", "project_engineer"];

function filenameFromResponse(res, fallback) {
  const header = res.headers?.["content-disposition"] || "";
  const match = header.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  return match ? decodeURIComponent(match[1]) : fallback;
}

function readBlobText(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

// With responseType "blob" an error body arrives as a Blob, not JSON.
async function downloadErrorMessage(err) {
  const data = err?.response?.data;
  try {
    const body = data instanceof Blob ? JSON.parse(await readBlobText(data)) : data;
    if (body?.error) return body.error;
  } catch {
    // not JSON: fall through to the generic message
  }
  return "Failed to download project data";
}

// Project manager / project engineer dashboard: the shared project cards
// (3D Viewer, Project Management) plus "Download" of the contributors' data.
export default function ManagerDashboard() {
  const [downloadingId, setDownloadingId] = useState(null);
  const { error: showError } = useToast();
  const canDownload = DOWNLOAD_ROLES.includes(localStorage.getItem("role"));

  const handleDownload = async (project) => {
    setDownloadingId(project.id);
    try {
      const res = await API.get(`projects/${project.id}/download/`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = filenameFromResponse(
        res,
        `${createProjectSlug(project)}-data.zip`,
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      showError(await downloadErrorMessage(err));
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <ProjectsDashboard
      subtitle={
        canDownload
          ? "Open the 3D viewer, manage projects and download contributor data"
          : "Open the 3D viewer and manage projects"
      }
      renderAction={(project) =>
        canDownload && (
          <DownloadButton
            size="sm"
            className="flex-1"
            loading={downloadingId === project.id}
            disabled={downloadingId !== null}
            title="Download all data uploaded by data contributors"
            onClick={() => handleDownload(project)}
          />
        )
      }
    />
  );
}
