import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import API from "../../api/axios";
import EngineerDashboard from "./EngineerDashboard";

jest.mock("../../api/axios", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));
jest.mock("../../layouts/Topbar", () => () => null);
jest.mock("../../components/ToastContainer", () => ({ useToast: () => ({ error: jest.fn() }) }));

afterEach(() => localStorage.clear());

test("shows the project cards with 3D Viewer, Project Management and Download for a project engineer", async () => {
  localStorage.setItem("role", "project_engineer");
  API.get.mockResolvedValue({ data: [{ id: 1, project_name: "Tower A" }] });
  render(
    <MemoryRouter>
      <EngineerDashboard />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("heading", { name: "Tower A" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /3d viewer/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /project management/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /download/i })).toBeInTheDocument();
});
