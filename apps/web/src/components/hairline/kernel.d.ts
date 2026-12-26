export type HairlineRead = { textContent: string | null };

export type HairlineHandle = {
	set: (value: number) => void;
	destroy: () => void;
};

export type HairlineFigure = {
	name: string;
	means: string;
	rules: number[];
	range: number[];
	tour: (number[] | null)[] | null;
	mount: (
		host: { stage: HTMLElement; svg: SVGSVGElement; read: HairlineRead },
		value: number,
	) => HairlineHandle;
};

export declare const HL: {
	inject: (root: Document | ShadowRoot) => void;
	mk: (
		tag: string,
		attrs: Record<string, string>,
		parent: Element,
	) => SVGSVGElement;
	[name: string]: unknown;
};
