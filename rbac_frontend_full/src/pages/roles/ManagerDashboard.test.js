import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import API from "../../api/axios";
import ManagerDashboard from "./ManagerDashboard";

jest.mock("../../api/axios", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

const mockToast = { error: jest.fn(), success: jest.fn() };
jest.mock("../../components/ToastContainer", () => ({ useToast: () => mockToast }));

jest.mock("../../layouts/Topbar", () => () => null);

function Viewer() {
  return <div>viewer {useParams().slug}</div>;
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/manager"]}>
      <Routes>
        <Route path="/manager" element={<ManagerDashboard />} />
        <Route path="/viewer/:slug" element={<Viewer />} />
        <Route path="/project-dashboard/:slug" element={<div>overview page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  localStorage.clear();
});

test("shows the project cards with details", async () => {
  API.get.mockResolvedValue({
    data: [{ id: 1, project_name: "Tower A", users: [{ id: 1 }], bimdata_set: [1] }],
  });
  renderPage();
  expect(await screen.findByRole("heading", { name: "Tower A" })).toBeInTheDocument();
  expect(API.get).toHaveBeenCalledWith("projects/");
  expect(screen.getByText("Users: 1")).toBeInTheDocument();
  expect(screen.getByText("1/3")).toBeInTheDocument();
});

test("3D Viewer opens the viewer for that project", async () => {
  API.get.mockResolvedValue({ data: [{ id: 4, project_name: "Tower A" }] });
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: /3d viewer/i }));
  expect(screen.getByText("viewer tower-a")).toBeInTheDocument();
});

test("Project Management opens Project Overview", async () => {
  API.get.mockResolvedValue({ data: [{ id: 4, slug: "tower-a", project_name: "Tower A" }] });
  renderPage();
  await userEvent.click(await screen.findByRole("button", { name: /project management/i }));
  await userEvent.click(screen.getByRole("button", { name: /project overview/i }));
  expect(screen.getByText("overview page")).toBeInTheDocument();
});

test("a failed load still renders the page with no cards", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  API.get.mockRejectedValue(new Error("x"));
  renderPage();
  expect(await screen.findByText("No projects available")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /3d viewer/i })).not.toBeInTheDocument();
});

describe("Download button", () => {
  beforeEach(() => {
    URL.createObjectURL = jest.fn(() => "blob:zip");
    URL.revokeObjectURL = jest.fn();
  });

  test.each(["project_manager", "project_engineer"])("is shown for %s", async (role) => {
    localStorage.setItem("role", role);
    API.get.mockResolvedValue({ data: [{ id: 4, project_name: "Tower A" }] });
    renderPage();
    expect(await screen.findByRole("button", { name: /download/i })).toBeInTheDocument();
  });

  test.each(["data_contributor", "admin", "site_engineer", null])("is hidden for %s", async (role) => {
    if (role) localStorage.setItem("role", role);
    API.get.mockResolvedValue({ data: [{ id: 4, project_name: "Tower A" }] });
    renderPage();
    await screen.findByRole("heading", { name: "Tower A" });
    expect(screen.queryByRole("button", { name: /download/i })).not.toBeInTheDocument();
  });

  test("downloads the project's data ZIP with the server's file name", async () => {
    localStorage.setItem("role", "project_manager");
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const blob = new Blob(["zip"]);
    API.get.mockImplementation((url) =>
      url === "projects/"
        ? Promise.resolve({ data: [{ id: 4, project_name: "Tower A" }] })
        : Promise.resolve({ data: blob, headers: { "content-disposition": 'attachment; filename="tower-a-data.zip"' } }),
    );
    let downloadName;
    click.mockImplementation(function () {
      downloadName = this.download;
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /download/i }));
    expect(API.get).toHaveBeenCalledWith("projects/4/download/", { responseType: "blob" });
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(downloadName).toBe("tower-a-data.zip");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:zip");
  });

  test("shows the server's error message when the download fails", async () => {
    localStorage.setItem("role", "project_engineer");
    API.get.mockImplementation((url) =>
      url === "projects/"
        ? Promise.resolve({ data: [{ id: 4, project_name: "Tower A" }] })
        : Promise.reject({
            response: {
              data: new Blob([JSON.stringify({ error: "No data has been uploaded for this project yet" })]),
            },
          }),
    );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /download/i }));
    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith("No data has been uploaded for this project yet"),
    );
  });
});
