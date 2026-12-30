import type { Configuration } from "electron-builder";

export default {
	appId: "com.boywithacap.townsqr",
	productName: "Townsqr",
	electronVersion: "45.8.3",
	electronLanguages: ["en"],
	files: ["dist", "static", "package.json"],
	directories: { output: "release", buildResources: "build" },
	electronFuses: {
		runAsNode: false,
		enableNodeOptionsEnvironmentVariable: false,
		enableNodeCliInspectArguments: false,
		onlyLoadAppFromAsar: true,
	},
	mac: {
		icon: "build/icon.icon",
		category: "public.app-category.business",
		target: ["dmg", "zip"],
		hardenedRuntime: true,
		entitlements: "build/entitlements.plist",
		entitlementsInherit: "build/entitlements.plist",
		extendInfo: {
			NSCameraUsageDescription:
				"Townsqr uses your camera when you turn it on in a Town.",
			NSMicrophoneUsageDescription:
				"Townsqr uses your microphone when you join a Town.",
		},
	},
} satisfies Configuration;
