import "#/styles.css";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createAppRouter } from "#/router.tsx";

const element = document.getElementById("app");
if (!element) throw new Error("Missing #app element");
createRoot(element).render(
	<StrictMode>
		<RouterProvider router={createAppRouter()} />
	</StrictMode>,
);
