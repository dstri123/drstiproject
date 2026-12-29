import React from "react";
import FileRowsCard from "./FileRowsCard";

// Upload + history of the project's alignment Matrix File (.json, a 4x4
// array). The 3D viewer applies the LATEST one to the point cloud, to line it
// up with the BIM model, and to the camera positions. It belongs to the whole
// project, so it can be uploaded whether or not any image folder exists.
export default function MatrixFileCard({ projectId }) {
  return (
    <FileRowsCard
      title="Matrix File (.json)"
      description="4x4 transformation matrix that aligns the point cloud and cameras with the BIM model"
      accept=".json"
      addLabel="Add Matrix File"
      projectId={projectId}
      listUrl={`projects/${projectId}/matrix/`}
      createUrl={`projects/${projectId}/matrix/`}
      updateUrl={(id) => `matrix/${id}/update/`}
      deleteUrl={(id) => `matrix/${id}/delete/`}
    />
  );
}
