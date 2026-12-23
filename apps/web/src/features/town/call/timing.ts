export const offerSpacing = 150;
export const playbackTimeout = 5000;

// A viewer can reach the publisher before the helpers reach that viewer.
// Leave time for the last offer, ICE setup and the next key frame.
export function firstFrameTimeout(participants: number) {
	return Math.max(playbackTimeout, (participants - 2) * offerSpacing + 2500);
}
