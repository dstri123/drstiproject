import { act, renderHook } from "@testing-library/react";
import { buildDarkCss, setViewerTheme, useViewerTheme } from "./viewerTheme";

test("the dark stylesheet is scoped, and maps colours per role", () => {
  const css = buildDarkCss();
  css.split("\n").forEach((line) => expect(line).toContain(".viewer-dark"));
  // white panels turn dark, but white text stays white
  expect(css).toContain('[style*="background: rgb(255, 255, 255)"]');
  expect(css).not.toContain('[style^="color: rgb(255, 255, 255)"]');
  // plain "color:" must not match background-color / border-color
  expect(css).not.toContain('[style*="color: rgb(55, 65, 81)"]');
  expect(css).toContain('[style*="; color: rgb(55, 65, 81)"]');
});

test("the theme is shared between users of the hook", () => {
  const a = renderHook(() => useViewerTheme());
  const b = renderHook(() => useViewerTheme());
  expect(a.result.current.className).toBeUndefined();
  act(() => setViewerTheme("dark"));
  expect(b.result.current).toMatchObject({ isDark: true, className: "dark viewer-dark" });
  act(() => setViewerTheme("anything else"));
  expect(a.result.current.theme).toBe("light");
});
