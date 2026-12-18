import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import API from "../../api/axios";
import PhotoUpload from "./PhotoUpload";

jest.mock("../../api/axios", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock("../../layouts/Topbar", () => () => null);

const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock("../../components/ToastContainer", () => ({ useToast: () => mockToast }));

const IMAGES = [
  { id: 1, batch_name: "old", image: "http://s/media/old/a.jpg", original_name: "a.jpg", uploaded_at: "2026-01-01T00:00:00Z" },
  { id: 2, batch_name: "new", image: "http://s/media/new/c.jpg", original_name: "c.jpg", uploaded_at: "2026-02-01T00:00:00Z" },
  { id: 3, batch_name: "new", image: "http://s/media/new/b.jpg", original_name: "b.jpg", uploaded_at: "2026-02-02T00:00:00Z" },
  { id: 4, batch_name: "", image: "http://s/media/z.jpg", original_name: "", date: null },
];

const CAMERA = [
  { id: 30, file: "http://s/media/cam/old.txt", date: "2026-01-01", is_latest: false },
  { id: 31, file: "http://s/media/cam/latest.txt", date: "2026-02-01", is_latest: true },
];
const MATRIX = [{ id: 40, file: "http://s/media/mat/m.json", date: "2026-02-01", is_latest: false }];

function mockGets({ images = IMAGES, camera = CAMERA, matrix = MATRIX } = {}) {
  API.get.mockImplementation((url) => {
    if (url.endsWith("/images/")) return Promise.resolve({ data: images });
    if (url.endsWith("/camera/")) return Promise.resolve({ data: camera });
    if (url.endsWith("/matrix/")) return Promise.resolve({ data: matrix });
    return Promise.reject(new Error(url));
  });
}

function renderPage(state = { projectId: 5, projectName: "Tower" }) {
  render(
    <MemoryRouter initialEntries={["/start", { pathname: "/upload", state }]} initialIndex={1}>
      <Routes>
        <Route path="/upload" element={<PhotoUpload />} />
        <Route path="/start" element={<div>previous page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

const zipInput = () => document.querySelector('input[accept=".zip"]');
const file = (name) => new File(["x"], name);

beforeEach(() => {
  jest.spyOn(window, "confirm").mockReturnValue(true);
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("without a project id: nothing is fetched and uploads are refused", async () => {
  renderPage(null);
  expect(screen.getByRole("heading", { name: "Upload Images" })).toBeInTheDocument();
  expect(screen.getByText("No images uploaded yet")).toBeInTheDocument();
  expect(API.get).not.toHaveBeenCalled();
  const upload = screen.getByRole("button", { name: "Extract & Upload" });
  expect(upload).toBeDisabled();
  await userEvent.upload(zipInput(), file("site.zip"));
  expect(screen.getByText("Selected: site.zip")).toBeInTheDocument();
  await userEvent.click(upload);
  expect(mockToast.error).toHaveBeenCalledWith("No project selected. Cannot save images to the database.");
  expect(API.post).not.toHaveBeenCalled();
});

test("groups images into batches, newest first, ", async () => {
  mockGets();
  renderPage();
  expect(screen.getByRole("heading", { name: "Upload Images - Tower" })).toBeInTheDocument();
  expect(await screen.findByText("Uploaded Folders (3)")).toBeInTheDocument();
  expect(API.get).toHaveBeenCalledWith("projects/5/images/");
  const folderButtons = screen.getAllByRole("button").filter((b) => ["old", "new", "default"].includes(b.textContent));
  expect(folderButtons.map((b) => b.textContent)).toEqual(["new", "old", "default"]);

  expect(screen.getByText("✓ MOST RECENT")).toBeInTheDocument();
  expect(screen.getByText("2 image(s)")).toBeInTheDocument();
  const names = screen.getAllByRole("img").map((i) => i.getAttribute("alt"));
  expect(names).toEqual(["b.jpg", "c.jpg"]); // sorted by original name

  // camera / matrix files now live on the project page, not here
  expect(API.get).not.toHaveBeenCalledWith("projects/5/camera/", expect.anything());
});

test("selecting another folder shows its images; unnamed rows fall back to the URL", async () => {
  mockGets();
  renderPage();
  await screen.findByText("Uploaded Folders (3)");
  await userEvent.click(screen.getByRole("button", { name: "default" }));
  expect(screen.queryByText("✓ MOST RECENT")).not.toBeInTheDocument();
  expect(screen.getByRole("img", { name: "z.jpg" })).toBeInTheDocument();
  expect(screen.getByText("Uploaded: —")).toBeInTheDocument();
});

test("ZIP upload posts the archive with date and folder name, then selects the new batch", async () => {
  mockGets({ images: [] });
  API.post.mockResolvedValue({ data: [] });
  renderPage();
  await waitFor(() => expect(API.get).toHaveBeenCalledWith("projects/5/images/"));
  await userEvent.upload(zipInput(), file("Site Photos.ZIP"));
  expect(screen.getByLabelText("Folder Name")).toHaveValue("Site Photos");
  expect(screen.getByText("Site Photos", { selector: "strong" })).toBeInTheDocument();
  await userEvent.clear(screen.getByLabelText("Folder Name"));
  await userEvent.type(screen.getByLabelText("Folder Name"), "  March  ");
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-03-01" } });

  mockGets({ images: [{ id: 9, batch_name: "March", image: "http://s/m/p.jpg", original_name: "p.jpg" }] });
  await userEvent.click(screen.getByRole("button", { name: "Extract & Upload" }));

  const [url, body, config] = API.post.mock.calls[0];
  expect(url).toBe("projects/5/images/");
  expect(body.get("zip_file").name).toBe("Site Photos.ZIP");
  expect(body.get("date")).toBe("2026-03-01");
  expect(body.get("batch_name")).toBe("March");
  expect(config.headers["Content-Type"]).toBe("multipart/form-data");
  expect(await screen.findByText("ZIP uploaded and saved to the database")).toBeInTheDocument();
  expect(await screen.findByText("Uploaded Folders (1)")).toBeInTheDocument();
  expect(screen.getByLabelText("Folder Name")).toHaveValue("");
  expect(screen.queryByText(/Selected:/)).not.toBeInTheDocument();
});

test("ZIP upload with a blank folder name falls back to the file name", async () => {
  mockGets({ images: [] });
  API.post.mockResolvedValue({ data: [] });
  renderPage();
  await userEvent.upload(zipInput(), file("site.zip"));
  await userEvent.clear(screen.getByLabelText("Folder Name"));
  await userEvent.click(screen.getByRole("button", { name: "Extract & Upload" }));
  expect(API.post.mock.calls[0][1].get("batch_name")).toBe("site");
});

// Regression: the backend returns {"zip_file": "<message>"} (a string), so
// zip_file[0] used to toast just the first letter ("U").
test.each([
  [{ zip_file: "Upload must be a valid ZIP file." }, "Upload must be a valid ZIP file."],
  [{ zip_file: ["List style message"] }, "List style message"],
  [{ error: "You are not assigned to this project" }, "You are not assigned to this project"],
  [undefined, "Failed to upload ZIP file."],
])("ZIP upload error %p shows %p", async (data, message) => {
  mockGets({ images: [] });
  API.post.mockRejectedValue({ response: data && { data } });
  renderPage();
  await userEvent.upload(zipInput(), file("site.zip"));
  await userEvent.click(screen.getByRole("button", { name: "Extract & Upload" }));
  await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith(message));
  expect(screen.queryByText("ZIP uploaded and saved to the database")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Extract & Upload" })).toBeEnabled();
});

describe("deleting an image folder", () => {
  test("deletes by batch name and reloads", async () => {
    mockGets();
    API.delete.mockResolvedValue({});
    renderPage();
    await screen.findByText("✓ MOST RECENT");
    const header = screen.getByText("✓ MOST RECENT").parentElement;
    await userEvent.click(within(header).getByRole("button", { name: /delete/i }));
    expect(window.confirm).toHaveBeenCalledWith("Delete all images in 'new'?");
    expect(API.delete).toHaveBeenCalledWith("projects/5/images/", { params: { batch_name: "new" } });
    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith("Image folder deleted."));
  });

  test("failure shows the server error", async () => {
    mockGets();
    API.delete.mockRejectedValue({ response: { data: { error: "No images found for that folder." } } });
    renderPage();
    await screen.findByText("✓ MOST RECENT");
    await userEvent.click(within(screen.getByText("✓ MOST RECENT").parentElement).getByRole("button", { name: /delete/i }));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith("No images found for that folder."));
  });
});

test("a failed image load leaves the empty state", async () => {
  API.get.mockRejectedValue(new Error("down"));
  renderPage();
  await waitFor(() => expect(API.get).toHaveBeenCalled());
  expect(screen.getByText("No images uploaded yet")).toBeInTheDocument();
});

test("Back goes to the previous page", async () => {
  mockGets({ images: [] });
  renderPage();
  await userEvent.click(screen.getByRole("button", { name: /back/i }));
  expect(screen.getByText("previous page")).toBeInTheDocument();
});
