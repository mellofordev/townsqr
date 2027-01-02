import * as Outline from "@heroicons/react/24/outline";
import * as Solid from "@heroicons/react/24/solid";
import {
	type ComponentType,
	forwardRef,
	type ReactNode,
	type SVGProps,
} from "react";

export type IconWeight =
	| "thin"
	| "light"
	| "regular"
	| "bold"
	| "fill"
	| "duotone";

export type IconProps = Omit<SVGProps<SVGSVGElement>, "ref"> & {
	size?: number | string;
	weight?: IconWeight;
};

export type Icon = ComponentType<IconProps>;

type HeroIcon = ComponentType<SVGProps<SVGSVGElement>>;

const strokes: Record<IconWeight, number> = {
	thin: 1,
	light: 1.25,
	regular: 1.5,
	duotone: 1.5,
	bold: 2,
	fill: 1.5,
};

function hero(outline: HeroIcon, solid: HeroIcon, name: string): Icon {
	const Component = forwardRef<SVGSVGElement, IconProps>(
		({ size = "1em", weight = "regular", ...props }, ref) => {
			const Glyph = weight === "fill" ? solid : outline;
			return (
				<Glyph
					ref={ref}
					width={size}
					height={size}
					aria-hidden="true"
					{...(weight === "fill" ? {} : { strokeWidth: strokes[weight] })}
					{...props}
				/>
			);
		},
	);
	Component.displayName = name;
	return Component;
}

function drawn(name: string, children: ReactNode): Icon {
	const Component = forwardRef<SVGSVGElement, IconProps>(
		({ size = "1em", weight = "regular", ...props }, ref) => (
			<svg
				ref={ref}
				xmlns="http://www.w3.org/2000/svg"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth={strokes[weight]}
				strokeLinecap="round"
				strokeLinejoin="round"
				width={size}
				height={size}
				aria-hidden="true"
				data-slot="icon"
				{...props}
			>
				{children}
			</svg>
		),
	);
	Component.displayName = name;
	return Component;
}

