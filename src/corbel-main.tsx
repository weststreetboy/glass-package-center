import React from "react";
import { createRoot } from "react-dom/client";
import CorbelCenter from "./CorbelCenter";
import "./corbel.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <CorbelCenter />
  </React.StrictMode>,
);
