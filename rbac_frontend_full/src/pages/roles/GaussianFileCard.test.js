import { render } from "@testing-library/react";
import GaussianFileCard from "./GaussianFileCard";

const mockRowsCard = jest.fn(() => null);
jest.mock("./FileRowsCard", () => (props) => mockRowsCard(props));

test("wires the Gaussian file endpoints into the shared rows card", () => {
  render(
    <GaussianFileCard projectId={5} kind="points3d" title="COLMAP points3D.txt" description="desc" accept=".txt" />,
  );
  const props = mockRowsCard.mock.calls[0][0];
  expect(props).toMatchObject({
    title: "COLMAP points3D.txt",
    description: "desc",
    accept: ".txt",
    addLabel: "Add .txt File",
    projectId: 5,
    listUrl: "projects/5/gaussian-files/",
    listParams: { kind: "points3d" },
    createUrl: "projects/5/gaussian-files/",
    createFields: { kind: "points3d" },
    supportsLatest: false,
  });
  expect(props.updateUrl(9)).toBe("gaussian-files/9/update/");
  expect(props.deleteUrl(9)).toBe("gaussian-files/9/delete/");
});
