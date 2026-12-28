import { useNow } from "#/hooks/use-now.ts";

function formatter(options: Intl.DateTimeFormatOptions) {
	return new Intl.DateTimeFormat("en", options).format;
}

const clock = formatter({ hour: "numeric", minute: "2-digit" });
const monthDay = formatter({ month: "short", day: "numeric" });
const weekday = formatter({ weekday: "long", month: "short", day: "numeric" });
const fullDate = formatter({ dateStyle: "medium" });
export const timestamp = formatter({ dateStyle: "medium", timeStyle: "short" });

export function dayLabel(date: Date, today: string) {
	if (date.toDateString() === today) return "Today";
	const yesterday = new Date(today);
	yesterday.setDate(yesterday.getDate() - 1);
	if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
	return date.getFullYear() === new Date(today).getFullYear()
		? weekday(date)
		: fullDate(date);
}

function relativeTime(date: Date, now: number) {
	const minutes = Math.floor((now - date.getTime()) / 60_000);
	if (minutes < 1) return "now";
	if (minutes < 60) return `${minutes}m`;
	if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
	return date.getFullYear() === new Date(now).getFullYear()
		? monthDay(date)
		: fullDate(date);
}

export function PostTime({
	date,
	editedAt,
	timeOnly = false,
}: {
	date: Date;
	editedAt?: Date;
	timeOnly?: boolean;
}) {
	const label = useNow((now) =>
		timeOnly ? clock(date) : relativeTime(date, now),
	);
	return (
		<>
			<time dateTime={date.toISOString()} title={timestamp(date)}>
				{label}
			</time>
			{editedAt && (
				<span title={`Edited ${timestamp(editedAt)}`}> · Edited</span>
			)}
		</>
	);
}
