import * as React from "react";
import {
  ArrowLeft,
  Download,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  SquarePen,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Standard action buttons. Every "Add", "Edit", "Delete", "Save", ... in the app
 * should use one of these so the same action always looks and behaves the same.
 *
 * Common props (all components):
 *   children  – custom label; falls back to the standard label
 *   loading   – shows a spinner, disables the button
 *   size      – passed to <Button> ("default" | "sm" | "lg")
 *   ...rest   – any <button> prop (onClick, disabled, type, className for layout)
 *
 * Row actions (EditButton / DeleteButton / ViewButton) are icon-only by default.
 * Pass `showLabel` to render them as labelled buttons (e.g. in a page header or card footer).
 */

function makeAction({ displayName, icon: Icon, label, variant, labelledVariant, type = "button" }) {
  const Component = React.forwardRef(
    ({ children, loading = false, disabled, showLabel, size, title, ...props }, ref) => {
      const iconOnly = showLabel === false;
      const text = children ?? label;
      const accessible = typeof text === "string" ? text : label;
      return (
        <Button
          ref={ref}
          type={type}
          variant={variant}
          size={iconOnly ? (size === "sm" ? "iconSm" : "icon") : size}
          disabled={disabled || loading}
          aria-busy={loading || undefined}
          title={title ?? (iconOnly ? accessible : undefined)}
          aria-label={iconOnly ? (props["aria-label"] ?? accessible) : props["aria-label"]}
          {...props}
        >
          {loading ? <Loader2 className="animate-spin" /> : Icon ? <Icon /> : null}
          {!iconOnly && text}
        </Button>
      );
    },
  );
  Component.displayName = displayName;
  return Component;
}

/** Row-level icon actions: icon-only unless `showLabel` is passed. */
function makeRowAction({ displayName, icon: Icon, label, iconVariant, labelVariant }) {
  const Labelled = makeAction({ displayName: `${displayName}Labelled`, icon: Icon, label, variant: labelVariant });
  const IconOnly = makeAction({ displayName: `${displayName}Icon`, icon: Icon, label, variant: iconVariant });
  const Component = React.forwardRef(({ showLabel = false, size = "sm", ...props }, ref) =>
    showLabel ? (
      <Labelled ref={ref} size={size} {...props} />
    ) : (
      <IconOnly ref={ref} showLabel={false} size={size} {...props} />
    ),
  );
  Component.displayName = displayName;
  return Component;
}

// ── Page / form level actions ────────────────────────────────────────────────
export const AddButton = makeAction({ displayName: "AddButton", icon: Plus, label: "Add", variant: "default" });
export const SaveButton = makeAction({ displayName: "SaveButton", icon: Save, label: "Save", variant: "default" });
export const SubmitButton = makeAction({ displayName: "SubmitButton", icon: null, label: "Submit", variant: "default", type: "submit" });
export const CancelButton = makeAction({ displayName: "CancelButton", icon: null, label: "Cancel", variant: "outline" });
export const BackButton = makeAction({ displayName: "BackButton", icon: ArrowLeft, label: "Back", variant: "ghost" });
export const CloseButton = makeAction({ displayName: "CloseButton", icon: X, label: "Close", variant: "ghost" });
export const RefreshButton = makeAction({ displayName: "RefreshButton", icon: RefreshCw, label: "Refresh", variant: "outline" });
export const DownloadButton = makeAction({ displayName: "DownloadButton", icon: Download, label: "Download", variant: "outline" });
export const UploadButton = makeAction({ displayName: "UploadButton", icon: Upload, label: "Upload", variant: "default" });

// ── Row / item level actions (icon-only by default) ──────────────────────────
export const EditButton = makeRowAction({ displayName: "EditButton", icon: SquarePen, label: "Edit", iconVariant: "ghostEdit", labelVariant: "outline" });
export const DeleteButton = makeRowAction({ displayName: "DeleteButton", icon: Trash2, label: "Delete", iconVariant: "ghostDestructive", labelVariant: "destructive" });
export const ViewButton = makeRowAction({ displayName: "ViewButton", icon: Eye, label: "View", iconVariant: "ghost", labelVariant: "secondary" });
