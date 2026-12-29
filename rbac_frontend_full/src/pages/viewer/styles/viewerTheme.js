import { useSyncExternalStore } from "react";

// Light / dark appearance of the 3D viewer.
//
// The viewer's components are written with light colours in inline styles.
// Dark mode does not touch them: the tables below say which dark colour each
// light one becomes, per role (background / text / border), and are turned
// into a stylesheet that only applies inside an element with THEME_CLASS. So
// light mode is untouched, and new UI that uses the same palette follows
// automatically. When a new light colour is introduced, add it here.
//
// Wrap anything that already has its own dark design in FIXED_CLASS.
// Popups rendered with createPortal live outside the viewer root and need
// `className={useViewerTheme().className}` on their outermost element.

const STORAGE_KEY = "viewer.theme";
export const FIXED_CLASS = "viewer-theme-fixed";
const DARK_CLASS = "viewer-dark";

const BACKGROUNDS = {
  "#ffffff": "#2a2b2e",
  "#fafafa": "#303135",
  "#f9fafb": "#303135",
  "#f8fafc": "#303135",
  "#f3f4f6": "#3a3b40",
  "#f1f5f9": "#3a3b40",
  "#eef0f2": "#3a3b40",
  "#e5e7eb": "#4a4b51",
  "#e2e8f0": "#4a4b51",
  "#d1d5db": "#4a4b51",
  "#f0f4f8": "#1e1f22",
  "rgba(255, 255, 255, 0.98)": "rgba(42, 43, 46, 0.98)",
  "rgba(255, 255, 255, 0.96)": "rgba(42, 43, 46, 0.97)",
  "rgba(255, 255, 255, 0.92)": "rgba(42, 43, 46, 0.95)",
  "rgba(255, 255, 255, 0.7)": "rgba(30, 31, 34, 0.7)",
  "rgba(255, 255, 255, 0.55)": "rgba(30, 31, 34, 0.6)",
  "rgba(0, 0, 0, 0.03)": "rgba(255, 255, 255, 0.07)",
  "rgba(59, 130, 246, 0.07)": "rgba(59, 130, 246, 0.2)",
  // tints
  "#eff6ff": "#243449",
  "#dbeafe": "#28405f",
  "#eef2ff": "#2e3050",
  "#ede9fe": "#372f52",
  "#ecfeff": "#1f3a40",
  "#ecfdf5": "#203a2c",
  "#f0fdf4": "#203a2c",
  "#dcfce7": "#203a2c",
  "#fef2f2": "#432729",
  "#fffbeb": "#40351f",
  "#fef3c7": "#40351f",
};

const TEXTS = {
  black: "#f4f4f5",
  "#0f172a": "#f4f4f5",
  "#111827": "#f4f4f5",
  "#1e293b": "#f4f4f5",
  "#1f2937": "#f4f4f5",
  "#334155": "#e4e4e7",
  "#374151": "#e4e4e7",
  "#475569": "#c8c9ce",
  "#4b5563": "#e4e4e7",
  "#64748b": "#b0b2b9",
  "#6b7280": "#b0b2b9",
  "#94a3b8": "#9b9da5",
  "#9ca3af": "#9b9da5",
  "#c4cad4": "#a1a3ab",
  "#c1c7d0": "#7d7f87",
  "#cbd5e1": "#7d7f87",
  // accents
  "#1e3a8a": "#8fbdff",
  "#1d4ed8": "#8fbdff",
  "#2563eb": "#8fbdff",
  "#3b82f6": "#6aa5ff",
  "#3730a3": "#b3b9ff",
  "#4338ca": "#b3b9ff",
  "#4f46e5": "#b3b9ff",
  "#5b21b6": "#c4b5fd",
  "#7c3aed": "#c4b5fd",
  "#0891b2": "#38bdd6",
  "#0d9488": "#2dd4bf",
  "#065f46": "#6fdc9b",
  "#047857": "#6fdc9b",
  "#059669": "#6fdc9b",
  "#166534": "#6fdc9b",
  "#15803d": "#6fdc9b",
  "#16a34a": "#6fdc9b",
  "#92400e": "#fbbf24",
  "#d97706": "#fbbf24",
  "#ea580c": "#fb923c",
  "#b91c1c": "#ff9a9a",
  "#dc2626": "#ff9a9a",
  "#db2777": "#f472b6",
};

