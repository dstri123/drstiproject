import { useNavigate } from "react-router-dom";
import { UploadButton } from "@/components/ui/action-buttons";
import ProjectsDashboard from "./ProjectsDashboard";

export default function DataDashboard() {
  const navigate = useNavigate();

  return (
    <ProjectsDashboard
      subtitle="Upload data and access project viewers"
      fallbackDescription="Upload and access project data through the viewer"
      renderAction={(project) => (
        <UploadButton
          size="sm"
          onClick={() =>
            navigate(
              `/project/${project.slug || project.project_name.toLowerCase().replace(/\s+/g, "-")}/data`,
              {
                state: { projectName: project.project_name },
              },
            )
          }
          className="flex-1"
        >
          Upload Data
        </UploadButton>
      )}
    />
  );
}