export const AtIcon = hero(Outline.AtSymbolIcon, Solid.AtSymbolIcon, "AtIcon");
export const ArrowBendDownRightIcon = hero(
	Outline.ArrowTurnDownRightIcon,
	Solid.ArrowTurnDownRightIcon,
	"ArrowBendDownRightIcon",
);
export const ArrowBendUpLeftIcon = hero(
	Outline.ArrowUturnLeftIcon,
	Solid.ArrowUturnLeftIcon,
	"ArrowBendUpLeftIcon",
);
export const ArrowCounterClockwiseIcon = hero(
	Outline.ArrowPathIcon,
	Solid.ArrowPathIcon,
	"ArrowCounterClockwiseIcon",
);
export const ArrowDownIcon = hero(
	Outline.ArrowDownIcon,
	Solid.ArrowDownIcon,
	"ArrowDownIcon",
);
export const ArrowLeftIcon = hero(
	Outline.ArrowLeftIcon,
	Solid.ArrowLeftIcon,
	"ArrowLeftIcon",
);
export const ArrowSquareOutIcon = hero(
	Outline.ArrowTopRightOnSquareIcon,
	Solid.ArrowTopRightOnSquareIcon,
	"ArrowSquareOutIcon",
);
export const ArrowUpIcon = hero(
	Outline.ArrowUpIcon,
	Solid.ArrowUpIcon,
	"ArrowUpIcon",
);
export const ArrowUpRightIcon = hero(
	Outline.ArrowUpRightIcon,
	Solid.ArrowUpRightIcon,
	"ArrowUpRightIcon",
);
export const ArrowsInIcon = hero(
	Outline.ArrowsPointingInIcon,
	Solid.ArrowsPointingInIcon,
	"ArrowsInIcon",
);
export const ArrowsInSimpleIcon = ArrowsInIcon;
export const ArrowsOutIcon = hero(
	Outline.ArrowsPointingOutIcon,
	Solid.ArrowsPointingOutIcon,
	"ArrowsOutIcon",
);
export const ArrowsOutSimpleIcon = ArrowsOutIcon;
export const BellIcon = hero(Outline.BellIcon, Solid.BellIcon, "BellIcon");
export const BellRingingIcon = hero(
	Outline.BellAlertIcon,
	Solid.BellAlertIcon,
	"BellRingingIcon",
);
export const BellSlashIcon = hero(
	Outline.BellSlashIcon,
	Solid.BellSlashIcon,
	"BellSlashIcon",
);
export const BuildingsIcon = hero(
	Outline.BuildingOffice2Icon,
	Solid.BuildingOffice2Icon,
	"BuildingsIcon",
);
export const CameraIcon = hero(
	Outline.CameraIcon,
	Solid.CameraIcon,
	"CameraIcon",
);
export const CaretDownIcon = hero(
	Outline.ChevronDownIcon,
	Solid.ChevronDownIcon,
	"CaretDownIcon",
);
export const CaretLeftIcon = hero(
	Outline.ChevronLeftIcon,
	Solid.ChevronLeftIcon,
	"CaretLeftIcon",
);
export const CaretRightIcon = hero(
	Outline.ChevronRightIcon,
	Solid.ChevronRightIcon,
	"CaretRightIcon",
);
export const CaretUpDownIcon = hero(
	Outline.ChevronUpDownIcon,
	Solid.ChevronUpDownIcon,
	"CaretUpDownIcon",
);
export const ChatCircleDotsIcon = hero(
	Outline.ChatBubbleOvalLeftEllipsisIcon,
	Solid.ChatBubbleOvalLeftEllipsisIcon,
	"ChatCircleDotsIcon",
);
export const ChatCircleIcon = hero(
	Outline.ChatBubbleOvalLeftIcon,
	Solid.ChatBubbleOvalLeftIcon,
	"ChatCircleIcon",
);
export const CodeBlockIcon = hero(
	Outline.CodeBracketSquareIcon,
	Solid.CodeBracketSquareIcon,
	"CodeBlockIcon",
);
export const HeadingOneIcon = hero(
	Outline.H1Icon,
	Solid.H1Icon,
	"HeadingOneIcon",
);
export const HeadingTwoIcon = hero(
	Outline.H2Icon,
	Solid.H2Icon,
	"HeadingTwoIcon",
);
export const HeadingThreeIcon = hero(
	Outline.H3Icon,
	Solid.H3Icon,
	"HeadingThreeIcon",
);
export const ListBulletsIcon = hero(
	Outline.ListBulletIcon,
	Solid.ListBulletIcon,
	"ListBulletsIcon",
);
export const MinusIcon = hero(Outline.MinusIcon, Solid.MinusIcon, "MinusIcon");
export const ListNumbersIcon = hero(
	Outline.NumberedListIcon,
	Solid.NumberedListIcon,
	"ListNumbersIcon",
);
export const TextStrikethroughIcon = hero(
	Outline.StrikethroughIcon,
	Solid.StrikethroughIcon,
	"TextStrikethroughIcon",
);
export const ChatTextIcon = hero(
	Outline.ChatBubbleBottomCenterTextIcon,
	Solid.ChatBubbleBottomCenterTextIcon,
	"ChatTextIcon",
);
export const CheckCircleIcon = hero(
	Outline.CheckCircleIcon,
	Solid.CheckCircleIcon,
	"CheckCircleIcon",
);
export const CheckIcon = hero(Outline.CheckIcon, Solid.CheckIcon, "CheckIcon");
export const CodeIcon = hero(
	Outline.CodeBracketIcon,
	Solid.CodeBracketIcon,
	"CodeIcon",
);
export const CopyIcon = hero(
	Outline.Square2StackIcon,
	Solid.Square2StackIcon,
	"CopyIcon",
);
export const CpuIcon = hero(Outline.CpuChipIcon, Solid.CpuChipIcon, "CpuIcon");
export const CubeIcon = hero(Outline.CubeIcon, Solid.CubeIcon, "CubeIcon");
export const DotsThreeIcon = hero(
	Outline.EllipsisHorizontalIcon,
	Solid.EllipsisHorizontalIcon,
	"DotsThreeIcon",
);
export const DownloadSimpleIcon = hero(
	Outline.ArrowDownTrayIcon,
	Solid.ArrowDownTrayIcon,
	"DownloadSimpleIcon",
);
export const EyeIcon = hero(Outline.EyeIcon, Solid.EyeIcon, "EyeIcon");
export const FileArchiveIcon = hero(
	Outline.ArchiveBoxIcon,
	Solid.ArchiveBoxIcon,
	"FileArchiveIcon",
);
export const FileAudioIcon = hero(
	Outline.MusicalNoteIcon,
	Solid.MusicalNoteIcon,
	"FileAudioIcon",
);
export const FileIcon = hero(
	Outline.DocumentIcon,
	Solid.DocumentIcon,
	"FileIcon",
);
export const FilePdfIcon = hero(
	Outline.DocumentTextIcon,
	Solid.DocumentTextIcon,
	"FilePdfIcon",
);
export const FileTextIcon = hero(
	Outline.DocumentTextIcon,
	Solid.DocumentTextIcon,
	"FileTextIcon",
);
export const FolderSimpleIcon = hero(
	Outline.FolderIcon,
	Solid.FolderIcon,
	"FolderSimpleIcon",
);
export const GearSixIcon = hero(
	Outline.Cog6ToothIcon,
	Solid.Cog6ToothIcon,
	"GearSixIcon",
);
export const GraphIcon = hero(Outline.ShareIcon, Solid.ShareIcon, "GraphIcon");
export const HashIcon = hero(
	Outline.HashtagIcon,
	Solid.HashtagIcon,
	"HashIcon",
);
export const HouseIcon = hero(Outline.HomeIcon, Solid.HomeIcon, "HouseIcon");
export const ImageIcon = hero(Outline.PhotoIcon, Solid.PhotoIcon, "ImageIcon");
export const LinkSimpleIcon = hero(
	Outline.LinkIcon,
	Solid.LinkIcon,
	"LinkSimpleIcon",
);
export const LockSimpleIcon = hero(
	Outline.LockClosedIcon,
	Solid.LockClosedIcon,
	"LockSimpleIcon",
);
export const MagnifyingGlassIcon = hero(
	Outline.MagnifyingGlassIcon,
	Solid.MagnifyingGlassIcon,
	"MagnifyingGlassIcon",
);
export const MagnifyingGlassMinusIcon = hero(
	Outline.MagnifyingGlassMinusIcon,
	Solid.MagnifyingGlassMinusIcon,
	"MagnifyingGlassMinusIcon",
);
export const MagnifyingGlassPlusIcon = hero(
	Outline.MagnifyingGlassPlusIcon,
	Solid.MagnifyingGlassPlusIcon,
	"MagnifyingGlassPlusIcon",
);
export const MegaphoneIcon = hero(
	Outline.MegaphoneIcon,
	Solid.MegaphoneIcon,
	"MegaphoneIcon",
);
export const MicrophoneIcon = hero(
	Outline.MicrophoneIcon,
	Solid.MicrophoneIcon,
	"MicrophoneIcon",
);
export const MoonIcon = hero(Outline.MoonIcon, Solid.MoonIcon, "MoonIcon");
export const NewspaperIcon = hero(
	Outline.NewspaperIcon,
	Solid.NewspaperIcon,
	"NewspaperIcon",
);
export const NotePencilIcon = hero(
	Outline.PencilSquareIcon,
	Solid.PencilSquareIcon,
	"NotePencilIcon",
);
export const PaperclipIcon = hero(
	Outline.PaperClipIcon,
	Solid.PaperClipIcon,
	"PaperclipIcon",
);
export const PauseIcon = hero(Outline.PauseIcon, Solid.PauseIcon, "PauseIcon");
export const PhoneIcon = hero(Outline.PhoneIcon, Solid.PhoneIcon, "PhoneIcon");
export const PlayIcon = hero(Outline.PlayIcon, Solid.PlayIcon, "PlayIcon");
export const PlusIcon = hero(Outline.PlusIcon, Solid.PlusIcon, "PlusIcon");
export const RocketLaunchIcon = hero(
	Outline.RocketLaunchIcon,
	Solid.RocketLaunchIcon,
	"RocketLaunchIcon",
);
export const ShareFatIcon = hero(
	Outline.ArrowUturnRightIcon,
	Solid.ArrowUturnRightIcon,
	"ShareFatIcon",
);
export const SidebarSimpleIcon = hero(
	Outline.Bars3Icon,
	Solid.Bars3Icon,
	"SidebarSimpleIcon",
);
export const SignOutIcon = hero(
	Outline.ArrowRightStartOnRectangleIcon,
	Solid.ArrowRightStartOnRectangleIcon,
	"SignOutIcon",
);
export const SlidersHorizontalIcon = hero(
	Outline.AdjustmentsHorizontalIcon,
	Solid.AdjustmentsHorizontalIcon,
	"SlidersHorizontalIcon",
);
export const SmileyIcon = hero(
	Outline.FaceSmileIcon,
	Solid.FaceSmileIcon,
	"SmileyIcon",
);
export const SparkleIcon = hero(
	Outline.SparklesIcon,
	Solid.SparklesIcon,
	"SparkleIcon",
);
export const SpeakerHighIcon = hero(
	Outline.SpeakerWaveIcon,
	Solid.SpeakerWaveIcon,
	"SpeakerHighIcon",
);
export const SpeakerLowIcon = SpeakerHighIcon;
export const SpeakerSlashIcon = hero(
	Outline.SpeakerXMarkIcon,
	Solid.SpeakerXMarkIcon,
	"SpeakerSlashIcon",
);
export const SquaresFourIcon = hero(
	Outline.Squares2X2Icon,
	Solid.Squares2X2Icon,
	"SquaresFourIcon",
);
export const TagIcon = hero(Outline.TagIcon, Solid.TagIcon, "TagIcon");
export const TextBIcon = hero(Outline.BoldIcon, Solid.BoldIcon, "TextBIcon");
export const TextItalicIcon = hero(
	Outline.ItalicIcon,
	Solid.ItalicIcon,
	"TextItalicIcon",
);
export const TrashIcon = hero(Outline.TrashIcon, Solid.TrashIcon, "TrashIcon");
export const TrendUpIcon = hero(
	Outline.ArrowTrendingUpIcon,
	Solid.ArrowTrendingUpIcon,
	"TrendUpIcon",
);
export const UserCircleIcon = hero(
	Outline.UserCircleIcon,
	Solid.UserCircleIcon,
	"UserCircleIcon",
);
export const UserPlusIcon = hero(
	Outline.UserPlusIcon,
	Solid.UserPlusIcon,
	"UserPlusIcon",
);
export const UsersIcon = hero(Outline.UsersIcon, Solid.UsersIcon, "UsersIcon");
export const UsersThreeIcon = hero(
	Outline.UserGroupIcon,
	Solid.UserGroupIcon,
	"UsersThreeIcon",
);
export const VideoCameraIcon = hero(
	Outline.VideoCameraIcon,
	Solid.VideoCameraIcon,
	"VideoCameraIcon",
);
export const VideoCameraSlashIcon = hero(
	Outline.VideoCameraSlashIcon,
	Solid.VideoCameraSlashIcon,
	"VideoCameraSlashIcon",
);

