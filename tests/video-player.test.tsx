// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { VideoPlayer } from "#/components/media/video-player.tsx";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

function clip(active: boolean, rect = { width: 1024, height: 768 }) {
	return (
		<VideoPlayer
			src="blob:sample"
			name="sample.mp4"
			rect={rect}
			active={active}
		/>
	);
}

test("portrait clips keep their height and give the controls a wide frame", () => {
	const { rerender } = render(clip(false, { width: 1440, height: 675 }));
	const video = screen.getByLabelText("sample.mp4");
	Object.defineProperties(video, {
		videoWidth: { value: 1080 },
		videoHeight: { value: 1920 },
	});
	fireEvent.loadedMetadata(video);
	const frame = screen.getByLabelText("Video player");
	expect(frame.style.width).toBe("1200px");
	expect(frame.style.height).toBe("675px");

	rerender(clip(false, { width: 390, height: 640 }));
	expect(frame.style.width).toBe("390px");
	expect(frame.style.height).toBe("640px");
});

test("only the current clip plays and handles shortcuts, leaving gallery navigation available", () => {
	const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
	const pause = vi
		.spyOn(HTMLMediaElement.prototype, "pause")
		.mockImplementation(() => {});
	const { rerender } = render(clip(false));
	const video = screen.getByLabelText("sample.mp4");
	expect.assert(video instanceof HTMLVideoElement);
	Object.defineProperty(video, "duration", { value: 120 });
	fireEvent.loadedMetadata(video);
	expect(screen.getByText("00:00")).toBeTruthy();
	expect(screen.getByText("−02:00")).toBeTruthy();
	expect(play).not.toHaveBeenCalled();
	rerender(clip(true));
	expect(play).toHaveBeenCalledOnce();
	fireEvent.keyDown(window, { key: "5" });
	expect(video.currentTime).toBe(60);
	fireEvent.keyDown(window, { key: "ArrowRight" });
	expect(video.currentTime).toBe(65);
	fireEvent.keyDown(window, { key: "ArrowLeft", shiftKey: true });
	expect(video.currentTime).toBe(65);
	fireEvent.change(screen.getByLabelText("Seek"), { target: { value: "90" } });
	expect(video.currentTime).toBe(90);
	expect(screen.getByText("01:30")).toBeTruthy();
	expect(screen.getByText("−00:30")).toBeTruthy();
	fireEvent.change(screen.getByLabelText("Playback speed"), {
		target: { value: "1.5" },
	});
	expect(video.playbackRate).toBe(1.5);
	fireEvent.keyDown(window, { key: "m" });
	expect(video.muted).toBe(true);
	rerender(clip(false));
	expect(pause).toHaveBeenCalledOnce();
	fireEvent.keyDown(window, { key: "ArrowLeft" });
	expect(video.currentTime).toBe(90);
});
