import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { CircleNotchIcon } from "#/components/icons.tsx";
import { cn } from "#/lib/utils.ts";

const buttonVariants = cva(
	"group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent text-sm font-medium whitespace-nowrap ui-press outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
	{
		variants: {
			variant: {
				default: "ui-primary text-primary-foreground",
				outline: "ui-frosted text-foreground aria-expanded:text-foreground",
				secondary:
					"bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
				ghost:
					"hover:bg-foreground/[0.05] hover:text-foreground aria-expanded:bg-foreground/[0.05] aria-expanded:text-foreground",
				destructive:
					"bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
				link: "text-foreground underline-offset-4 hover:underline",
			},
			size: {
				default:
					"h-8 gap-1.5 px-3 pointer-coarse:h-10 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
				xs: "h-6 gap-1 px-2 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
				sm: "h-7 gap-1.5 px-2.5 pointer-coarse:h-9 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
				lg: "h-9 gap-2 px-4 text-md pointer-coarse:h-10 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
				icon: "size-8 pointer-coarse:size-10",
				"icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3.5",
				"icon-sm": "size-7 pointer-coarse:size-9",
				"icon-lg": "size-9 pointer-coarse:size-10",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

function Button({
	className,
	variant = "default",
	size = "default",
	loading,
	disabled,
	children,
	...props
}: ButtonPrimitive.Props &
	VariantProps<typeof buttonVariants> & {
		loading?: boolean;
	}) {
	return (
		<ButtonPrimitive
			data-slot="button"
			data-variant={variant}
			data-size={size}
			disabled={loading || disabled}
			aria-busy={loading || undefined}
			className={cn(
				buttonVariants({ variant, size }),
				loading !== undefined && "relative aria-busy:disabled:opacity-100",
				className,
			)}
			{...props}
		>
			{loading === undefined ? (
				children
			) : (
				<>
					<span className="inline-flex items-center gap-[inherit] transition-opacity duration-0 group-aria-busy/button:opacity-0 group-aria-busy/button:delay-200">
						{children}
					</span>
					{loading && (
						<CircleNotchIcon
							aria-hidden="true"
							weight="bold"
							className="absolute transition-opacity delay-200 duration-0 starting:opacity-0 motion-safe:animate-spin"
						/>
					)}
				</>
			)}
		</ButtonPrimitive>
	);
}

export { Button, buttonVariants };
