import { renderToStaticMarkup } from "react-dom/server";
import Auth from "./Auth.jsx";
import { ThemeToggle } from "./Chrome.jsx";

// Used only by prerender.mjs at build time. The app replaces this HTML as soon as it starts.
export const html = renderToStaticMarkup(<Auth onAuthed={() => {}} tools={<ThemeToggle theme="light" onToggle={() => {}} />} />);
