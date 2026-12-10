import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.tsx";
import "./index.css";
import { registerNativeOAuthDeepLinks } from "./lib/nativeOAuth";
import { bootstrapApp } from "./lib/bootstrap";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Application root is missing");

void bootstrapApp(
  registerNativeOAuthDeepLinks,
  () => {
    createRoot(rootElement).render(
      <HelmetProvider>
        <App />
      </HelmetProvider>
    );
  },
);
