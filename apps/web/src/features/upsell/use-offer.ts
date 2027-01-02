import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

// Opens by itself on every visit to a page, also when its link is clicked
// again while it is already showing. Closing it lasts for that visit.
export function useOffer(automatic: boolean) {
	const router = useRouter();
	const [answer, setAnswer] = useState<boolean>();
	useEffect(
		() => router.subscribe("onBeforeLoad", () => setAnswer(undefined)),
		[router],
	);
	return { open: answer ?? automatic, onOpenChange: setAnswer };
}
