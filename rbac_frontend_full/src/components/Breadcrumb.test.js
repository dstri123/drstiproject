import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Breadcrumb from "./Breadcrumb";

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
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

const crumbTexts = (container) =>
  Array.from(container.querySelectorAll("div.flex")).map((d) => d.textContent);

test.each([
  ["/superadmin/organizations", ["Organizations"]],
  ["/organizations", ["Organizations"]],
  ["/superadmin/organizations/create", ["Organizations", "Create Organization"]],
  ["/superadmin/organizations/42/edit", ["Organizations", "Edit Organization"]],
])("%s shows the mapped trail", (path, labels) => {
  const { container } = renderAt(path);
  expect(crumbTexts(container)).toEqual(labels);
});

test("the last crumb is plain text, earlier crumbs are buttons", () => {
  renderAt("/superadmin/organizations/create");
  expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Organizations"]);
  expect(screen.getByText("Create Organization").tagName).toBe("SPAN");
});

test("a single crumb renders no button", () => {
  renderAt("/organizations");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  expect(screen.getByText("Organizations").tagName).toBe("SPAN");
});

test("clicking a parent crumb navigates to its path", async () => {
  renderAt("/superadmin/organizations/7/edit");
  await userEvent.click(screen.getByRole("button", { name: "Organizations" }));
  expect(screen.getByTestId("where")).toHaveTextContent("/superadmin/organizations");
  // Now on the list page: a single, non-clickable crumb.
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test.each([
  "/",
  "/admin",
  "/superadmin/organizations/abc/edit",
  "/superadmin/organizations/7",
  "/superadmin/organizations/7/edit/extra",
])("%s renders nothing", (path) => {
  const { container } = renderAt(path);
  expect(container.querySelectorAll("div.flex")).toHaveLength(0);
  expect(container.textContent).toBe(path);
});
