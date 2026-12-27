import { act } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { toBody, toContent } from "@townsqr/contract/rich-text";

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
		editorOf(field).commands.setContent(toContent(text));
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

export function selectText(field: HTMLElement, text: string) {
	act(() => {
		const editor = editorOf(field);
		editor.commands.focus();
		editor.state.doc.descendants((node, pos) => {
			const at = node.text?.indexOf(text) ?? -1;
			if (at === -1) return;
			const from = pos + at;
			editor.commands.setTextSelection({ from, to: from + text.length });
		});
	});
}
