import kai from "./assets/people/kai.webp";
import leo from "./assets/people/leo.webp";
import maya from "./assets/people/maya.webp";

export const people = {
	maya: { name: "Maya Chen", image: maya.src },
	leo: { name: "Leo Park", image: leo.src },
	kai: { name: "Kai Ellis", image: kai.src },
};
export type Person = keyof typeof people;
