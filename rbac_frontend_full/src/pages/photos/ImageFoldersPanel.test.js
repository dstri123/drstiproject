import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import API from "../../api/axios";
import ImageFoldersPanel from "./ImageFoldersPanel";

jest.mock("../../api/axios", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

// The camera / matrix rows themselves are covered by FileRowsCard.test.js.
const mockRowsCard = jest.fn();
jest.mock("../roles/FileRowsCard", () => (props) => {
  mockRowsCard(props);
  return <div>{`${props.title} for ${props.listParams.batch_name}`}</div>;
});

const IMAGES = [
  { id: 1, batch_name: "old", image: "http://s/old/a.jpg", uploaded_at: "2026-01-01T00:00:00Z" },
  { id: 2, batch_name: "new", image: "http://s/new/b.jpg", uploaded_at: "2026-02-01T00:00:00Z" },
  { id: 3, batch_name: "new", image: "http://s/new/c.jpg", uploaded_at: "2026-02-02T00:00:00Z" },
];

const folderCard = (name) => screen.getByText(name, { selector: "p" }).closest("button");
const lastProps = (title) => mockRowsCard.mock.calls.filter(([p]) => p.title === title).pop()[0];

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("without a project shows the empty state and fetches nothing", () => {
  render(<ImageFoldersPanel projectId={null} />);
  expect(screen.getByText("No image folders uploaded yet")).toBeInTheDocument();
  expect(API.get).not.toHaveBeenCalled();
});

test("without image folders shows the empty state, no camera/matrix cards", async () => {
  API.get.mockResolvedValue({ data: [] });
  render(<ImageFoldersPanel projectId={5} />);
  expect(await screen.findByText("No image folders uploaded yet")).toBeInTheDocument();
  expect(mockRowsCard).not.toHaveBeenCalled();
});

test("a failed load leaves the empty state", async () => {
  API.get.mockRejectedValue(new Error("down"));
  render(<ImageFoldersPanel projectId={5} />);
  expect(await screen.findByText("No image folders uploaded yet")).toBeInTheDocument();
});

test("lists folders newest first with count, date and a LATEST badge", async () => {
  API.get.mockResolvedValue({ data: IMAGES });
  render(<ImageFoldersPanel projectId={5} />);
  expect(await screen.findByText("Uploaded Image Folders")).toBeInTheDocument();
  expect(API.get).toHaveBeenCalledWith("projects/5/images/");
  const names = screen.getAllByRole("button").map((b) => within(b).queryByText(/^(new|old)$/)?.textContent);
  expect(names).toEqual(["new", "old"]);
  expect(within(folderCard("new")).getByText("2 images")).toBeInTheDocument();
  expect(within(folderCard("new")).getByText("LATEST")).toBeInTheDocument();
  expect(within(folderCard("old")).getByText("1 image")).toBeInTheDocument();
  expect(within(folderCard("old")).queryByText("LATEST")).not.toBeInTheDocument();
  expect(folderCard("new")).toHaveAttribute("aria-pressed", "true");
});

test("camera and matrix cards follow the selected folder, stacked camera first", async () => {
  API.get.mockResolvedValue({ data: IMAGES });
  render(<ImageFoldersPanel projectId={5} />);
  const camera = await screen.findByText("Image File (.txt) for new");
  const matrix = screen.getByText("Matrix File (.json) for new");
  expect(camera.compareDocumentPosition(matrix) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  const cam = lastProps("Image File (.txt)");
  expect(cam).toMatchObject({
    accept: ".txt",
    addLabel: "Add Image File",
    projectId: 5,
    listUrl: "projects/5/camera/",
    listParams: { batch_name: "new" },
    createUrl: "projects/5/camera/",
    createFields: { batch_name: "new" },
  });
  expect(cam.updateUrl(3)).toBe("camera/3/update/");
  expect(cam.deleteUrl(3)).toBe("camera/3/delete/");
  const mat = lastProps("Matrix File (.json)");
  expect(mat).toMatchObject({ accept: ".json", listUrl: "projects/5/matrix/" });
  expect(mat.updateUrl(4)).toBe("matrix/4/update/");

  await userEvent.click(folderCard("old"));
  expect(folderCard("old")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("Image File (.txt) for old")).toBeInTheDocument();
  expect(screen.getByText("Matrix File (.json) for old")).toBeInTheDocument();
});
