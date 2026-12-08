import { fireEvent, render } from "@testing-library/react";
import { animate, stagger, utils } from "animejs";
import AnimeAnimation from "./AnimeAnimation";

// animejs v4 API: animate(targets, params), utils.set(targets, props), stagger().
jest.mock("animejs", () => ({
  animate: jest.fn(),
  stagger: jest.fn(),
  utils: { set: jest.fn() },
}));

let pauses;
beforeEach(() => {
  // CRA resets mock implementations before each test, so set them here.
  pauses = [];
  animate.mockImplementation(() => {
    const pause = jest.fn();
    pauses.push(pause);
    return { pause };
  });
  stagger.mockReturnValue("STAGGER");
});

function Page() {
  return (
    <>
      <img className="auth-logo" alt="logo" />
      <div className="auth-input">
        <input aria-label="email" />
      </div>
      <div className="auth-input">
        <textarea aria-label="notes" />
      </div>
      <div className="auth-button">
        <button>Go</button>
      </div>
      <AnimeAnimation />
    </>
  );
}

const lastCall = () => animate.mock.calls[animate.mock.calls.length - 1];

test("renders nothing itself", () => {
  const { container } = render(<AnimeAnimation />);
  expect(container).toBeEmptyDOMElement();
});

test("hides each auth element and animates it in on mount", () => {
  render(<AnimeAnimation />);
  const setTargets = utils.set.mock.calls.map((c) => c[0]);
  expect(setTargets).toEqual([
    ".auth-logo",
    ".auth-heading",
    ".auth-subtitle",
    ".auth-form-card",
    ".auth-input",
    ".auth-button",
    ".auth-footer",
    ".auth-bim-image",
  ]);
  for (const [, props] of utils.set.mock.calls) expect(props.opacity).toBe(0);
  // 8 entrance animations + 1 looping float on the BIM image
  expect(animate).toHaveBeenCalledTimes(9);
  expect(animate).toHaveBeenCalledWith(".auth-bim-image", expect.objectContaining({ loop: true, ease: "inOutSine" }));
  expect(animate).toHaveBeenCalledWith(".auth-logo", expect.objectContaining({ opacity: 1, ease: "outElastic(1, .6)" }));
  expect(stagger).toHaveBeenCalledWith(100, { start: 700 });
  expect(animate).toHaveBeenCalledWith(".auth-input", expect.objectContaining({ delay: "STAGGER" }));
  // v3 option names must not leak into v4 calls
  for (const [, params] of animate.mock.calls) {
    expect(params).not.toHaveProperty("targets");
    expect(params).not.toHaveProperty("easing");
  }
});

test("runs only once even if re-rendered", () => {
  const { rerender } = render(<AnimeAnimation />);
  rerender(<AnimeAnimation />);
  expect(animate).toHaveBeenCalledTimes(9);
});

test("logo scales up on hover and back on leave", () => {
  const { getByAltText } = render(<Page />);
  animate.mockClear();
  fireEvent.mouseEnter(getByAltText("logo"));
  expect(lastCall()).toEqual([".auth-logo", expect.objectContaining({ scale: 1.1 })]);
  fireEvent.mouseLeave(getByAltText("logo"));
  expect(lastCall()).toEqual([".auth-logo", expect.objectContaining({ scale: 1 })]);
});

test("focusing an input or textarea scales its wrapper", () => {
  const { getByLabelText } = render(<Page />);
  animate.mockClear();
  const email = getByLabelText("email");
  fireEvent.focus(email);
  expect(lastCall()).toEqual([email.parentElement, expect.objectContaining({ scale: 1.02 })]);
  fireEvent.blur(email);
  expect(lastCall()).toEqual([email.parentElement, expect.objectContaining({ scale: 1 })]);
  const notes = getByLabelText("notes");
  fireEvent.focus(notes);
  expect(lastCall()).toEqual([notes.parentElement, expect.objectContaining({ scale: 1.02 })]);
});

test("submit button scales on hover", () => {
  const { getByRole } = render(<Page />);
  animate.mockClear();
  const button = getByRole("button", { name: "Go" });
  fireEvent.mouseEnter(button);
  expect(lastCall()).toEqual([button, expect.objectContaining({ scale: 1.02 })]);
  fireEvent.mouseLeave(button);
  expect(lastCall()).toEqual([button, expect.objectContaining({ scale: 1 })]);
});

test("unmount removes listeners and pauses running animations", () => {
  // The logo outlives the component here, as it would if AnimeAnimation were
  // unmounted on its own; its hover handler must no longer fire.
  const logo = document.createElement("img");
  logo.className = "auth-logo";
  document.body.appendChild(logo);
  const { unmount } = render(<AnimeAnimation />);
  unmount();
  pauses.forEach((p) => expect(p).toHaveBeenCalled());
  animate.mockClear();
  fireEvent.mouseEnter(logo);
  expect(animate).not.toHaveBeenCalled();
  logo.remove();
});

test("uses the API the installed animejs (v4) actually exports", () => {
  const actual = jest.requireActual("animejs");
  expect(typeof actual.animate).toBe("function");
  expect(typeof actual.stagger).toBe("function");
  expect(typeof actual.utils.set).toBe("function");
});
