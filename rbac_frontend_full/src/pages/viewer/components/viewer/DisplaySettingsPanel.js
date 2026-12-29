import React, { useEffect, useRef, useState } from "react";
import { Ban, Moon, Sun, Upload } from "lucide-react";
import ColorPicker from "./ColorPicker";
import { BACKGROUND_PRESETS } from "./useDisplaySettings";
import {
  FIXED_CLASS,
  setViewerTheme,
  useViewerTheme,
} from "../../styles/viewerTheme";

// This card shows colours for the user to pick, so it brings its own light and
// dark palette instead of being recoloured by the viewer theme (FIXED_CLASS).
const PALETTES = {
  dark: {
    card: "#2A2B2E",
    popover: "#3B3B40",
    field: "#2A2B2E",
    text: "#FFFFFF",
    muted: "#A1A1AA",
    line: "#4B4C50",
    swatchBorder: "rgba(255,255,255,0.25)",
    trackOn: "#FFFFFF",
    trackOff: "#6B6C70",
    selected: "#FFFFFF",
    shadow: "rgba(0,0,0,0.45)",
  },
  light: {
    card: "#FFFFFF",
    popover: "#FFFFFF",
    field: "#F3F4F6",
    text: "#111827",
    muted: "#6B7280",
    line: "#E5E7EB",
    swatchBorder: "rgba(15,23,42,0.25)",
    trackOn: "#3393BD",
    trackOff: "#C4CAD4",
    selected: "#3393BD",
    shadow: "rgba(15,23,42,0.18)",
  },
};
const THEMES = [
  { id: "light", label: "Light Mode", Icon: Sun },
  { id: "dark", label: "Dark Mode", Icon: Moon },
];

const swatch = {
  width: 30,
  height: 16,
  flexShrink: 0,
  borderRadius: 2,
  borderWidth: 1,
  borderStyle: "solid",
  boxSizing: "border-box",
};
const rowStyle = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  width: "100%",
  padding: "6px 0",
  background: "none",
  border: "none",
  color: "inherit",
  fontSize: 13,
  textAlign: "left",
  cursor: "pointer",
};

function PopoverRow({ id, label, preview, open, onOpen, palette, children }) {
  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onOpen(open ? null : id)}
        style={rowStyle}
      >
        {preview}
        {label}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          style={{
            position: "absolute",
            top: -6,
            right: "calc(100% + 22px)",
            padding: 13,
            background: palette.popover,
            boxShadow: `0 10px 30px ${palette.shadow}, 0 0 0 1px ${palette.line}`,
            cursor: "default",
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function ToggleRow({ label, checked, onChange, palette }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      style={rowStyle}
    >
      <span
        style={{
          position: "relative",
          width: 30,
          height: 15,
          flexShrink: 0,
          borderRadius: 8,
          background: checked ? palette.trackOn : palette.trackOff,
          transition: "background 0.15s",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 3,
            left: checked ? 18 : 3,
            width: 9,
            height: 9,
            borderRadius: "50%",
            background: palette.card,
            transition: "left 0.15s",
          }}
        />
      </span>
      {label}
    </button>
  );
}

// Rebuilding the edges of a large model takes a moment, so the number follows
// the drag and the model updates on release.
function AngleSlider({ value, onCommit }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <div
      title="Edge angle: higher values show only the sharper edges"
      style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0 4px 40px" }}
    >
      <input
        type="range"
        aria-label="Edge angle"
        min={0}
        max={90}
        value={draft}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        style={{ flex: 1, minWidth: 0, height: 3, accentColor: "#3393BD", cursor: "pointer" }}
      />
      <span style={{ width: 20, textAlign: "right", fontSize: 13, fontVariantNumeric: "tabular-nums" }}>
        {draft}
      </span>
    </div>
  );
}

const tile = (selected, palette) => ({
  height: 52,
  padding: 0,
  border: "none",
  borderRadius: 3,
  overflow: "hidden",
  background: palette.field,
  color: palette.text,
  fontSize: 10.5,
  cursor: "pointer",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 4,
  boxShadow: selected ? `0 0 0 2px ${palette.selected}` : "none",
});

