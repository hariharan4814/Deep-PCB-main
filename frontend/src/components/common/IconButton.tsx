import { forwardRef, type ReactNode } from "react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface IconButtonProps extends Omit<ButtonProps, "children" | "aria-label"> {
  /** Accessible name, also shown as the tooltip. */
  label: string;
  children: ReactNode;
}

/** Icon-only button with an accessible name and a tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, children, variant = "outline", size = "icon", type = "button", ...props }, ref) => (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* The span keeps the tooltip reachable while the button is disabled. */}
          <span className="inline-flex">
            <Button
              ref={ref}
              type={type}
              variant={variant}
              size={size}
              aria-label={label}
              {...props}
            >
              {children}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent className="bg-foreground text-background">{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
);
IconButton.displayName = "IconButton";
