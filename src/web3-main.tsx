import React from "react";
import { createRoot } from "react-dom/client";
import Web3Bento from "./Web3Bento";
import "./web3.css";

// 授权中心把真实统计通过 postMessage 推进来；组件挂载前后都能拿到
(function bindLicenseData() {
  let pending: unknown = null;
  (window as any).__LC_DASH_GET__ = () => pending;
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== "lc-dashboard-data") return;
    pending = e.data.data;
    window.dispatchEvent(new CustomEvent("lc-dashboard-data", { detail: pending }));
  });
})();

(function bindTheme() {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  let theme: "light" | "dark" = mq.matches ? "dark" : "light";
  const apply = () => {
    document.documentElement.setAttribute("data-w3-theme", theme);
    btn.textContent = theme === "dark" ? "\u2600" : "\u263E";
  };
  const btn = document.createElement("button");
  btn.className = "w3-theme-toggle";
  btn.setAttribute("aria-label", "切换明暗主题");
  btn.title = "切换明暗主题";
  btn.onclick = () => {
    theme = theme === "dark" ? "light" : "dark";
    apply();
  };
  mq.addEventListener("change", (e) => {
    theme = e.matches ? "dark" : "light";
    apply();
  });
  apply();
  document.body.appendChild(btn);
})();

// 单个瓦片出错时不要把整页打成空白：兜底展示错误信息，便于定位
class SafeBoundary extends React.Component<{ children: React.ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { err: e instanceof Error ? e.message : String(e) };
  }
  componentDidCatch(e: unknown) {
    console.error("[web3 dashboard]", e);
  }
  render() {
    if (this.state.err) {
      return <p style={{ padding: 24, fontSize: 13 }}>仪表盘渲染失败：{this.state.err}</p>;
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <div className="w3-stage">
      <SafeBoundary>
        <Web3Bento />
      </SafeBoundary>
    </div>
  </React.StrictMode>
);
