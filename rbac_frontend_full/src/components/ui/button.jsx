import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * The single source of truth for button styling across the app.
 *
 * Variants (pick by intent, never by colour):
 *   default      – primary action on a page/dialog (Save, Create, Add, Submit)
 *   secondary    – secondary filled action (Open, View)
 *   outline      – neutral action (Cancel, Back, Filter, Export)
 *   destructive  – irreversible action with a label (Delete, Remove)
 *   ghost        – low-emphasis / icon-only action (Edit in a table row)
 *   ghostDestructive – icon-only delete in a table row / list item
 *   ghostEdit    – icon-only edit in a table row / list item (light-blue hover)
 *   link         – inline text action
 *
 * Sizes: default (40px), sm (36px), lg (44px), icon (40px square), iconSm (32px square)
 *
 * Do NOT override colours with className (e.g. "bg-black text-white").
 * Use className only for layout (w-full, flex-1, mt-4 ...).
 * For common CRUD actions use the ready-made components in ./action-buttons.
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline:
          "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        ghostDestructive:
          "text-muted-foreground hover:bg-destructive/10 hover:text-destructive",
        ghostEdit: "text-muted-foreground hover:bg-blue-50 hover:text-blue-600",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
        iconSm: "h-8 w-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

const Button = React.forwardRef(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