const BORDERS = {
  "#ffffff": "#2a2b2e",
  "#f3f4f6": "#44454a",
  "#f1f5f9": "#44454a",
  "#f0f1f3": "#44454a",
  "#eef0f2": "#44454a",
  "#e5e7eb": "#44454a",
  "#e2e8f0": "#44454a",
  "#d1d5db": "#5b5c63",
  "#cbd5e1": "#5b5c63",
  // tints
  "#bbf7d0": "#2f6b47",
  "#a7f3d0": "#2f6b47",
  "#86efac": "#2f6b47",
  "#6ee7b7": "#2f6b47",
  "#c7d2fe": "#4b4f8a",
  "#a5b4fc": "#4b4f8a",
  "#bfdbfe": "#35567f",
  "#93c5fd": "#35567f",
  "#c4b5fd": "#5f4f95",
  "#fecaca": "#7a3b3d",
  "#fca5a5": "#7a3b3d",
  "#fde68a": "#6b5522",
};

// Browsers write inline colours back as "rgb(r, g, b)".
const serialized = (c) =>
  c[0] === "#"
    ? `rgb(${[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(", ")})`
    : c;

export function buildDarkCss() {
  const scope = `:is(.${DARK_CLASS}, .${DARK_CLASS} *):not(.${FIXED_CLASS}, .${FIXED_CLASS} *)`;
  const rule = (attrs, decl) =>
    `${attrs.map((a) => `${scope}[${a}]`).join(",")}{${decl} !important}`;
  const style = (s) => `style*="${s}"`;
  const css = [
    // Text without a colour of its own, native inputs and scrollbars.
    `.${DARK_CLASS}{color:#f4f4f5;color-scheme:dark}`,
    `.${DARK_CLASS} .ctx-overlap-pill{color:#6fdc9b !important;-webkit-text-fill-color:#6fdc9b !important}`,
    `.${DARK_CLASS} .hover\\:bg-blue-50:hover{background-color:#28405f}`,
    `.${DARK_CLASS} .hover\\:text-blue-600:hover{color:#8fbdff}`,
    `.${DARK_CLASS}{` +
      "--tool-bim:#4c8dff;--tool-bim-soft:#1f2c40;--tool-bim-border:#35567f;" +
      "--tool-cloud:#ee6c1d;--tool-cloud-soft:#36261b;--tool-cloud-border:#75441f;" +
      "--tool-export:#2fa35b;--tool-export-soft:#1c3024;--tool-export-border:#2f6b47;" +
      "--tool-danger:#f26060;--tool-danger-soft:#3a2325;--tool-danger-border:#7a3b3d;" +
      "--tool-neutral:#85878f;--tool-neutral-soft:#36373b;--tool-neutral-border:#55565c;" +
      "--tool-warn:#e09a1f;--tool-warn-soft:#352c1a;--tool-warn-border:#6b5522}",
  ];
  Object.entries(BACKGROUNDS).forEach(([light, dark]) => {
    const c = serialized(light);
    css.push(
      rule(
        [style(`background: ${c}`), style(`background-color: ${c}`)],
        `background-color:${dark}`,
      ),
    );
  });
  Object.entries(TEXTS).forEach(([light, dark]) => {
    const c = serialized(light);
    // "color:" alone would also match "background-color:" / "border-color:".
    css.push(rule([`style^="color: ${c}"`, style(`; color: ${c}`)], `color:${dark}`));
    css.push(rule([`stroke="${light}" i`], `stroke:${dark}`));
    css.push(rule([`fill="${light}" i`], `fill:${dark}`));
  });
  Object.entries(BORDERS).forEach(([light, dark]) => {
    const c = serialized(light);
    css.push(
      rule(
        [style(`solid ${c}`), style(`dashed ${c}`), style(`border-color: ${c}`)],
        `border-color:${dark}`,
      ),
    );
    css.push(rule([`stroke="${light}" i`], `stroke:${dark}`));
  });
  return css.join("\n");
}

if (
  typeof document !== "undefined" &&
  !document.getElementById("viewer-dark-style")
) {
  const el = document.createElement("style");
  el.id = "viewer-dark-style";
  el.textContent = buildDarkCss();
  document.head.appendChild(el);
}

// ── Current theme: shared by the viewer shell, its popups and the 3D scene ──
const listeners = new Set();
let current = null;

const getTheme = () => {
  if (current === null) {
    try {
      current = localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
    } catch {
      current = "light";
    }
  }
  return current;
};

export function setViewerTheme(theme) {
  current = theme === "dark" ? "dark" : "light";
  try {
    localStorage.setItem(STORAGE_KEY, current);
  } catch {
    // storage unavailable: the choice just lasts for this session
  }
  listeners.forEach((fn) => fn());
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function useViewerTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => "light");
  const isDark = theme === "dark";
  // "dark" also switches the shared buttons' design tokens (index.css).
  return { theme, isDark, className: isDark ? `dark ${DARK_CLASS}` : undefined };
}
