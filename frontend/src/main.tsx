import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import StudioAccess from "./StudioAccess";
import { ErrorBoundary } from "./components/ErrorBoundary";
import Landing from "./pages/Landing";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary title="MineView Rainy · Rainy Studio" retryLabel="Reload" onReset={() => window.location.reload()}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/app" element={<StudioAccess />} />
          <Route path="/share/:shareId" element={<StudioAccess />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
