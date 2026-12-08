import { renderHook, act } from "@testing-library/react";
import * as THREE from "three";
import { useUndoStack } from "./useUndoStack";

const key = (init, target = window) => {
  const ev = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(ev);
  });
  return ev;
};

// A counter whose actions are reversible: each action adds `n`.
function counterAction(state, n, label) {
  return { label, redo: () => { state.value += n; }, undo: () => { state.value -= n; } };
}

describe("useUndoStack", () => {
  test("starts empty", () => {
    const { result } = renderHook(() => useUndoStack());
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.history).toEqual([]);
    expect(result.current.cursor).toBe(-1);
  });

  test("push executes redo immediately and records the entry", () => {
    const state = { value: 0 };
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push(counterAction(state, 5, "add 5")));
    expect(state.value).toBe(5);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.history).toHaveLength(1);
    expect(result.current.history[0].label).toBe("add 5");
    expect(typeof result.current.history[0].timestamp).toBe("number");
  });

  test("label defaults to 'Action'", () => {
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push({ undo: () => {} }));
    expect(result.current.history[0].label).toBe("Action");
  });

  test("undo/redo walk the cursor and invoke the right callbacks", () => {
    const state = { value: 0 };
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push(counterAction(state, 1)));
    act(() => result.current.push(counterAction(state, 10)));
    expect(state.value).toBe(11);

    act(() => result.current.undo());
    expect(state.value).toBe(1);
    expect(result.current.canRedo).toBe(true);
    expect(result.current.history).toHaveLength(1);

    act(() => result.current.undo());
    expect(state.value).toBe(0);
    expect(result.current.canUndo).toBe(false);

    // undo at the bottom is a no-op
    act(() => result.current.undo());
    expect(state.value).toBe(0);
    expect(result.current.cursor).toBe(-1);

    act(() => result.current.redo());
    act(() => result.current.redo());
    expect(state.value).toBe(11);
    expect(result.current.canRedo).toBe(false);

    // redo at the top is a no-op
    act(() => result.current.redo());
    expect(state.value).toBe(11);
    expect(result.current.cursor).toBe(1);
  });

  test("pushing after an undo discards the redo branch", () => {
    const state = { value: 0 };
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push(counterAction(state, 1, "a")));
    act(() => result.current.push(counterAction(state, 2, "b")));
    act(() => result.current.undo());
    act(() => result.current.push(counterAction(state, 100, "c")));
    expect(state.value).toBe(101);
    expect(result.current.history.map((h) => h.label)).toEqual(["a", "c"]);
    expect(result.current.canRedo).toBe(false);
  });

  test("respects maxSize by dropping the oldest entries", () => {
    const state = { value: 0 };
    const { result } = renderHook(() => useUndoStack(2));
    act(() => result.current.push(counterAction(state, 1, "a")));
    act(() => result.current.push(counterAction(state, 2, "b")));
    act(() => result.current.push(counterAction(state, 4, "c")));
    expect(result.current.history.map((h) => h.label)).toEqual(["b", "c"]);
    act(() => result.current.undo());
    act(() => result.current.undo());
    act(() => result.current.undo()); // nothing left
    expect(state.value).toBe(1); // "a" could not be undone
  });

  test("clear empties the stack", () => {
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push({ label: "x" }));
    act(() => result.current.clear());
    expect(result.current.history).toEqual([]);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  test("actions without undo/redo callbacks do not throw", () => {
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.push({ label: "noop" }));
    expect(() => act(() => result.current.undo())).not.toThrow();
    expect(() => act(() => result.current.redo())).not.toThrow();
  });

  test("pushVisibility toggles a mesh and restores its previous state", () => {
    const mesh = new THREE.Mesh();
    mesh.name = "Wall";
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.pushVisibility(mesh, false));
    expect(mesh.visible).toBe(false);
    expect(result.current.history[0].label).toBe("Hide Wall");
    act(() => result.current.undo());
    expect(mesh.visible).toBe(true);

    const unnamed = new THREE.Mesh();
    unnamed.visible = false;
    act(() => result.current.pushVisibility(unnamed, true));
    expect(result.current.history[0].label).toBe("Show object");
  });

  test("pushOpacity updates opacity/transparent and undo restores them", () => {
    const mat = new THREE.MeshBasicMaterial();
    const { result } = renderHook(() => useUndoStack());
    act(() => result.current.pushOpacity(mat, 0.25));
    expect(mat.opacity).toBe(0.25);
    expect(mat.transparent).toBe(true);
    expect(result.current.history[0].label).toBe("Opacity → 25%");
    act(() => result.current.undo());
    expect(mat.opacity).toBe(1);
    expect(mat.transparent).toBe(false);
  });

  describe("keyboard shortcuts", () => {
    function setup() {
      const state = { value: 0 };
      const hook = renderHook(() => useUndoStack());
      act(() => hook.result.current.push(counterAction(state, 1)));
      act(() => hook.result.current.push(counterAction(state, 2)));
      return { state, ...hook };
    }

    test("Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo", () => {
      const { state } = setup();
      const ev = key({ key: "z", ctrlKey: true });
      expect(ev.defaultPrevented).toBe(true);
      expect(state.value).toBe(1);
      key({ key: "Z", ctrlKey: true, shiftKey: true });
      expect(state.value).toBe(3);
      key({ key: "z", metaKey: true });
      expect(state.value).toBe(1);
      const ev2 = key({ key: "y", ctrlKey: true });
      expect(ev2.defaultPrevented).toBe(true);
      expect(state.value).toBe(3);
    });

    test("plain z and keys typed in form fields are ignored", () => {
      const { state } = setup();
      expect(key({ key: "z" }).defaultPrevented).toBe(false);
      for (const tag of ["input", "textarea", "select"]) {
        const el = document.createElement(tag);
        document.body.appendChild(el);
        key({ key: "z", ctrlKey: true }, el);
        el.remove();
      }
      expect(state.value).toBe(3);
    });

    test("listener is removed on unmount", () => {
      const { state, unmount } = setup();
      unmount();
      key({ key: "z", ctrlKey: true });
      expect(state.value).toBe(3);
    });
  });

  // Documents current behaviour: push() closes over the rendered cursor, so two
  // pushes in the same tick both truncate from the stale cursor and the first
  // entry is lost from history (its redo still ran).
  test("two pushes in the same act keep both entries", () => {
    const state = { value: 0 };
    const { result } = renderHook(() => useUndoStack());
    act(() => {
      result.current.push(counterAction(state, 1, "a"));
      result.current.push(counterAction(state, 2, "b"));
    });
    expect(state.value).toBe(3);
    expect(result.current.history.map((h) => h.label)).toEqual(["a", "b"]);
    act(() => {
      result.current.undo();
      result.current.undo();
    });
    expect(state.value).toBe(0);
    expect(result.current.canUndo).toBe(false);
  });
});
