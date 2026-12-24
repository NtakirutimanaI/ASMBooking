import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import { applyTheme, savedTheme } from "./theme";

// Set before the first paint so the page never flashes the wrong colours.
applyTheme(savedTheme());

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
