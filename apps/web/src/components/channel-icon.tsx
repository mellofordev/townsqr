import {
	AcademicCapIcon,
	BeakerIcon,
	BellIcon,
	BoltIcon,
	BookmarkIcon,
	BookOpenIcon,
	BriefcaseIcon,
	BugAntIcon,
	BuildingOfficeIcon,
	CakeIcon,
	CalendarIcon,
	CameraIcon,
	ChartBarIcon,
	ChartPieIcon,
	ChatBubbleLeftRightIcon,
	ClipboardDocumentListIcon,
	ClockIcon,
	CloudIcon,
	CodeBracketIcon,
	Cog6ToothIcon,
	CommandLineIcon,
	CpuChipIcon,
	CubeIcon,
	CurrencyDollarIcon,
	DocumentTextIcon,
	EyeIcon,
	FaceSmileIcon,
	FilmIcon,
	FireIcon,
	FlagIcon,
	FolderIcon,
	GiftIcon,
	GlobeAltIcon,
	HandThumbUpIcon,
	HeartIcon,
	HomeIcon,
	InboxIcon,
	KeyIcon,
	LifebuoyIcon,
	LightBulbIcon,
	MapIcon,
	MegaphoneIcon,
	MicrophoneIcon,
	MoonIcon,
	MusicalNoteIcon,
	NewspaperIcon,
	PaintBrushIcon,
	PencilIcon,
	PresentationChartLineIcon,
	PuzzlePieceIcon,
	RocketLaunchIcon,
	ScaleIcon,
	ServerIcon,
	ShieldCheckIcon,
	ShoppingBagIcon,
	SparklesIcon,
	StarIcon,
	SunIcon,
	SwatchIcon,
	TagIcon,
	TrophyIcon,
	TruckIcon,
	UserGroupIcon,
	WrenchScrewdriverIcon,
} from "@heroicons/react/24/solid";
import type {
	ChannelIconColor,
	ChannelIconName,
} from "@townsqr/contract/channel-icon";
import type { Channel } from "@townsqr/contract/workspace";
import type { ComponentType, SVGProps } from "react";
import {
	customEmojiSource,
	EmojiImage,
	useCustomEmoji,
} from "#/components/emoji.tsx";
import { HashIcon, LockSimpleIcon } from "#/components/icons.tsx";
import { cn } from "#/lib/utils.ts";

export const iconColors: Record<
	ChannelIconColor,
	{ text: string; swatch: string; label: string }
> = {
	gray: { text: "text-neutral-500", swatch: "bg-neutral-500", label: "Gray" },
	red: { text: "text-red-500", swatch: "bg-red-500", label: "Red" },
	orange: { text: "text-orange-500", swatch: "bg-orange-500", label: "Orange" },
	amber: { text: "text-amber-500", swatch: "bg-amber-500", label: "Amber" },
	green: { text: "text-green-600", swatch: "bg-green-600", label: "Green" },
	teal: { text: "text-teal-500", swatch: "bg-teal-500", label: "Teal" },
	blue: { text: "text-blue-500", swatch: "bg-blue-500", label: "Blue" },
	indigo: { text: "text-indigo-500", swatch: "bg-indigo-500", label: "Indigo" },
	violet: { text: "text-violet-500", swatch: "bg-violet-500", label: "Violet" },
	pink: { text: "text-pink-500", swatch: "bg-pink-500", label: "Pink" },
};

export const iconGlyphs: Record<
	ChannelIconName,
	ComponentType<SVGProps<SVGSVGElement>>
> = {
	megaphone: MegaphoneIcon,
	"rocket-launch": RocketLaunchIcon,
	"code-bracket": CodeBracketIcon,
	"command-line": CommandLineIcon,
	"paint-brush": PaintBrushIcon,
	swatch: SwatchIcon,
	"chart-bar": ChartBarIcon,
	"chart-pie": ChartPieIcon,
	"presentation-chart-line": PresentationChartLineIcon,
	"bug-ant": BugAntIcon,
	"book-open": BookOpenIcon,
	briefcase: BriefcaseIcon,
	"globe-alt": GlobeAltIcon,
	heart: HeartIcon,
	"light-bulb": LightBulbIcon,
	star: StarIcon,
	flag: FlagIcon,
	"user-group": UserGroupIcon,
	calendar: CalendarIcon,
	camera: CameraIcon,
	"musical-note": MusicalNoteIcon,
	cube: CubeIcon,
	sparkles: SparklesIcon,
	"wrench-screwdriver": WrenchScrewdriverIcon,
	beaker: BeakerIcon,
	"academic-cap": AcademicCapIcon,
	"chat-bubble-left-right": ChatBubbleLeftRightIcon,
	newspaper: NewspaperIcon,
	"building-office": BuildingOfficeIcon,
	trophy: TrophyIcon,
	fire: FireIcon,
	bolt: BoltIcon,
	"shield-check": ShieldCheckIcon,
	"currency-dollar": CurrencyDollarIcon,
	"shopping-bag": ShoppingBagIcon,
	truck: TruckIcon,
	gift: GiftIcon,
	cake: CakeIcon,
	"puzzle-piece": PuzzlePieceIcon,
	film: FilmIcon,
	microphone: MicrophoneIcon,
	home: HomeIcon,
	map: MapIcon,
	sun: SunIcon,
	moon: MoonIcon,
	cloud: CloudIcon,
	"cog-6-tooth": Cog6ToothIcon,
	"document-text": DocumentTextIcon,
	folder: FolderIcon,
	inbox: InboxIcon,
	bell: BellIcon,
	"face-smile": FaceSmileIcon,
	"hand-thumb-up": HandThumbUpIcon,
	lifebuoy: LifebuoyIcon,
	server: ServerIcon,
	"cpu-chip": CpuChipIcon,
	pencil: PencilIcon,
	tag: TagIcon,
	"clipboard-document-list": ClipboardDocumentListIcon,
	scale: ScaleIcon,
	key: KeyIcon,
	eye: EyeIcon,
	bookmark: BookmarkIcon,
	clock: ClockIcon,
};

export function ChannelIcon({
	channel,
	className,
}: {
	channel?: Channel;
	className?: string;
}) {
	const custom = useCustomEmoji();
	const icon = channel?.icon;
	const restricted = channel?.restricted && (
		<span className="sr-only">Restricted channel</span>
	);
	if (icon?.kind === "emoji")
		return (
			<>
				<EmojiImage id={icon.id} className={className} />
				{restricted}
			</>
		);
	const emoji = icon?.kind === "custom" ? custom.byId.get(icon.id) : undefined;
	if (
		icon?.kind === "custom" &&
		custom.workspaceId &&
		(emoji || !custom.loaded)
	)
		return (
			<>
				<img
					src={customEmojiSource(custom.workspaceId, icon.id)}
					alt={emoji ? `:${emoji.name}:` : ""}
					draggable={false}
					decoding="async"
					className={cn(
						"size-4 shrink-0 object-contain select-none",
						className,
					)}
				/>
				{restricted}
			</>
		);
	if (icon?.kind === "icon") {
		const Glyph = iconGlyphs[icon.name];
		return (
			<>
				<Glyph
					aria-hidden="true"
					data-tinted=""
					className={cn("size-4", className, iconColors[icon.color].text)}
				/>
				{restricted}
			</>
		);
	}
	return channel?.restricted ? (
		<>
			<LockSimpleIcon className={className} />
			{restricted}
		</>
	) : (
		<HashIcon className={className} />
	);
}
