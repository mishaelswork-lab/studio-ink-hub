import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.tsx";
import "./index.css";
import { registerNativeOAuthDeepLinks } from "./lib/nativeOAuth";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Application root is missing");

// Register deep-link listeners before mounting so cold-start OAuth callbacks are not missed.
void registerNativeOAuthDeepLinks().catch((error) => {
  console.error("Failed to register native authentication deep links", error);
});

createRoot(rootElement).render(
  <HelmetProvider>
    <App />
  </HelmetProvider>
);
