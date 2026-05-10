import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import "./styles/tokens.css";
import "./styles/kit.css";
import Home from "./pages/Home";
import Session from "./pages/Session";
import Invite from "./pages/Invite";
import Party from "./pages/Party";
import Audit from "./pages/Audit";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/session/:sessionId" element={<Session />} />
        <Route path="/invite/:sessionId" element={<Invite />} />
        <Route path="/p/:sessionId" element={<Party />} />
        <Route path="/audit/:sessionId" element={<Audit />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
