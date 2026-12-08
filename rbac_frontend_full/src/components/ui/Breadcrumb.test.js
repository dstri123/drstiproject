import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Breadcrumb from "./Breadcrumb";

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function renderAt(entry) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <Breadcrumb />
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

const nav = () => screen.getByRole("navigation", { name: "Breadcrumb" });
const items = () => within(nav()).getAllByRole("listitem").map((li) => li.textContent);
const where = () => screen.getByTestId("where").textContent;

// A stored role whose home is "/" keeps the Home crumb's path from colliding
// with the first segment's path (see the duplicate-key test at the bottom).
beforeEach(() => {
  localStorage.setItem("role", "project_manager");
});
afterEach(() => {
  jest.restoreAllMocks();
});

test("builds one crumb per path segment with friendly labels", () => {
  renderAt("/superadmin/create-admin");
  expect(items()).toEqual(["Home", "Super Admin", "Create Admin"]);
});

test("unknown segments are title-cased, numeric segments are kept as is", () => {
  renderAt("/admin/some-new-page/12");
  expect(items()).toEqual(["Home", "Admin", "Some New Page", "12"]);
});

test("root path shows only Home", () => {
  renderAt("/");
  expect(items()).toEqual(["Home"]);
  // Home is always a button, even as the only crumb.
  expect(within(nav()).getByRole("button", { name: "Home" })).toBeInTheDocument();
});

test("the last crumb is text; intermediate crumbs are buttons", () => {
  renderAt("/admin/projects/project-user");
  const buttons = within(nav()).getAllByRole("button").map((b) => b.textContent);
  expect(buttons).toEqual(["Home", "Admin", "Projects"]);
  expect(within(nav()).getByText("Project Users").tagName).toBe("SPAN");
});

test("clicking an intermediate crumb navigates to the cumulative path", async () => {
  renderAt("/admin/projects/project-user");
  await userEvent.click(within(nav()).getByRole("button", { name: "Projects" }));
  expect(where()).toBe("/admin/projects");
  expect(items()).toEqual(["Home", "Admin", "Projects"]);
});

test.each([
  ["superadmin", "/superadmin"],
  ["Admin", "/admin"],
  ["member", "/member/dashboard"],
  ["user", "/user/dashboard"],
  ["manager", "/manager"],
  ["engineer", "/engineer"],
  ["data", "/data"],
  ["project_manager", "/"],
])("Home goes to the dashboard for stored role %s", async (role, home) => {
  localStorage.setItem("role", role);
  // After navigating, Home and the first segment share a path (duplicate key, see below).
  jest.spyOn(console, "error").mockImplementation(() => {});
  renderAt("/somewhere/deep");
  await userEvent.click(within(nav()).getByRole("button", { name: "Home" }));
  expect(where()).toBe(home);
});

test.each([
  ["/superadmin/organizations", "/superadmin"],
  ["/admin/projects", "/admin"],
  ["/member/profile", "/member/dashboard"],
  ["/user/profile", "/user/dashboard"],
  ["/manager/analytics", "/manager"],
  ["/engineer/viewer", "/engineer"],
  ["/data/projects", "/data"],
  ["/tools/x", "/"],
])("without a stored role, Home is derived from %s", async (path, home) => {
  localStorage.removeItem("role");
  // Home and the first segment share a path here, which triggers React's
  // duplicate-key warning (asserted separately below).
  jest.spyOn(console, "error").mockImplementation(() => {});
  renderAt(path);
  await userEvent.click(within(nav()).getByRole("button", { name: "Home" }));
  expect(where()).toBe(home);
});

test("project-details id is suffixed with the project name from router state", () => {
  renderAt({ pathname: "/manager/project-details/7", state: { projectName: "Tower" } });
  expect(items()).toEqual(["Home", "Manager", "Project Details", "7_Tower"]);
});

test("project-details id stays plain without a project name in state", () => {
  renderAt("/manager/project-details/7");
  expect(items()).toEqual(["Home", "Manager", "Project Details", "7"]);
});

test("project name is not applied to numeric segments outside project-details", () => {
  renderAt({ pathname: "/admin/projects/7", state: { projectName: "Tower" } });
  expect(items()).toEqual(["Home", "Admin", "Projects", "7"]);
});

test("BUG: Home and first segment share a key when they resolve to the same path", () => {
  localStorage.setItem("role", "admin");
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  renderAt("/admin/projects");
  expect(items()).toEqual(["Home", "Admin", "Projects"]);
  expect(spy.mock.calls.some((c) => String(c[0]).includes("same key"))).toBe(true);
});
