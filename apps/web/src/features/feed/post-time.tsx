const clock = new Intl.DateTimeFormat("en", {
	hour: "numeric",
	minute: "2-digit",
});
const timestamp = new Intl.DateTimeFormat("en", {
	dateStyle: "medium",
	timeStyle: "short",
});
const monthDay = new Intl.DateTimeFormat("en", {
	month: "short",
	day: "numeric",
});
const fullDate = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const calendar = new Intl.DateTimeFormat("en", {
	weekday: "long",
	month: "short",
	day: "numeric",
});

export function dayLabel(date: Date) {
	const today = new Date();
	if (date.toDateString() === today.toDateString()) return "Today";
	const yesterday = new Date(today);
	yesterday.setDate(today.getDate() - 1);
	if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
	return date.getFullYear() === today.getFullYear()
		? calendar.format(date)
		: date.toLocaleDateString("en", { dateStyle: "long" });
}

function relativeTime(date: Date) {
	const seconds = (Date.now() - date.getTime()) / 1000;
	if (seconds < 60) return "now";
	if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
	if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
	return date.getFullYear() === new Date().getFullYear()
		? monthDay.format(date)
		: fullDate.format(date);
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
	return (
		<>
			<time
				dateTime={date.toISOString()}
				title={timestamp.format(date)}
				suppressHydrationWarning
			>
				{timeOnly ? clock.format(date) : relativeTime(date)}
			</time>
			{editedAt && (
				<span title={`Edited ${timestamp.format(editedAt)}`}> · Edited</span>
			)}
		</>
	);
}

export function formatTimestamp(date: Date) {
	return [clock.format(date), fullDate.format(date)].join(" · ");
}
