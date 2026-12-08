import * as enhancements from "./index";
import { useWalkMode } from "./hooks/useWalkMode";
import { useHoverTooltip } from "./hooks/useHoverTooltip";
import { useMarqueeSelection } from "./hooks/useMarqueeSelection";
import { useUndoStack } from "./hooks/useUndoStack";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useLoadingProgress } from "./hooks/useLoadingProgress";
import WalkModeHUD from "./components/WalkModeHUD";
import HoverTooltip from "./components/HoverTooltip";
import MarqueeOverlay from "./components/MarqueeOverlay";
import LayerVisibilityPanel, { buildDefaultLayers } from "./components/LayerVisibilityPanel";
import DualOpacitySliders from "./components/DualOpacitySliders";
import ClippingPanel from "./components/ClippingPanel";
import LoadingProgressBar from "./components/LoadingProgressBar";
import { playReveal, fadeGroup } from "./utils/revealAnimation";

const EXPECTED = {
  useWalkMode,
  useHoverTooltip,
  useMarqueeSelection,
  useUndoStack,
  useKeyboardShortcuts,
  useLoadingProgress,
  WalkModeHUD,
  HoverTooltip,
  MarqueeOverlay,
  LayerVisibilityPanel,
  buildDefaultLayers,
  DualOpacitySliders,
  ClippingPanel,
  LoadingProgressBar,
  playReveal,
  fadeGroup,
};

test("exports exactly the documented public API", () => {
  expect(Object.keys(enhancements).sort()).toEqual(Object.keys(EXPECTED).sort());
});

test.each(Object.keys(EXPECTED))("%s is re-exported from its source module", (name) => {
  expect(enhancements[name]).toBeDefined();
  expect(enhancements[name]).toBe(EXPECTED[name]);
});
