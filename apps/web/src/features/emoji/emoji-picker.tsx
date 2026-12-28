import { lazy, Suspense } from "react";
import type { EmojiPickerProps } from "./picker-tabs.tsx";

export type { EmojiPick } from "./emoji-items.ts";

const PickerTabs = lazy(() => import("./picker-tabs.tsx"));

export function EmojiPicker(props: EmojiPickerProps) {
	return (
		<div className="h-[22.875rem] w-[21.5rem] max-w-full">
			<Suspense>
				<PickerTabs {...props} />
			</Suspense>
		</div>
	);
}
