import { getCollection } from "astro:content";

export async function blogPosts() {
	const posts = await getCollection("blog");
	return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const published = new Intl.DateTimeFormat("en", {
	dateStyle: "long",
	timeZone: "UTC",
}).format;
