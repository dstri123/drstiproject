import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  AddButton,
  CancelButton,
  DeleteButton,
  EditButton,
  SaveButton,
  SubmitButton,
  ViewButton,
} from "./action-buttons";

describe("action buttons", () => {
  test("AddButton renders default label, primary variant, and handles clicks", async () => {
    const onClick = jest.fn();
    render(<AddButton onClick={onClick} />);
    const btn = screen.getByRole("button", { name: "Add" });
    expect(btn).toHaveClass("bg-primary");
    expect(btn).toHaveAttribute("type", "button");
    await userEvent.click(btn);
    expect(onClick).toHaveBeenCalled();
  });

  test("custom label replaces default label", () => {
    render(<AddButton>Create Project</AddButton>);
    expect(screen.getByRole("button", { name: "Create Project" })).toBeInTheDocument();
  });

  test("SaveButton loading state disables the button", async () => {
    const onClick = jest.fn();
    render(<SaveButton loading onClick={onClick} />);
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });

  test("SubmitButton is type=submit and CancelButton is outline", () => {
    render(
      <>
        <SubmitButton />
        <CancelButton />
      </>,
    );
    expect(screen.getByRole("button", { name: "Submit" })).toHaveAttribute("type", "submit");
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveClass("border");
  });

  test("row actions are icon-only with accessible names by default", () => {
    render(
      <>
        <EditButton />
        <DeleteButton />
        <ViewButton />
      </>,
    );
    const del = screen.getByRole("button", { name: "Delete" });
    expect(del).toHaveAttribute("title", "Delete");
    expect(del).toHaveClass("h-8", "w-8", "hover:text-destructive");
    expect(del).not.toHaveTextContent("Delete");
    expect(screen.getByRole("button", { name: "Edit" })).toHaveClass("hover:bg-blue-50", "hover:text-blue-600");
    expect(screen.getByRole("button", { name: "View" })).toBeInTheDocument();
  });

  test("row actions with showLabel render text and labelled variant", () => {
    render(<DeleteButton showLabel>Remove</DeleteButton>);
    const btn = screen.getByRole("button", { name: "Remove" });
    expect(btn).toHaveTextContent("Remove");
    expect(btn).toHaveClass("bg-destructive");
  });

  test("custom aria-label is respected on icon-only buttons", () => {
    render(<DeleteButton aria-label="Delete project Alpha" />);
    expect(screen.getByRole("button", { name: "Delete project Alpha" })).toBeInTheDocument();
  });
});
