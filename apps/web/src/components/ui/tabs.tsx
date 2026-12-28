import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { buttonVariants } from "#/components/ui/button.tsx";
import { cn } from "#/lib/utils.ts";

export const Tabs = TabsPrimitive.Root;
export const TabsContent = TabsPrimitive.Panel;

export function TabsList({ className, ...props }: TabsPrimitive.List.Props) {
	return (
		<TabsPrimitive.List
			data-slot="tabs-list"
			className={cn("flex items-center gap-1", className)}
			{...props}
		/>
	);
}

export function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
	return (
		<TabsPrimitive.Tab
			data-slot="tabs-trigger"
			className={cn(
				buttonVariants({ variant: "ghost", size: "sm" }),
				"text-muted-foreground aria-selected:bg-foreground/[0.07] aria-selected:text-foreground",
				className,
			)}
			{...props}
		/>
	);
}
