import { render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import API from "../../api/axios";
import FileRowsCard from "./FileRowsCard";

// Saves call API(...) directly, so the default export must be callable.
jest.mock("../../api/axios", () => {
  const api = jest.fn();
  Object.assign(api, { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() });
  return { __esModule: true, default: api };
});

const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock("../../components/ToastContainer", () => ({ useToast: () => mockToast }));

const SAVED = [
  { id: 1, file: "http://s/media/cam/old.txt", date: "2026-01-01", is_latest: false },
  { id: 2, file: "http://s/media/cam/new.txt", date: "2026-02-01", is_latest: true },
];

function renderCard(props = {}) {
  return render(
    <FileRowsCard
      title="Camera File (.txt)"
      description="desc"
      accept=".txt"
      addLabel="Add Camera File"
      projectId={5}
      listUrl="projects/5/camera/"
      listParams={{ batch_name: "b1" }}
      createUrl="projects/5/camera/"
      createFields={{ batch_name: "b1" }}
      updateUrl={(id) => `camera/${id}/update/`}
      deleteUrl={(id) => `camera/${id}/delete/`}
      {...props}
    />,
  );
}

const rows = () => screen.queryAllByTestId("file-row");
const rowOf = (text) => screen.getByText(text).closest("[data-testid='file-row']");
const file = (name) => new File(["x"], name);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(window, "confirm").mockReturnValue(true);
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("lists saved files as numbered, locked rows with the stored latest", async () => {
  API.get.mockResolvedValue({ data: SAVED });
  renderCard();
  await screen.findByText("new.txt");
  expect(API.get).toHaveBeenCalledWith("projects/5/camera/", { params: { batch_name: "b1" } });
  expect(rows()).toHaveLength(2);
  expect(within(rowOf("new.txt")).getByRole("button", { name: "✓ LATEST" })).toBeInTheDocument();
  expect(within(rowOf("old.txt")).getByRole("button", { name: "Set Latest" })).toBeInTheDocument();
  expect(within(rowOf("old.txt")).getByRole("button", { name: "Save" })).toBeDisabled();
  expect(within(rowOf("old.txt")).getByDisplayValue("2026-01-01")).toBeDisabled();
});

test("empty state, then + Add creates an editable row that needs a file", async () => {
  API.get.mockResolvedValue({ data: [] });
  renderCard();
  expect(await screen.findByText("No Camera File (.txt) uploaded yet")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Add Camera File" }));
  expect(rows()).toHaveLength(1);
  expect(screen.getByText("Choose .txt file")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(mockToast.error).toHaveBeenCalledWith("Choose a .txt file first.");
  expect(API).not.toHaveBeenCalled();

  // Cancel on an unsaved row removes it
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(rows()).toHaveLength(0);
});

test("rejects a file with the wrong extension", async () => {
  API.get.mockResolvedValue({ data: [] });
  renderCard();
  await userEvent.click(await screen.findByRole("button", { name: "Add Camera File" }));
  await userEvent.upload(screen.getByLabelText("Camera File (.txt) file"), file("m.json"), { applyAccept: false });
  expect(mockToast.error).toHaveBeenCalledWith("Please choose a .txt file.");
  expect(screen.getByText("Choose .txt file")).toBeInTheDocument();
});

test("saving a new row POSTs file, date, latest and the extra fields, then reloads", async () => {
  API.get.mockResolvedValueOnce({ data: [] }).mockResolvedValue({ data: SAVED });
  API.mockResolvedValue({ data: {} });
  renderCard();
  await userEvent.click(await screen.findByRole("button", { name: "Add Camera File" }));
  await userEvent.upload(screen.getByLabelText("Camera File (.txt) file"), file("cams.txt"));
  expect(screen.getByText("cams.txt")).toBeInTheDocument();
  fireEvent.change(screen.getByDisplayValue(/^\d{4}-\d{2}-\d{2}$/), { target: { value: "2026-03-05" } });
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  const call = API.mock.calls[0][0];
  expect(call.method).toBe("post");
  expect(call.url).toBe("projects/5/camera/");
  expect(call.data.get("batch_name")).toBe("b1");
  expect(call.data.get("date")).toBe("2026-03-05");
  expect(call.data.get("is_latest")).toBe("true"); // a new row starts as latest
  expect(call.data.get("file").name).toBe("cams.txt");
  await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith("Camera File (.txt) saved."));
  expect(await screen.findByText("new.txt")).toBeInTheDocument();
});

test("Edit + Set Latest + Save PUTs the update without re-sending the file", async () => {
  API.get.mockResolvedValue({ data: SAVED });
  API.mockResolvedValue({ data: {} });
  renderCard();
  await screen.findByText("old.txt");
  await userEvent.click(within(rowOf("old.txt")).getByRole("button", { name: "Set Latest" }));
  // marking latest opens the row for editing and moves the badge
  expect(within(rowOf("old.txt")).getByRole("button", { name: "✓ LATEST" })).toBeInTheDocument();
  expect(within(rowOf("new.txt")).getByRole("button", { name: "Set Latest" })).toBeInTheDocument();
  await userEvent.click(within(rowOf("old.txt")).getByRole("button", { name: "Save" }));
  const call = API.mock.calls[0][0];
  expect(call.method).toBe("put");
  expect(call.url).toBe("camera/1/update/");
  expect(call.data.get("is_latest")).toBe("true");
  expect(call.data.get("file")).toBeNull();
  expect(call.data.get("batch_name")).toBeNull();
});

test("Edit then Cancel reloads the saved values", async () => {
  API.get.mockResolvedValue({ data: SAVED });
  renderCard();
  await screen.findByText("old.txt");
  await userEvent.click(within(rowOf("old.txt")).getByRole("button", { name: "Edit" }));
  expect(within(rowOf("old.txt")).getByRole("button", { name: "Save" })).toBeEnabled();
  await userEvent.click(within(rowOf("old.txt")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(API.get).toHaveBeenCalledTimes(2));
  expect(within(rowOf("old.txt")).getByRole("button", { name: "Save" })).toBeDisabled();
});

test("save failure shows the server's file error", async () => {
  API.get.mockResolvedValue({ data: SAVED });
  API.mockRejectedValue({ response: { data: { file: ["Only .txt allowed"] } } });
  renderCard();
  await screen.findByText("old.txt");
  await userEvent.click(within(rowOf("old.txt")).getByRole("button", { name: "Edit" }));
  await userEvent.click(within(rowOf("old.txt")).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith("Only .txt allowed"));
});

test("delete: confirm, cancel and failure", async () => {
  API.get.mockResolvedValue({ data: SAVED });
  API.delete.mockResolvedValue({});
  renderCard();
  await screen.findByText("old.txt");
  window.confirm.mockReturnValueOnce(false);
  await userEvent.click(within(rowOf("old.txt")).getByRole("button", { name: "Delete" }));
  expect(API.delete).not.toHaveBeenCalled();

  await userEvent.click(within(rowOf("old.txt")).getByRole("button", { name: "Delete" }));
  expect(API.delete).toHaveBeenCalledWith("camera/1/delete/");
  await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith("Camera File (.txt) deleted."));

  API.delete.mockRejectedValue({ response: { data: { error: "Camera file not found" } } });
  await userEvent.click(within(rowOf("new.txt")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith("Camera file not found"));
});

test("without a stored latest flag the newest date is marked LATEST and none is sent", async () => {
  API.get.mockResolvedValue({
    data: [
      { id: 7, file: "/m/a.txt", original_name: "a.txt", date: "2026-01-01" },
      { id: 8, file: "/m/b.txt", original_name: "b.txt", date: "2026-05-01" },
    ],
  });
  API.mockResolvedValue({ data: {} });
  renderCard({ supportsLatest: false });
  await screen.findByText("a.txt");
  expect(within(rowOf("b.txt")).getByText("✓ LATEST")).toBeInTheDocument();
  expect(within(rowOf("a.txt")).queryByText(/LATEST|Set Latest/)).not.toBeInTheDocument();
  await userEvent.click(within(rowOf("a.txt")).getByRole("button", { name: "Edit" }));
  await userEvent.click(within(rowOf("a.txt")).getByRole("button", { name: "Save" }));
  expect(API.mock.calls[0][0].data.get("is_latest")).toBeNull();
});

test("disabled or without a project: nothing loads and Add is disabled", () => {
  renderCard({ projectId: null });
  expect(API.get).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Add Camera File" })).toBeDisabled();
});
