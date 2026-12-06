import "./polyfills";

// Dynamic import so polyfills.ts executes before App (and its Solana deps).
import("./App")
  .then(({ default: App }) => import("react-dom/client").then(({ createRoot }) => {
    const el = document.getElementById("root");
    if (!el) throw new Error("missing #root");
    return import("react").then(({ createElement, StrictMode }) => {
      createRoot(el).render(createElement(StrictMode, null, createElement(App)));
    });
  }))
  .catch((err) => {
    console.error("boot failed", err);
  });