export default function DisplaySettingsPanel({
  settings,
  onChange,
  onReset,
  onUploadBackground,
  uploadUrl,
}) {
  const [open, setOpen] = useState(null); // 'color' | 'image' | 'edge' | null
  const { theme } = useViewerTheme();
  const palette = PALETTES[theme];
  const swatchStyle = { ...swatch, borderColor: palette.swatchBorder };
  const cardRef = useRef(null);
  const fileRef = useRef(null);

  // Close the popover on Escape or a click anywhere outside the card.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!cardRef.current?.contains(e.target)) setOpen(null);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const { backgroundImage: image } = settings;
  const thumb =
    image === "upload"
      ? uploadUrl
      : BACKGROUND_PRESETS.find((p) => p.id === image)?.thumb;

  return (
    <div
      ref={cardRef}
      className={FIXED_CLASS}
      role="region"
      aria-label="Display Model"
      style={{
        position: "absolute",
        top: 12,
        right: 54,
        zIndex: 9999,
        width: 230,
        boxSizing: "border-box",
        padding: "12px 14px",
        borderRadius: 6,
        background: palette.card,
        color: palette.text,
        colorScheme: theme,
        boxShadow: `0 16px 36px ${palette.shadow}, 0 0 0 1px ${palette.line}`,
        pointerEvents: "auto",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          paddingBottom: 8,
          marginBottom: 6,
          borderBottom: `1px solid ${palette.line}`,
        }}
      >
        <span style={{ fontSize: 14, fontWeight: 700 }}>Display Model</span>
        <button
          type="button"
          title="Restore the default display"
          onClick={() => {
            setOpen(null);
            onReset();
          }}
          style={{ background: "none", border: "none", padding: 0, color: palette.muted, fontSize: 11, cursor: "pointer" }}
        >
          Reset
        </button>
      </div>

      <div
        role="group"
        aria-label="Viewer theme"
        style={{
          display: "flex",
          gap: 3,
          padding: 3,
          margin: "8px 0 6px",
          borderRadius: 6,
          background: theme === "dark" ? "#1E1F22" : "#F3F4F6",
        }}
      >
        {THEMES.map(({ id, label, Icon }) => {
          const active = theme === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => setViewerTheme(id)}
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                height: 28,
                padding: 0,
                border: "none",
                borderRadius: 4,
                cursor: "pointer",
                whiteSpace: "nowrap",
                fontSize: 11.5,
                fontWeight: active ? 600 : 400,
                color: active ? palette.text : palette.muted,
                background: active ? palette.popover : "transparent",
                boxShadow: active ? "0 1px 2px rgba(0,0,0,0.2)" : "none",
              }}
            >
              <Icon size={13} />
              {label}
            </button>
          );
        })}
      </div>

      <PopoverRow
        id="color"
        label="Background Color"
        open={open === "color"}
        onOpen={setOpen}
        palette={palette}
        preview={<span style={{ ...swatchStyle, background: settings.backgroundColor }} />}
      >
        {/* A picked colour replaces the image, which would otherwise cover it. */}
        <ColorPicker
          alpha
          palette={palette}
          value={settings.backgroundColor}
          onChange={(backgroundColor) =>
            onChange({ backgroundColor, backgroundImage: null })
          }
        />
      </PopoverRow>

      <PopoverRow
        id="image"
        label="Background Image"
        open={open === "image"}
        onOpen={setOpen}
        palette={palette}
        preview={
          <span
            style={{
              ...swatchStyle,
              background: thumb ? `center / cover url("${thumb}")` : "transparent",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {!thumb && <Ban size={10} color={palette.muted} />}
          </span>
        }
      >
        <div style={{ width: 260, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
          <button
            type="button"
            aria-pressed={!image}
            onClick={() => onChange({ backgroundImage: null })}
            style={tile(!image, palette)}
          >
            <Ban size={14} />
            None
          </button>
          {BACKGROUND_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.label}
              aria-label={p.label}
              aria-pressed={image === p.id}
              onClick={() => onChange({ backgroundImage: p.id })}
              style={{ ...tile(image === p.id, palette), background: `center / cover url("${p.thumb}")` }}
            />
          ))}
          <button
            type="button"
            aria-pressed={image === "upload"}
            onClick={() => fileRef.current?.click()}
            style={{ ...tile(image === "upload", palette), gridColumn: "1 / -1", height: 34, flexDirection: "row", gap: 6 }}
          >
            <Upload size={13} />
            Use your own image
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            aria-label="Background image file"
            style={{ display: "none" }}
            onChange={(e) => {
              onUploadBackground(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </PopoverRow>

      <ToggleRow
        label="Shadow"
        palette={palette}
        checked={settings.shadow}
        onChange={(shadow) => onChange({ shadow })}
      />
      <ToggleRow
        label="Show Edges"
        palette={palette}
        checked={settings.edges}
        onChange={(edges) => {
          setOpen(null);
          onChange({ edges });
        }}
      />
      {settings.edges && (
        <>
          <PopoverRow
            id="edge"
            label="Edge Color"
            open={open === "edge"}
            onOpen={setOpen}
            palette={palette}
            preview={<span style={{ ...swatchStyle, marginLeft: 40, background: settings.edgeColor }} />}
          >
            <ColorPicker
              palette={palette}
              value={settings.edgeColor}
              onChange={(edgeColor) => onChange({ edgeColor })}
            />
          </PopoverRow>
          <AngleSlider
            value={settings.edgeAngle}
            onCommit={(edgeAngle) => onChange({ edgeAngle })}
          />
        </>
      )}
    </div>
  );
}
