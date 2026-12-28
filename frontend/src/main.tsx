import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import App from "./App";
import LandingPage from "./LandingPage";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./index.css";

function ThemeBoot() {
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.getItem("mineview.theme") === "light" ? "light" : "dark";
  }, []);
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary title="MineView Cloud" retryLabel="Reload" onReset={() => window.location.reload()}>
      <BrowserRouter>
        <ThemeBoot />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/app" element={<App />} />
          <Route path="/share/:shareId" element={<App />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
