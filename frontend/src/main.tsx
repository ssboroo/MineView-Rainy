import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import StudioAccess from "./StudioAccess";
import { ErrorBoundary } from "./components/ErrorBoundary";
import Landing from "./pages/Landing";
import "./index.css";

import Portal from "./Portal";
import { detectLang } from "./i18n";
document.documentElement.lang = detectLang()
document.documentElement.dataset.theme = localStorage.getItem("mineview.theme")==="light"?"light":"dark"
const host = location.hostname.split(".")[0]
const screens = {
  app: <StudioAccess/>,
  docs: <Portal site="docs"/>,
  admin: <StudioAccess><Portal site="admin"/></StudioAccess>,
  api: <StudioAccess><Portal site="api"/></StudioAccess>
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary title="MineView Rainy · Rainy Studio" retryLabel="Reload" onReset={() => window.location.reload()}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={Object.keys(screens).includes(host)?screens[host as keyof typeof screens]:<Landing />} />
          {Object.entries(screens).filter(([key])=>key!=="app").map(([key,page])=><Route key={key} path={"/"+key} element={page}/>)}
          <Route path="/app" element={<StudioAccess />} />
          <Route path="/share/:shareId" element={<StudioAccess />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
