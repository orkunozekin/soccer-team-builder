import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { type VariantProps, cva } from 'class-variance-authority'
import { ButtonSpinner } from '@/components/ui/button-spinner'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:translate-y-px active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-colors disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow hover:bg-primary/90',
        destructive:
          // Outlined so it never reads as the (solid red) primary action.
          'border border-flare/40 bg-transparent text-flare shadow-sm hover:bg-flare/10',
        outline:
          'border border-control bg-transparent shadow-sm hover:bg-accent hover:text-accent-foreground',
        secondary:
          'bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        // Below md every size reaches a 44px touch target; desktop keeps
        // its denser heights.
        default: 'h-9 min-h-11 px-4 py-2 md:min-h-0',
        sm: 'h-8 min-h-11 rounded-md px-3 text-sm md:min-h-0',
        lg: 'h-10 min-h-11 rounded-md px-8 md:min-h-0',
        icon: 'h-9 min-h-11 w-9 min-w-11 md:min-h-0 md:min-w-0',
        // Primary call to action (RSVP, sign in): condensed display type.
        hero: 'h-14 rounded-2xl px-6 font-display text-2xl font-black uppercase tracking-[0.04em] sm:h-[60px]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  loading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    const Comp = asChild ? Slot : 'button'
    const showSpinner = loading && !asChild
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        {...props}
      >
        {showSpinner ? <ButtonSpinner /> : children}
      </Comp>
    )
  }
)
Button.displayName = 'Button'

export { Button, buttonVariants }
