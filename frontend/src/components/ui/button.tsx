import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40",
  {
    variants: {
      variant: {
        default: "bg-[var(--hover)] text-[var(--text)] hover:bg-[var(--hover)] border border-[var(--line)]",
        primary: "bg-amber-500 text-slate-950 hover:bg-amber-400",
        ghost: "text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]",
        active: "bg-amber-500/15 text-amber-600 border border-amber-400/40",
      },
      size: {
        default: "h-8 px-2.5",
        icon: "h-8 w-8",
        sm: "h-7 px-2",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
