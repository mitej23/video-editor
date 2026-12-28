import "@fontsource-variable/geist";
import "@fontsource/eb-garamond/700.css";
import "@fontsource/playfair-display/700.css";
import "@fontsource/archivo-black/400.css";
import "@fontsource/libre-caslon-condensed/latin-400.css";
import "@fontsource/outfit/500.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/700.css";
import round from "@fontsource/comfortaa/files/comfortaa-latin-700-normal.woff2?url";
import script from "@fontsource/ballet/files/ballet-latin-400-normal.woff2?url";
import wide from "@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2?url";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./theme.css";

for (const [name, file, weight] of [["Trip Script", script, "400"], ["Trip Round", round, "700"]]) new FontFace(name, `url(${file})`, { weight }).load().then((f) => document.fonts.add(f), () => {});
new FontFace("Trip Wide", `url(${wide})`, { weight: "100 900", stretch: "62% 125%" }).load().then((f) => document.fonts.add(f), () => {});
createRoot(document.getElementById("root")!).render(<TooltipProvider delayDuration={450}><App /></TooltipProvider>);
