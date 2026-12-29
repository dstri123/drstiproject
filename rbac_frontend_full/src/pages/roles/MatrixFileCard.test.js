import { render } from "@testing-library/react";
import MatrixFileCard from "./MatrixFileCard";

const mockRowsCard = jest.fn();
jest.mock("./FileRowsCard", () => (props) => {
  mockRowsCard(props);
  return null;
});

test("is a project-wide matrix card, not tied to an image folder", () => {
  render(<MatrixFileCard projectId={5} />);
  const props = mockRowsCard.mock.calls[0][0];
  expect(props).toMatchObject({
    title: "Matrix File (.json)",
    accept: ".json",
    addLabel: "Add Matrix File",
    projectId: 5,
    listUrl: "projects/5/matrix/",
    createUrl: "projects/5/matrix/",
  });
  expect(props.listParams).toBeUndefined();
  expect(props.createFields).toBeUndefined();
  expect(props.updateUrl(4)).toBe("matrix/4/update/");
  expect(props.deleteUrl(4)).toBe("matrix/4/delete/");
});
