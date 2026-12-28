import {
	type ReactNode,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";

const reach = "1500px 0px";
const heights = new WeakMap<object, number>();

// Content far from the scroll viewport is unmounted and leaves its height
// behind, so a long list costs about as much memory as a short one.
export function NearViewport({
	viewport,
	source,
	className,
	children,
}: {
	viewport: RefObject<HTMLElement | null>;
	source: object;
	className?: string;
	children: () => ReactNode;
}) {
	const element = useRef<HTMLDivElement>(null);
	const [height, setHeight] = useState(() => heights.get(source));
	useEffect(() => {
		if (height !== undefined) heights.set(source, height);
		else heights.delete(source);
	}, [source, height]);
	useEffect(() => {
		const target = element.current;
		if (!target || typeof IntersectionObserver === "undefined") return;
		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries.at(-1);
				// A hidden list reports every item as out of view.
				if (!entry?.boundingClientRect.width) return;
				if (entry.isIntersecting) setHeight(undefined);
				else if (!target.contains(document.activeElement))
					setHeight(entry.boundingClientRect.height);
			},
			{ root: viewport.current, rootMargin: reach },
		);
		observer.observe(target);
		return () => observer.disconnect();
	}, [viewport]);
	return (
		<div ref={element} className={className} style={{ height }}>
			{height === undefined && children()}
		</div>
	);
}
