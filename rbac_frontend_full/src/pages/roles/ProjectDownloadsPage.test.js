import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import API from "../../api/axios";
import ProjectDownloadsPage, { environmentalCsv, fileName } from "./ProjectDownloadsPage";

jest.mock("../../api/axios", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

const mockToast = { error: jest.fn(), success: jest.fn() };
jest.mock("../../components/ToastContainer", () => ({ useToast: () => mockToast }));

const PROJECT = { id: 7, slug: "rz", project_name: "RZ", description: "Real time construction monitoring" };

const DATA = {
  "projects/": [PROJECT],
  "projects/7/bim/": [
    { id: 1, description: "Bim1", file: "http://api/media/bim/BSB_1st_Floor.ifc", date: "2026-12-16", is_latest: true },
    { id: 2, description: "Bim0", file: "http://api/media/bim/old.ifc", date: "2026-11-01", is_latest: false },
  ],
  "projects/7/pointcloud/": [
    { id: 3, description: "PC1", file: "http://api/media/pc/Point_cloud_cleaned.ply", date: "2026-12-16", is_latest: true },
  ],
  "projects/7/images/": [
    { id: 4, batch_name: "Jan", original_name: "DJI_0001.png", image: "http://api/media/img/x.png", date: "2026-01-01" },
  ],
  "projects/7/gaussian-files/": [
    { id: 5, kind: "cameras", original_name: "cameras.txt", file: "http://api/media/g/c.txt", date: "2026-01-01" },
  ],
  "projects/7/environmental/": [
    { id: 6, date: "2026-01-01", columns: ["Temperature"], rows: { "DJI_0001.png": { Temperature: "31.2" } } },
  ],
};

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/project/rz/downloads"]}>
      <Routes>
        <Route path="/project/:slug/downloads" element={<ProjectDownloadsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  API.get.mockImplementation((url) => Promise.resolve({ data: DATA[url] || [] }));
  URL.createObjectURL = jest.fn(() => "blob:file");
  URL.revokeObjectURL = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  delete global.fetch;
});

test("lists the uploaded files read-only, each with its own Download button", async () => {
  renderPage();
  expect(await screen.findByRole("heading", { name: "RZ" })).toBeInTheDocument();
  expect(screen.getByText("Real time construction monitoring")).toBeInTheDocument();
  expect(screen.getByText("BSB_1st_Floor.ifc")).toBeInTheDocument();
  expect(screen.getByText("Point_cloud_cleaned.ply")).toBeInTheDocument();
  expect(screen.getByText("cameras.txt")).toBeInTheDocument();
  expect(screen.getByText("environmental-2026-01-01.csv")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Download BSB_1st_Floor.ifc" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Download old.ifc" })).toBeInTheDocument();
  // No editing on this page.
  expect(screen.queryByRole("button", { name: /^(edit|delete|save)$/i })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /add bim file/i })).not.toBeInTheDocument();
  // Only the latest BIM row carries the LATEST badge.
  const rows = screen.getAllByTestId("download-row");
  expect(within(rows[0]).getByText("✓ LATEST")).toBeInTheDocument();
  expect(within(rows[1]).queryByText("✓ LATEST")).not.toBeInTheDocument();
});

test("downloads just the chosen file under its name", async () => {
  const blob = new Blob(["ifc"]);
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(blob) }));
  let savedAs;
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    savedAs = this.download;
  });
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: "Download BSB_1st_Floor.ifc" }));
  await waitFor(() => expect(savedAs).toBe("BSB_1st_Floor.ifc"));
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch).toHaveBeenCalledWith("http://api/media/bim/BSB_1st_Floor.ifc");
  expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
});

test("falls back to opening the file when it can't be fetched", async () => {
  global.fetch = jest.fn(() => Promise.reject(new TypeError("CORS")));
  const open = jest.spyOn(window, "open").mockImplementation(() => null);
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: "Download Point_cloud_cleaned.ply" }));
  await waitFor(() =>
    expect(open).toHaveBeenCalledWith("http://api/media/pc/Point_cloud_cleaned.ply", "_blank", "noopener"),
  );
});

test("a file missing on the server shows an error instead of opening a tab", async () => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 404 }));
  const open = jest.spyOn(window, "open").mockImplementation(() => null);
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: "Download Point_cloud_cleaned.ply" }));
  await waitFor(() =>
    expect(mockToast.error).toHaveBeenCalledWith(expect.stringContaining("no longer available")),
  );
  expect(open).not.toHaveBeenCalled();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test("image files are listed inside their folder", async () => {
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: "Open folder" }));
  expect(screen.getByRole("button", { name: "Download DJI_0001.png" })).toBeInTheDocument();
});

test("shows a message when the project doesn't exist", async () => {
  API.get.mockResolvedValue({ data: [] });
  renderPage();
  expect(await screen.findByText("Project not found")).toBeInTheDocument();
});

test("environmentalCsv and fileName helpers", () => {
  expect(environmentalCsv(DATA["projects/7/environmental/"][0])).toBe(
    "camera_id,Temperature\nDJI_0001.png,31.2",
  );
  expect(environmentalCsv({ columns: ["a"], rows: { "x,y": { a: 'say "hi"' } } })).toBe(
    'camera_id,a\n"x,y","say ""hi"""',
  );
  expect(fileName({ file: "http://h/media/My%20File.ifc?x=1" })).toBe("My File.ifc");
  expect(fileName({ original_name: "orig.txt", file: "http://h/a.txt" })).toBe("orig.txt");
});
