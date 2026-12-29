import { useNavigate } from "react-router-dom";
import { DownloadButton } from "@/components/ui/action-buttons";

import { createProjectSlug } from "@/lib/utils";
import ProjectsDashboard from "./ProjectsDashboard";

// Only these roles may open the project's download page.
const DOWNLOAD_ROLES = ["project_manager", "project_engineer"];

// Project manager / project engineer dashboard: the shared project cards
// (3D Viewer, Project Management) plus "Download", which opens a page listing
// every file contributors uploaded, each with its own download button.
export default function ManagerDashboard() {
  const navigate = useNavigate();
  const canDownload = DOWNLOAD_ROLES.includes(localStorage.getItem("role"));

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
            title="View and download the data uploaded by data contributors"
            onClick={() =>
              navigate(`/project/${createProjectSlug(project)}/downloads`, {
                state: { projectName: project.project_name },
              })
            }
          />
        )
      }
    />
  );
}