export const XIcon = hero(Outline.XMarkIcon, Solid.XMarkIcon, "XIcon");

export const TownIcon = drawn(
	"TownIcon",
	<>
		<circle cx="12" cy="8.7" r="6.5" />
		<circle cx="15.81" cy="15.3" r="6.5" />
		<circle cx="8.19" cy="15.3" r="6.5" />
	</>,
);
export const MicrophoneSlashIcon = drawn(
	"MicrophoneSlashIcon",
	<path d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M15 8.25V4.5a3 3 0 1 0-6 0v1.5m0 4.5v2.25a3 3 0 0 0 4.8 2.4M3 3l18 18" />,
);
export const MonitorArrowUpIcon = drawn(
	"MonitorArrowUpIcon",
	<path d="M8.25 20.25h7.5M12 17.25v3M5.25 3.75h13.5A2.25 2.25 0 0 1 21 6v9a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 15V6a2.25 2.25 0 0 1 2.25-2.25ZM12 13.5v-6m0 0L9.75 9.75M12 7.5l2.25 2.25" />,
);
export const CircleNotchIcon = drawn(
	"CircleNotchIcon",
	<path d="M21 12a9 9 0 1 1-6.22-8.56" />,
);
export const PictureInPictureIcon = drawn(
	"PictureInPictureIcon",
	<>
		<path d="M21 11.25V6.75A2.25 2.25 0 0 0 18.75 4.5H5.25A2.25 2.25 0 0 0 3 6.75v10.5a2.25 2.25 0 0 0 2.25 2.25h5.25" />
		<rect x="13.5" y="13.5" width="7.5" height="6" rx="1.25" />
	</>,
);
export const QuotesIcon = drawn(
	"QuotesIcon",
	<path d="M4.5 5.25v13.5M9 7.5h10.5M9 12h10.5M9 16.5h6" />,
);
export const TextAaIcon = drawn(
	"TextAaIcon",
	<path d="M3 18.75 7.5 6l4.5 12.75M4.6 14.25h5.8M20.25 12.75v6m0-3a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />,
);
export const ChecksIcon = drawn(
	"ChecksIcon",
	<path d="m2.25 12.75 4.5 4.5 9-10.5M11.25 15.75l1.5 1.5 9-10.5" />,
);
