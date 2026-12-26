import { act } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { toBody, toContent } from "#/features/composer/rich-text.ts";

// ProseMirror measures selections, which jsdom does not lay out.
export function stubEditorLayout() {
	document.elementFromPoint ??= () => null;
	Range.prototype.getClientRects ??= () =>
		Object.assign([], { item: () => null }) as unknown as DOMRectList;
	Range.prototype.getBoundingClientRect ??= () => new DOMRect();
}

function editorOf(field: HTMLElement) {
	return (field as HTMLElement & { editor: Editor }).editor;
}

export function typeInto(field: HTMLElement, text: string) {
	act(() => {
		editorOf(field).commands.setContent(toContent(text, []));
	});
}

export function append(field: HTMLElement, text: string) {
	act(() => {
		editorOf(field).chain().focus("end").insertContent(text).run();
	});
}

export function draftOf(field: HTMLElement) {
	return toBody(editorOf(field).getJSON());
}
