import React from "react";
import FileRowsCard from "./FileRowsCard";

// Upload + history for one kind of Gaussian-splatting file (COLMAP
// points3D.txt / cameras.txt, or an already-trained Gaussian .ply). The
// viewer's Gaussian panel picks the upload for its selected date (else the
// newest one on or before it), so there is no stored "latest" flag: the
// newest-dated file is marked LATEST automatically.
export default function GaussianFileCard({
  projectId,
  kind,
  title,
  description,
  accept,
}) {
  return (
    <FileRowsCard
      title={title}
      description={description}
      accept={accept}
      addLabel={`Add ${accept} File`}
      projectId={projectId}
      listUrl={`projects/${projectId}/gaussian-files/`}
      listParams={{ kind }}
      createUrl={`projects/${projectId}/gaussian-files/`}
      createFields={{ kind }}
      updateUrl={(id) => `gaussian-files/${id}/update/`}
      deleteUrl={(id) => `gaussian-files/${id}/delete/`}
      supportsLatest={false}
    />
  );
}
