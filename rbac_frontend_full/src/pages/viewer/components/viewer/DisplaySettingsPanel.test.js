import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DisplaySettingsPanel from "./DisplaySettingsPanel";
import { hexToHsva, hsvaToHex } from "./ColorPicker";
import { DEFAULT_SETTINGS } from "./useDisplaySettings";

let current;
const onUpload = jest.fn();
function Host() {
  const [s, set] = useState(DEFAULT_SETTINGS);
  current = s;
  return (
    <DisplaySettingsPanel
      settings={{ ...s, backgroundColor: s.backgroundColor ?? "#F3F4F6" }}
      onChange={(p) => set((prev) => ({ ...prev, ...p }))}
      onReset={() => set(DEFAULT_SETTINGS)}
      onUploadBackground={onUpload}
      uploadUrl={null}
    />
  );
}
const button = (name) => screen.getByRole("button", { name });

test("hex ↔ hsva round-trips", () => {
  ["#32B16F", "#C9C9C9", "#0000FF", "#FF00AA80", "#000000"].forEach((c) =>
    expect(hsvaToHex(hexToHsva(c))).toBe(c),
  );
});

test("background colour: hex, hue, opacity; picking a colour clears the image", async () => {
  render(<Host />);
  await userEvent.click(button("Background Image"));
  await userEvent.click(button("Sunset"));
  expect(current.backgroundImage).toBe("sunset");
  await userEvent.click(button("Background Color"));
  expect(screen.queryByRole("dialog", { name: "Background Image" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Hex colour"), { target: { value: "ff0000" } });
  expect(current).toMatchObject({ backgroundColor: "#FF0000", backgroundImage: null });
  fireEvent.change(screen.getByLabelText("Hex colour"), { target: { value: "#12" } });
  expect(current.backgroundColor).toBe("#FF0000");
  fireEvent.change(screen.getByLabelText("Hue"), { target: { value: "120" } });
  expect(current.backgroundColor).toBe("#00FF00");
  fireEvent.change(screen.getByLabelText("Opacity"), { target: { value: "0.5" } });
  expect(current.backgroundColor).toBe("#00FF0080");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("Light / Dark Mode switch the viewer theme and are remembered", async () => {
  render(<Host />);
  const light = button("Light Mode");
  const dark = button("Dark Mode");
  expect(light).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(dark);
  expect(dark).toHaveAttribute("aria-pressed", "true");
  expect(light).toHaveAttribute("aria-pressed", "false");
  expect(localStorage.getItem("viewer.theme")).toBe("dark");
  expect(screen.getByRole("region")).toHaveStyle({ background: "#2A2B2E" });
  await userEvent.click(light);
  expect(localStorage.getItem("viewer.theme")).toBe("light");
  expect(screen.getByRole("region")).toHaveStyle({ background: "#FFFFFF" });
});

test("own image, shadow, edges and reset", async () => {
  render(<Host />);
  await userEvent.click(button("Background Image"));
  const file = new File(["x"], "a.png", { type: "image/png" });
  await userEvent.upload(screen.getByLabelText("Background image file"), file);
  expect(onUpload).toHaveBeenCalledWith(file);

  await userEvent.click(screen.getByRole("switch", { name: "Shadow" }));
  expect(current.shadow).toBe(true);
  const slider = screen.getByLabelText("Edge angle");
  fireEvent.change(slider, { target: { value: "56" } });
  expect(screen.getByText("56")).toBeInTheDocument();
  expect(current.edgeAngle).toBe(30); // applied on release
  fireEvent.pointerUp(slider);
  expect(current.edgeAngle).toBe(56);
  await userEvent.click(button("Edge Color"));
  expect(screen.queryByLabelText("Opacity")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("switch", { name: "Show Edges" }));
  expect(screen.queryByLabelText("Edge angle")).not.toBeInTheDocument();
  await userEvent.click(button("Reset"));
  expect(current).toEqual(DEFAULT_SETTINGS);
});
