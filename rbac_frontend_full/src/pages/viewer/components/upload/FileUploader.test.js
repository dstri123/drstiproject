import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FileUploader, { matchesAccept } from "./FileUploader";

function setup(props = {}) {
  const onFileSelected = jest.fn();
  const utils = render(<FileUploader label="Upload BIM" onFileSelected={onFileSelected} {...props} />);
  const input = utils.container.querySelector('input[type="file"]');
  const dropZone = utils.container.firstChild;
  const box = screen.getByText("Upload BIM").parentElement;
  return { ...utils, onFileSelected, input, dropZone, box };
}

describe("FileUploader", () => {
  test("renders the label, hint and a hidden file input with the accept filter", () => {
    const { input } = setup({ accept: ".ifc" });
    expect(screen.getByText("Upload BIM")).toBeInTheDocument();
    expect(screen.getByText("Drop file here or click to browse")).toBeInTheDocument();
    expect(input).toHaveAttribute("accept", ".ifc");
    expect(input).not.toBeVisible();
  });

  test("selecting a file calls onFileSelected and resets the input", async () => {
    const user = userEvent.setup();
    const { input, onFileSelected } = setup({ accept: ".ifc" });
    const file = new File(["ifc"], "model.ifc");
    await user.upload(input, file);
    expect(onFileSelected).toHaveBeenCalledTimes(1);
    expect(onFileSelected).toHaveBeenCalledWith(file);
    expect(input.value).toBe("");

    // The same file can be picked again thanks to the reset.
    await user.upload(input, file);
    expect(onFileSelected).toHaveBeenCalledTimes(2);
  });

  test("only the first of several files is used", async () => {
    const user = userEvent.setup();
    const { input, onFileSelected } = setup();
    const a = new File(["a"], "a.ply");
    const b = new File(["b"], "b.ply");
    await user.upload(input, [a, b]);
    expect(onFileSelected).toHaveBeenCalledTimes(1);
    expect(onFileSelected).toHaveBeenCalledWith(a);
  });

  test("files rejected by the accept filter are ignored", async () => {
    const user = userEvent.setup();
    const { input, onFileSelected } = setup({ accept: ".ifc" });
    await user.upload(input, new File(["x"], "photo.png", { type: "image/png" }));
    expect(onFileSelected).not.toHaveBeenCalled();
  });

  test("an empty change event does not call back", () => {
    const { input, onFileSelected } = setup();
    fireEvent.change(input, { target: { files: [] } });
    expect(onFileSelected).not.toHaveBeenCalled();
  });

  test("works without an onFileSelected handler", async () => {
    const user = userEvent.setup();
    const { container } = render(<FileUploader label="x" />);
    const input = container.querySelector("input");
    await user.upload(input, new File(["a"], "a.ply"));
    fireEvent.drop(container.firstChild, { dataTransfer: { files: [new File(["a"], "a.ply")] } });
  });

  test("clicking the drop zone opens the file picker", async () => {
    const user = userEvent.setup();
    const { input } = setup();
    const clickSpy = jest.spyOn(input, "click");
    await user.click(screen.getByText("Drop file here or click to browse"));
    expect(clickSpy).toHaveBeenCalled();
  });

  test("drag over highlights the zone and drag leave clears it", () => {
    const { dropZone, box } = setup();
    expect(box).toHaveStyle({ backgroundColor: "#fafafa", borderColor: "#d1d5db" });

    const over = fireEvent.dragOver(dropZone);
    expect(over).toBe(false); // default prevented so the drop is allowed
    expect(box).toHaveStyle({ backgroundColor: "#eef6ff", borderColor: "#3b82f6" });

    fireEvent.dragLeave(dropZone);
    expect(box).toHaveStyle({ backgroundColor: "#fafafa" });

    fireEvent.dragEnter(dropZone);
    expect(box).toHaveStyle({ backgroundColor: "#eef6ff" });
  });

  test("dropping a file selects the first one and clears the highlight", () => {
    const { dropZone, box, onFileSelected } = setup();
    const a = new File(["a"], "a.las");
    const b = new File(["b"], "b.las");
    fireEvent.dragOver(dropZone);
    const notCancelled = fireEvent.drop(dropZone, { dataTransfer: { files: [a, b] } });
    expect(notCancelled).toBe(false);
    expect(onFileSelected).toHaveBeenCalledTimes(1);
    expect(onFileSelected).toHaveBeenCalledWith(a);
    expect(box).toHaveStyle({ backgroundColor: "#fafafa" });
  });

  test("dropping with no files does not call back", () => {
    const { dropZone, onFileSelected } = setup();
    fireEvent.drop(dropZone, { dataTransfer: { files: [] } });
    fireEvent.drop(dropZone, { dataTransfer: {} });
    expect(onFileSelected).not.toHaveBeenCalled();
  });

  test("drop applies the accept filter", () => {
    const { dropZone, onFileSelected } = setup({ accept: ".ifc,.IFCZIP" });
    const png = new File(["x"], "photo.png", { type: "image/png" });
    fireEvent.drop(dropZone, { dataTransfer: { files: [png] } });
    expect(onFileSelected).not.toHaveBeenCalled();
    const ifc = new File(["x"], "Model.IFC", { type: "" });
    fireEvent.drop(dropZone, { dataTransfer: { files: [ifc] } });
    expect(onFileSelected).toHaveBeenCalledWith(ifc);
  });
});

describe("matchesAccept", () => {
  const file = (name, type = "") => new File(["x"], name, { type });
  test.each([
    [undefined, file("a.png", "image/png"), true],
    ["", file("a.png", "image/png"), true],
    [".ply, .las", file("scan.LAS"), true],
    [".ply", file("scan.e57"), false],
    ["image/*", file("a.jpg", "image/jpeg"), true],
    ["image/*", file("a.pdf", "application/pdf"), false],
    ["application/json", file("m.json", "application/json"), true],
    ["application/json", file("m.txt", "text/plain"), false],
  ])("accept=%p", (accept, f, expected) => {
    expect(matchesAccept(f, accept)).toBe(expected);
  });
});
