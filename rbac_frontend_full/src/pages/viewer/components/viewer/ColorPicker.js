import React, { useEffect, useRef, useState } from "react";

// Colour popover content: saturation/brightness area, hue bar, optional opacity
// bar, grey swatches and a hex field. Works with "#RRGGBB" / "#RRGGBBAA".

const SWATCHES = [
  "#FFFFFF", "#E3E3E3", "#C9C9C9", "#898989",
  "#5F5F5F", "#494949", "#383838", "#0F0F0F",
];

const byte = (v) => Math.round(v).toString(16).padStart(2, "0");

export function hexToHsva(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const a = hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: h * 60, s: max ? d / max : 0, v: max, a };
}

export function hsvaToHex({ h, s, v, a = 1 }) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  const rgb = `#${byte(f(5))}${byte(f(3))}${byte(f(1))}`;
  return (a < 1 ? rgb + byte(a * 255) : rgb).toUpperCase();
}

const clamp01 = (n) => Math.min(1, Math.max(0, n));

const knob = (left, top, background) => ({
  position: "absolute",
  left,
  top,
  width: 18,
  height: 18,
  transform: "translate(-50%, -50%)",
  borderRadius: "50%",
  border: "2px solid #fff",
  boxShadow: "0 0 2px rgba(0,0,0,0.6)",
  boxSizing: "border-box",
  background,
  pointerEvents: "none",
});

// Gradient bar driven by an invisible native range input (keyboard friendly).
function Bar({ label, value, max, background, knobColor, onChange }) {
  return (
    <div style={{ position: "relative", height: 8, borderRadius: 4, background, marginTop: 14 }}>
      <div style={knob(`${(value / max) * 100}%`, "50%", knobColor)} />
      <input
        type="range"
        aria-label={label}
        min={0}
        max={max}
        step="any"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          position: "absolute",
          left: -9,
          top: -6,
          width: "calc(100% + 18px)",
          height: 20,
          margin: 0,
          opacity: 0,
          cursor: "pointer",
        }}
      />
    </div>
  );
}

export default function ColorPicker({ value, onChange, alpha = false, palette }) {
  const [hsva, setHsva] = useState(() => hexToHsva(value));
  const [text, setText] = useState(value.toUpperCase());
  const areaRef = useRef(null);
  const emittedRef = useRef(value.toUpperCase());

  // Follow outside changes. Our own are skipped: greys and black carry no hue,
  // so re-reading them would make the hue knob jump back to red.
  useEffect(() => {
    if (value.toUpperCase() === emittedRef.current) return;
    emittedRef.current = value.toUpperCase();
    setHsva(hexToHsva(value));
    setText(value.toUpperCase());
  }, [value]);

  const emit = (hex) => {
    emittedRef.current = hex;
    setText(hex);
    onChange(hex);
  };
  const change = (patch) => {
    const next = { ...hsva, ...patch };
    setHsva(next);
    emit(hsvaToHex(next));
  };

  const pickFromArea = (e) => {
    const r = areaRef.current.getBoundingClientRect();
    if (!r.width || !r.height) return;
    change({
      s: clamp01((e.clientX - r.left) / r.width),
      v: 1 - clamp01((e.clientY - r.top) / r.height),
    });
  };
  const onAreaKey = (e) => {
    const step = {
      ArrowLeft: { s: clamp01(hsva.s - 0.02) },
      ArrowRight: { s: clamp01(hsva.s + 0.02) },
      ArrowUp: { v: clamp01(hsva.v + 0.02) },
      ArrowDown: { v: clamp01(hsva.v - 0.02) },
    }[e.key];
    if (!step) return;
    e.preventDefault();
    change(step);
  };

  const onText = (raw) => {
    setText(raw);
    const hex = `#${raw.trim().replace(/^#/, "")}`.toUpperCase();
    if (!(alpha ? /^#[0-9A-F]{6}([0-9A-F]{2})?$/ : /^#[0-9A-F]{6}$/).test(hex)) {
      return;
    }
    setHsva(hexToHsva(hex));
    emittedRef.current = hex;
    onChange(hex);
  };

  const opaque = hsvaToHex({ ...hsva, a: 1 });
  const hue = `hsl(${hsva.h}, 100%, 50%)`;

  return (
    <div style={{ width: 230 }}>
      <div
        ref={areaRef}
        role="slider"
        tabIndex={0}
        aria-label="Saturation and brightness"
        aria-valuenow={Math.round(hsva.v * 100)}
        aria-valuetext={`Saturation ${Math.round(hsva.s * 100)}%, brightness ${Math.round(hsva.v * 100)}%`}
        onKeyDown={onAreaKey}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          pickFromArea(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons & 1) pickFromArea(e);
        }}
        style={{
          position: "relative",
          height: 130,
          borderRadius: 3,
          cursor: "crosshair",
          touchAction: "none",
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), ${hue}`,
        }}
      >
        <div style={knob(`${hsva.s * 100}%`, `${(1 - hsva.v) * 100}%`, opaque)} />
      </div>
      <Bar
        label="Hue"
        value={hsva.h}
        max={360}
        knobColor={hue}
        background="linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)"
        onChange={(h) => change({ h: h % 360 })}
      />
      {alpha && (
        <Bar
          label="Opacity"
          value={hsva.a}
          max={1}
          knobColor={opaque}
          background={`linear-gradient(to right, transparent, ${opaque}), repeating-conic-gradient(#888 0% 25%, #ddd 0% 50%) 0 0 / 6px 6px`}
          onChange={(a) => change({ a })}
        />
      )}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            onClick={() => {
              setHsva({ ...hexToHsva(c), h: hsva.h });
              emit(c);
            }}
            style={{
              width: 23,
              height: 23,
              padding: 0,
              borderRadius: 3,
              border: "none",
              background: c,
              cursor: "pointer",
              boxShadow:
                text.toUpperCase() === c
                  ? "0 0 0 2px #a3a3a3"
                  : `0 0 0 1px ${palette.swatchBorder}`,
            }}
          />
        ))}
      </div>
      <input
        type="text"
        aria-label="Hex colour"
        value={text}
        maxLength={9}
        spellCheck={false}
        onChange={(e) => onText(e.target.value)}
        onBlur={() => setText(value.toUpperCase())}
        style={{
          width: "100%",
          boxSizing: "border-box",
          marginTop: 12,
          padding: "6px 8px",
          border: "none",
          outline: "none",
          background: palette.field,
          color: palette.text,
          fontSize: 12,
          letterSpacing: "0.03em",
        }}
      />
    </div>
  );
}
