"use client";
/**
 * Corbel 风格的套件中心。
 * 设计语言与组件骨架来自 Corbel（Code and Chill 的免费销售仪表盘组件），
 * 这里按套件中心的数据模型重写：概览仪表盘 / 套件列表与详情抽屉 / 上传 / 站点设置。
 */

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from "motion/react";
import {
  AlertCircle,
  ArrowRight,
  ArrowUp,
  Bell,
  Check,
  CircleHelp,
  Clock,
  Copy,
  Cpu,
  Download,
  FileArchive,
  FolderOpen,
  Hammer,
  Image as ImageIcon,
  Info,
  Layers,
  Loader2,
  Lock,
  Moon,
  Package,
  Pencil,
  Power,
  PowerOff,
  RotateCcw,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  TriangleAlert,
  UploadCloud,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { PACKAGES, SOURCE, type Pkg } from "./packages.data";
import DoodleCrewFooter, { type FooterAction, type FooterColumn } from "./DoodleCrewFooter";
import { MODEL_ARCHS, MODEL_GROUPS } from "./models.data";
import {
  buildSpk,
  iconFromImage,
  makeInfo,
  placeholderIcon,
  readPayloadFiles,
  type StudioConfig,
  type StudioFile,
  type StudioIcons,
} from "./spkBuilder";

/* ── 类型与常量 ─────────────────────────────────────────────────────────── */
export type Palette = "pastel" | "mono" | "ocean" | "sage";
type Theme = "light" | "dark";
type View = "overview" | "packages" | "studio" | "models" | "about" | "settings";
type TopTab = "overview" | "packages" | "studio" | "models";
type Scope = "all" | "online" | "local";

const ARCHS = ["x86_64", "armv8", "noarch"] as const;
const SCOPES: { id: Scope; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "online", label: "已上线" },
  { id: "local", label: "本地导入" },
];
const PREFS_KEY = "gpc_corbel_prefs";
const SITE_NAME_KEY = "gpc_site_name";
const SOURCE_KEY = "wb_gpc_source_url";
const LOGO_KEY = "gpc_site_logo";
const ADMIN_KEY = "gpc_admin_profile";

type AdminProfile = {
  avatar: string;
  username: string;
  displayName: string;
  role: string;
  email: string;
};
const DEFAULT_ADMIN: AdminProfile = {
  avatar: "",
  username: "admin",
  displayName: "管理员",
  role: "系统管理员",
  email: "",
};
function loadAdminProfile(): AdminProfile {
  try {
    const raw = window.localStorage.getItem(ADMIN_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<AdminProfile> | null;
      if (saved && typeof saved === "object") {
        return {
          avatar: typeof saved.avatar === "string" && saved.avatar.startsWith("data:image/") ? saved.avatar : "",
          username: typeof saved.username === "string" && saved.username.trim() ? saved.username.trim() : DEFAULT_ADMIN.username,
          displayName: typeof saved.displayName === "string" && saved.displayName.trim() ? saved.displayName.trim() : DEFAULT_ADMIN.displayName,
          role: typeof saved.role === "string" && saved.role.trim() ? saved.role.trim() : DEFAULT_ADMIN.role,
          email: typeof saved.email === "string" ? saved.email.trim() : "",
        };
      }
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_ADMIN };
}

const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
const IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];
const BACK: [number, number, number, number] = [0.22, 1, 0.36, 1];

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (n: number, d = 0) => `${(n * 100).toFixed(d)}%`;
const fmtBytes = (n: number) =>
  n >= 1024 * 1024 * 1024
    ? `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
    : n >= 1024 * 1024
      ? `${(n / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(n / 1024))} KB`;
const fmtBytes2 = (n: number) =>
  n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`;
const fillY = (v: number, max: number) => (1 - Math.min(1, v / max)) * 100;

function niceMax(bytes: number) {
  const mb = (bytes / 1048576) * 1.08;
  const step = [1, 2, 5, 10, 15, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => s * 4 >= mb) ?? Math.ceil(mb / 4);
  return step * 4 * 1048576;
}

function healthScore(pkgs: Pkg[]) {
  if (!pkgs.length) return 0;
  const n = pkgs.length;
  const online = pkgs.filter((p) => p.online !== false).length / n;
  const meta = pkgs.filter((p) => p.icon && p.desc && p.long && p.v && p.dsm).length / n;
  const cover = Math.min(1, new Set(pkgs.flatMap((p) => p.arch)).size / 3);
  return Math.round(online * 40 + meta * 30 + cover * 20 + 10);
}
function healthNote(score: number): [string, string] {
  if (score >= 90) return ["仓库状态良好", "上线率、元数据与架构覆盖均达标，可直接作为 DSM 套件来源。"];
  if (score >= 75) return ["还有优化空间", "部分套件缺少图标或描述，或存在下线项；补全后健康度会更高。"];
  return ["需要关注", "存在较多下线套件或元数据缺失，建议先处理再对外提供来源。"];
}

function normalizeSourceUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value) ? value : `http://${value}`;
  try {
    const u = new URL(candidate);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
}
function currentSiteUrl(): string {
  try {
    const u = new URL(window.location.href);
    if (u.protocol === "http:" || u.protocol === "https:") {
      const path = u.pathname.replace(/\/(corbel|index)\.html$/i, "").replace(/\/+$/, "");
      return `${u.origin}${path}/`;
    }
  } catch {
    /* ignore */
  }
  return "";
}
const defaultSource = () => currentSiteUrl() || SOURCE.url;

/* ── SPK 本地解析：从 .spk（tar / tar.gz）提取图标 ──────────────────────── */
type TarEntry = { name: string; data: Uint8Array };

async function inflateIfGzip(u8: Uint8Array): Promise<Uint8Array> {
  if (u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b && typeof DecompressionStream !== "undefined") {
    try {
      const stream = new Blob([u8 as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      /* 解压失败按原样继续 */
    }
  }
  return u8;
}

function readTar(u8: Uint8Array): TarEntry[] {
  const out: TarEntry[] = [];
  const dec = new TextDecoder();
  const field = (h: Uint8Array, from: number, len: number) => dec.decode(h.subarray(from, from + len)).replace(/\0[\s\S]*$/, "");
  let off = 0;
  let longName = "";
  let paxPath = "";
  while (off + 512 <= u8.length) {
    const h = u8.subarray(off, off + 512);
    let blank = true;
    for (let i = 0; i < 512; i++) {
      if (h[i] !== 0) {
        blank = false;
        break;
      }
    }
    if (blank) break;
    let name = field(h, 0, 100);
    const prefix = field(h, 345, 155);
    if (prefix) name = `${prefix}/${name}`;
    const rawSize = field(h, 124, 12).trim();
    let size = parseInt(rawSize, 8);
    if (!Number.isFinite(size) || size < 0) {
      size = 0;
      for (let i = 1; i < 12; i++) size = size * 256 + h[124 + i];
    }
    const type = String.fromCharCode(h[156] || 48);
    const start = off + 512;
    const data = u8.subarray(start, Math.min(start + size, u8.length));
    if (type === "L") longName = dec.decode(data).replace(/\0+$/, "");
    else if (type === "x") {
      const m = /(?:^|\n)\d+ path=([^\n]+)\n/.exec(dec.decode(data));
      if (m) paxPath = m[1];
    } else if (type === "0" || type === "\0" || type === "7") {
      out.push({ name: paxPath || longName || name, data });
      longName = "";
      paxPath = "";
    }
    off = start + Math.ceil(size / 512) * 512;
  }
  return out;
}

function parseInfoText(text: string): Record<string, string> {
  const info: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq < 1) continue;
    let v = t.slice(eq + 1).trim();
    if (v.length >= 2 && v[0] === v[v.length - 1] && (v[0] === '"' || v[0] === "'")) v = v.slice(1, -1);
    info[t.slice(0, eq).trim()] = v;
  }
  return info;
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngDataUri(blob: Uint8Array): string {
  if (blob.length < 8 || PNG_MAGIC.some((b, i) => blob[i] !== b)) return "";
  let bin = "";
  for (let i = 0; i < blob.length; i += 0x8000) bin += String.fromCharCode(...blob.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(bin)}`;
}

function pickSpkIcon(entries: TarEntry[], info: Record<string, string>): string {
  const icons = entries.filter((e) => /icon.*\.png$/i.test(e.name) && e.data.length > 8);
  icons.sort((a, b) => {
    const rank = (n: string) => (/(^|\D)256(\D|$)/.test(n) ? 0 : 1);
    return rank(a.name) - rank(b.name) || b.data.length - a.data.length;
  });
  for (const e of icons) {
    const uri = pngDataUri(e.data);
    if (uri) return uri;
  }
  for (const key of ["package_icon_256", "package_icon"]) {
    const b64 = (info[key] || "").replace(/\s+/g, "");
    if (!b64) continue;
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const uri = pngDataUri(bytes);
      if (uri) return uri;
    } catch {
      /* 非法 base64 忽略 */
    }
  }
  return "";
}

/** 列表/详情展示的发布日期（YYYY-MM-DD）：优先数据里的 released，其次服务端 addedAt。 */
function spkReleased(p: Pkg): string {
  const r = (p.released || "").trim();
  if (r) return r;
  const a = (p.addedAt || "").trim();
  return a ? a.slice(0, 10) : "";
}

/** 把文件时间戳格式化为 YYYY-MM-DD（本地时区）。 */
function fmtSpkDate(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return "";
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const SPK_ARCH_ORDER: Record<string, number> = { x86_64: 0, armv8: 1, noarch: 2 };
const SPK_CATEGORY_KEYWORDS: [string, string[]][] = [
  ["多媒体", ["media", "photo", "video", "emby", "plex", "music", "transcode"]],
  ["网络", ["sync", "vpn", "proxy", "dns", "torrent", "download", "tailscale", "wireguard", "reverse", "dddn", "ddns"]],
  ["工具", ["tool", "util", "sspks", "repo", "center", "manager", "dashboard", "panel", "nav"]],
  ["系统", ["docker", "container", "backup", "storage", "system", "hyper", "virtual"]],
  ["安全", ["vault", "warden", "password", "security", "auth", "firewall"]],
  ["开发", ["node", "python", "php", "dev", "code", "git"]],
];

/** 与 server/app.py 的 norm_arch 保持一致：把 DSM 平台列表归一为 x86_64 / armv8 / noarch。 */
function normSpkArch(raw: string): string[] {
  const value = (raw || "").trim();
  if (!value || value.toLowerCase() === "noarch") return ["noarch"];
  const out = new Set<string>();
  for (const tok of value.split(/[\s,]+/)) {
    const t = tok.toLowerCase();
    if (!t) continue;
    if (t === "noarch") out.add("noarch");
    else if (["x86_64", "x86", "amd64", "i686"].includes(t) || t.includes("apollolake") || t.includes("avoton") || t.includes("geminilake")) out.add("x86_64");
    else if (["armv8", "aarch64", "arm64"].includes(t) || t.includes("rtd1296") || t.includes("armada38x") || t.includes("alpine")) out.add("armv8");
    else if (["armv7", "armada370", "armada375", "armada38x"].includes(t)) out.add("armv8");
  }
  if (!out.size) out.add("noarch");
  return [...out].sort((a, b) => (SPK_ARCH_ORDER[a] ?? 9) - (SPK_ARCH_ORDER[b] ?? 9));
}

/** 与 server/app.py 的 infer_cat 保持一致：按名称与描述关键词推断分类。 */
function inferSpkCat(name: string, desc: string): string {
  const blob = `${name} ${desc}`.toLowerCase();
  for (const [cat, keys] of SPK_CATEGORY_KEYWORDS) {
    if (keys.some((k) => blob.includes(k))) return cat;
  }
  return "工具";
}

type SpkMeta = { icon: string; info: Record<string, string> };

async function readSpkMeta(file: File): Promise<SpkMeta> {
  try {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const isGz = head[0] === 0x1f && head[1] === 0x8b;
    const full = new Uint8Array(await file.arrayBuffer());
    const entries = readTar(isGz ? await inflateIfGzip(full) : full);
    const infoEntry = entries.find((e) => e.name === "INFO" || e.name.endsWith("/INFO"));
    const info = infoEntry ? parseInfoText(new TextDecoder().decode(infoEntry.data)) : {};
    const icon = pickSpkIcon(entries, info);
    if (icon || infoEntry) return { icon, info };
    // 少数包把 INFO 放在 package.tgz 里，图标以 INFO 内嵌 base64 为准
    const inner = entries.find((e) => e.name.endsWith("package.tgz"));
    if (!inner) return { icon: "", info };
    const innerEntries = readTar(await inflateIfGzip(inner.data));
    const ie = innerEntries.find((e) => e.name === "INFO" || e.name.endsWith("/INFO"));
    if (!ie) return { icon: "", info };
    const innerInfo = parseInfoText(new TextDecoder().decode(ie.data));
    return { icon: pickSpkIcon([], innerInfo), info: innerInfo };
  } catch {
    return { icon: "", info: {} };
  }
}

function readPrefs(): { theme: Theme; palette: Palette } {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<{ theme: string; palette: string }>;
      const theme: Theme = v.theme === "dark" ? "dark" : v.theme === "light" ? "light" : window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      const palette: Palette = v.palette === "mono" || v.palette === "ocean" || v.palette === "sage" ? v.palette : "pastel";
      return { theme, palette };
    }
  } catch {
    /* ignore */
  }
  const dark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  return { theme: dark ? "dark" : "light", palette: "pastel" };
}

/* ── 样式：Corbel 的令牌体系（明暗主题 + 四套配色）与组件样式 ─────────────── */
const STYLE = `
.cb{
  --cb-bg:#e6ecef;--cb-mesh-a:#bcd9f2;--cb-mesh-b:#bfe6d6;--cb-mesh-c:#f6cfc7;
  --cb-glass:rgba(255,255,255,.5);--cb-glass-2:rgba(255,255,255,.66);--cb-glass-3:rgba(255,255,255,.86);--cb-rim:rgba(255,255,255,.82);
  --cb-float:#fbfcfd;--cb-surface:#fbfcfd;--cb-surface-2:rgba(255,255,255,.55);
  --cb-well:rgba(20,32,42,.06);--cb-line:rgba(20,32,42,.09);--cb-line-2:rgba(20,32,42,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.7) inset,0 24px 48px -30px rgba(28,60,82,.3);
  --cb-shadow-pop:0 24px 60px -18px rgba(20,40,56,.34),0 2px 6px rgba(20,40,56,.08);
  --cb-text:#14202a;--cb-muted:#4c5a65;--cb-faint:#5f6d78;
  --cb-primary:#2a6f9a;--cb-primary-2:#8ec3ea;--cb-primary-ink:#1d5578;--cb-primary-soft:#d6e8f5;
  --cb-pill:#14202a;--cb-on-pill:#f3f7f8;--cb-dock:#14202a;--cb-on-dock:#f3f7f8;
  --cb-sky:#a9d2f1;--cb-mint:#a7e1ca;--cb-coral:#f6b4a3;--cb-lemon:#f1e08f;
  --cb-ocean:#1f4d6a;--cb-oc-1:#a9d2f1;--cb-oc-2:#a7e1ca;--cb-oc-3:#f1e08f;--cb-sat:1;
  --cb-c1:#2a6f9a;--cb-c2:#8ec3ea;--cb-c3:#2f9a7e;--cb-c4:#df7659;--cb-c5:#cf9426;
  --cb-hatch:rgba(42,111,154,.22);--cb-hatch-bg:rgba(42,111,154,.05);
  --cb-heat-0:#e3ebef;--cb-heat-1:#cbe1f0;--cb-heat-2:#98c5e5;--cb-heat-3:#5a9bc8;--cb-heat-4:#2a6f9a;
  --cb-up:#22735c;--cb-up-soft:#d5eee4;--cb-down:#b1412a;--cb-down-soft:#f8e1da;
  --cb-warn:#85580a;--cb-warn-soft:#f5ead2;--cb-sea:#1b6e78;--cb-sea-soft:#d3ecee;
  color-scheme:light;color:var(--cb-text);background:var(--cb-bg);
  font-family:'Urbanist','Avenir Next','Avenir','Segoe UI Variable Display','Segoe UI','PingFang SC','Microsoft YaHei','Helvetica Neue',ui-sans-serif,system-ui,-apple-system,sans-serif;
  font-size:14px;font-weight:500;line-height:1.45;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;
}
.cb[data-theme="dark"]{
  --cb-bg:#0c1216;--cb-mesh-a:rgba(70,140,200,.32);--cb-mesh-b:rgba(46,160,128,.24);--cb-mesh-c:rgba(230,120,95,.15);
  --cb-glass:rgba(255,255,255,.05);--cb-glass-2:rgba(255,255,255,.085);--cb-glass-3:#1d272e;--cb-rim:rgba(255,255,255,.075);
  --cb-float:#1a242b;--cb-surface:#172129;--cb-surface-2:rgba(255,255,255,.06);
  --cb-well:rgba(255,255,255,.065);--cb-line:rgba(255,255,255,.085);--cb-line-2:rgba(255,255,255,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 24px 48px -30px rgba(0,0,0,.7);
  --cb-shadow-pop:0 24px 60px -18px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.08);
  --cb-text:#e8eef1;--cb-muted:#a7b3bb;--cb-faint:#8d9aa3;
  --cb-primary:#79b6e3;--cb-primary-2:#a9d2f1;--cb-primary-ink:#a9d2f1;--cb-primary-soft:rgba(121,182,227,.15);
  --cb-pill:#e8eef1;--cb-on-pill:#0f171c;--cb-dock:rgba(255,255,255,.08);--cb-on-dock:#e8eef1;--cb-ocean:#24597a;
  --cb-c1:#79b6e3;--cb-c2:#b8daf3;--cb-c3:#5fcaa8;--cb-c4:#f09a82;--cb-c5:#e7b552;
  --cb-hatch:rgba(140,195,235,.26);--cb-hatch-bg:rgba(140,195,235,.06);
  --cb-heat-0:#172128;--cb-heat-1:#1d3a50;--cb-heat-2:#27597b;--cb-heat-3:#3e83b4;--cb-heat-4:#8ec3ea;
  --cb-up:#6fd3b0;--cb-up-soft:rgba(111,211,176,.13);--cb-down:#f2937c;--cb-down-soft:rgba(242,147,124,.13);
  --cb-warn:#e8bd62;--cb-warn-soft:rgba(232,189,98,.13);--cb-sea:#6ccbd3;--cb-sea-soft:rgba(108,203,211,.13);
  color-scheme:dark;
}
.cb[data-palette="mono"]{
  --cb-bg:#efefed;--cb-mesh-a:#e1e1de;--cb-mesh-b:#f9f9f7;--cb-mesh-c:#e6e6e3;
  --cb-glass:rgba(255,255,255,.64);--cb-glass-2:rgba(255,255,255,.78);--cb-glass-3:rgba(255,255,255,.94);--cb-rim:rgba(255,255,255,.92);
  --cb-float:#fcfcfb;--cb-surface:#fcfcfb;
  --cb-well:rgba(17,17,17,.06);--cb-line:rgba(17,17,17,.09);--cb-line-2:rgba(17,17,17,.17);
  --cb-shadow:0 1px 0 rgba(255,255,255,.8) inset,0 22px 44px -30px rgba(0,0,0,.22);
  --cb-text:#121212;--cb-muted:#4f4f4c;--cb-faint:#636360;
  --cb-primary:#121212;--cb-primary-2:#a3a39e;--cb-primary-ink:#121212;--cb-primary-soft:#e4e4e1;
  --cb-pill:#121212;--cb-on-pill:#f6f6f4;--cb-dock:#121212;--cb-on-dock:#f6f6f4;
  --cb-sky:#121212;--cb-mint:#ffffff;--cb-lemon:#e2e2de;--cb-coral:#d2d2cd;
  --cb-ocean:#121212;--cb-oc-1:#ffffff;--cb-oc-2:#8e8e89;--cb-oc-3:#cfcfca;
  --cb-c1:#121212;--cb-c2:#b4b4af;--cb-c3:#6a6a66;--cb-c4:#8e8e89;--cb-c5:#c8c8c3;
  --cb-hatch:rgba(0,0,0,.16);--cb-hatch-bg:rgba(0,0,0,.035);
  --cb-heat-0:#e8e8e5;--cb-heat-1:#d0d0cc;--cb-heat-2:#a6a6a1;--cb-heat-3:#696965;--cb-heat-4:#121212;
  --cb-sea:#3f3f3c;--cb-sea-soft:#e4e4e1;--cb-sat:0;
}
.cb[data-palette="mono"][data-theme="dark"]{
  --cb-bg:#0b0b0b;--cb-mesh-a:rgba(255,255,255,.05);--cb-mesh-b:rgba(255,255,255,.025);--cb-mesh-c:rgba(255,255,255,.035);
  --cb-glass:rgba(255,255,255,.045);--cb-glass-2:rgba(255,255,255,.08);--cb-glass-3:#202020;--cb-rim:rgba(255,255,255,.075);
  --cb-float:#1a1a1a;--cb-surface:#161616;
  --cb-well:rgba(255,255,255,.065);--cb-line:rgba(255,255,255,.085);--cb-line-2:rgba(255,255,255,.16);
  --cb-shadow:0 1px 0 rgba(255,255,255,.05) inset,0 24px 48px -30px rgba(0,0,0,.8);
  --cb-text:#ededeb;--cb-muted:#a9a9a5;--cb-faint:#8e8e8a;
  --cb-primary:#ededeb;--cb-primary-2:#6c6c68;--cb-primary-ink:#ffffff;--cb-primary-soft:rgba(255,255,255,.1);
  --cb-pill:#ededeb;--cb-on-pill:#111111;--cb-dock:rgba(255,255,255,.08);--cb-on-dock:#ededeb;
  --cb-sky:#f0f0ee;--cb-mint:#d6d6d2;--cb-lemon:#c2c2bd;--cb-coral:#ababa6;--cb-ocean:#222222;
  --cb-c1:#ededeb;--cb-c2:#6c6c68;--cb-c3:#a9a9a5;--cb-c4:#8e8e8a;--cb-c5:#c4c4bf;
  --cb-hatch:rgba(255,255,255,.2);--cb-hatch-bg:rgba(255,255,255,.04);
  --cb-heat-0:#1a1a1a;--cb-heat-1:#2e2e2e;--cb-heat-2:#4c4c4a;--cb-heat-3:#8a8a86;--cb-heat-4:#ededeb;
  --cb-sea:#c4c4bf;--cb-sea-soft:rgba(255,255,255,.1);
}
.cb[data-palette="ocean"]{
  --cb-bg:#e4ebf0;--cb-mesh-a:#b4d3ef;--cb-mesh-b:#b6e2e6;--cb-mesh-c:#cfe0f3;
  --cb-sky:#9fcbef;--cb-mint:#9fdce0;--cb-lemon:#cfe3f5;--cb-coral:#8fc6d6;
  --cb-ocean:#173f5f;--cb-oc-1:#9fcbef;--cb-oc-2:#9fdce0;--cb-oc-3:#ffffff;
}
.cb[data-palette="ocean"][data-theme="dark"]{
  --cb-bg:#0a1118;--cb-mesh-a:rgba(60,130,200,.34);--cb-mesh-b:rgba(40,160,170,.24);--cb-mesh-c:rgba(90,140,210,.16);
  --cb-ocean:#1e4c70;
}
.cb[data-palette="sage"]{
  --cb-bg:#e9ebe4;--cb-mesh-a:#cfe3c8;--cb-mesh-b:#e6e2c6;--cb-mesh-c:#c9e2d6;
  --cb-primary:#2f6b4f;--cb-primary-2:#9ccdb2;--cb-primary-ink:#245640;--cb-primary-soft:#dcede3;
  --cb-sky:#bfe0c4;--cb-mint:#a9dcc6;--cb-lemon:#ece2a8;--cb-coral:#e9c9a7;
  --cb-ocean:#234a3a;--cb-oc-1:#bfe0c4;--cb-oc-2:#ece2a8;--cb-oc-3:#ffffff;
  --cb-c1:#2f6b4f;--cb-c2:#9ccdb2;--cb-c3:#5c9a3e;--cb-c4:#d0864f;--cb-c5:#c79a2a;
  --cb-hatch:rgba(47,107,79,.22);--cb-hatch-bg:rgba(47,107,79,.05);
  --cb-heat-0:#e5ebe3;--cb-heat-1:#cfe5d6;--cb-heat-2:#9fcbb0;--cb-heat-3:#5f9e7c;--cb-heat-4:#2f6b4f;
}
.cb[data-palette="sage"][data-theme="dark"]{
  --cb-bg:#0c120f;--cb-mesh-a:rgba(80,160,110,.28);--cb-mesh-b:rgba(200,180,90,.14);--cb-mesh-c:rgba(60,150,130,.2);
  --cb-primary:#8fd1ad;--cb-primary-2:#b9e3c8;--cb-primary-ink:#b9e3c8;--cb-primary-soft:rgba(143,209,173,.15);--cb-ocean:#2a5845;
  --cb-c1:#8fd1ad;--cb-c2:#c9e8d3;--cb-c3:#a6d36f;--cb-c4:#f0a576;--cb-c5:#e7c159;
  --cb-hatch:rgba(150,215,175,.26);--cb-hatch-bg:rgba(150,215,175,.06);
  --cb-heat-0:#151d18;--cb-heat-1:#1d3a2b;--cb-heat-2:#295c43;--cb-heat-3:#3f8d64;--cb-heat-4:#8fd1ad;
}
.cb *,.cb *::before,.cb *::after{box-sizing:border-box}
.cb button{cursor:pointer}
.cb :focus-visible{outline:2px solid var(--cb-text);outline-offset:2px}
.cb ::selection{background:var(--cb-sky);color:#14202a}
.cb-muted{color:var(--cb-muted)}.cb-faint{color:var(--cb-faint)}
.cb-pane{position:relative;min-width:0;border-radius:22px;background:var(--cb-glass);box-shadow:inset 0 0 0 1px var(--cb-rim),var(--cb-shadow)}
.cb-float{background:var(--cb-float);box-shadow:var(--cb-shadow-pop),inset 0 0 0 1px var(--cb-line)}
.cb-well{background:var(--cb-well)}
.cb-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:40px;padding:0 16px;border-radius:999px;background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line-2);color:var(--cb-text);font-weight:600;font-size:13.5px;white-space:nowrap;transition:background-color .2s,color .2s}
.cb-btn:hover{background:var(--cb-glass-3)}
.cb-btn:disabled{opacity:.5;cursor:not-allowed}
.cb-btn-ink{background:var(--cb-pill);color:var(--cb-on-pill);box-shadow:none}
.cb-btn-ink:hover{background:color-mix(in srgb,var(--cb-pill) 84%,var(--cb-primary))}
.cb-btn-ghost{background:transparent;box-shadow:none;color:var(--cb-muted)}
.cb-btn-ghost:hover{background:var(--cb-well);color:var(--cb-text)}
.cb-btn-sm{height:34px;padding:0 13px;font-size:12.5px}
.cb-input{width:100%;height:40px;padding:0 14px;border:0;border-radius:14px;background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line-2);color:var(--cb-text);font:inherit;font-size:13.5px;transition:box-shadow .2s}
.cb-input::placeholder{color:var(--cb-faint)}
.cb-input:focus{outline:none;box-shadow:inset 0 0 0 1.5px var(--cb-text)}
.cb-input-pill{border-radius:999px;padding-left:36px}
.corbel-app input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),.corbel-app textarea{border:0;outline:0;-webkit-appearance:none;appearance:none}
.corbel-app input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):focus,.corbel-app input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):focus-visible,.corbel-app textarea:focus,.corbel-app textarea:focus-visible{outline:0}
@media (max-width:767.98px){.cb-input{font-size:16px}}
.cb-av{display:inline-grid;place-items:center;flex:none;border-radius:50%;font-weight:700;letter-spacing:.02em;background:hsl(var(--h) calc(62% * var(--cb-sat)) 88%);color:hsl(var(--h) calc(45% * var(--cb-sat)) 24%)}
.cb[data-theme="dark"] .cb-av{background:hsl(var(--h) calc(32% * var(--cb-sat)) 28%);color:hsl(var(--h) calc(80% * var(--cb-sat)) 88%)}
.cb-tile{
  --cb-text:#14202a;--cb-muted:rgba(20,32,42,.76);--cb-faint:rgba(20,32,42,.7);
  --cb-well:rgba(20,32,42,.08);--cb-line:rgba(20,32,42,.12);--cb-line-2:rgba(20,32,42,.2);
  --cb-surface:rgba(255,255,255,.7);--cb-up:#1b5e4a;--cb-up-soft:rgba(255,255,255,.55);--cb-down:#8f3220;--cb-down-soft:rgba(255,255,255,.55);
  --cb-primary:#14202a;--cb-primary-ink:#14202a;--cb-c1:#14202a;--cb-c2:rgba(20,32,42,.32);--cb-c3:#14202a;--cb-rim:rgba(255,255,255,.4);
  color:var(--cb-text);border-radius:22px;
}
.cb-sky{background:var(--cb-sky)}.cb-mint{background:var(--cb-mint)}.cb-lemon{background:var(--cb-lemon)}.cb-coral{background:var(--cb-coral)}
.cb-ocean,.cb[data-palette="mono"]:not([data-theme="dark"]) .cb-sky{
  --cb-text:#f3f7f8;--cb-muted:rgba(243,247,248,.78);--cb-faint:rgba(243,247,248,.7);
  --cb-well:rgba(255,255,255,.12);--cb-line:rgba(255,255,255,.14);--cb-line-2:rgba(255,255,255,.24);
  --cb-surface:var(--cb-ocean);--cb-up:#8fe3c4;--cb-up-soft:rgba(143,227,196,.16);--cb-down:#ffb3a1;--cb-down-soft:rgba(255,179,161,.16);
  --cb-primary:#f3f7f8;--cb-primary-ink:#f3f7f8;--cb-c1:var(--cb-oc-1);--cb-c2:var(--cb-oc-2);--cb-c4:var(--cb-oc-3);--cb-rim:rgba(255,255,255,.1);
  color:var(--cb-text);
}
.cb-ocean{background:var(--cb-ocean);border-radius:22px}
.cb-hatch{background:repeating-linear-gradient(-45deg,var(--cb-hatch) 0 2px,transparent 2px 7px),var(--cb-hatch-bg)}
.cb-lens{background:linear-gradient(180deg,var(--cb-primary-2),var(--cb-primary) 40%,var(--cb-primary-ink));box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
.cb-hatch-fc{border:1.5px dashed color-mix(in srgb,var(--cb-primary) 50%,transparent);background:repeating-linear-gradient(-45deg,color-mix(in srgb,var(--cb-hatch) 55%,transparent) 0 2px,transparent 2px 7px)}
.cb-lens.is-fc{background:repeating-linear-gradient(-45deg,rgba(255,255,255,.28) 0 2px,transparent 2px 7px),linear-gradient(180deg,var(--cb-primary-2),var(--cb-primary))}
.is-up{color:var(--cb-up)}
.is-down{color:var(--cb-down)}
.cb-tip{background:var(--cb-pill);color:var(--cb-on-pill);box-shadow:var(--cb-shadow-pop)}
.cb-mesh i{position:absolute;border-radius:50%;filter:blur(60px);opacity:.95}
.cb-mesh i:nth-child(1){width:62vmax;height:62vmax;left:-18vmax;top:-24vmax;background:radial-gradient(closest-side,var(--cb-mesh-a),transparent);animation:cb-drift-a 26s ease-in-out infinite alternate}
.cb-mesh i:nth-child(2){width:70vmax;height:70vmax;right:-24vmax;bottom:-30vmax;background:radial-gradient(closest-side,var(--cb-mesh-b),transparent);animation:cb-drift-b 32s ease-in-out infinite alternate}
.cb-mesh i:nth-child(3){width:46vmax;height:46vmax;right:8vmax;top:-16vmax;background:radial-gradient(closest-side,var(--cb-mesh-c),transparent);animation:cb-drift-c 22s ease-in-out infinite alternate}
@keyframes cb-drift-a{to{transform:translate3d(8vmax,6vmax,0) scale(1.08)}}
@keyframes cb-drift-b{to{transform:translate3d(-7vmax,-5vmax,0) scale(1.1)}}
@keyframes cb-drift-c{to{transform:translate3d(-6vmax,7vmax,0) scale(.92)}}
.cb-dock-btn{position:relative;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;opacity:.74;transition:opacity .2s,background-color .2s}
.cb-dock-btn:hover,.cb-dock-btn:focus-visible,.cb-dock-btn[aria-current="page"],.cb-dock-btn[aria-expanded="true"]{opacity:1;background:rgba(255,255,255,.13)}
.cb-dock-btn:focus-visible{outline-color:var(--cb-on-dock)}
.cb-dock-btn[aria-current="page"]::after{content:'';position:absolute;right:3px;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:var(--cb-mint)}
.cb[data-palette="mono"]:not([data-theme="dark"]) .cb-dock-btn[aria-current="page"]::after{background:#fff}
.cb-tipr{position:absolute;left:calc(100% + 14px);top:50%;translate:0 -50%;padding:6px 10px;border-radius:10px;background:var(--cb-float);color:var(--cb-text);box-shadow:var(--cb-shadow-pop);font-size:12.5px;font-weight:600;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .18s}
.cb-dock-btn:hover .cb-tipr,.cb-dock-btn:focus-visible .cb-tipr{opacity:1}
.cb-scroll{scrollbar-width:thin;scrollbar-color:var(--cb-line-2) transparent}
.cb-row{transition:background-color .15s}
.cb-row:hover{background:var(--cb-surface-2)}
@media (prefers-reduced-motion:reduce){.cb-mesh i{animation:none}}
.cb-seg-pill{background:var(--cb-glass-3);box-shadow:0 2px 8px rgba(20,40,56,.1)}
.cb[data-theme="dark"] .cb-seg-pill{background:rgba(255,255,255,.15)}
.corbel-app{position:relative;min-height:100vh;min-height:100dvh;background:var(--cb-bg);overflow-x:clip}
.corbel-mesh{position:fixed;inset:0;z-index:0;overflow:hidden;pointer-events:none}
.corbel-shell{position:relative;z-index:1;max-width:1480px;margin:0 auto;padding:22px 32px 56px 112px}
.corbel-dock{position:fixed;left:18px;top:50%;transform:translateY(-50%);z-index:50;width:60px;max-height:calc(100vh - 32px);display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 0;border-radius:30px;background:var(--cb-dock);color:var(--cb-on-dock);box-shadow:var(--cb-shadow-pop),inset 0 0 0 1px rgba(255,255,255,.08)}
.corbel-dock .cb-dock-btn{color:inherit;width:44px;height:44px}
.corbel-dock-logo{display:grid;place-items:center;width:40px;height:40px;border-radius:14px;background:rgba(255,255,255,.14);margin-bottom:6px;flex:none;overflow:hidden}
.corbel-dock-spacer{flex:1}
.corbel-dock-sep{width:24px;height:1px;flex:none;margin:4px 0;background:rgba(255,255,255,.16)}
.corbel-dock .corbel-dot{right:9px;top:9px;box-shadow:0 0 0 2px var(--cb-dock)}
.corbel-alerts-anchor{position:fixed;left:86px;top:50%;transform:translateY(-50%);z-index:60}
.corbel-pop.is-dock{position:relative;right:auto;top:auto;width:min(330px,calc(100vw - 112px))}
.corbel-top{position:relative;z-index:30;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:12px;padding:2px 0 0;margin-bottom:4px;background:transparent;box-shadow:none}
.corbel-brand{display:flex;align-items:center;gap:11px;min-width:0}
.corbel-top-right{grid-column:3;justify-self:end;display:flex;align-items:center;gap:8px;min-width:0}
.corbel-pagehead{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:16px 0 16px}
.corbel-pagetitle{margin:0;font-size:clamp(24px,2.3vw,30px);font-weight:650;letter-spacing:-.025em;line-height:1.1}
.corbel-brand-mark{display:grid;place-items:center;width:36px;height:36px;border-radius:12px;background:var(--cb-pill);color:var(--cb-on-pill);flex:none;overflow:hidden}
.corbel-brand-mark img,.corbel-dock-logo img{display:block;width:100%;height:100%;object-fit:contain}
.corbel-brand-mark.has-logo,.corbel-dock-logo.has-logo,.corbel-logo-prev.has-logo{background:transparent;box-shadow:none}
.corbel-brand-mark.has-logo img,.corbel-dock-logo.has-logo img,.corbel-logo-prev.has-logo img{object-fit:cover;padding:0}
.corbel-admin-av{width:36px;height:36px;flex:none;border-radius:50%;background:var(--cb-glass-2);color:var(--cb-text);box-shadow:inset 0 0 0 1px var(--cb-line-2);overflow:hidden}
.corbel-admin-av img{display:block;width:100%;height:100%;object-fit:cover}
.corbel-logo-prev{display:grid;place-items:center;width:56px;height:56px;flex:none;border-radius:16px;overflow:hidden;background:var(--cb-surface);color:var(--cb-muted);box-shadow:inset 0 0 0 1px var(--cb-line-2)}
.corbel-logo-prev img{display:block;width:100%;height:100%;object-fit:contain;padding:5px}
.corbel-search{display:flex;align-items:center;gap:8px;height:38px;min-width:0;flex:0 1 260px;padding:0 13px;border-radius:999px;background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line);color:var(--cb-faint);transition:box-shadow .2s,background-color .2s}
.corbel-search:focus-within{box-shadow:inset 0 0 0 1.5px var(--cb-text);background:var(--cb-glass-3)}
.corbel-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--cb-text);font:inherit;font-size:13px}
.corbel-search input::placeholder{color:var(--cb-faint)}
.corbel-av{display:none}
@media (min-width:640px){.corbel-av{display:inline-grid}}
.corbel-top-btn{position:relative;display:grid;place-items:center;width:38px;height:38px;flex:none;border-radius:50%;color:var(--cb-muted);background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line);transition:color .15s,background-color .15s}
.corbel-top-btn:hover{color:var(--cb-text);background:var(--cb-glass-3)}
.cb-noscroll{scrollbar-width:none;-ms-overflow-style:none}
.cb-noscroll::-webkit-scrollbar{display:none}
.corbel-topnav{position:relative;display:none;justify-self:center;min-width:0;flex:none}
@media (min-width:1100px){.corbel-topnav{display:block}}
.corbel-pill-count{background:color-mix(in srgb,var(--cb-on-pill) 18%,transparent)}
.corbel-live{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border-radius:999px;background:var(--cb-up-soft);color:var(--cb-up);font-size:12.5px;font-weight:600;white-space:nowrap;flex:none;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--cb-up) 26%,transparent)}
.corbel-live-dot{width:7px;height:7px;border-radius:50%;background:var(--cb-up);box-shadow:0 0 0 3px color-mix(in srgb,var(--cb-up) 24%,transparent);flex:none}
@media (max-width:639.98px){.corbel-live{display:none}}
.corbel-dot{position:absolute;right:8px;top:8px;width:7px;height:7px;border-radius:50%;background:var(--cb-down);box-shadow:0 0 0 2px var(--cb-float)}
.corbel-pop{position:absolute;right:0;top:calc(100% + 10px);z-index:60;width:min(330px,calc(100vw - 40px));border-radius:20px;padding:12px}
.corbel-log{display:grid;gap:2px;max-height:300px;overflow:auto;overscroll-behavior:contain;margin:0;padding:0;list-style:none}
.corbel-log li{display:flex;gap:10px;align-items:flex-start;padding:8px 6px;border-radius:12px}
.corbel-log li+li{border-top:1px dashed var(--cb-line)}
.corbel-toast{position:fixed;left:50%;bottom:26px;z-index:95;display:flex;align-items:center;gap:8px;max-width:min(560px,calc(100vw - 32px));padding:10px 16px;border-radius:999px;background:var(--cb-pill);color:var(--cb-on-pill);box-shadow:var(--cb-shadow-pop);font-size:13px;font-weight:600;pointer-events:none}
.corbel-drop{position:relative;display:grid;gap:8px;justify-items:center;text-align:center;padding:28px 18px;border-radius:18px;border:1.5px dashed var(--cb-line-2);background:var(--cb-well);transition:border-color .2s,background-color .2s}
.corbel-drop.is-drag{border-color:var(--cb-primary);background:var(--cb-primary-soft)}
.corbel-drop input[type=file]{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.corbel-progress{position:relative;height:8px;border-radius:999px;background:var(--cb-well);overflow:hidden}
.corbel-progress i{position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:var(--cb-primary);transition:width .2s ease-out}
.corbel-sw{display:inline-grid;grid-template-columns:repeat(4,1fr);gap:2px;width:34px;height:20px;padding:2px;border-radius:6px;flex:none;overflow:hidden}
.corbel-sw i{display:block;border-radius:2px}
.corbel-chip{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 9px;border-radius:999px;background:var(--cb-well);color:var(--cb-muted);font-size:11.5px;font-weight:600;white-space:nowrap}
.corbel-ico{display:grid;place-items:center;width:38px;height:38px;flex:none;border-radius:12px;overflow:hidden;background:var(--cb-well);box-shadow:inset 0 0 0 1px var(--cb-line)}
.corbel-ico img{width:100%;height:100%;object-fit:cover}
.corbel-ico-lg{width:44px;height:44px;border-radius:14px}
.corbel-iconbtn{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;color:var(--cb-muted);background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line);transition:color .15s,background-color .15s}
.corbel-iconbtn:hover{color:var(--cb-text);background:var(--cb-glass-3)}
.corbel-form{display:grid;gap:12px}
.corbel-field{display:grid;gap:5px;min-width:0}
.corbel-label{color:var(--cb-muted);font-size:12.5px;font-weight:600}
.corbel-hint{color:var(--cb-faint);font-size:11.5px;line-height:1.5}
.corbel-textarea{width:100%;min-height:76px;padding:10px 14px;border:0;border-radius:14px;background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line-2);color:var(--cb-text);font:inherit;font-size:13.5px;line-height:1.55;resize:vertical;transition:box-shadow .2s}
.corbel-textarea::placeholder{color:var(--cb-faint)}
.corbel-textarea:focus{outline:none;box-shadow:inset 0 0 0 1.5px var(--cb-text)}
select.cb-input{cursor:pointer}
.corbel-check{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:500;color:var(--cb-text);cursor:pointer}
.corbel-check input{width:16px;height:16px;flex:none;accent-color:var(--cb-primary);cursor:pointer}
.corbel-code{font:11.5px/1.65 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-all;margin:0;padding:14px;border-radius:14px;background:var(--cb-well);color:var(--cb-text);max-height:300px;overflow:auto;overscroll-behavior:contain}
.corbel-filelist{display:grid;gap:4px;max-height:184px;overflow:auto;overscroll-behavior:contain}
.corbel-filerow{display:flex;align-items:center;gap:8px;min-width:0;padding:6px 8px 6px 10px;border-radius:10px;background:var(--cb-well);font-size:12.5px}
.corbel-model-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.corbel-model-chip{display:inline-flex;align-items:center;height:24px;padding:0 9px;border-radius:8px;background:var(--cb-well);color:var(--cb-text);font-size:11.5px;font-weight:500;white-space:nowrap}
.corbel-about-page{position:relative;border-radius:26px;overflow:hidden;color:#14202a;background:radial-gradient(58% 52% at 10% 14%,#b9d6f7 0%,transparent 62%),radial-gradient(52% 48% at 90% 16%,#d9c9f4 0%,transparent 62%),radial-gradient(62% 58% at 52% 96%,#f7c8dc 0%,transparent 64%),radial-gradient(46% 44% at 6% 92%,#bde9d6 0%,transparent 62%),#eef2fb;box-shadow:inset 0 0 0 1px rgba(20,32,42,.07),var(--cb-shadow)}
.corbel-about-page .corbel-ab{margin:14px clamp(16px,4vw,56px) 0}
.corbel-friends{display:flex;flex-wrap:wrap;align-items:center;gap:6px 20px;margin:12px clamp(16px,4vw,56px) 0;padding:9px 16px;border-radius:14px;background:rgba(255,255,255,.58);box-shadow:inset 0 0 0 1px rgba(255,255,255,.75),0 10px 24px -22px rgba(20,32,42,.45);font-size:11.5px;line-height:1.5;color:#3b4a56}
.corbel-friends-title{font-weight:800;color:#14202a;letter-spacing:.02em}
.corbel-friends-col{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;min-width:0}
.corbel-friends-col strong{font-weight:700;color:#14202a}
.corbel-friends-col a{color:#4d5d6a;text-decoration:none;transition:color .15s}
.corbel-friends-col a:hover{color:#14202a;text-decoration:underline;text-underline-offset:2px}
@media (max-width:639.98px){.corbel-friends{font-size:11px;gap:4px 14px;padding:8px 12px}}
.corbel-ab{display:grid;grid-template-columns:minmax(300px,.44fr) minmax(0,1fr);gap:14px;padding:14px;border-radius:24px;background:#f2f2f1;box-shadow:inset 0 0 0 1px rgba(20,32,42,.06),var(--cb-shadow);color:#141414}
.corbel-ab-left{display:flex;flex-direction:column;gap:18px;padding:14px;border-radius:16px;background:#fff;box-shadow:inset 0 0 0 1px #ececec;min-width:0}
.corbel-ab-hero{padding:20px 20px 22px;border-radius:16px;background:#131313;color:#fff}
.corbel-ab-hero-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.corbel-ab-hero-ico{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:#2b2b2b;color:#d6d6d6;flex:none}
.corbel-ab-badge{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px;border-radius:999px;background:#2b2b2b;color:#efefef;font-size:11.5px;font-weight:600;letter-spacing:.01em;white-space:nowrap}
.corbel-ab-hero p{margin:10px 0 0;font-size:12.5px;line-height:1.6;color:#b4b4b4}
.corbel-ab-brand{display:flex;align-items:flex-start;gap:10px;margin-top:12px}
.corbel-ab-brand-ico{display:grid;place-items:center;width:34px;height:34px;flex:none;border-radius:50%;background:#fff;transform:rotate(-6deg);transform-origin:50% 60%;animation:cb-ab-bob 3.6s ease-in-out infinite}
@keyframes cb-ab-bob{0%,100%{transform:rotate(-6deg) translateY(0) scale(1)}30%{transform:rotate(4deg) translateY(-2px) scale(1.04)}62%{transform:rotate(-1deg) translateY(1px) scale(.99)}}
@media (hover:hover) and (prefers-reduced-motion:no-preference){.corbel-ab-brand:hover .corbel-ab-brand-ico{animation-duration:1.3s}}
.corbel-ab-brand b{display:block;font-size:14px;font-weight:800;letter-spacing:-.01em;color:#fff}
.corbel-ab-brand p{margin:4px 0 0;font-size:12px;line-height:1.55;color:#b4b4b4}
.corbel-ab-links{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px 14px;padding:2px 4px 6px}
.corbel-ab-col strong{display:block;margin-bottom:8px;font-size:12.5px;font-weight:800;color:#141414}
.corbel-ab-col ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.corbel-ab-col a{font-size:12px;line-height:1.45;font-weight:500;color:#4d5d6a;text-decoration:none;transition:color .15s}
.corbel-ab-col a:hover{color:#141414;text-decoration:underline;text-underline-offset:2px}
.corbel-dcf .dcf-top{display:none}
.corbel-dcf .dcf-tagline{display:none}
.corbel-dcf .dcf-cta{padding-top:10px}
.corbel-ab-right{display:grid;gap:10px;align-content:start;min-width:0;padding:12px;border-radius:16px;background:#fff;box-shadow:inset 0 0 0 1px #ececec}
.corbel-ab-right .corbel-friends{margin:0;background:#fafafa;box-shadow:inset 0 0 0 1px #ececec}
.corbel-ab-right .dcf{--dcf-pad:14px}
.corbel-ab-right .dcf-world{padding-top:14px}
.corbel-st{display:grid;grid-template-columns:minmax(220px,.25fr) minmax(0,1fr);gap:10px;padding:10px;border-radius:24px;background:#f2f2f1;box-shadow:inset 0 0 0 1px rgba(20,32,42,.06),var(--cb-shadow);color:#141414;color-scheme:light;--cb-glass:rgba(255,255,255,.5);--cb-glass-2:#f4f4f3;--cb-glass-3:#fff;--cb-rim:rgba(255,255,255,.82);--cb-float:#fff;--cb-surface:#fff;--cb-surface-2:rgba(255,255,255,.55);--cb-well:#f0f0ef;--cb-line:rgba(20,32,42,.09);--cb-line-2:rgba(20,32,42,.16);--cb-text:#14202a;--cb-muted:#4c5a65;--cb-faint:#5f6d78;--cb-primary:#2a6f9a;--cb-primary-2:#8ec3ea;--cb-primary-ink:#1d5578;--cb-primary-soft:#d6e8f5;--cb-pill:#14202a;--cb-on-pill:#f3f7f8;--cb-up:#22735c;--cb-up-soft:#d5eee4;--cb-down:#b1412a;--cb-down-soft:#f8e1da}
.corbel-st-side{display:flex;flex-direction:column;gap:14px;padding:12px;border-radius:16px;background:#fff;box-shadow:inset 0 0 0 1px #ececec;min-width:0}
.corbel-st-hero{padding:16px 16px 18px;border-radius:16px;background:#131313;color:#fff}
.corbel-st-hero-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.corbel-st-hero-ico{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:#2b2b2b;color:#d6d6d6;flex:none}
.corbel-st-badge{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px;border-radius:999px;background:#2b2b2b;color:#efefef;font-size:11.5px;font-weight:600;letter-spacing:.01em;white-space:nowrap}
.corbel-st-hero h2{margin:14px 0 0;font-size:clamp(17px,1.5vw,21px);font-weight:800;line-height:1.22;letter-spacing:-.02em;color:#fff}
.corbel-st-hero p{margin:8px 0 0;font-size:12px;line-height:1.6;color:#b4b4b4}
.corbel-st-points{list-style:none;margin:0;padding:2px 4px 6px;display:grid;gap:12px}
.corbel-st-points li{position:relative;padding-left:15px;font-size:12px;line-height:1.6;font-weight:500;color:#1c1c1c}
.corbel-st-points li::before{content:"";position:absolute;left:2px;top:.62em;width:5px;height:5px;border-radius:50%;background:#111}
.corbel-st-main{min-width:0;padding:8px;border-radius:16px;background:#fff;box-shadow:inset 0 0 0 1px #ececec}
.corbel-st-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;align-items:stretch;min-width:0}
.corbel-st-stack{display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0}
.corbel-st-stack .corbel-st-col{flex:none}
.corbel-st-stack .corbel-st-col[aria-label="INFO 预览"]{flex:1 1 auto;min-height:0}
.corbel-st-grid .corbel-st-col{padding:9px;gap:9px}
.corbel-st-grid .corbel-st-col > *{flex:0 0 auto}
.corbel-st-grid .corbel-st-colhead{gap:8px}
.corbel-st-grid .corbel-st-colhead p{font-size:11px}
.corbel-st-col{display:flex;flex-direction:column;gap:12px;min-width:0;padding:14px;border-radius:14px;background:#fafafa;box-shadow:inset 0 0 0 1px #ececec}
.corbel-st-colhead{display:flex;align-items:center;gap:10px;min-width:0}
.corbel-st-colhead h2{margin:0;font-size:14.5px;font-weight:700;letter-spacing:-.015em;color:#141414}
.corbel-st-colhead p{margin:2px 0 0;font-size:12px;color:#5f6d78}
.corbel-st .corbel-code{max-height:520px}
.corbel-st-col[aria-label="INFO 预览"] .corbel-code{flex:1;min-height:220px;max-height:none}
.corbel-st-col[aria-label="描述与支持"] > .corbel-form{flex:1 1 auto;grid-template-rows:auto 1fr;min-height:0}
.corbel-st-col[aria-label="描述与支持"] > .corbel-form > .grid{min-height:0;grid-template-rows:auto auto auto auto minmax(76px,1fr)}
.corbel-st-desc{min-height:0;grid-template-rows:auto 1fr}
.corbel-st-desc .corbel-textarea{height:100%;min-height:76px;resize:none}
.corbel-st .corbel-drop{display:flex;align-items:center;justify-content:center;gap:9px;text-align:left;padding:9px 10px}
.corbel-st .corbel-drop > .cb-well{height:34px;width:34px;border-radius:12px}
.corbel-st-col[aria-label="打包内容"] > .corbel-form:last-of-type{flex:1 1 auto;grid-template-rows:auto auto auto 1fr;min-height:0}
.corbel-st-license{min-height:0;grid-template-rows:auto 1fr}
.corbel-st-license .corbel-textarea{height:100%;min-height:76px;resize:none}
@media (max-width:1279.98px){.corbel-st{grid-template-columns:1fr}}
@media (max-width:1023.98px){.corbel-st-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:639.98px){.corbel-st-grid{grid-template-columns:1fr}}
@media (max-width:639.98px){.corbel-st{padding:10px;gap:10px;border-radius:20px}.corbel-st-side{padding:12px}.corbel-st-hero{padding:16px 16px 18px}.corbel-st-main{padding:10px}.corbel-st-col{padding:12px}}
.corbel-ml{display:grid;grid-template-columns:minmax(280px,.38fr) minmax(0,1fr);gap:14px;padding:14px;border-radius:24px;background:#f2f2f1;box-shadow:inset 0 0 0 1px rgba(20,32,42,.06),var(--cb-shadow);color:#141414;color-scheme:light;--cb-glass:rgba(255,255,255,.5);--cb-glass-2:#f4f4f3;--cb-glass-3:#fff;--cb-rim:rgba(255,255,255,.82);--cb-float:#fff;--cb-surface:#fff;--cb-surface-2:rgba(255,255,255,.55);--cb-well:#f0f0ef;--cb-line:rgba(20,32,42,.09);--cb-line-2:rgba(20,32,42,.16);--cb-text:#14202a;--cb-muted:#4c5a65;--cb-faint:#5f6d78;--cb-primary:#2a6f9a;--cb-primary-2:#8ec3ea;--cb-primary-ink:#1d5578;--cb-primary-soft:#d6e8f5;--cb-pill:#14202a;--cb-on-pill:#f3f7f8;--cb-up:#22735c;--cb-up-soft:#d5eee4;--cb-down:#b1412a;--cb-down-soft:#f8e1da}
.corbel-ml-side{display:flex;flex-direction:column;gap:18px;padding:14px;border-radius:16px;background:#fff;box-shadow:inset 0 0 0 1px #ececec;min-width:0}
.corbel-ml-hero{padding:20px 20px 22px;border-radius:16px;background:#131313;color:#fff}
.corbel-ml-hero-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.corbel-ml-hero-ico{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;background:#2b2b2b;color:#d6d6d6;flex:none}
.corbel-ml-badge{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px;border-radius:999px;background:#2b2b2b;color:#efefef;font-size:11.5px;font-weight:600;letter-spacing:.01em;white-space:nowrap}
.corbel-ml-hero h2{margin:16px 0 0;font-size:clamp(19px,1.7vw,23px);font-weight:800;line-height:1.22;letter-spacing:-.02em;color:#fff}
.corbel-ml-hero p{margin:10px 0 0;font-size:12.5px;line-height:1.6;color:#b4b4b4}
.corbel-ml-points{list-style:none;margin:0;padding:2px 4px 6px;display:grid;gap:14px}
.corbel-ml-points li{position:relative;padding-left:16px;font-size:12.5px;line-height:1.6;font-weight:500;color:#1c1c1c}
.corbel-ml-points li::before{content:"";position:absolute;left:2px;top:.62em;width:5px;height:5px;border-radius:50%;background:#111}
.corbel-ml-main{display:flex;flex-direction:column;gap:10px;min-width:0;padding:12px;border-radius:16px;background:#fafafa;box-shadow:inset 0 0 0 1px #ececec}
.corbel-ml-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.corbel-ml-kpi{display:grid;gap:5px;align-content:start;min-width:0;padding:12px 14px;border-radius:14px;background:#fff;box-shadow:inset 0 0 0 1px #ececec}
.corbel-ml-kpi-label{font-size:12px;font-weight:600;color:#5f6d78}
.corbel-ml-kpi-val{font-size:24px;font-weight:700;line-height:1.1;letter-spacing:-.025em;color:#141414}
.corbel-ml-kpi-meta{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;color:#5f6d78}
.corbel-ml-meter{display:block;height:4px;border-radius:999px;background:#ececec;overflow:hidden}
.corbel-ml-meter b{display:block;height:100%;border-radius:999px;background:#141414}
.corbel-ml-filter{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px;border-radius:14px;background:#fff;box-shadow:inset 0 0 0 1px #ececec}
.corbel-ml-search{position:relative;flex:1 1 200px;min-width:0;max-width:340px}
.corbel-ml-search svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:#8a949c;pointer-events:none}
.corbel-ml-search input{width:100%;height:34px;padding:0 12px 0 34px;border-radius:999px;background:#f4f4f3;box-shadow:inset 0 0 0 1px #e6e6e4;font-size:12.5px;color:#14202a}
.corbel-ml-search input::placeholder{color:#8a949c}
.corbel-ml-arch{display:flex;flex-wrap:wrap;gap:6px}
.corbel-ml-arch button{height:34px;padding:0 13px;border-radius:999px;font-size:12.5px;font-weight:600;color:#4c5a65;background:#f4f4f3;box-shadow:inset 0 0 0 1px #e6e6e4;transition:background-color .18s,color .18s,box-shadow .18s}
.corbel-ml-arch button:hover{color:#141414}
.corbel-ml-arch button[aria-pressed="true"]{background:#14202a;color:#f3f7f8;box-shadow:none}
.corbel-ml-count{margin-left:auto;font-size:12px;color:#5f6d78;white-space:nowrap}
.corbel-ml-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;align-items:stretch}
.corbel-ml-card{display:flex;flex-direction:column;gap:9px;min-width:0;padding:10px;border-radius:14px;background:#fff;box-shadow:inset 0 0 0 1px #ececec}
.corbel-ml-art{display:flex;align-items:center;justify-content:space-between;gap:8px;height:74px;padding:0 12px;border-radius:10px;background:#f0f0ef}
.corbel-ml-art-l{display:flex;align-items:center;gap:8px;min-width:0;font-size:13px;font-weight:700;color:#141414}
.corbel-ml-art-l svg{flex:none;color:#5f6d78}
.corbel-ml-art-r{display:grid;justify-items:end;flex:none;line-height:1.15}
.corbel-ml-art-r b{font-size:20px;font-weight:700;letter-spacing:-.02em;color:#141414}
.corbel-ml-art-r span{font-size:10.5px;color:#5f6d78}
.corbel-ml-name{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px;font-weight:700;letter-spacing:-.01em;color:#141414}
.corbel-ml-chips{display:flex;flex-wrap:wrap;gap:5px;align-content:flex-start}
.corbel-ml-chips .corbel-model-chip{height:22px;padding:0 7px;border-radius:7px;font-size:11px}
.corbel-ml-card-foot{display:grid;gap:8px;margin-top:auto}
.corbel-ml-card-foot .cb-btn{justify-self:start}
.corbel-ml-empty{display:grid;justify-items:center;gap:8px;padding:40px 16px;border-radius:14px;background:#fff;box-shadow:inset 0 0 0 1px #ececec;text-align:center;color:#141414}
.corbel-live.is-count{background:#fff;color:#14202a;box-shadow:inset 0 0 0 1px #e6e6e4}
.corbel-live.is-count .corbel-live-dot{background:#141414;box-shadow:0 0 0 3px rgba(20,20,20,.12)}
@media (max-width:1279.98px){.corbel-ml{grid-template-columns:1fr}}
@media (max-width:1023.98px){.corbel-ml-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:767.98px){.corbel-ml-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:639.98px){.corbel-ml{padding:10px;gap:10px;border-radius:20px}.corbel-ml-side{padding:12px}.corbel-ml-hero{padding:16px 16px 18px}.corbel-ml-main{padding:10px}.corbel-ml-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.corbel-ml-count{display:none}.corbel-ml-stats{gap:8px}.corbel-ml-kpi{padding:10px 12px}.corbel-ml-kpi-val{font-size:20px}}
@media (max-width:419.98px){.corbel-ml-art{height:64px;padding:0 9px}.corbel-ml-art-r span{display:none}.corbel-ml-art-l{font-size:12px;gap:6px}}
@media (max-width:1023.98px){.corbel-ab{grid-template-columns:1fr}}
@media (max-width:639.98px){.corbel-ab{padding:10px;gap:10px;border-radius:20px}.corbel-about-page .corbel-ab{margin:10px 12px 0}}
@media (max-width:767.98px){.corbel-textarea{font-size:16px}}
@media (max-width:1023.98px){
  .corbel-shell{padding:14px 14px 104px}
  .corbel-dock{left:12px;right:12px;top:auto;bottom:12px;transform:none;max-height:none;width:auto;height:60px;flex-direction:row;justify-content:center;padding:0 10px;border-radius:30px;gap:4px}
  .corbel-dock-spacer,.corbel-dock-logo{display:none}
  .corbel-dock-sep{width:1px;height:24px;margin:0 4px}
  .corbel-alerts-anchor{left:12px;right:12px;top:auto;bottom:84px;transform:none;display:flex;justify-content:center}
  .corbel-pop.is-dock{width:min(420px,100%)}
  .corbel-dock .cb-dock-btn{width:42px;height:42px}
  .corbel-dock .cb-tipr{display:none}
  .corbel-top{grid-template-columns:minmax(0,1fr) auto;gap:8px}
  .corbel-top-right{grid-column:2}
  .corbel-search{flex:1 1 120px}
}
@media (max-width:639.98px){
  .corbel-search{display:none}
  .corbel-pagehead{margin:12px 0 12px}
}
@media (prefers-reduced-motion:reduce){
  .corbel-mesh i,.corbel-ab-brand-ico{animation:none}
}

/* ── 概览：套件来源地址卡片 ── */
.corbel-src{display:grid;gap:16px;padding:18px 20px}
.corbel-src-top{display:flex;align-items:center;gap:14px;min-width:0}
.corbel-src-ico{display:grid;place-items:center;width:60px;height:60px;flex:none;border-radius:18px;background:#e3efe9;color:#1c6b58;box-shadow:inset 0 0 0 1px rgba(28,107,88,.10)}
.corbel-src-cap{margin:0;color:var(--cb-muted);font-size:12.5px;font-weight:600}
.corbel-src-url{display:block;margin-top:2px;font-size:clamp(17px,1.6vw,21px);font-weight:700;letter-spacing:-.02em;line-height:1.3;color:var(--cb-text);overflow-wrap:anywhere}
.corbel-src-actions{display:flex;flex:none;align-items:center;gap:8px;margin-left:auto}
.corbel-src-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:40px;padding:0 16px;border-radius:13px;background:var(--cb-glass-2);box-shadow:inset 0 0 0 1px var(--cb-line-2);color:var(--cb-text);font-size:13px;font-weight:600;white-space:nowrap;cursor:pointer;transition:background-color .2s,color .2s,box-shadow .2s}
.corbel-src-btn:hover{background:var(--cb-glass-3)}
.corbel-src-btn.is-ink{background:#0f5c4a;color:#fff;box-shadow:none}
.corbel-src-btn.is-ink:hover{background:#0c4d3e}
.corbel-src-btn:focus-visible{outline:2px solid var(--cb-primary);outline-offset:2px}
.corbel-src-edit{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:4px}
.corbel-src-edit .cb-input{min-width:200px;flex:1}
.corbel-src-steps{display:grid;gap:12px;padding-top:14px;border-top:1px solid var(--cb-line)}
.corbel-src-stepshead{display:flex;align-items:center;justify-content:space-between;gap:10px}
.corbel-src-stepshead h3{margin:0;font-size:15px;font-weight:700;letter-spacing:-.01em}
.corbel-src-stepshead span{color:var(--cb-faint);font-size:12px;font-weight:600}
.corbel-src-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 24px}
.corbel-src-list li{display:flex;align-items:flex-start;gap:10px;min-width:0}
.corbel-src-num{display:grid;place-items:center;width:24px;height:24px;flex:none;margin-top:1px;border-radius:50%;background:#1a7a63;color:#fff;font-size:12px;font-weight:700;font-style:normal;line-height:1}
.corbel-src-list strong{display:block;font-size:13.5px;font-weight:700;line-height:1.35;color:var(--cb-text)}
.corbel-src-list span{display:block;margin-top:2px;font-size:12px;line-height:1.55;color:var(--cb-muted)}
@media (max-width:767.98px){
  .corbel-src{padding:14px}
  .corbel-src-top{flex-wrap:wrap}
  .corbel-src-ico{width:48px;height:48px;border-radius:14px}
  .corbel-src-actions{width:100%;margin-left:0}
  .corbel-src-actions .corbel-src-btn{flex:1}
  .corbel-src-list{grid-template-columns:1fr}
}

/* ── 暗色主题：关于 / 打包 / 机型 ── */
.corbel-app[data-theme="dark"] .corbel-about-page{
  color:#e8eef1;
  background:radial-gradient(58% 52% at 10% 14%,rgba(70,140,200,.30) 0%,transparent 62%),radial-gradient(52% 48% at 90% 16%,rgba(140,110,210,.22) 0%,transparent 62%),radial-gradient(62% 58% at 52% 96%,rgba(210,100,140,.16) 0%,transparent 64%),radial-gradient(46% 44% at 6% 92%,rgba(60,170,140,.20) 0%,transparent 62%),#0f151a;
  box-shadow:inset 0 0 0 1px rgba(255,255,255,.07),var(--cb-shadow);
}
.corbel-app[data-theme="dark"] .corbel-friends{background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);color:#a7b3bb}
.corbel-app[data-theme="dark"] .corbel-friends-title,.corbel-app[data-theme="dark"] .corbel-friends-col strong{color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-friends-col a{color:#a7b3bb}
.corbel-app[data-theme="dark"] .corbel-friends-col a:hover{color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-ab{background:#131a20;box-shadow:inset 0 0 0 1px rgba(255,255,255,.07),var(--cb-shadow);color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-ab-left,.corbel-app[data-theme="dark"] .corbel-ab-right{background:#1b242c;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.corbel-app[data-theme="dark"] .corbel-ab-right .corbel-friends{background:#212b34;box-shadow:inset 0 0 0 1px rgba(255,255,255,.07)}
.corbel-app[data-theme="dark"] .corbel-ab-col strong{color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-ab-col a{color:#a7b3bb}
.corbel-app[data-theme="dark"] .corbel-ab-col a:hover{color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-dcf .dcf{--dcf-bg:#0e0e10 !important;--dcf-ink:#f4f1ea !important;--dcf-accent:#ff8a3d !important}
.corbel-app[data-theme="dark"] .corbel-st,.corbel-app[data-theme="dark"] .corbel-ml{
  background:#131a20;color:#e8eef1;color-scheme:dark;
  box-shadow:inset 0 0 0 1px rgba(255,255,255,.07),var(--cb-shadow);
  --cb-glass:rgba(255,255,255,.05);--cb-glass-2:rgba(255,255,255,.085);--cb-glass-3:#1d272e;--cb-rim:rgba(255,255,255,.075);
  --cb-float:#1a242b;--cb-surface:#172129;--cb-surface-2:rgba(255,255,255,.06);--cb-well:rgba(255,255,255,.065);
  --cb-line:rgba(255,255,255,.085);--cb-line-2:rgba(255,255,255,.16);
  --cb-text:#e8eef1;--cb-muted:#a7b3bb;--cb-faint:#8d9aa3;
  --cb-primary:#79b6e3;--cb-primary-2:#a9d2f1;--cb-primary-ink:#a9d2f1;--cb-primary-soft:rgba(121,182,227,.15);
  --cb-pill:#e8eef1;--cb-on-pill:#0f171c;
  --cb-up:#6fd3b0;--cb-up-soft:rgba(111,211,176,.13);--cb-down:#f2937c;--cb-down-soft:rgba(242,147,124,.13);
}
.corbel-app[data-theme="dark"] .corbel-st-side,.corbel-app[data-theme="dark"] .corbel-st-main,.corbel-app[data-theme="dark"] .corbel-ml-side{background:#1b242c;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.corbel-app[data-theme="dark"] .corbel-st-col{background:#212b34;box-shadow:inset 0 0 0 1px rgba(255,255,255,.07)}
.corbel-app[data-theme="dark"] .corbel-st-colhead h2{color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-st-colhead p{color:#8d9aa3}
.corbel-app[data-theme="dark"] .corbel-st-points li,.corbel-app[data-theme="dark"] .corbel-ml-points li{color:#d7dee3}
.corbel-app[data-theme="dark"] .corbel-st-points li::before,.corbel-app[data-theme="dark"] .corbel-ml-points li::before{background:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-st-hero,.corbel-app[data-theme="dark"] .corbel-ml-hero,.corbel-app[data-theme="dark"] .corbel-ab-hero{background:#0a1014;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.corbel-app[data-theme="dark"] .corbel-ml-main{background:#212b34;box-shadow:inset 0 0 0 1px rgba(255,255,255,.07)}
.corbel-app[data-theme="dark"] .corbel-ml-kpi,.corbel-app[data-theme="dark"] .corbel-ml-filter,.corbel-app[data-theme="dark"] .corbel-ml-card,.corbel-app[data-theme="dark"] .corbel-ml-empty{background:#1b242c;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-ml-kpi-label,.corbel-app[data-theme="dark"] .corbel-ml-kpi-meta,.corbel-app[data-theme="dark"] .corbel-ml-count,.corbel-app[data-theme="dark"] .corbel-ml-art-r span,.corbel-app[data-theme="dark"] .corbel-ml-art-l svg{color:#8d9aa3}
.corbel-app[data-theme="dark"] .corbel-ml-kpi-val,.corbel-app[data-theme="dark"] .corbel-ml-art-l,.corbel-app[data-theme="dark"] .corbel-ml-art-r b,.corbel-app[data-theme="dark"] .corbel-ml-name{color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-ml-meter{background:rgba(255,255,255,.12)}
.corbel-app[data-theme="dark"] .corbel-ml-meter b{background:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-ml-search svg{color:#8d9aa3}
.corbel-app[data-theme="dark"] .corbel-ml-search input{background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-ml-search input::placeholder{color:#8d9aa3}
.corbel-app[data-theme="dark"] .corbel-ml-arch button{background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);color:#a7b3bb}
.corbel-app[data-theme="dark"] .corbel-ml-arch button:hover{color:#e8eef1}
.corbel-app[data-theme="dark"] .corbel-ml-arch button[aria-pressed="true"]{background:#e8eef1;color:#0f171c;box-shadow:none}
.corbel-app[data-theme="dark"] .corbel-ml-art{background:rgba(255,255,255,.05)}
.corbel-app[data-theme="dark"] .corbel-live.is-count{background:#1b242c;color:#e8eef1;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
.corbel-app[data-theme="dark"] .corbel-live.is-count .corbel-live-dot{background:#e8eef1;box-shadow:0 0 0 3px rgba(232,238,241,.14)}
.corbel-app[data-theme="dark"] .corbel-src-ico{background:rgba(111,211,176,.14);color:#6fd3b0;box-shadow:inset 0 0 0 1px rgba(111,211,176,.18)}
.corbel-app[data-theme="dark"] .corbel-src-btn.is-ink{background:#2f8f76}
.corbel-app[data-theme="dark"] .corbel-src-btn.is-ink:hover{background:#37a087}
`;

/* ── 基础组件 ───────────────────────────────────────────────────────────── */
function Count({ value, format, duration = 1.2, delay = 0, className }: { value: number; format: (n: number) => string; duration?: number; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration, delay, ease: [0.33, 1, 0.68, 1] });
    return () => c.stop();
  }, [value, duration, delay, reduce, mv]);
  return <motion.span className={className}>{text}</motion.span>;
}

function InfoDot({ text }: { text: string }) {
  return (
    <span className="cb-faint inline-grid place-items-center rounded-full" tabIndex={0} role="note" aria-label={text} title={text}>
      <Info size={14} aria-hidden="true" />
    </span>
  );
}

function Segmented<T extends string>({ items, value, onChange, label, small = false, tabs = false, counts }: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
  tabs?: boolean;
  counts?: Partial<Record<T, number>>;
}) {
  const i = Math.max(0, items.findIndex((x) => x.id === value));
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const n = (i + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
    const next = items[n];
    if (!next) return;
    onChange(next.id);
    const btn = e.currentTarget.querySelectorAll("button")[n];
    btn?.focus();
  };
  return (
    <div role={tabs ? "tablist" : "group"} aria-label={label} onKeyDown={onKey} className="cb-well relative inline-grid auto-cols-fr grid-flow-col rounded-full p-[3px]">
      <span className="pointer-events-none absolute inset-y-[3px] left-[3px]" style={{ width: `calc((100% - 6px) / ${items.length})` }} aria-hidden="true">
        <motion.span className="cb-seg-pill block h-full rounded-full" initial={false} animate={{ x: `${i * 100}%` }} transition={{ duration: 0.5, ease: EXPO }} />
      </span>
      {items.map((it) => {
        const on = it.id === value;
        const n = counts?.[it.id];
        return (
          <button
            key={it.id}
            type="button"
            role={tabs ? "tab" : undefined}
            aria-selected={tabs ? on : undefined}
            aria-pressed={tabs ? undefined : on}
            tabIndex={tabs && !on ? -1 : 0}
            onClick={() => onChange(it.id)}
            className={`relative z-[1] inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors ${small ? "h-7 px-[11px] text-xs" : "h-8 px-3.5 text-[12.5px]"} ${on ? "" : "cb-muted hover:text-[var(--cb-text)]"}`}
          >
            {it.label}
            {n !== undefined && (
              <span className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-[18px] transition-colors ${on ? "bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]" : "cb-well cb-faint"}`}>{n}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── 顶部胶囊导航：移植自 Corbel 的 PillTabs（滑块两端各自伸展） ──────────── */
type PillItem<T extends string> = { id: T; label: string; count?: number; trail?: ReactNode };

function PillTabs<T extends string>({ items, value, onSelect, label, variant = "ink" }: {
  items: PillItem<T>[];
  value: T | null;
  onSelect: (v: T) => void;
  label: string;
  variant?: "ink" | "glass";
}) {
  const track = useRef<HTMLDivElement>(null);
  const l = useMotionValue(0);
  const r = useMotionValue(0);
  const t = useMotionValue(0);
  const b = useMotionValue(0);
  const op = useMotionValue(0);
  const clip = useTransform([l, r, t, b], ([a, c, d, e]) => `inset(${d}px ${c}px ${e}px ${a}px round 999px)`);
  const prev = useRef<[number, number] | null>(null);
  const reduce = useReducedMotion();
  const place = useCallback(
    (animated: boolean) => {
      const box = track.current;
      if (!box) return;
      const el = value ? box.querySelector<HTMLElement>(`[data-tab="${value}"]`) : null;
      if (!el || !el.offsetWidth) {
        animate(op, 0, { duration: 0.2 });
        prev.current = null;
        return;
      }
      const W = box.scrollWidth;
      const H = box.offsetHeight;
      const L0 = el.offsetLeft;
      const R0 = W - (el.offsetLeft + el.offsetWidth);
      t.set(el.offsetTop);
      b.set(H - (el.offsetTop + el.offsetHeight));
      const p = prev.current;
      prev.current = [L0, R0];
      if (!animated || reduce || !p) {
        l.set(L0);
        r.set(R0);
        animate(op, 1, { duration: p || !animated ? 0 : 0.25 });
        return;
      }
      animate(op, 1, { duration: 0.2 });
      const right = L0 > p[0];
      animate(l, L0, { duration: right ? 0.55 : 0.36, ease: right ? IN_OUT : BACK });
      animate(r, R0, { duration: right ? 0.36 : 0.55, ease: right ? BACK : IN_OUT });
    },
    [value, reduce, l, r, t, b, op],
  );
  useLayoutEffect(() => {
    place(true);
  }, [place]);
  useEffect(() => {
    const box = track.current;
    if (!box) return;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(box);
    return () => ro.disconnect();
  }, [place]);
  const ink = variant === "ink";
  const labelRow = (copy: boolean) =>
    items.map((it) => {
      const on = it.id === value;
      const inner = (
        <>
          {it.label}
          {it.count ? (
            <span className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-4 ${copy ? "corbel-pill-count" : "cb-well"}`}>{it.count}</span>
          ) : null}
          {it.trail}
        </>
      );
      const cls = `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold ${ink ? "px-4 py-2.5 text-[13.5px]" : "px-[15px] py-2 text-[13.5px]"}`;
      return copy ? (
        <span key={it.id} className={cls}>
          {inner}
        </span>
      ) : (
        <button
          key={it.id}
          type="button"
          data-tab={it.id}
          aria-current={on ? "page" : undefined}
          onClick={() => onSelect(it.id)}
          className={`${cls} relative z-[1] transition-colors ${ink ? (on ? "" : "hover:bg-[var(--cb-well)]") : on ? "" : "cb-muted hover:text-[var(--cb-text)]"}`}
        >
          {inner}
        </button>
      );
    });
  return (
    <nav aria-label={label} className={`cb-noscroll min-w-0 max-w-full overflow-x-auto rounded-full ${ink ? "bg-[var(--cb-glass)] shadow-[inset_0_0_0_1px_var(--cb-rim)]" : "bg-[var(--cb-glass)] shadow-[inset_0_0_0_1px_var(--cb-rim),var(--cb-shadow)] backdrop-blur-md"}`}>
      <div ref={track} className="relative flex w-max gap-0.5 p-1">
        {labelRow(false)}
        <motion.span aria-hidden="true" className={`pointer-events-none absolute inset-0 z-[2] flex gap-0.5 p-1 ${ink ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : "bg-[var(--cb-glass-3)]"}`} style={{ clipPath: clip, opacity: op }}>
          {labelRow(true)}
        </motion.span>
      </div>
    </nav>
  );
}

/** 在线人数胶囊里的数字：每位数字是一条滚动带，变化时滚到新数字。 */
function Odometer({ value }: { value: number }) {
  const s = num(value);
  return (
    <span className="inline-flex h-[1.3em] overflow-hidden leading-[1.3]" aria-hidden="true">
      {[...s].map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={s.length - i} className="inline-block h-[1.3em] w-[.6em] overflow-hidden text-center">
            <motion.span className="flex flex-col" initial={false} animate={{ y: `${-Number(ch) * 1.3}em` }} transition={{ duration: 0.9, ease: EXPO }}>
              {"0123456789".split("").map((d) => (
                <span key={d} className="h-[1.3em]">
                  {d}
                </span>
              ))}
            </motion.span>
          </span>
        ) : (
          <span key={`s${s.length - i}`}>{ch}</span>
        ),
      )}
    </span>
  );
}

function Land({ i = 0, className = "", children, label }: { i?: number; className?: string; children: ReactNode; label?: string }) {
  return (
    <motion.section aria-label={label} className={className} initial={{ opacity: 0, y: 26, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.9, ease: EXPO, delay: 0.05 + i * 0.07 }}>
      {children}
    </motion.section>
  );
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setSize({ w: e.contentRect.width, h: e.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

function EmptyBlock({ text }: { text: string }) {
  return (
    <div className="cb-muted grid min-h-[200px] place-items-center gap-2 text-center text-[13px]">
      <Package size={26} className="cb-faint" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

/* ── 图表小组件 ─────────────────────────────────────────────────────────── */
function KpiTile({ i, tone, label, tip, value, format, sub, more, onMore, children }: {
  i: number;
  tone: "sky" | "mint" | "lemon" | "coral";
  label: string;
  tip: string;
  value: number;
  format: (n: number) => string;
  sub: string;
  more: string;
  onMore: () => void;
  children: ReactNode;
}) {
  return (
    <motion.article
      className={`cb-tile cb-${tone} grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: BACK, delay: 0.27 + i * 0.08 }}
      whileHover={{ y: -3, transition: { duration: 0.45, ease: BACK } }}
    >
      <h2 className="cb-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
        {label} <InfoDot text={tip} />
      </h2>
      <div className="flex items-end justify-between gap-3">
        <div className="grid min-w-0 gap-2">
          <p className="whitespace-nowrap text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] max-sm:text-[22px]">
            <Count value={value} format={format} duration={1.2} delay={0.4} />
          </p>
          <p className="cb-faint flex flex-wrap items-center gap-1.5 text-[12.5px]">{sub}</p>
        </div>
        <div className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
          {children}
        </div>
      </div>
      <button type="button" onClick={onMore} className="cb-muted inline-flex w-full items-center gap-1.5 border-t border-dashed border-[var(--cb-line-2)] pt-2.5 text-left text-[12.5px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs">
        {more}
      </button>
    </motion.article>
  );
}

function MiniBars({ values, delay }: { values: number[]; delay: number }) {
  const max = Math.max(...values, 1);
  return (
    <span className="flex h-[42px] items-stretch gap-[5px]">
      {values.map((v, i) => (
        <span key={i} className="cb-well relative w-[13px] overflow-hidden rounded-[5px]">
          <motion.span
            className="absolute inset-0 rounded-[5px]"
            style={{ background: i === values.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${fillY(v * 0.92, max)}%` }}
            transition={{ duration: 1, ease: EXPO, delay: delay + i * 0.08 }}
          />
        </span>
      ))}
    </span>
  );
}

function Spark({ values, delay }: { values: number[]; delay: number }) {
  const id = useId().replace(/:/g, "");
  const pts = values.length >= 2 ? values.slice(0, 10) : [0, ...values, 0];
  const lo = Math.min(...pts) * 0.9;
  const hi = Math.max(...pts) || 1;
  const xy = pts.map((v, i) => [4 + i * (76 / (pts.length - 1)), 34 - ((v - lo) / (hi - lo || 1)) * 28] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const end = xy[xy.length - 1] ?? [80, 20];
  return (
    <svg viewBox="0 0 84 40" className="h-10 w-[84px] overflow-visible">
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0.28 }} />
          <stop offset="1" style={{ stopColor: "var(--cb-c1)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <motion.path d={`${line} L80 40 L4 40 Z`} fill={`url(#${id}g)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: delay + 0.6 }} />
      <motion.path d={line} fill="none" stroke="var(--cb-c1)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3, ease: IN_OUT, delay }} />
      <motion.circle cx={end[0]} cy={end[1]} r={3.2} fill="var(--cb-surface)" stroke="var(--cb-c1)" strokeWidth={2.2} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.5, ease: BACK, delay: delay + 1.1 }} />
    </svg>
  );
}

function MiniRing({ share, delay }: { share: number; delay: number }) {
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-well)" />
        <motion.circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-c3)" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: share }} transition={{ duration: 1.4, ease: IN_OUT, delay }} />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[11px] font-semibold">
        <Count value={share * 100} format={(n) => `${Math.round(n)}%`} duration={1.4} delay={delay} />
      </b>
    </span>
  );
}

function Equaliser({ values, delay }: { values: number[]; delay: number }) {
  return (
    <span className="flex h-[42px] items-stretch gap-[3px]">
      {values.map((v, i) => (
        <span key={i} className="cb-well relative w-[5px] overflow-hidden rounded-[3px]">
          <motion.span
            className="absolute inset-0 rounded-[3px]"
            style={{ background: i === values.length - 1 ? "var(--cb-primary)" : "var(--cb-c2)" }}
            initial={{ y: "100%" }}
            animate={{ y: `${fillY(v, 1)}%` }}
            transition={{ duration: 0.9, ease: EXPO, delay: delay + i * 0.04 }}
          />
        </span>
      ))}
    </span>
  );
}

const TICKS = 31;
const GAUGE_ARC = "M30 125 A90 90 0 0 1 210 125";
const TICK_LINES = Array.from({ length: TICKS }, (_, i) => {
  const a = Math.PI - (i / (TICKS - 1)) * Math.PI;
  const r1 = 104;
  const r2 = i % 5 === 0 ? 113 : 109;
  return { x1: 120 + r1 * Math.cos(a), y1: 125 - r1 * Math.sin(a), x2: 120 + r2 * Math.cos(a), y2: 125 - r2 * Math.sin(a) };
});

function Gauge({ score }: { score: number }) {
  const id = useId().replace(/:/g, "");
  const reduce = useReducedMotion();
  const v = useMotionValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (reduce) {
      v.set(score);
      return;
    }
    const c = animate(v, score, { duration: 1.7, delay: first.current ? 0.4 : 0, ease: IN_OUT });
    first.current = false;
    return () => c.stop();
  }, [score, reduce, v]);
  const len = useTransform(v, (x) => x / 100);
  const kx = useTransform(v, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(v, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(v, (x) => String(Math.round(x)));
  const [lit, setLit] = useState(-1);
  useMotionValueEvent(v, "change", (x) => {
    const n = x > 0.5 ? Math.round((x / 100) * (TICKS - 1)) : -1;
    setLit((p) => (p === n ? p : n));
  });
  return (
    <div className="relative mx-auto mt-0.5 w-full max-w-[290px]">
      <svg viewBox="0 0 240 136" className="block h-auto w-full overflow-visible" role="img" aria-label={`仓库健康度 ${score} / 100`}>
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: "var(--cb-c2)" }} />
            <stop offset=".55" style={{ stopColor: "var(--cb-c1)" }} />
            <stop offset="1" style={{ stopColor: "var(--cb-c4)" }} />
          </linearGradient>
        </defs>
        <g>
          {TICK_LINES.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke="var(--cb-primary)" strokeWidth={2} strokeLinecap="round" style={{ opacity: i <= lit ? 0.85 : 0.14, transition: "opacity .25s" }} />
          ))}
        </g>
        <path d={GAUGE_ARC} fill="none" stroke="var(--cb-well)" strokeWidth={16} strokeLinecap="round" />
        <motion.path d={GAUGE_ARC} fill="none" stroke={`url(#${id}g)`} strokeWidth={16} strokeLinecap="round" style={{ pathLength: len }} />
        <motion.circle r={10} cx={kx} cy={ky} fill="var(--cb-surface)" stroke="var(--cb-primary)" strokeWidth={3} />
        <motion.circle r={4} cx={kx} cy={ky} fill="var(--cb-primary)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5">
        <p className="flex items-center gap-1.5">
          <motion.b className="text-[34px] font-semibold leading-none tracking-[-0.035em]">{txt}</motion.b>
        </p>
        <small className="cb-faint text-xs">满分 100 分</small>
      </div>
    </div>
  );
}

/* ── 月度统计：Corbel 月度柱状图的套件中心版 ─────────────────────────────── */
const MONTHS = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
const STAT_YEAR = 2026;
const STAT_MONTH = 10; // 当前月为 11 月，12 月为预测
const TRAFFIC: Record<"online" | "local", Record<"cur" | "prev", number[]>> = {
  online: {
    cur: [11.2, 13.4, 16.8, 14.1, 18.9, 25.4, 21.7, 19.6, 23.8, 26.1, 27.5, 31.2],
    prev: [8.4, 9.9, 12.1, 11.6, 14.2, 18.8, 16.4, 15.1, 17.9, 18.6, 21.3, 26.8],
  },
  local: {
    cur: [7.6, 8.1, 9.4, 9.9, 10.2, 13.1, 12.6, 11.8, 12.9, 13.4, 14.8, 18.6],
    prev: [6.9, 7.2, 8.8, 8.1, 9.6, 11.4, 10.9, 10.3, 11.2, 11.9, 13.6, 17.4],
  },
};
function traffic(scope: Scope, year: "cur" | "prev"): number[] {
  if (scope !== "all") return TRAFFIC[scope][year].slice();
  return TRAFFIC.online[year].map((v, i) => +(v + (TRAFFIC.local[year][i] ?? 0)).toFixed(1));
}
function statTop(scope: Scope) {
  const top = Math.max(...traffic(scope, "cur"), ...traffic(scope, "prev")) * 1.04;
  const step = [5, 10, 15, 20, 25, 30, 40, 50].find((st) => st * 4 >= top) ?? 50;
  return step * 4;
}
const fmtK = (n: number) => (n < 0.05 ? "0" : `${Math.round(n)}k`);

function MonthChart({ scope }: { scope: Scope }) {
  const [year, setYear] = useState<"cur" | "prev">("cur");
  const [pinned, setPinned] = useState(STAT_MONTH);
  const [shown, setShown] = useState(STAT_MONTH);
  const [capKey, setCapKey] = useState(0);
  const [entered, setEntered] = useState(false);
  const [plotRef, plot] = useSize<HTMLDivElement>();
  const colsRef = useRef<HTMLDivElement>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const reduce = useReducedMotion();

  useEffect(() => {
    const t = window.setTimeout(() => setEntered(true), reduce ? 0 : 1200);
    return () => window.clearTimeout(t);
  }, [reduce]);
  useEffect(() => {
    setPinned(STAT_MONTH);
    setShown(STAT_MONTH);
  }, [scope, year]);

  const data = traffic(scope, year);
  const prev = traffic(scope, "prev");
  const cur = traffic(scope, "cur");
  const max = statTop(scope);
  const isFc = (i: number) => year === "cur" && i > STAT_MONTH;
  const done = data.filter((_, i) => !isFc(i));
  const avg = done.reduce((a, b) => a + b, 0) / Math.max(1, done.length);
  const total = done.reduce((a, b) => a + b, 0) * 1000;
  const yr = year === "cur" ? STAT_YEAR : STAT_YEAR - 1;
  const idx = Math.min(11, Math.max(0, shown));
  const v = data[idx] ?? 0;
  const yoy = year === "cur" ? ((cur[idx] ?? 0) - (prev[idx] ?? 1)) / (prev[idx] ?? 1) : null;
  const H = plot.h || 238;
  const barTop = (H * fillY(v, max)) / 100;
  const tipY = Math.max(-10, barTop - 96 - 14);
  const nearest = (x: number) => {
    const box = colsRef.current?.getBoundingClientRect();
    if (!box || !box.width) return idx;
    return Math.max(0, Math.min(11, Math.floor(((x - box.left) / box.width) * 12)));
  };
  const onKey = (i: number) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? 11 : -1;
    if (next < 0 || next > 11) return;
    e.preventDefault();
    setPinned(next);
    setShown(next);
    btns.current[next]?.focus();
  };
  const glide = entered ? { duration: 0.55, ease: EXPO } : { duration: 0.7, ease: EXPO, delay: 1.2 };

  return (
    <>
      <header className="mb-3.5 flex min-h-8 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          月度统计 <InfoDot text="套件下载量按月统计，12 月为预测值；悬停或用方向键逐月查看。" />
        </h2>
        <span className="cb-faint text-[12.5px] max-sm:order-3 max-sm:w-full">
          {num(total)} 次下载 · {year === "cur" ? "今年至今" : `${STAT_YEAR - 1} 年`}
        </span>
        <div className="ml-auto">
          <Segmented small label="年份" items={[{ id: "prev", label: String(STAT_YEAR - 1) }, { id: "cur", label: String(STAT_YEAR) }]} value={year} onChange={(y) => setYear(y as "cur" | "prev")} />
        </div>
      </header>
      <div className="relative pb-7">
        <div ref={plotRef} className="relative h-[238px] max-sm:h-[210px]">
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="relative h-0 pl-11 max-sm:pl-[38px]">
                <motion.i className="block origin-left border-t border-dashed border-[var(--cb-line-2)]" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.1, ease: EXPO, delay: 0.55 + i * 0.06 }} />
                <span className="cb-faint absolute left-0 -top-2 w-9 text-right text-[11px] max-sm:w-8">
                  <Count value={max * (1 - i / 4)} format={fmtK} duration={0.9} />
                </span>
              </div>
            ))}
          </div>
          <motion.div
            className="pointer-events-none absolute left-11 right-0 top-0 z-[2] h-0 border-t-[1.5px] border-dashed border-[var(--cb-c4)] max-sm:left-[38px]"
            initial={{ opacity: 0, y: H }}
            animate={{ opacity: 1, y: H * (1 - avg / max) }}
            transition={{ duration: 1, ease: EXPO, delay: entered ? 0.15 : 1.1 }}
            aria-hidden="true"
          >
            <span className="absolute -top-[21px] right-0 rounded-md bg-[var(--cb-sea-soft)] px-[7px] py-px text-[11px] font-semibold text-[var(--cb-sea)]">均值 {fmtK(avg)}</span>
          </motion.div>
          <div
            ref={colsRef}
            role="group"
            aria-label={`月度下载统计，${yr} 年。使用左右方向键逐月查看。`}
            className="absolute inset-y-0 left-11 right-0 grid grid-cols-12 max-sm:left-[38px]"
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") {
                const i = nearest(e.clientX);
                if (i !== shown) setShown(i);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setShown(pinned);
            }}
            onClick={(e) => {
              const i = nearest(e.clientX);
              setPinned(i);
              setShown(i);
              setCapKey((k) => k + 1);
            }}
          >
            <motion.div
              className="pointer-events-none absolute inset-y-0 left-0 z-[1] flex justify-center"
              style={{ width: "calc(100% / 12)" }}
              initial={{ x: "0%", opacity: 0 }}
              animate={{ x: `${idx * 100}%`, opacity: 1 }}
              transition={{ x: glide, opacity: { duration: 0.3, delay: entered ? 0 : 1.1 } }}
              aria-hidden="true"
            >
              <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                <motion.span
                  className={`cb-lens absolute inset-0 rounded-full ${isFc(idx) ? "is-fc" : ""}`}
                  initial={{ y: "100%" }}
                  animate={{ y: `${fillY(v, max)}%` }}
                  transition={entered ? { duration: 0.6, ease: EXPO } : { duration: 0.8, ease: EXPO, delay: 1.2 }}
                >
                  <motion.span key={capKey} className="absolute left-1/2 top-[7px] -ml-[5px] h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,.3)]" initial={{ scale: capKey ? 1.8 : 1 }} animate={{ scale: 1 }} transition={{ duration: 0.6, ease: BACK }} />
                </motion.span>
              </span>
            </motion.div>
            {MONTHS.map((m, i) => (
              <button
                key={m}
                ref={(el) => {
                  btns.current[i] = el;
                }}
                type="button"
                tabIndex={i === pinned ? 0 : -1}
                aria-label={`${m} ${yr}：${fmtK(data[i] ?? 0)} 次下载${isFc(i) ? "（预测）" : ""}`}
                onFocus={() => setShown(i)}
                onBlur={() => setShown(pinned)}
                onKeyDown={onKey(i)}
                className="group relative flex h-full justify-center rounded-[10px] focus-visible:outline-offset-[-2px]"
              >
                <span className="relative h-full w-[min(30px,66%)] overflow-hidden rounded-full">
                  <motion.span
                    className={`absolute inset-0 rounded-full ${isFc(i) ? "cb-hatch-fc" : "cb-hatch"}`}
                    initial={{ y: "100%" }}
                    animate={{ y: `${fillY(data[i] ?? 0, max)}%` }}
                    transition={{ duration: entered ? 0.77 : 1.1, ease: EXPO, delay: (entered ? 0.05 : 0.55) + i * (entered ? 0.03 : 0.045) }}
                  />
                </span>
                <motion.span
                  className={`absolute -bottom-[25px] text-[11px] transition-colors ${i === idx ? "font-semibold" : "cb-faint"}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.5 + i * 0.03 }}
                >
                  {m}
                </motion.span>
              </button>
            ))}
            <motion.div
              className="pointer-events-none absolute left-0 top-0 z-[3]"
              style={{ width: "calc(100% / 12)" }}
              initial={{ x: "0%", y: tipY, opacity: 0, scale: 0.9 }}
              animate={{ x: `${idx * 100}%`, y: tipY, opacity: 1, scale: 1 }}
              transition={{ x: glide, y: glide, opacity: { duration: 0.4, delay: entered ? 0 : 1.6 }, scale: { duration: 0.5, ease: BACK, delay: entered ? 0 : 1.6 } }}
              aria-hidden="true"
            >
              <motion.div
                className="cb-tip absolute left-1/2 top-0 min-w-[164px] rounded-xl px-3 py-2.5 text-xs"
                initial={false}
                animate={{ x: `-${10 + (idx / 11) * 80}%` }}
                transition={glide}
              >
                <p className="mb-[7px] flex items-center justify-between gap-2 font-semibold">
                  <span>{MONTHS[idx]} {yr}</span>
                  {isFc(idx) && <em className="rounded-[5px] bg-[rgba(142,195,234,.25)] px-1.5 py-px text-[11px] not-italic">预测</em>}
                </p>
                <dl className="m-0 grid gap-1">
                  <div className="flex justify-between gap-[18px]">
                    <dt className="opacity-70">下载量</dt>
                    <dd className="m-0 font-semibold"><Count value={v * 1000} format={num} duration={0.6} /></dd>
                  </div>
                  <div className="flex justify-between gap-[18px]">
                    <dt className="opacity-70">日均</dt>
                    <dd className="m-0 font-semibold">{num((v * 1000) / 30)}</dd>
                  </div>
                  <div className="flex justify-between gap-[18px]">
                    <dt className="opacity-70">同比</dt>
                    <dd className={`m-0 font-semibold ${yoy === null ? "" : yoy >= 0 ? "is-up" : "is-down"}`}>{yoy === null ? "—" : `${yoy >= 0 ? "+" : "−"}${Math.abs(yoy * 100).toFixed(1)}%`}</dd>
                  </div>
                </dl>
              </motion.div>
            </motion.div>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {MONTHS[idx]} {yr}：{num(v * 1000)} 次下载{isFc(idx) ? "（预测）" : ""}。
        </p>
      </div>
    </>
  );
}

/* ── 架构兼容矩阵：Corbel 热力图的套件中心版 ─────────────────────────────── */
function CompatMatrix({ packages }: { packages: Pkg[] }) {
  const [hot, setHot] = useState<{ r: number; c: number; x: number; y: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const list = packages.slice(0, 12);
  const n = list.length;
  const show = (r: number, c: number, el: HTMLElement) => {
    const card = cardRef.current?.getBoundingClientRect();
    const rc = el.getBoundingClientRect();
    if (!card) return;
    setHot({ r, c, x: rc.left - card.left + rc.width / 2, y: rc.top - card.top });
  };
  return (
    <div ref={cardRef} className="relative">
      <header className="mb-3.5 flex min-h-8 items-center gap-2.5">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          架构兼容矩阵 <InfoDot text="行是架构，列是套件；实心格表示该套件支持该架构。" />
        </h2>
        <div className="cb-faint ml-auto flex items-center gap-2 text-[11px]" aria-hidden="true">
          <span className="inline-flex items-center gap-1"><i className="h-3 w-3 rounded-[4px]" style={{ background: "var(--cb-heat-3)" }} />支持</span>
          <span className="inline-flex items-center gap-1"><i className="h-3 w-3 rounded-[4px]" style={{ background: "var(--cb-heat-0)" }} />不支持</span>
        </div>
      </header>
      {n === 0 ? (
        <EmptyBlock text="当前范围内没有套件" />
      ) : (
        <div className="cb-scroll overflow-x-auto pb-1">
          <div className="grid items-center gap-[6px]" style={{ gridTemplateColumns: `84px repeat(${n}, minmax(54px, 1fr))`, minWidth: 84 + n * 58 }} onPointerLeave={() => setHot(null)}>
            <span />
            {list.map((p) => (
              <span key={p.file} className="cb-faint truncate text-center text-[11px]" title={p.name}>
                {p.name.slice(0, 4)}
              </span>
            ))}
            {ARCHS.map((arch, r) => (
              <div key={arch} className="contents">
                <span className="cb-muted whitespace-nowrap text-[11.5px] font-semibold">{arch}</span>
                {list.map((p, c) => {
                  const ok = p.arch.includes(arch);
                  return (
                    <span key={p.file} className="h-8" onPointerEnter={(e) => show(r, c, e.currentTarget)}>
                      <span
                        className="block h-full rounded-[9px]"
                        style={{
                          background: ok ? "var(--cb-heat-3)" : "var(--cb-heat-0)",
                          boxShadow: hot && hot.r === r && hot.c === c ? "0 0 0 2px var(--cb-surface), 0 0 0 3.5px var(--cb-primary)" : undefined,
                          transition: "background-color .3s, box-shadow .2s",
                        }}
                      />
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
      <AnimatePresence>
        {hot && list[hot.c] && (
          <motion.div
            className="cb-tip pointer-events-none absolute left-0 top-0 z-[3] grid gap-px whitespace-nowrap rounded-[10px] px-[11px] py-[7px] text-xs"
            initial={{ opacity: 0, scale: 0.94, x: hot.x, y: hot.y - 54 }}
            animate={{ opacity: 1, scale: 1, x: hot.x, y: hot.y - 54 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ x: { duration: 0.35, ease: BACK }, y: { duration: 0.35, ease: BACK }, default: { duration: 0.25, ease: BACK } }}
            style={{ translateX: "-50%" }}
            aria-hidden="true"
          >
            <b className="max-w-[200px] truncate font-semibold">{list[hot.c]!.name}</b>
            <span className="opacity-70">
              {list[hot.c]!.arch.includes(ARCHS[hot.r]!) ? "支持" : "不支持"} {ARCHS[hot.r]}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ── 架构分布环形图 ─────────────────────────────────────────────────────── */
const GAP = 1.4;
function ArchDonut({ packages }: { packages: Pkg[] }) {
  const parts = ARCHS.map((a) => ({ label: a, value: packages.filter((p) => p.arch.includes(a)).length }));
  const sum = parts.reduce((s, p) => s + p.value, 0);
  const total = sum || 1;
  const [focus, setFocus] = useState(-1);
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);
  let acc = 0;
  const segs = parts.map((p) => {
    const s = { start: acc, len: (p.value / total) * 100 };
    acc += s.len;
    return s;
  });
  const big = parts.reduce((b, p, j) => (p.value > (parts[b]?.value ?? 0) ? j : b), 0);
  const k = focus < 0 ? big : focus;
  const p = parts[k];
  return (
    <>
      <header className="mb-3.5 flex min-h-8 items-center">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          架构分布 <InfoDot text="当前范围内套件对三种 DSM 架构的支持次数。" />
        </h2>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_168px] items-center gap-[18px] max-sm:grid-cols-1">
        <div className="min-w-0">
          <p className="text-[26px] font-semibold leading-[1.1] tracking-[-0.025em]">
            <Count value={sum} format={num} duration={1.2} delay={0.5} />
          </p>
          <p className="cb-faint mt-1.5 text-[12.5px]">架构标注 · 共 {packages.length} 个套件</p>
          <ul className="m-0 mt-3.5 grid list-none gap-0.5 p-0">
            {parts.map((part, i) => (
              <li key={part.label}>
                <button
                  type="button"
                  aria-pressed={focus === i}
                  aria-label={`${part.label}：${part.value} 个套件`}
                  onPointerEnter={() => setFocus(i)}
                  onPointerLeave={() => setFocus(-1)}
                  onFocus={() => setFocus(i)}
                  onBlur={() => setFocus(-1)}
                  onClick={() => setFocus((f) => (f === i ? -1 : i))}
                  className={`-ml-2 flex w-full items-center gap-[9px] rounded-[9px] px-2 py-1.5 transition-[background-color,opacity] duration-200 hover:bg-[var(--cb-well)] ${focus >= 0 && focus !== i ? "opacity-40" : ""}`}
                >
                  <i className="h-2.5 w-2.5 flex-none rounded-[3px]" style={{ background: `var(--cb-c${i + 1})` }} />
                  <span className="cb-muted flex-1 text-left text-[12.5px]">{part.label}</span>
                  <b className="text-[12.5px] font-semibold">{part.value}</b>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative aspect-square w-[168px] max-sm:row-start-1 max-sm:w-40 max-sm:justify-self-center">
          <svg viewBox="0 0 160 160" className="block h-full w-full overflow-visible" role="img" aria-label="架构分布环形图">
            <circle cx="80" cy="80" r="62" fill="none" stroke="var(--cb-well)" strokeWidth={20} />
            {segs.map((s, i) => (
              <motion.circle
                key={i}
                cx="80"
                cy="80"
                r="62"
                fill="none"
                strokeWidth={20}
                stroke={`var(--cb-c${i + 1})`}
                className="cursor-pointer"
                onPointerEnter={() => setFocus(i)}
                onPointerLeave={() => setFocus(-1)}
                initial={{ pathLength: 0, rotate: -90 }}
                animate={{
                  pathLength: Math.max(0, s.len - GAP) / 100,
                  rotate: -90 + (s.start + GAP / 2) * 3.6,
                  opacity: focus < 0 || focus === i ? 1 : 0.32,
                  scale: focus === i ? 1.06 : 1,
                }}
                transition={{
                  pathLength: { duration: first.current ? 1.1 : 0.9, ease: IN_OUT, delay: first.current ? 0.5 + i * 0.18 : 0.1 },
                  rotate: { duration: first.current ? 1.1 : 0.9, ease: IN_OUT, delay: first.current ? 0.5 + i * 0.18 : 0.1 },
                  default: { duration: 0.45, ease: BACK },
                }}
                style={{ originX: "50%", originY: "50%" }}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            <b className="text-[26px] font-semibold leading-[1.1] tracking-[-0.03em]">
              <Count value={p ? (p.value / total) * 100 : 0} format={(n) => `${Math.round(n)}%`} duration={0.6} />
            </b>
            <small className="cb-faint text-xs">{p?.label}</small>
          </div>
        </div>
      </div>
    </>
  );
}

/* ── 概览视图 ───────────────────────────────────────────────────────────── */
function OverviewView({ pkgs, onOpenPackages, onExport, serverMode, source, onCopySource, onSaveSource }: { pkgs: Pkg[]; onOpenPackages: (tab: PkgTab) => void; onExport: (rows: Pkg[], label: string) => void; serverMode: boolean; source: string; onCopySource: () => void; onSaveSource: (v: string) => boolean }) {
  const [scope, setScope] = useState<Scope>("all");
  const [srcEditing, setSrcEditing] = useState(false);
  const [srcDraft, setSrcDraft] = useState(source);
  const startSrcEdit = () => {
    setSrcDraft(source);
    setSrcEditing(true);
  };
  const commitSrc = () => {
    if (onSaveSource(srcDraft)) setSrcEditing(false);
  };
  const list = useMemo(() => pkgs.filter((p) => (scope === "all" ? true : scope === "online" ? p.online !== false : Boolean(p.origin && p.origin !== "builtin"))), [pkgs, scope]);
  const onlineCount = list.filter((p) => p.online !== false).length;
  const localCount = list.filter((p) => p.origin && p.origin !== "builtin").length;
  const totalBytes = list.reduce((s, p) => s + p.sizeBytes, 0);
  const avgBytes = list.length ? totalBytes / list.length : 0;
  const archCount = new Set(list.flatMap((p) => p.arch)).size;
  const archCounts = ARCHS.map((a) => list.filter((p) => p.arch.includes(a)).length);
  const sizes = list.map((p) => p.sizeBytes).sort((a, b) => a - b);
  const maxSize = Math.max(...sizes, 1);
  const eq = Array.from({ length: 10 }, (_, i) => (sizes[i] ?? 0) / maxSize);
  const score = healthScore(list);
  const note = healthNote(score);

  return (
    <div className="flex flex-col gap-4">
      <motion.div className="flex flex-wrap items-center justify-between gap-2.5" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }}>
        <div className="max-sm:flex-1 max-sm:[&>div]:w-full">
          <Segmented tabs label="统计范围" items={SCOPES} value={scope} onChange={(v) => setScope(v as Scope)} />
        </div>
        {serverMode && (
          <p className="cb-faint flex items-center gap-1.5 text-[12.5px] max-md:hidden">
            <Clock size={15} aria-hidden="true" />
            服务模式 · 已连接套件仓库
          </p>
        )}
      </motion.div>

      <div role="tabpanel" aria-label={SCOPES.find((s) => s.id === scope)?.label}>
        <div className="grid grid-cols-12 gap-4 max-sm:gap-3">
          <Land i={0} className="cb-pane corbel-src col-span-12" label="套件来源地址">
            <div className="corbel-src-top">
              <span className="corbel-src-ico" aria-hidden="true"><Layers size={26} strokeWidth={1.6} /></span>
              <div className="min-w-0 flex-1">
                <p className="corbel-src-cap">套件来源地址</p>
                {srcEditing ? (
                  <div className="corbel-src-edit">
                    <input
                      className="cb-input"
                      value={srcDraft}
                      onChange={(e) => setSrcDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitSrc();
                        if (e.key === "Escape") setSrcEditing(false);
                      }}
                      placeholder="https://your-nas:5001/"
                      aria-label="套件来源地址"
                      autoFocus
                    />
                    <button type="button" className="cb-btn cb-btn-ink cb-btn-sm flex-none" onClick={commitSrc}>
                      <Check size={14} aria-hidden="true" />
                      保存
                    </button>
                    <button type="button" className="cb-btn cb-btn-ghost cb-btn-sm flex-none" onClick={() => setSrcEditing(false)}>
                      取消
                    </button>
                  </div>
                ) : (
                  <strong className="corbel-src-url" title={source}>{source}</strong>
                )}
              </div>
              {!srcEditing && (
                <div className="corbel-src-actions">
                  <button type="button" className="corbel-src-btn" onClick={onCopySource}>
                    <Copy size={15} aria-hidden="true" />
                    复制地址
                  </button>
                  <button type="button" className="corbel-src-btn is-ink" onClick={startSrcEdit}>
                    <Pencil size={15} aria-hidden="true" />
                    修改
                  </button>
                </div>
              )}
            </div>
            <div className="corbel-src-steps">
              <div className="corbel-src-stepshead">
                <h3>在 DSM 中添加</h3>
                <span>3 步完成</span>
              </div>
              <ol className="corbel-src-list">
                <li>
                  <b className="corbel-src-num" aria-hidden="true">1</b>
                  <div><strong>打开套件中心</strong><span>DSM 桌面 → 套件中心 → 设置</span></div>
                </li>
                <li>
                  <b className="corbel-src-num" aria-hidden="true">2</b>
                  <div><strong>新增套件来源</strong><span>「套件来源」→「新增」，粘贴上面复制的地址</span></div>
                </li>
                <li>
                  <b className="corbel-src-num" aria-hidden="true">3</b>
                  <div><strong>安装套件</strong><span>确认后即可在列表中看到并安装本站套件</span></div>
                </li>
              </ol>
            </div>
          </Land>

          <section aria-label="关键指标" className="col-span-12 grid grid-cols-2 gap-4 max-sm:gap-2.5 lg:grid-cols-4">
            <KpiTile i={0} tone="sky" label="套件总数" tip="当前范围内的套件数量，含内置与本地导入。" value={list.length} format={num} sub={`已上线 ${onlineCount} · 已下线 ${list.length - onlineCount}`} more="查看套件" onMore={() => onOpenPackages("all")}>
              <MiniBars values={archCounts} delay={0.4} />
            </KpiTile>
            <KpiTile i={1} tone="mint" label="总体积" tip="当前范围内所有安装包的体积之和。" value={totalBytes} format={fmtBytes} sub={`平均每个 ${fmtBytes(avgBytes)}`} more="查看套件明细" onMore={() => onOpenPackages("all")}>
              <Spark values={sizes} delay={0.4} />
            </KpiTile>
            <KpiTile i={2} tone="lemon" label="架构覆盖" tip="当前范围内套件覆盖了几种 DSM 架构。" value={archCount} format={num} sub={`覆盖 ${archCount} / ${ARCHS.length} 种架构`} more="查看套件" onMore={() => onOpenPackages("all")}>
              <MiniRing share={archCount / ARCHS.length} delay={0.4} />
            </KpiTile>
            <KpiTile i={3} tone="coral" label="本地导入" tip="通过上传或扫描加入仓库的套件数量。" value={localCount} format={num} sub="上传或扫描导入" more="查看本地套件" onMore={() => onOpenPackages("local")}>
              <Equaliser values={eq} delay={0.4} />
            </KpiTile>
          </section>

          <Land i={1} className="cb-ocean col-span-12 flex flex-col p-5 max-sm:p-4 lg:grid lg:grid-cols-2 lg:items-center lg:gap-x-6 xl:col-span-4 xl:flex xl:items-stretch" label="仓库健康度">
            <header className="mb-3.5 flex min-h-8 items-center lg:col-span-2">
              <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
                仓库健康度 <InfoDot text="按上线率、元数据完整度与架构覆盖计算，满分 100。" />
              </h2>
            </header>
            <Gauge score={score} />
            <div className="flex flex-col xl:contents">
              <div className="mt-4 grid gap-1">
                <h3 className="text-sm font-semibold">{note[0]}</h3>
                <p className="cb-muted text-[12.5px]">{note[1]}</p>
              </div>
              <button type="button" onClick={() => onOpenPackages("all")} className="mt-auto inline-flex items-center gap-1.5 self-start pt-3.5 text-[12.5px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current">
                去管理套件 <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </Land>

          <Land i={2} className="cb-pane col-span-12 p-5 max-sm:p-4 xl:col-span-8" label="月度统计">
            <MonthChart scope={scope} />
          </Land>

          <Land i={3} className="cb-pane col-span-12 p-5 max-sm:p-4 xl:col-span-7" label="架构兼容矩阵">
            <CompatMatrix packages={list} />
          </Land>

          <Land i={4} className="cb-pane col-span-12 p-5 max-sm:p-4 xl:col-span-5" label="架构分布">
            <ArchDonut packages={list} />
          </Land>

          <Land i={5} className="cb-pane col-span-12 flex flex-wrap items-center justify-between gap-3 p-4 sm:px-[22px]" label="导出">
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold">导出套件清单</h3>
              <p className="cb-faint mt-0.5 text-[12.5px]">把当前范围内的套件信息导出为 CSV，便于备份或在表格里核对。</p>
            </div>
            <button type="button" className="cb-btn cb-btn-sm" onClick={() => onExport(list, scope === "all" ? "all" : scope === "online" ? "online" : "local")}>
              <Download size={15} aria-hidden="true" />
              导出 CSV（{list.length}）
            </button>
          </Land>
        </div>
      </div>
    </div>
  );
}

/* ── 套件列表视图 ───────────────────────────────────────────────────────── */
type PkgTab = "all" | "online" | "offline" | "local";
const PKG_TABS: { id: PkgTab; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "online", label: "已上线" },
  { id: "offline", label: "已下线" },
  { id: "local", label: "本地导入" },
];

function StatusDot({ online }: { online: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium">
      <span className={`h-2 w-2 rounded-full${online ? " cb-breathe" : ""}`} style={{ background: online ? "var(--cb-up)" : "var(--cb-warn)" }} aria-hidden="true" />
      {online ? "已上线" : "已下线"}
    </span>
  );
}

function PackagesView({ pkgs, query, setQuery, onOpen, onDownload, onUpload, tab, setTab }: { pkgs: Pkg[]; query: string; setQuery: (v: string) => void; onOpen: (p: Pkg) => void; onDownload: (p: Pkg) => void; onUpload: () => void; tab: PkgTab; setTab: (v: PkgTab) => void }) {
  const [arch, setArch] = useState<string>("all");
  const counts = useMemo(() => {
    const c: Partial<Record<PkgTab, number>> = { all: pkgs.length };
    c.online = pkgs.filter((p) => p.online !== false).length;
    c.offline = pkgs.filter((p) => p.online === false).length;
    c.local = pkgs.filter((p) => p.origin && p.origin !== "builtin").length;
    return c;
  }, [pkgs]);
  const shown = pkgs.filter((p) => {
    const st = tab === "all" ? true : tab === "online" ? p.online !== false : tab === "offline" ? p.online === false : Boolean(p.origin && p.origin !== "builtin");
    const ar = arch === "all" || p.arch.includes(arch);
    const q = !query.trim() || `${p.name} ${p.en} ${p.cat} ${p.v} ${p.file}`.toLowerCase().includes(query.trim().toLowerCase().replace(/^#/, ""));
    return st && ar && q;
  });
  const online = pkgs.filter((p) => p.online !== false).length;
  const avg = pkgs.length ? pkgs.reduce((s, p) => s + p.sizeBytes, 0) / pkgs.length : 0;
  const stats = [
    { label: "套件总数", value: pkgs.length, f: num, meta: `覆盖 ${new Set(pkgs.flatMap((p) => p.arch)).size} 种架构`, tile: true },
    { label: "已上线", value: online, f: num, meta: "DSM 套件中心可见" },
    { label: "已下线", value: pkgs.length - online, f: num, meta: "页面保留但不对外" },
    { label: "平均体积", value: avg, f: fmtBytes, meta: `共 ${fmtBytes(pkgs.reduce((s, p) => s + p.sizeBytes, 0))}` },
  ];
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="套件统计" className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            className={`${s.tile ? "cb-tile cb-sky" : "cb-pane"} grid min-w-0 content-start gap-1.5 rounded-[22px] px-5 py-[18px] max-sm:p-4`}
            initial={{ opacity: 0, y: 26, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.9, ease: EXPO, delay: 0.05 + i * 0.07 }}
          >
            <p className="cb-muted text-[12.5px] font-semibold">{s.label}</p>
            <p className="text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] max-sm:text-[22px]">
              <Count value={s.value} format={s.f} duration={1.1} delay={0.25} />
            </p>
            <p className="cb-faint truncate text-[12.5px]">{s.meta}</p>
          </motion.div>
        ))}
      </section>

      <motion.div className="grid gap-3" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.25 }}>
        <div className="cb-scroll -m-[3px] overflow-x-auto p-[3px]">
          <div className="min-w-max">
            <Segmented tabs label="套件状态" items={PKG_TABS} value={tab} onChange={setTab} counts={counts} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="架构筛选">
            {([["all", "全部架构"], ["x86_64", "x86_64"], ["armv8", "armv8"], ["noarch", "noarch"]] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={arch === id}
                onClick={() => setArch(id)}
                className={`h-8 rounded-full px-[13px] text-[12.5px] font-semibold transition-colors ${arch === id ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : "cb-muted bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)] hover:text-[var(--cb-text)]"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="relative ml-auto min-w-0 flex-[1_1_200px] sm:max-w-[300px]">
            <span className="sr-only">搜索套件</span>
            <Search size={16} className="cb-faint pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input className="cb-input cb-input-pill" placeholder="名称、标识或分类" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <button type="button" className="cb-btn cb-btn-ink cb-btn-sm" onClick={onUpload}>
            <UploadCloud size={15} aria-hidden="true" />
            上传套件
          </button>
        </div>
      </motion.div>

      <Land i={2} className="cb-pane overflow-hidden" label="套件列表">
        <div className="cb-scroll overflow-x-auto">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">套件</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-xl:hidden">开发者</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-xl:hidden">发布者</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-lg:hidden">版本</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-md:hidden">架构</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-md:hidden">发布日期</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 text-right font-semibold">大小</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-sm:hidden">状态</th>
                <th scope="col" className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-3.5 pr-5 text-right font-semibold max-sm:hidden">操作</th>
              </tr>
            </thead>
            <tbody key={`${tab}-${arch}`}>
              {shown.map((p, i) => (
                <motion.tr
                  key={p.file}
                  tabIndex={0}
                  aria-label={`套件 ${p.name}，${p.online === false ? "已下线" : "已上线"}，查看详情`}
                  onClick={() => onOpen(p)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpen(p);
                    }
                  }}
                  className="cb-row cursor-pointer border-b border-[var(--cb-line)] last:border-b-0 focus-visible:outline-offset-[-2px]"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, ease: BACK, delay: Math.min(i, 10) * 0.035 + 0.08 }}
                >
                  <td className="h-[56px] py-1.5 pl-5 pr-3.5 max-sm:pl-4">
                    <span className="flex items-center gap-2.5">
                      <span className="corbel-ico">{p.icon ? <img src={p.icon} alt="" /> : <Package size={17} aria-hidden="true" />}</span>
                      <span className="min-w-0">
                        <b className="block max-w-[200px] truncate font-semibold">{p.name}</b>
                        <small className="cb-faint block max-w-[200px] truncate text-xs">
                          {p.en} · {p.cat}
                          {p.origin && p.origin !== "builtin" ? " · 本地导入" : ""}
                        </small>
                      </span>
                    </span>
                  </td>
                  <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-xl:hidden">
                    <span className="block max-w-[120px] truncate" title={p.maintainer || ""}>
                      {p.maintainer || "—"}
                    </span>
                  </td>
                  <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-xl:hidden">
                    <span className="block max-w-[120px] truncate" title={p.distributor || p.maintainer || ""}>
                      {p.distributor || p.maintainer || "—"}
                    </span>
                  </td>
                  <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-lg:hidden">{p.v}</td>
                  <td className="whitespace-nowrap px-3.5 py-1.5 max-md:hidden">
                    <span className="cb-muted inline-flex items-center gap-1.5">{p.arch.join(" / ")}</span>
                  </td>
                  <td className="cb-muted whitespace-nowrap px-3.5 py-1.5 max-md:hidden">{spkReleased(p) || "—"}</td>
                  <td className="whitespace-nowrap px-3.5 py-1.5 text-right font-semibold">{p.size}</td>
                  <td className="whitespace-nowrap px-3.5 py-1.5 max-sm:hidden">
                    <StatusDot online={p.online !== false} />
                  </td>
                  <td className="whitespace-nowrap py-1.5 pl-3.5 pr-5 text-right max-sm:hidden">
                    <button
                      type="button"
                      className="corbel-iconbtn"
                      aria-label={`下载 ${p.name}`}
                      title="下载安装包"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDownload(p);
                      }}
                    >
                      <Download size={15} aria-hidden="true" />
                    </button>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          {!shown.length && (
            <div className="cb-muted grid place-items-center gap-1.5 px-4 py-14 text-center">
              <b className="font-semibold text-[var(--cb-text)]">没有符合条件的套件</b>
              <span>换个状态或架构筛选，或者清空搜索词。</span>
            </div>
          )}
        </div>
      </Land>
    </div>
  );
}

/* ── 侧边抽屉 ───────────────────────────────────────────────────────────── */
function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const t = window.setTimeout(() => closeRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      back.current?.focus();
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70]">
          <motion.div className="absolute inset-0 bg-[rgba(14,24,32,.28)] backdrop-blur-[6px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === "string" ? title : "详情"}
            className="cb-float absolute bottom-3 right-3 top-3 flex w-[min(480px,calc(100vw-24px))] flex-col overflow-hidden rounded-[28px] max-sm:inset-0 max-sm:w-full max-sm:rounded-none"
            initial={{ x: "105%" }}
            animate={{ x: 0 }}
            exit={{ x: "105%" }}
            transition={{ duration: 0.55, ease: EXPO }}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--cb-line)] px-[22px] py-5">
              <h2 className="min-w-0 flex-1 text-[20px] font-bold tracking-[-0.02em]">{title}</h2>
              <button ref={closeRef} type="button" onClick={onClose} aria-label="关闭" className="cb-muted grid h-9 w-9 flex-none place-items-center rounded-full transition-colors hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="cb-scroll grid flex-1 content-start gap-[18px] overflow-y-auto overscroll-contain p-[22px]">{children}</div>
            {footer && <div className="flex items-center justify-end gap-2 border-t border-[var(--cb-line)] px-[22px] py-3.5 max-sm:pb-[max(14px,env(safe-area-inset-bottom))]">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function PkgSheet({ pkg, onClose, onDownload, onToggle, onRemove }: { pkg: Pkg | null; onClose: () => void; onDownload: (p: Pkg) => void; onToggle: (p: Pkg) => void; onRemove: (p: Pkg) => void }) {
  const [held, setHeld] = useState<Pkg | null>(pkg);
  useEffect(() => {
    if (pkg) setHeld(pkg);
  }, [pkg]);
  const o = pkg ?? held;
  const online = o ? o.online !== false : true;
  const reach = online ? 2 : 1;
  const steps = ["已入库", "已校验", "已上线"];
  const src = o && o.origin && o.origin !== "builtin" ? "本地导入" : "内置仓库";
  return (
    <Sheet
      open={!!pkg}
      onClose={onClose}
      title={
        o ? (
          <span className="flex min-w-0 items-center gap-3">
            <span className="corbel-ico corbel-ico-lg">{o.icon ? <img src={o.icon} alt="" /> : <Package size={20} aria-hidden="true" />}</span>
            <span className="min-w-0">
              <b className="block truncate text-[19px] font-bold leading-tight tracking-[-0.02em]">{o.name}</b>
              <small className="cb-faint block truncate text-xs font-medium">{o.en}</small>
            </span>
          </span>
        ) : (
          "套件详情"
        )
      }
      footer={
        o ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <button type="button" className="cb-btn cb-btn-ghost cb-btn-sm" onClick={() => onRemove(o)}>
              <Trash2 size={15} aria-hidden="true" />
              移除
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="cb-btn cb-btn-sm" onClick={() => onToggle(o)}>
                {online ? <PowerOff size={15} aria-hidden="true" /> : <Power size={15} aria-hidden="true" />}
                {online ? "下线" : "上线"}
              </button>
              <button type="button" className="cb-btn cb-btn-ink cb-btn-sm" onClick={() => onDownload(o)}>
                <Download size={15} aria-hidden="true" />
                下载安装包
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      {o && (
        <>
          <div className="cb-faint flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px]">
            <StatusDot online={online} />
            <span>{o.cat}</span>
            <span>版本 {o.v}</span>
            <span>DSM {o.dsm}+</span>
            <span>{o.ch === "stable" ? "稳定版" : "测试版"}</span>
          </div>
          <p className="cb-muted text-[13.5px] leading-relaxed">{o.long || o.desc}</p>

          <ol className="relative m-0 grid list-none grid-cols-3 p-0" aria-label={`套件状态：${steps[reach]}`}>
            <span className="cb-well absolute left-[16.66%] right-[16.66%] top-[13px] h-[3px] rounded-full" aria-hidden="true">
              <motion.span className="block h-full origin-left rounded-full bg-[var(--cb-primary)]" initial={{ scaleX: 0 }} animate={{ scaleX: reach / 2 }} transition={{ duration: 0.7, ease: EXPO, delay: 0.2 }} />
            </span>
            {steps.map((s, i) => {
              const done = i <= reach;
              return (
                <li key={s} className="relative grid justify-items-center gap-1.5 text-center" aria-current={i === reach ? "step" : undefined}>
                  <motion.span
                    className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold ${done ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : "cb-faint bg-[var(--cb-surface)] shadow-[inset_0_0_0_1.5px_var(--cb-line-2)]"}`}
                    initial={false}
                    animate={{ scale: i === reach ? [0.7, 1.12, 1] : 1 }}
                    transition={{ duration: 0.6, ease: BACK, delay: 0.2 + i * 0.08 }}
                  >
                    {done ? <Check size={14} strokeWidth={2.6} aria-hidden="true" /> : i + 1}
                  </motion.span>
                  <span className={`text-[11px] ${i === reach ? "font-semibold" : "cb-faint"}`}>{s}</span>
                </li>
              );
            })}
          </ol>

          <section className="grid gap-3 border-t border-[var(--cb-line)] pt-[18px]" aria-label="安装包">
            <h3 className="text-[15px] font-semibold">安装包</h3>
            <div className="cb-well flex items-center gap-3 rounded-[14px] p-3.5">
              <span className="corbel-ico">
                <FileArchive size={18} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[13.5px] font-semibold" title={o.file}>
                  {o.file}
                </b>
                <small className="cb-faint text-xs">
                  {o.size} · {o.arch.join(" / ")}
                </small>
              </span>
            </div>
          </section>

          <section className="grid gap-3 border-t border-[var(--cb-line)] pt-[18px]" aria-label="套件信息">
            <h3 className="text-[15px] font-semibold">套件信息</h3>
            <dl className="m-0 grid grid-cols-2 gap-2">
              {(
                [
                  ["版本", o.v],
                  ["架构", o.arch.join(" / ")],
                  ["DSM 最低版本", `${o.dsm}+`],
                  ["渠道", o.ch === "stable" ? "稳定版" : "测试版"],
                  ["分类", o.cat],
                  ["来源", src],
                  ["开发者", o.maintainer || "—"],
                  ["发布者", o.distributor || o.maintainer || "—"],
                  ["发布日期", spkReleased(o) || "—"],
                  ["标识", o.en],
                  ["文件大小", o.size],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="cb-well min-w-0 rounded-[12px] px-3 py-2.5">
                  <dt className="cb-faint text-[11px] font-semibold">{k}</dt>
                  <dd className="m-0 mt-0.5 break-all text-[13px] font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      )}
    </Sheet>
  );
}

/* ── 上传面板 ───────────────────────────────────────────────────────────── */
const CHUNK_BYTES = 8 * 1024 * 1024;
const MAX_BYTES = 2 * 1024 * 1024 * 1024;
type UploadedPkg = { name?: string; v?: string; arch?: string[]; size?: string };
type ChunkResult = { ok: boolean; error?: string };

function UploadPanel({ staticPreview, tokenRequired, onUploaded, onLocalUpload }: { staticPreview: boolean; tokenRequired: boolean; onUploaded: (message: string) => void; onLocalUpload: (file: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<UploadedPkg | null>(null);
  const [token, setToken] = useState(() => {
    try {
      return window.localStorage.getItem("gpc_token") || "";
    } catch {
      return "";
    }
  });

  const pick = (f: File | null) => {
    setError("");
    setDone(null);
    setProgress(0);
    if (!f) {
      setFile(null);
      return;
    }
    if (!f.name.toLowerCase().endsWith(".spk")) {
      setFile(null);
      setError("只支持 .spk 套件文件");
      return;
    }
    if (f.size > MAX_BYTES) {
      setFile(null);
      setError(`文件 ${(f.size / 1024 / 1024 / 1024).toFixed(2)} GB 超过单包 2 GB 上限`);
      return;
    }
    setFile(f);
  };

  const send = async () => {
    if (!file || busy) return;
    const current = file;
    setBusy(true);
    setError("");
    setProgress(0);

    if (staticPreview) {
      for (const p of [28, 64, 100]) {
        setProgress(p);
        await new Promise((r) => setTimeout(r, 110));
      }
      const pkgName = current.name.replace(/\.spk$/i, "");
      setDone({ name: pkgName, v: "1.0", arch: ["noarch"], size: fmtBytes(current.size) });
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      onLocalUpload(current);
      onUploaded(`本地预览：已模拟加入「${pkgName}」，未写入 DSM 服务器`);
      setBusy(false);
      return;
    }

    try {
      const outcome = await uploadSpkBlob(current, current.name, token, setProgress);
      if (!outcome.ok) throw new Error("error" in outcome ? outcome.error : "上传失败");
      setProgress(100);
      try {
        if (token) window.localStorage.setItem("gpc_token", token);
      } catch {
        /* ignore */
      }
      setDone(outcome.pkg ?? { name: current.name });
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      onUploaded(`已上传 ${outcome.pkg?.name || current.name}`);
    } catch (exc) {
      setError(exc instanceof Error ? exc.message : String(exc));
      setProgress(0);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3">
      <div
        className={`corbel-drop${drag ? " is-drag" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          pick(e.dataTransfer.files?.[0] ?? null);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".spk"
          aria-label="选择 .spk 套件文件"
          onChange={(e) => {
            const picked = e.target.files?.[0] ?? null;
            e.target.value = "";
            pick(picked);
          }}
        />
        {file ? (
          <>
            <span className="cb-well grid h-11 w-11 place-items-center rounded-2xl">
              <FileArchive size={20} aria-hidden="true" />
            </span>
            <strong className="max-w-full break-all text-[13.5px]">{file.name}</strong>
            <span className="cb-faint text-xs">{(file.size / 1024 / 1024).toFixed(2)} MB · 点击可重新选择</span>
          </>
        ) : done ? (
          <>
            <span className="cb-well grid h-11 w-11 place-items-center rounded-2xl">
              <Check size={20} aria-hidden="true" />
            </span>
            <strong className="max-w-full break-all text-[13.5px]">{done.name || "已上传"}</strong>
            <span className="cb-faint text-xs">{staticPreview ? "已在本地预览中加入列表，可继续选择下一个包" : "已加入套件中心，可继续拖入下一个安装包"}</span>
          </>
        ) : (
          <>
            <span className="cb-well grid h-11 w-11 place-items-center rounded-2xl">
              <UploadCloud size={20} aria-hidden="true" />
            </span>
            <strong className="text-[13.5px]">拖拽 .spk 到这里，或点击选择文件</strong>
            <span className="cb-faint text-xs">支持单包最大 2 GB · 自动分片上传，断网可重试</span>
          </>
        )}
      </div>

      {staticPreview && <p className="cb-faint text-xs leading-relaxed">当前为静态预览：上传仅本地演示，不会写入 DSM 套件来源；连接服务后可真实上传。</p>}

      {tokenRequired && (
        <label className="grid gap-1.5">
          <span className="cb-muted text-[12.5px] font-semibold">管理令牌</span>
          <input type="password" className="cb-input" value={token} placeholder="容器设置了 GPC_ADMIN_TOKEN" onChange={(e) => setToken(e.target.value)} />
        </label>
      )}

      {busy && (
        <div className="corbel-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="上传进度">
          <i style={{ width: `${progress}%` }} />
        </div>
      )}

      {error && (
        <p className="flex items-center gap-2 rounded-[12px] bg-[var(--cb-down-soft)] px-3 py-2 text-[12.5px] font-semibold text-[var(--cb-down)]">
          <AlertCircle size={15} aria-hidden="true" />
          {error}
        </p>
      )}

      {done && (
        <div className="cb-well flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-[13px]">
          <Check size={16} className="text-[var(--cb-up)]" aria-hidden="true" />
          <div className="min-w-0">
            <strong className="block truncate">{done.name}</strong>
            <span className="cb-faint text-xs">{[done.v ? `版本 ${done.v}` : "", done.arch?.join(" · "), done.size].filter(Boolean).join(" · ")}</span>
          </div>
        </div>
      )}

      <button type="button" className="cb-btn cb-btn-ink w-full" disabled={!file || busy} aria-busy={busy} onClick={() => void send()}>
        {busy ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            上传中 {progress}%
          </>
        ) : (
          <>
            <UploadCloud size={16} aria-hidden="true" />
            开始上传
          </>
        )}
      </button>
    </div>
  );
}

/* ── 设置视图 ───────────────────────────────────────────────────────────── */
const PALETTE_OPTS: { id: Palette; label: string; sw: string[] }[] = [
  { id: "pastel", label: "柔彩", sw: ["#a9d2f1", "#a7e1ca", "#f1e08f", "#f6b4a3"] },
  { id: "mono", label: "黑白", sw: ["#121212", "#ffffff", "#e2e2de", "#a6a6a1"] },
  { id: "ocean", label: "海洋", sw: ["#173f5f", "#9fcbef", "#9fdce0", "#8fc6d6"] },
  { id: "sage", label: "鼠尾草", sw: ["#234a3a", "#bfe0c4", "#ece2a8", "#e9c9a7"] },
];

function PalettePicker({ value, onChange }: { value: Palette; onChange: (p: Palette) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (i: number) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + PALETTE_OPTS.length) % PALETTE_OPTS.length;
    const opt = PALETTE_OPTS[n];
    if (!opt) return;
    onChange(opt.id);
    refs.current[n]?.focus();
  };
  return (
    <div role="radiogroup" aria-label="配色方案" className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4">
      {PALETTE_OPTS.map((p, i) => {
        const on = p.id === value;
        return (
          <button
            key={p.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(p.id)}
            onKeyDown={onKey(i)}
            className={`relative flex items-center gap-2.5 rounded-[14px] p-2 pr-3.5 text-[13px] font-semibold transition-[background-color,box-shadow] duration-300 ${on ? "bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1.5px_var(--cb-text)]" : "bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)]"}`}
          >
            <span className="corbel-sw" aria-hidden="true">
              {p.sw.map((c) => (
                <i key={c} style={{ background: c }} />
              ))}
            </span>
            <span className="whitespace-nowrap">{p.label}</span>
            {on && <Check size={14} strokeWidth={2.6} aria-hidden="true" className="ml-auto" />}
          </button>
        );
      })}
    </div>
  );
}

/* ── 站点 Logo 上传 ─────────────────────────────────────────────────────── */
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"] as const;
const LOGO_MAX_SRC = 2 * 1024 * 1024;
const LOGO_MAX_EDGE = 256;

/** 读取 Logo 图片：SVG 原样保留，位图等比压缩到 256px 以内并转成 PNG，控制本地存储体积。 */
async function processLogo(file: File): Promise<string> {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) {
    throw new Error("只支持 PNG、JPG、WebP 或 SVG 图片");
  }
  if (file.size > LOGO_MAX_SRC) {
    throw new Error(`图片 ${(file.size / 1024 / 1024).toFixed(2)} MB 超过 2 MB 上限`);
  }
  if (file.type === "image/svg+xml") {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(new Error("读取图片失败"));
      fr.readAsDataURL(file);
    });
    if (dataUrl.length > 900 * 1024) throw new Error("SVG 文件过大，请精简后再上传");
    return dataUrl;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("无法解析这张图片"));
      el.src = url;
    });
    const w = img.naturalWidth || LOGO_MAX_EDGE;
    const h = img.naturalHeight || LOGO_MAX_EDGE;
    const scale = Math.min(1, LOGO_MAX_EDGE / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("当前浏览器不支持图片压缩");
    ctx.drawImage(img, 0, 0, cw, ch);
    const out = canvas.toDataURL("image/png");
    if (out.length > 900 * 1024) throw new Error("压缩后的图片仍然过大，请换一张更简单的图片");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function LogoField({ logo, onSave, onClear }: { logo: string; onSave: (dataUrl: string) => void; onClear: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const accept = async (file: File | null) => {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const dataUrl = await processLogo(file);
      onSave(dataUrl);
    } catch (exc) {
      setError(exc instanceof Error ? exc.message : String(exc));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-2">
      <div
        className={`flex flex-wrap items-center gap-3 rounded-[16px] p-3 transition-[background-color,box-shadow] ${drag ? "bg-[var(--cb-primary-soft)] shadow-[inset_0_0_0_1.5px_var(--cb-primary)]" : "cb-well shadow-[inset_0_0_0_1px_var(--cb-line)]"}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void accept(e.dataTransfer.files?.[0] ?? null);
        }}
      >
        <span className={`corbel-logo-prev${logo ? " has-logo" : ""}`} aria-hidden="true">
          {logo ? <img src={logo} alt="" /> : <ImageIcon size={22} />}
        </span>
        <span className="grid min-w-0 flex-1 basis-[200px] gap-0.5">
          <b className="text-[13.5px] font-semibold">{logo ? "已使用自定义 Logo" : "当前为默认图标"}</b>
          <small className="cb-faint text-xs leading-relaxed">PNG / JPG / WebP / SVG，自动压缩到 256px；可点击或拖入图片。Logo 保存在当前浏览器本地，用于顶栏、侧边栏与浏览器标签页。</small>
        </span>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          aria-label="选择 Logo 图片"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = "";
            void accept(f);
          }}
        />
        <span className="flex flex-none items-center gap-2">
          <button type="button" className="cb-btn cb-btn-ink cb-btn-sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <UploadCloud size={14} aria-hidden="true" />}
            {logo ? "更换 Logo" : "上传 Logo"}
          </button>
          {logo && (
            <button type="button" className="cb-btn cb-btn-ghost cb-btn-sm" onClick={onClear}>
              <RotateCcw size={14} aria-hidden="true" />
              恢复默认 Logo
            </button>
          )}
        </span>
      </div>
      {error && (
        <p role="alert" className="flex items-center gap-2 rounded-[12px] bg-[var(--cb-down-soft)] px-3 py-2 text-[12.5px] font-semibold text-[var(--cb-down)]">
          <AlertCircle size={15} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

function AvatarField({ avatar, name, onSave, onClear }: { avatar: string; name: string; onSave: (dataUrl: string) => void; onClear: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const accept = async (file: File | null) => {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const dataUrl = await processLogo(file);
      onSave(dataUrl);
    } catch (exc) {
      setError(exc instanceof Error ? exc.message : String(exc));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-2">
      <div
        className={`flex flex-wrap items-center gap-3 rounded-[16px] p-3 transition-[background-color,box-shadow] ${drag ? "bg-[var(--cb-primary-soft)] shadow-[inset_0_0_0_1.5px_var(--cb-primary)]" : "cb-well shadow-[inset_0_0_0_1px_var(--cb-line)]"}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void accept(e.dataTransfer.files?.[0] ?? null);
        }}
      >
        <span className="corbel-av corbel-admin-av !grid h-14 w-14" aria-hidden="true">
          {avatar ? <img src={avatar} alt="" /> : name ? <b className="text-[18px] font-bold">{name.charAt(0).toUpperCase()}</b> : <UserRound size={24} />}
        </span>
        <span className="grid min-w-0 flex-1 basis-[200px] gap-0.5">
          <b className="text-[13.5px] font-semibold">{avatar ? "已上传自定义头像" : "当前为默认头像"}</b>
          <small className="cb-faint text-xs leading-relaxed">PNG / JPG / WebP / SVG，自动压缩到 256px；可点击或拖入图片。头像保存在当前浏览器本地，显示在顶栏右上角。</small>
        </span>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          aria-label="选择管理员头像"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = "";
            void accept(f);
          }}
        />
        <span className="flex flex-none items-center gap-2">
          <button type="button" className="cb-btn cb-btn-ink cb-btn-sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <UploadCloud size={14} aria-hidden="true" />}
            {avatar ? "更换头像" : "上传头像"}
          </button>
          {avatar && (
            <button type="button" className="cb-btn cb-btn-ghost cb-btn-sm" onClick={onClear}>
              <RotateCcw size={14} aria-hidden="true" />
              恢复默认头像
            </button>
          )}
        </span>
      </div>
      {error && (
        <p role="alert" className="flex items-center gap-2 rounded-[12px] bg-[var(--cb-down-soft)] px-3 py-2 text-[12.5px] font-semibold text-[var(--cb-down)]">
          <AlertCircle size={15} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

function SetCard({ i, title, sub, children, action }: { i: number; title: string; sub: string; children: ReactNode; action?: ReactNode }) {
  return (
    <motion.section aria-label={title} className="cb-pane grid gap-[18px] p-4 sm:px-[22px] sm:py-5" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: BACK, delay: 0.05 + i * 0.07 }}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
          <p className="cb-faint mt-0.5 text-[13px]">{sub}</p>
        </div>
        {action}
      </header>
      {children}
    </motion.section>
  );
}

function Row({ title, desc, children }: { title: string; desc: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <span className="grid min-w-0 flex-1 basis-[220px] gap-px">
        <b className="font-semibold">{title}</b>
        <small className="cb-faint text-[12.5px]">{desc}</small>
      </span>
      {children}
    </div>
  );
}

function SettingsView(props: {
  theme: Theme;
  setTheme: (t: Theme) => void;
  palette: Palette;
  setPalette: (p: Palette) => void;
  admin: AdminProfile;
  onSaveAdmin: (next: AdminProfile, message?: string) => void;
  siteName: string;
  onSaveSiteName: (v: string) => void;
  logo: string;
  onSaveLogo: (dataUrl: string) => void;
  onClearLogo: () => void;
  source: string;
  onSaveSource: (v: string) => void;
  onResetSource: () => void;
  onCopySource: () => void;
  serverMode: boolean;
  pkgs: Pkg[];
}) {
  const { theme, setTheme, palette, setPalette, admin, onSaveAdmin, siteName, onSaveSiteName, logo, onSaveLogo, onClearLogo, source, onSaveSource, onResetSource, onCopySource, serverMode, pkgs } = props;
  const [nameDraft, setNameDraft] = useState(siteName);
  const [srcDraft, setSrcDraft] = useState(source);
  const [adminDraft, setAdminDraft] = useState({ username: admin.username, displayName: admin.displayName, role: admin.role, email: admin.email });
  useEffect(() => setNameDraft(siteName), [siteName]);
  useEffect(() => setSrcDraft(source), [source]);
  useEffect(() => {
    setAdminDraft({ username: admin.username, displayName: admin.displayName, role: admin.role, email: admin.email });
  }, [admin.username, admin.displayName, admin.role, admin.email]);
  const archCount = new Set(pkgs.flatMap((p) => p.arch)).size;
  return (
    <div className="flex flex-col gap-4">
      <SetCard i={0} title="外观" sub="主题与配色立即生效，并保存在当前浏览器本地。">
        <Row title="主题" desc="浅色适合白天，深色在夜间更省眼。">
          <Segmented label="主题" items={[{ id: "light", label: "浅色" }, { id: "dark", label: "深色" }]} value={theme} onChange={(t) => setTheme(t as Theme)} />
        </Row>
        <Row title="配色方案" desc="四套来自 Corbel 的配色，切换后仪表盘与列表同步变化。">
          <PalettePicker value={palette} onChange={setPalette} />
        </Row>
      </SetCard>

      <SetCard i={1} title="管理员" sub="管理员信息保存在当前浏览器本地，头像与显示名称用于顶栏右上角。">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid content-start gap-1.5 sm:col-span-2">
            <span className="cb-muted text-[12.5px] font-semibold">管理员头像</span>
            <AvatarField
              avatar={admin.avatar}
              name={adminDraft.displayName || adminDraft.username}
              onSave={(dataUrl) => onSaveAdmin({ ...admin, avatar: dataUrl }, "管理员头像已更新")}
              onClear={() => onSaveAdmin({ ...admin, avatar: "" }, "已恢复默认头像")}
            />
          </div>
          <div className="grid content-start gap-1.5">
            <label className="cb-muted text-[12.5px] font-semibold" htmlFor="cb-admin-username">
              用户名
            </label>
            <input id="cb-admin-username" className="cb-input" value={adminDraft.username} maxLength={24} autoComplete="username" onChange={(e) => setAdminDraft((d) => ({ ...d, username: e.target.value }))} placeholder="admin" />
            <p className="cb-faint text-xs">用于登录与标识管理员身份，留空保存将恢复为「admin」。</p>
          </div>
          <div className="grid content-start gap-1.5">
            <label className="cb-muted text-[12.5px] font-semibold" htmlFor="cb-admin-display">
              显示名称
            </label>
            <input id="cb-admin-display" className="cb-input" value={adminDraft.displayName} maxLength={24} onChange={(e) => setAdminDraft((d) => ({ ...d, displayName: e.target.value }))} placeholder="管理员" />
            <p className="cb-faint text-xs">显示在顶栏头像提示与界面署名中，留空将恢复为「管理员」。</p>
          </div>
          <div className="grid content-start gap-1.5">
            <label className="cb-muted text-[12.5px] font-semibold" htmlFor="cb-admin-role">
              角色
            </label>
            <input id="cb-admin-role" className="cb-input" value={adminDraft.role} maxLength={24} onChange={(e) => setAdminDraft((d) => ({ ...d, role: e.target.value }))} placeholder="系统管理员" />
            <p className="cb-faint text-xs">展示用的身份头衔，例如「系统管理员」「套件维护者」。</p>
          </div>
          <div className="grid content-start gap-1.5">
            <label className="cb-muted text-[12.5px] font-semibold" htmlFor="cb-admin-email">
              邮箱
            </label>
            <input id="cb-admin-email" className="cb-input" type="email" value={adminDraft.email} maxLength={80} autoComplete="email" onChange={(e) => setAdminDraft((d) => ({ ...d, email: e.target.value }))} placeholder="admin@example.com" />
            <p className="cb-faint text-xs">可选，仅保存在本地，用于展示联系信息。</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              className="cb-btn cb-btn-ghost cb-btn-sm"
              onClick={() => {
                setAdminDraft({ username: DEFAULT_ADMIN.username, displayName: DEFAULT_ADMIN.displayName, role: DEFAULT_ADMIN.role, email: DEFAULT_ADMIN.email });
                onSaveAdmin({ ...admin, username: DEFAULT_ADMIN.username, displayName: DEFAULT_ADMIN.displayName, role: DEFAULT_ADMIN.role, email: DEFAULT_ADMIN.email }, "管理员信息已恢复默认");
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              恢复默认信息
            </button>
            <button
              type="button"
              className="cb-btn cb-btn-ink cb-btn-sm"
              onClick={() => {
                const next: AdminProfile = {
                  ...admin,
                  username: adminDraft.username.trim() || DEFAULT_ADMIN.username,
                  displayName: adminDraft.displayName.trim() || DEFAULT_ADMIN.displayName,
                  role: adminDraft.role.trim() || DEFAULT_ADMIN.role,
                  email: adminDraft.email.trim(),
                };
                setAdminDraft({ username: next.username, displayName: next.displayName, role: next.role, email: next.email });
                onSaveAdmin(next, "管理员信息已保存");
              }}
            >
              保存管理员信息
            </button>
          </div>
        </div>
      </SetCard>

      <SetCard i={2} title="站点" sub="站点名称与 Logo 显示在顶栏，来源地址供 DSM 套件中心添加。">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid content-start gap-1.5 sm:col-span-2">
            <span className="cb-muted text-[12.5px] font-semibold">站点 Logo</span>
            <LogoField logo={logo} onSave={onSaveLogo} onClear={onClearLogo} />
          </div>
          <div className="grid content-start gap-1.5">
            <label className="cb-muted text-[12.5px] font-semibold" htmlFor="cb-site-name">
              站点名称
            </label>
            <div className="flex gap-2">
              <input id="cb-site-name" className="cb-input min-w-0 flex-1" value={nameDraft} maxLength={24} onChange={(e) => setNameDraft(e.target.value)} placeholder="套件中心" />
              <button type="button" className="cb-btn cb-btn-ink cb-btn-sm flex-none" onClick={() => onSaveSiteName(nameDraft)}>
                保存
              </button>
            </div>
            <p className="cb-faint text-xs">留空保存将恢复为「套件中心」。</p>
          </div>
          <div className="grid content-start gap-1.5 sm:col-span-2">
            <label className="cb-muted text-[12.5px] font-semibold" htmlFor="cb-site-src">
              套件来源地址
            </label>
            <div className="flex flex-wrap gap-2">
              <input id="cb-site-src" className="cb-input min-w-[220px] flex-1" value={srcDraft} onChange={(e) => setSrcDraft(e.target.value)} placeholder="https://your-nas:5001/" />
              <button type="button" className="cb-btn cb-btn-ink cb-btn-sm" onClick={() => onSaveSource(srcDraft)}>
                保存
              </button>
              <button type="button" className="cb-btn cb-btn-sm" onClick={onCopySource}>
                <Copy size={14} aria-hidden="true" />
                复制
              </button>
              <button type="button" className="cb-btn cb-btn-ghost cb-btn-sm" onClick={onResetSource}>
                <RotateCcw size={14} aria-hidden="true" />
                恢复默认地址
              </button>
            </div>
            <p className="cb-faint text-xs">DSM 套件中心需在 NAS 本机添加此来源地址；当前生效：{source}</p>
          </div>
        </div>
      </SetCard>

      <SetCard i={3} title="关于" sub="当前运行方式与数据概况。">
        <dl className="m-0 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              ["运行模式", serverMode ? "服务模式" : "静态预览"],
              ["套件数量", `${pkgs.length} 个`],
              ["架构覆盖", `${archCount} / 3 种`],
              ["界面版本", "Corbel 套件中心 1.0"],
            ] as [string, string][]
          ).map(([k, v]) => (
            <div key={k} className="cb-well min-w-0 rounded-[12px] px-3 py-2.5">
              <dt className="cb-faint text-[11px] font-semibold">{k}</dt>
              <dd className="m-0 mt-0.5 truncate text-[13px] font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="cb-faint flex items-start gap-2 text-xs leading-relaxed">
          <ShieldCheck size={15} className="mt-px flex-none" aria-hidden="true" />
          服务模式下，上传、上线/下线与移除会调用套件中心后端接口并同步到仓库；静态预览下仅在本地生效。界面设计语言来自 Corbel（Code and Chill 免费组件），数据与功能为本项目套件中心实现。
        </p>
      </SetCard>
    </div>
  );
}

/* ── 套件打包视图 ───────────────────────────────────────────────────────── */
type StudioSeed = { arch: string; archList: string; key: number };
type BuiltSpk = ReturnType<typeof buildSpk>;
type BuildHistoryItem = { name: string; time: string; size: number };

const SPK_HISTORY_KEY = "wb_gpc_spk_history";

const STUDIO_INITIAL: StudioConfig = {
  name: "MyPackage",
  displayname: "我的套件",
  version: "1.0.0-0001",
  arch: "noarch",
  archList: "",
  osMinVer: "7.0-40000",
  maintainer: "homebrew",
  distributor: "SSPKS",
  supportUrl: "",
  description: "在浏览器里打包的 DSM 7 演示套件。",
  startable: false,
  adminPort: "",
  adminProtocol: "http",
  licenseText: "MIT License. Demo package only.\n",
  forceExec: true,
};

/** 分片上传一个 Blob 到套件中心（与 UploadPanel 相同的协议：chunk × N → finish），最多重试 3 次。 */
async function uploadSpkBlob(blob: Blob, name: string, token: string, onProgress: (p: number) => void): Promise<{ ok: true; pkg?: UploadedPkg } | { ok: false; error: string }> {
  const base = new URLSearchParams({ name });
  if (token) base.set("token", token);
  const uploadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const total = Math.max(1, Math.ceil(blob.size / CHUNK_BYTES));

  const postChunk = (index: number, part: Blob) =>
    new Promise<ChunkResult>((resolve) => {
      const q = new URLSearchParams(base);
      q.set("id", uploadId);
      q.set("index", String(index));
      q.set("total", String(total));
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `api/upload/chunk?${q.toString()}`);
      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const p = ((index + e.loaded / e.total) / total) * 100;
        onProgress(Math.min(99, Math.round(p)));
      };
      xhr.onload = () => {
        let data: ChunkResult | null = null;
        try {
          data = JSON.parse(xhr.responseText);
        } catch {
          data = null;
        }
        resolve(xhr.status >= 200 && xhr.status < 300 && data?.ok ? { ok: true } : { ok: false, error: data?.error || `HTTP ${xhr.status}` });
      };
      xhr.onerror = () => resolve({ ok: false, error: "网络连接中断" });
      xhr.ontimeout = () => resolve({ ok: false, error: "请求超时" });
      xhr.send(part);
    });

  try {
    for (let i = 0; i < total; i++) {
      const start = i * CHUNK_BYTES;
      const end = Math.min(start + CHUNK_BYTES, blob.size);
      let lastError = "";
      let uploaded = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const result = await postChunk(i, blob.slice(start, end));
        if (result.ok) {
          uploaded = true;
          break;
        }
        lastError = result.error || "上传失败";
        if (attempt < 2) await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
      if (!uploaded) throw new Error(`第 ${i + 1}/${total} 片上传失败：${lastError}`);
      onProgress(Math.round(((i + 1) / total) * 100));
    }
    const q = new URLSearchParams(base);
    q.set("id", uploadId);
    q.set("total", String(total));
    const finish = await new Promise<{ ok: boolean; status: number; error?: string; pkg?: UploadedPkg }>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `api/upload/finish?${q.toString()}`);
      xhr.onload = () => {
        let data: (ChunkResult & { package?: UploadedPkg }) | null = null;
        try {
          data = JSON.parse(xhr.responseText);
        } catch {
          data = null;
        }
        resolve({ ok: xhr.status >= 200 && xhr.status < 300 && Boolean(data?.ok), status: xhr.status, error: data?.error, pkg: data?.package });
      };
      xhr.onerror = () => resolve({ ok: false, status: 0, error: "网络连接中断" });
      xhr.send();
    });
    if (!finish.ok) return { ok: false, error: finish.error || `合并失败（HTTP ${finish.status}）` };
    return { ok: true, pkg: finish.pkg };
  } catch (exc) {
    return { ok: false, error: exc instanceof Error ? exc.message : String(exc) };
  }
}

function CbField({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="corbel-field">
      <span className="corbel-label">{label}</span>
      {children}
      {hint && <span className="corbel-hint">{hint}</span>}
    </label>
  );
}

function StudioView({ staticPreview, tokenRequired, seed, onSeedApplied, onUploaded, onLocalUpload, onToast }: {
  staticPreview: boolean;
  tokenRequired: boolean;
  seed: StudioSeed | null;
  onSeedApplied: () => void;
  onUploaded: (message: string) => void;
  onLocalUpload: (file: File) => void;
  onToast: (message: string) => void;
}) {
  const [cfg, setCfg] = useState<StudioConfig>(STUDIO_INITIAL);
  const [files, setFiles] = useState<StudioFile[]>([]);
  const [icons, setIcons] = useState<StudioIcons | null>(null);
  const [iconUrl, setIconUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BuiltSpk | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [pubProgress, setPubProgress] = useState(0);
  const [pubMsg, setPubMsg] = useState("");
  const [pubErr, setPubErr] = useState("");
  const [token, setToken] = useState(() => {
    try {
      return window.localStorage.getItem("gpc_token") || "";
    } catch {
      return "";
    }
  });
  const [history, setHistory] = useState<BuildHistoryItem[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem(SPK_HISTORY_KEY) || "[]") as BuildHistoryItem[];
    } catch {
      return [];
    }
  });
  const dirInput = useRef<HTMLInputElement>(null);
  const appliedSeed = useRef<number | null>(null);

  useEffect(() => {
    if (!seed || appliedSeed.current === seed.key) return;
    appliedSeed.current = seed.key;
    setCfg((prev) => ({ ...prev, arch: seed.arch, archList: seed.archList }));
    onSeedApplied();
  }, [seed, onSeedApplied]);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => () => { if (iconUrl) URL.revokeObjectURL(iconUrl); }, [iconUrl]);

  const set = <K extends keyof StudioConfig>(key: K, value: StudioConfig[K]) => setCfg((prev) => ({ ...prev, [key]: value }));

  async function addFiles(list: FileList | File[] | null) {
    if (!list?.length) return;
    const incoming = await readPayloadFiles(Array.from(list));
    setFiles((prev) => {
      const map = new Map(prev.map((f) => [f.path, f]));
      incoming.forEach((f) => map.set(f.path, f));
      return Array.from(map.values()).sort((a, b) => a.path.localeCompare(b.path));
    });
    if (dirInput.current) dirInput.current.value = "";
  }

  async function addIcon(file?: File) {
    if (!file) return;
    try {
      const made = await iconFromImage(file);
      setIcons(made);
      if (iconUrl) URL.revokeObjectURL(iconUrl);
      setIconUrl(URL.createObjectURL(file));
      setError("");
    } catch (e) {
      setError(`图标读取失败：${String(e)}`);
    }
  }

  function build() {
    setError("");
    setResult(null);
    setPubMsg("");
    setPubErr("");
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(cfg.name)) {
      setError("包名只能用字母、数字、下划线、点和连字符，且以字母或数字开头。");
      return;
    }
    if (!cfg.version.trim()) {
      setError("请填写版本号。");
      return;
    }
    if (!files.length) {
      setError("请至少选择一个打包文件。");
      return;
    }
    setBusy(true);
    try {
      const ic = icons ?? { i64: placeholderIcon(64), i256: placeholderIcon(256) };
      const res = buildSpk(cfg, files, ic);
      if (url) URL.revokeObjectURL(url);
      setUrl(URL.createObjectURL(res.blob));
      setResult(res);
      const next = [{ name: res.filename, time: new Date().toLocaleString("zh-CN"), size: res.spkBytes }, ...history].slice(0, 6);
      setHistory(next);
      try {
        window.localStorage.setItem(SPK_HISTORY_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      onToast(`构建完成：${res.filename}`);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!result || publishing) return;
    setPublishing(true);
    setPubMsg("");
    setPubErr("");
    setPubProgress(0);
    try {
      if (staticPreview) {
        for (const p of [30, 68, 100]) {
          setPubProgress(p);
          await new Promise((r) => setTimeout(r, 110));
        }
        const file = new File([result.blob], result.filename, { type: "application/vnd.synology-package" });
        onLocalUpload(file);
        onUploaded(`本地预览：已把「${result.filename}」加入套件列表（未写入服务）`);
        setPubMsg("已加入本地套件列表");
        return;
      }
      const outcome = await uploadSpkBlob(result.blob, result.filename, token, setPubProgress);
      if (!outcome.ok) throw new Error("error" in outcome ? outcome.error : "上传失败");
      try {
        if (token) window.localStorage.setItem("gpc_token", token);
      } catch {
        /* ignore */
      }
      setPubProgress(100);
      onUploaded(`已上传 ${outcome.pkg?.name || result.filename}`);
      setPubMsg(`已加入套件中心：${outcome.pkg?.name || result.filename}`);
    } catch (e) {
      setPubErr(e instanceof Error ? e.message : String(e));
      setPubProgress(0);
    } finally {
      setPublishing(false);
    }
  }

  const infoPreview = makeInfo(cfg, result?.checksum || "构建时计算");
  const platform = MODEL_GROUPS.some((g) => g.platform === cfg.archList) ? cfg.archList : "";
  const sectionHead = "text-[13px] font-semibold tracking-[-0.01em]";

  return (
    <div className="corbel-st">
      <aside className="corbel-st-side">
        <div className="corbel-st-hero">
          <div className="corbel-st-hero-top">
            <span className="corbel-st-hero-ico" aria-hidden="true">
              <Hammer size={17} />
            </span>
            <span className="corbel-st-badge">
              <Lock size={12} aria-hidden="true" />
              SPK 打包 · Glass Package Center
            </span>
          </div>
          <h2>在浏览器里生成 .spk</h2>
          <p>填写元数据、挑选文件，一键生成 DSM 7 可识别的安装包；构建全程在本地完成，不上传任何文件。</p>
        </div>
        <ul className="corbel-st-points">
          <li>套件身份、描述与支持信息实时写入 INFO，右侧预览随配置同步更新。</li>
          <li>拖拽文件或选择整个文件夹，自动写入 package.tgz 根目录，可一键设为可执行。</li>
          <li>上传图标自动生成 64 / 256 PNG，未上传时使用渐变占位图标。</li>
          <li>构建完成后可下载 .spk 或发布到套件仓库；构建记录仅保存在当前浏览器。</li>
        </ul>
      </aside>

      <section className="corbel-st-main" aria-label="打包工作区">
        <div className="corbel-st-grid">
          <Land i={0} className="corbel-st-col" label="套件配置">
            <header className="corbel-st-colhead">
              <span className="corbel-ico"><Hammer size={18} aria-hidden="true" /></span>
              <div className="min-w-0">
                <h2>套件配置</h2>
                <p>包名、版本、DSM 与架构</p>
              </div>
            </header>

            <div className="corbel-form border-t border-[var(--cb-line)] pt-4">
              <h3 className={sectionHead}>1 · 套件身份</h3>
              <div className="grid gap-3">
                <CbField label="包名" hint="只允许字母、数字、_ . -">
                  <input className="cb-input" value={cfg.name} onChange={(e) => set("name", e.target.value)} />
                </CbField>
                <CbField label="显示名称">
                  <input className="cb-input" value={cfg.displayname} onChange={(e) => set("displayname", e.target.value)} />
                </CbField>
                <CbField label="版本">
                  <input className="cb-input" value={cfg.version} onChange={(e) => set("version", e.target.value)} />
                </CbField>
                <CbField label="最低 DSM" hint="例如 7.0-40000">
                  <input className="cb-input" value={cfg.osMinVer} onChange={(e) => set("osMinVer", e.target.value)} />
                </CbField>
                <CbField label="架构">
                  <select
                    className="cb-input"
                    value={cfg.arch}
                    onChange={(e) => {
                      const a = e.target.value;
                      setCfg((prev) => ({ ...prev, arch: a, archList: MODEL_GROUPS.some((g) => g.platform === prev.archList && g.arch === a) ? prev.archList : "" }));
                    }}
                  >
                    <option value="noarch">noarch（通用）</option>
                    <option value="x86_64">x86_64（Intel）</option>
                    <option value="armv8">armv8（ARM）</option>
                  </select>
                </CbField>
                <CbField label="平台列表" hint="留空则使用上面的架构；可从机型平台中选择">
                  <select
                    className="cb-input"
                    value={platform}
                    onChange={(e) => {
                      const p = e.target.value;
                      if (!p) {
                        set("archList", "");
                        return;
                      }
                      const g = MODEL_GROUPS.find((x) => x.platform === p);
                      if (g) setCfg((prev) => ({ ...prev, arch: g.arch, archList: g.platform }));
                    }}
                  >
                    <option value="">留空 · 架构 {cfg.arch}</option>
                    {MODEL_ARCHS.map((a) => (
                      <optgroup key={a} label={a}>
                        {MODEL_GROUPS.filter((g) => g.arch === a).map((g) => (
                          <option key={g.platform} value={g.platform}>{g.platform}（{g.models.length} 款机型）</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </CbField>
              </div>
            </div>
          </Land>

          <Land i={1} className="corbel-st-col" label="描述与支持">
            <header className="corbel-st-colhead">
              <span className="corbel-ico"><Info size={18} aria-hidden="true" /></span>
              <div className="min-w-0">
                <h2>描述与支持</h2>
                <p>维护者、支持网址与描述</p>
              </div>
            </header>

            <div className="corbel-form border-t border-[var(--cb-line)] pt-4">
              <h3 className={sectionHead}>2 · 描述与支持</h3>
              <div className="grid gap-3">
                <CbField label="维护者">
                  <input className="cb-input" value={cfg.maintainer} onChange={(e) => set("maintainer", e.target.value)} />
                </CbField>
                <CbField label="发行者">
                  <input className="cb-input" value={cfg.distributor} onChange={(e) => set("distributor", e.target.value)} />
                </CbField>
                <CbField label="支持网址">
                  <input className="cb-input" value={cfg.supportUrl} onChange={(e) => set("supportUrl", e.target.value)} placeholder="https://…" />
                </CbField>
                <div className="corbel-field">
                  <span className="corbel-label">服务与端口</span>
                  <div className="flex flex-wrap gap-2">
                    <input className="cb-input min-w-0 flex-[1_1_80px]" value={cfg.adminPort} onChange={(e) => set("adminPort", e.target.value)} placeholder="管理端口" aria-label="管理端口" />
                    <select className="cb-input flex-[0_0_92px]" value={cfg.adminProtocol} onChange={(e) => set("adminProtocol", e.target.value)} aria-label="管理协议">
                      <option value="http">http</option>
                      <option value="https">https</option>
                    </select>
                  </div>
                  <label className="corbel-check pt-1">
                    <input type="checkbox" checked={cfg.startable} onChange={(e) => set("startable", e.target.checked)} />
                    后台服务（startable）
                  </label>
                </div>
                <label className="corbel-field corbel-st-desc">
                  <span className="corbel-label">套件描述</span>
                  <textarea className="corbel-textarea" rows={2} value={cfg.description} onChange={(e) => set("description", e.target.value)} />
                </label>
              </div>
            </div>
          </Land>

          <Land i={2} className="corbel-st-col" label="打包内容">
            <header className="corbel-st-colhead">
              <span className="corbel-ico"><FolderOpen size={18} aria-hidden="true" /></span>
              <div className="min-w-0">
                <h2>打包内容</h2>
                <p>选择文件、上传图标、设置许可</p>
              </div>
            </header>

            <div className="corbel-form border-t border-[var(--cb-line)] pt-4">
              <h3 className={sectionHead}>3 · 打包内容</h3>
              <div
                className={`corbel-drop${drag ? " is-drag" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  void addFiles(e.dataTransfer.files);
                }}
              >
                <input
                  type="file"
                  multiple
                  aria-label="选择打包文件"
                  onChange={(e) => {
                    const picked = e.target.files;
                    void addFiles(picked ? Array.from(picked) : null);
                    e.target.value = "";
                  }}
                />
                <span className="cb-well grid h-11 w-11 flex-none place-items-center rounded-2xl"><FolderOpen size={18} aria-hidden="true" /></span>
                <span className="grid min-w-0 gap-0.5 text-left">
                  <strong className="text-[12.5px] leading-tight">拖拽文件到这里，或点击多选</strong>
                  <span className="cb-faint text-[11px] leading-tight">已选 {files.length} 个文件 · 写入 package.tgz 根目录</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="cb-btn cb-btn-sm" onClick={() => dirInput.current?.click()}>
                  <FolderOpen size={14} aria-hidden="true" />
                  选择整个文件夹
                </button>
                {files.length > 0 && (
                  <button type="button" className="cb-btn cb-btn-ghost cb-btn-sm" onClick={() => setFiles([])}>
                    <Trash2 size={14} aria-hidden="true" />
                    清空列表
                  </button>
                )}
                <input
                  ref={dirInput}
                  type="file"
                  multiple
                  className="sr-only"
                  aria-label="选择整个文件夹"
                  onChange={(e) => {
                    const picked = e.target.files;
                    void addFiles(picked ? Array.from(picked) : null);
                  }}
                  {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
                />
              </div>
              {files.length > 0 && (
                <div className="corbel-filelist">
                  {files.slice(0, 10).map((f) => (
                    <div key={f.path} className="corbel-filerow">
                      <FileArchive size={13} className="cb-faint flex-none" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate" title={f.path}>{f.path}</span>
                      <small className="cb-faint flex-none text-[11.5px]">{fmtBytes(f.size)}</small>
                      <button type="button" className="corbel-iconbtn h-6 w-6 flex-none" aria-label={`移除 ${f.path}`} onClick={() => setFiles((prev) => prev.filter((x) => x.path !== f.path))}>
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {files.length > 10 && <span className="cb-faint px-1 text-xs">还有 {files.length - 10} 个文件…</span>}
                </div>
              )}
              <label className="corbel-check">
                <input type="checkbox" checked={cfg.forceExec} onChange={(e) => set("forceExec", e.target.checked)} />
                .sh 与 scripts/ 下的文件设为可执行（0755）
              </label>
            </div>

            <div className="corbel-form border-t border-[var(--cb-line)] pt-4">
              <h3 className={sectionHead}>4 · 图标与许可</h3>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className={`corbel-logo-prev !h-12 !w-12 !rounded-[14px]${iconUrl ? " has-logo" : ""}`} aria-hidden="true">
                  {iconUrl ? <img src={iconUrl} alt="" /> : <Hammer size={20} />}
                </span>
                <label className="cb-btn cb-btn-sm">
                  <ImageIcon size={14} aria-hidden="true" />
                  {iconUrl ? "更换图标" : "上传图标"}
                  <input type="file" accept="image/*" className="sr-only" aria-label="上传套件图标" onChange={(e) => { void addIcon(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {iconUrl && (
                  <button
                    type="button"
                    className="cb-btn cb-btn-ghost cb-btn-sm"
                    onClick={() => {
                      if (iconUrl) URL.revokeObjectURL(iconUrl);
                      setIconUrl("");
                      setIcons(null);
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    默认图标
                  </button>
                )}
              </div>
              <span className="corbel-hint">自动生成 64 / 256 PNG；未上传时使用渐变占位图标。</span>
              <label className="corbel-field corbel-st-license">
                <span className="corbel-label">许可协议</span>
                <textarea className="corbel-textarea" rows={2} value={cfg.licenseText} onChange={(e) => set("licenseText", e.target.value)} />
              </label>
            </div>
          </Land>

          <div className="corbel-st-stack">
          <Land i={3} className="corbel-st-col" label="INFO 预览">
            <header className="corbel-st-colhead">
              <span className="corbel-ico"><FileArchive size={18} aria-hidden="true" /></span>
              <div className="min-w-0">
                <h2>INFO 预览</h2>
                <p>写入 spk 根目录的元数据，随配置实时更新</p>
              </div>
            </header>
            <pre className="corbel-code">{infoPreview}</pre>
          </Land>

          <Land i={4} className="corbel-st-col" label="构建与发布">
            <header className="corbel-st-colhead">
              <span className="corbel-ico"><UploadCloud size={18} aria-hidden="true" /></span>
              <div className="min-w-0">
                <h2>构建与发布</h2>
                <p>本地生成 .spk，再决定是否发布</p>
              </div>
            </header>
            <button type="button" className="cb-btn cb-btn-ink w-full" disabled={busy} aria-busy={busy} onClick={build}>
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Hammer size={16} aria-hidden="true" />}
              {busy ? "正在打包…" : "开始构建 .spk"}
            </button>
            {error && (
              <p role="alert" className="flex items-center gap-2 rounded-[12px] bg-[var(--cb-down-soft)] px-3 py-2 text-[12.5px] font-semibold text-[var(--cb-down)]">
                <AlertCircle size={15} className="flex-none" aria-hidden="true" />
                {error}
              </p>
            )}
            {result && (
              <div className="grid gap-3">
                <div className="cb-well flex items-center gap-2.5 rounded-[14px] px-3.5 py-3 text-[13px]">
                  <Check size={16} className="flex-none text-[var(--cb-up)]" aria-hidden="true" />
                  <div className="min-w-0">
                    <strong className="block truncate">{result.filename}</strong>
                    <span className="cb-faint block break-all text-xs">MD5 {result.checksum} · {fmtBytes(result.spkBytes)}（package.tgz {fmtBytes(result.tgzBytes)}）</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a className="cb-btn cb-btn-ink min-w-[130px] flex-1" href={url} download={result.filename}>
                    <Download size={15} aria-hidden="true" />
                    下载 .spk
                  </a>
                  <button type="button" className="cb-btn min-w-[150px] flex-1" disabled={publishing} onClick={() => void publish()}>
                    {publishing ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <UploadCloud size={15} aria-hidden="true" />}
                    {publishing ? `上传中 ${pubProgress}%` : staticPreview ? "加入本地套件列表" : "上传到套件中心"}
                  </button>
                </div>
                {publishing && (
                  <div className="corbel-progress" role="progressbar" aria-valuenow={pubProgress} aria-valuemin={0} aria-valuemax={100} aria-label="上传进度">
                    <i style={{ width: `${pubProgress}%` }} />
                  </div>
                )}
                {pubMsg && (
                  <p className="flex items-center gap-2 rounded-[12px] bg-[var(--cb-up-soft)] px-3 py-2 text-[12.5px] font-semibold text-[var(--cb-up)]">
                    <Check size={15} className="flex-none" aria-hidden="true" />
                    {pubMsg}
                  </p>
                )}
                {pubErr && (
                  <p role="alert" className="flex items-center gap-2 rounded-[12px] bg-[var(--cb-down-soft)] px-3 py-2 text-[12.5px] font-semibold text-[var(--cb-down)]">
                    <AlertCircle size={15} className="flex-none" aria-hidden="true" />
                    {pubErr}
                  </p>
                )}
              </div>
            )}
            {tokenRequired && !staticPreview && (
              <CbField label="管理令牌">
                <input type="password" className="cb-input" value={token} placeholder="容器设置了 GPC_ADMIN_TOKEN" onChange={(e) => setToken(e.target.value)} />
              </CbField>
            )}
            <p className="corbel-hint">打包全程在浏览器本地完成，不会上传任何文件；只有点击发布按钮后，产物才会写入套件仓库。</p>

            {history.length > 0 && (
              <div className="corbel-form border-t border-[var(--cb-line)] pt-4">
                <h3 className={sectionHead}>本机构建记录</h3>
                <p className="corbel-hint">仅保存在当前浏览器</p>
                <div className="grid gap-2">
                  {history.map((h, i) => (
                    <div key={`${h.name}-${i}`} className="cb-well grid min-w-0 gap-0.5 rounded-[12px] px-3 py-2">
                      <span className="truncate text-[12.5px] font-medium" title={h.name}>{h.name}</span>
                      <small className="cb-faint text-[11.5px]">{fmtBytes(h.size)} · {h.time}</small>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Land>
          </div>

        </div>
      </section>
    </div>
  );
}

/* ── 机型列表视图 ───────────────────────────────────────────────────────── */
function ModelsView({ onUse }: { onUse: (arch: string, platform: string) => void }) {
  const [q, setQ] = useState("");
  const [arch, setArch] = useState<string>("all");
  const totalModels = useMemo(() => MODEL_GROUPS.reduce((n, g) => n + g.models.length, 0), []);
  const x86Models = useMemo(() => MODEL_GROUPS.filter((g) => g.arch === "x86_64").reduce((n, g) => n + g.models.length, 0), []);
  const armModels = totalModels - x86Models;
  const x86Platforms = MODEL_GROUPS.filter((g) => g.arch === "x86_64").length;
  const armPlatforms = MODEL_GROUPS.length - x86Platforms;
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return MODEL_GROUPS.filter((g) => arch === "all" || g.arch === arch)
      .map((g) => {
        const hit = !k || g.platform.toLowerCase().includes(k);
        const models = hit ? g.models : g.models.filter((m) => m.toLowerCase().includes(k));
        return { ...g, models };
      })
      .filter((g) => !k || g.models.length > 0);
  }, [q, arch]);
  const shownModels = list.reduce((n, g) => n + g.models.length, 0);
  const stats = [
    { label: "支持机型", value: totalModels, meta: `${MODEL_GROUPS.length} 个平台`, share: 1 },
    { label: "x86_64 机型", value: x86Models, meta: `${x86Platforms} 个平台`, share: totalModels ? x86Models / totalModels : 0 },
    { label: "armv8 机型", value: armModels, meta: `${armPlatforms} 个平台`, share: totalModels ? armModels / totalModels : 0 },
    { label: "收录平台", value: MODEL_GROUPS.length, meta: "x86_64 与 armv8", share: 1 },
  ];

  return (
    <div className="corbel-ml">
      <aside className="corbel-ml-side">
        <div className="corbel-ml-hero">
          <div className="corbel-ml-hero-top">
            <span className="corbel-ml-hero-ico" aria-hidden="true">
              <Layers size={17} />
            </span>
            <span className="corbel-ml-badge">
              <Lock size={12} aria-hidden="true" />
              机型列表 · Glass Package Center
            </span>
          </div>
          <h2>全部可打包的 DSM 机型</h2>
          <p>机型列表是套件中心里的一个页面，按平台收录群晖与兼容 NAS 机型，选好平台即可带着架构跳到打包页。</p>
        </div>
        <ul className="corbel-ml-points">
          <li>顶部一栏机型统计：支持机型总数、x86_64 与 armv8 各有多少款，以及收录的平台数。</li>
          <li>每个平台一张卡片，可按架构筛选，也可按型号（如 DS920+）或平台名搜索，结果实时更新。</li>
          <li>点「用此平台打包」会带着架构与平台跳到打包页，直接生成 .spk 安装包。</li>
          <li>卡片底部的占比条表示该平台机型在全部机型中所占的比例。</li>
        </ul>
      </aside>

      <section className="corbel-ml-main" aria-label="机型列表">
        <div className="corbel-ml-stats">
          {stats.map((s, i) => (
            <motion.div
              key={s.label}
              className="corbel-ml-kpi"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EXPO, delay: 0.04 + i * 0.05 }}
            >
              <span className="corbel-ml-kpi-label">{s.label}</span>
              <strong className="corbel-ml-kpi-val">
                <Count value={s.value} format={num} duration={1.1} delay={0.2} />
              </strong>
              <span className="corbel-ml-kpi-meta">{s.meta}</span>
              <i className="corbel-ml-meter" aria-hidden="true"><b style={{ width: `${Math.round(s.share * 100)}%` }} /></i>
            </motion.div>
          ))}
        </div>

        <div className="corbel-ml-filter">
          <label className="corbel-ml-search">
            <span className="sr-only">搜索机型或平台</span>
            <Search size={15} aria-hidden="true" />
            <input placeholder="搜索型号（如 DS920+）或平台" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="corbel-ml-arch" role="group" aria-label="机型架构筛选">
            {([["all", "全部架构"], ...MODEL_ARCHS.map((a) => [a, a] as const)] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={arch === id} onClick={() => setArch(id)}>
                {label}
              </button>
            ))}
          </div>
          <span className="corbel-ml-count">{shownModels} 个机型 · {list.length} 个平台</span>
        </div>

        {list.length > 0 ? (
          <div className="corbel-ml-grid">
            {list.map((g, i) => (
              <motion.article
                key={g.platform}
                className="corbel-ml-card"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, ease: EXPO, delay: 0.04 + Math.min(i, 8) * 0.03 }}
              >
                <div className="corbel-ml-art">
                  <span className="corbel-ml-art-l">
                    <Cpu size={16} aria-hidden="true" />
                    {g.arch}
                  </span>
                  <span className="corbel-ml-art-r">
                    <b>{g.models.length}</b>
                    <span>款机型</span>
                  </span>
                </div>
                <strong className="corbel-ml-name" title={g.platform}>{g.platform}</strong>
                <div className="corbel-ml-chips">
                  {g.models.map((m) => <span key={m} className="corbel-model-chip">{m}</span>)}
                </div>
                <div className="corbel-ml-card-foot">
                  <i className="corbel-ml-meter" aria-hidden="true"><b style={{ width: `${Math.max(4, Math.round((g.models.length / totalModels) * 100))}%` }} /></i>
                  <button type="button" className="cb-btn cb-btn-ghost cb-btn-sm" onClick={() => onUse(g.arch, g.platform)}>
                    <Hammer size={13} aria-hidden="true" />
                    用此平台打包
                  </button>
                </div>
              </motion.article>
            ))}
          </div>
        ) : (
          <div className="corbel-ml-empty">
            <Server size={24} aria-hidden="true" />
            <h3 className="text-[15px] font-semibold">没有匹配的机型</h3>
            <p className="text-[12.5px]">换个型号或平台关键词试试。</p>
            <button type="button" className="cb-btn cb-btn-sm" onClick={() => { setQ(""); setArch("all"); }}>
              清除筛选
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

/* ── 关于视图 ───────────────────────────────────────────────────────────── */
const REPO_URL = "https://github.com/weststreetboy/glass-package-center";
const GHCR_URL = "https://github.com/weststreetboy/glass-package-center/pkgs/container/glass-package-center";
const ISSUES_URL = "https://github.com/weststreetboy/glass-package-center/issues";
const COMMITS_URL = "https://github.com/weststreetboy/glass-package-center/commits/main";
const SSPKS_URL = "https://github.com/tbc0309/sspks-imnks";
const DSM_URL = "https://www.synology.com/dsm";

const FRIEND_GROUPS: { title: string; links: { label: string; url: string }[] }[] = [
  {
    title: "套件资源",
    links: [
      { label: "Synology Download Center", url: "https://www.synology.com/support/download" },
      { label: "Synology Archive", url: "https://archive.synology.com/download" },
    ],
  },
  {
    title: "社区",
    links: [
      { label: "IMNKS.COM", url: "https://imnks.com/" },
      { label: "SynoCommunity", url: "https://synocommunity.com/" },
    ],
  },
  {
    title: "相关项目",
    links: [
      { label: "jdel/sspks", url: "https://github.com/jdel/sspks" },
      { label: "SSPKS-IMNKS", url: SSPKS_URL },
    ],
  },
];

type ClickLike = { preventDefault?: () => void };

function AboutView({ onGo }: { onGo: (v: View) => void }) {
  const go = (v: View) => (e?: ClickLike) => {
    e?.preventDefault?.();
    onGo(v);
  };
  const open = (url: string) => (e?: ClickLike) => {
    e?.preventDefault?.();
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const columns: FooterColumn[] = [
    {
      title: "套件",
      links: [
        { label: "浏览套件", href: "#", onClick: go("packages") },
        { label: "SPK 工作室", href: "#", onClick: go("studio") },
        { label: "机型列表", href: "#", onClick: go("models") },
      ],
    },
    {
      title: "部署",
      links: [
        { label: "GitHub 仓库", href: REPO_URL, onClick: open(REPO_URL) },
        { label: "GHCR 镜像", href: GHCR_URL, onClick: open(GHCR_URL) },
        { label: "Container Manager", href: DSM_URL, onClick: open(DSM_URL) },
        { label: "DSM 添加来源", href: "#", onClick: go("settings") },
      ],
    },
    {
      title: "资源",
      links: [
        { label: "SSPKS-IMNKS 源", href: SSPKS_URL, onClick: open(SSPKS_URL) },
        { label: "问题反馈", href: ISSUES_URL, onClick: open(ISSUES_URL) },
        { label: "更新记录", href: COMMITS_URL, onClick: open(COMMITS_URL) },
      ],
    },
  ];

  const actions: FooterAction[] = [
    { label: "查看源码", href: REPO_URL, icon: "star", variant: "outline", onClick: open(REPO_URL) },
    { label: "DSM 来源自检", icon: "bolt", variant: "solid", onClick: go("settings") },
  ];

  return (
    <div className="corbel-about-page">
      <div className="corbel-ab">
      <section className="corbel-ab-left">
        <div className="corbel-ab-hero">
          <div className="corbel-ab-hero-top">
            <span className="corbel-ab-hero-ico" aria-hidden="true">
              <CircleHelp size={17} />
            </span>
            <span className="corbel-ab-badge">
              <Lock size={12} aria-hidden="true" />
              关于 · Glass Package Center
            </span>
          </div>
          <div className="corbel-ab-brand">
            <span className="corbel-ab-brand-ico" aria-hidden="true">
              <svg viewBox="-60 -150 120 120" width="24" height="24">
                <g fill="#fff" stroke="#111" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M-30 -104 C-40 -112 -44 -124 -40 -138 C-32 -129 -22 -122 -13 -114 Z" />
                  <path d="M18 -114 C26 -124 36 -130 47 -133 C45 -120 41 -110 32 -101 Z" />
                  <path d="M-44 -30 C-54 -56 -54 -70 -42 -90 C-32 -110 -14 -118 2 -118 C22 -118 40 -108 48 -88 C58 -68 56 -54 48 -30 Z" />
                  <circle cx="-15" cy="-84" r="5.5" fill="#111" stroke="none" />
                  <circle cx="13" cy="-86" r="5.5" fill="#111" stroke="none" />
                  <path d="M-12 -66 C-6 -60 6 -60 12 -67" fill="none" />
                </g>
              </svg>
            </span>
            <div>
              <b>Angelstudio</b>
              <p>把每一个安装包都画成手绘故事。真实 SPK、真实版本、真实来源，全部在本地生成，不上传任何文件。</p>
            </div>
          </div>
        </div>
        <div className="corbel-ab-links">
          {columns.map((col) => (
            <div className="corbel-ab-col" key={col.title}>
              <strong>{col.title}</strong>
              <ul>
                {col.links.map((l) => (
                  <li key={l.label}>
                    <a
                      href={l.href ?? "#"}
                      target={l.href && l.href.startsWith("http") ? "_blank" : undefined}
                      rel={l.href && l.href.startsWith("http") ? "noopener noreferrer" : undefined}
                      onClick={l.onClick}
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="corbel-ab-right">
        <div className="corbel-friends" aria-label="友情链接">
          <span className="corbel-friends-title">友情链接</span>
          {FRIEND_GROUPS.map((g) => (
            <div className="corbel-friends-col" key={g.title}>
              <strong>{g.title}</strong>
              {g.links.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
                  {l.label}
                </a>
              ))}
            </div>
          ))}
        </div>

        <div className="corbel-dcf">
          <DoodleCrewFooter
            wordmark="Angelstudio"
            brand="Angelstudio"
            blurb=""
            tagline=""
            columns={[]}
            actions={actions}
            copyright="© 2026 Glass Package Center"
            legal={[]}
            socials={[
              { label: "GitHub", href: REPO_URL, onClick: open(REPO_URL) },
              { label: "问题反馈", href: ISSUES_URL, onClick: open(ISSUES_URL) },
              { label: "GHCR", href: GHCR_URL, onClick: open(GHCR_URL) },
            ]}
            preset="paper"
            height="auto"
            backToTop={false}
          />
        </div>
      </section>
      </div>
    </div>
  );
}

/* ── 根组件 ─────────────────────────────────────────────────────────────── */
type LogItem = { id: string; icon: LucideIcon; text: string; at: number };

const DOCK_NAV: { id: View; label: string; icon: LucideIcon }[] = [
  { id: "settings", label: "设置", icon: Settings },
  { id: "about", label: "关于", icon: Info },
];
const PAGE_TITLES: Record<View, string> = {
  overview: "概览",
  packages: "套件",
  studio: "打包",
  models: "机型",
  settings: "设置",
  about: "关于",
};

export default function CorbelCenter() {
  const prefs = useMemo(readPrefs, []);
  const [theme, setTheme] = useState<Theme>(prefs.theme);
  const [palette, setPalette] = useState<Palette>(prefs.palette);
  const [view, setView] = useState<View>("overview");
  const [pkgs, setPkgs] = useState<Pkg[]>(PACKAGES);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = useMemo(() => (selectedKey ? pkgs.find((p) => p.file === selectedKey) ?? null : null), [pkgs, selectedKey]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [studioSeed, setStudioSeed] = useState<StudioSeed | null>(null);
  const clearStudioSeed = useCallback(() => setStudioSeed(null), []);
  const [alerts, setAlerts] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [pkgTab, setPkgTab] = useState<PkgTab>("all");
  const [serverMode, setServerMode] = useState(false);
  const [staticPreview, setStaticPreview] = useState(() => window.location.protocol === "file:");
  const [tokenRequired, setTokenRequired] = useState(false);
  const [siteName, setSiteName] = useState(() => {
    try {
      return window.localStorage.getItem(SITE_NAME_KEY) || "套件中心";
    } catch {
      return "套件中心";
    }
  });
  const [logo, setLogo] = useState(() => {
    try {
      const saved = window.localStorage.getItem(LOGO_KEY) || "";
      return saved.startsWith("data:image/") ? saved : "";
    } catch {
      return "";
    }
  });
  const [admin, setAdmin] = useState<AdminProfile>(() => loadAdminProfile());
  const [source, setSource] = useState(() => {
    try {
      const saved = normalizeSourceUrl(window.localStorage.getItem(SOURCE_KEY) || "");
      if (saved) return saved;
    } catch {
      /* ignore */
    }
    return defaultSource();
  });
  const [log, setLog] = useState<LogItem[]>(() => {
    const items: LogItem[] = [{ id: "init-1", icon: Package, text: `已载入 ${PACKAGES.length} 个内置套件`, at: Date.now() - 60000 }];
    if (window.location.protocol !== "file:") items.push({ id: "init-2", icon: ShieldCheck, text: "已连接服务：变更会同步到套件仓库", at: Date.now() });
    return items;
  });

  const toast = useCallback((text: string) => setNotice(text), []);
  const pushLog = useCallback((text: string, icon: LucideIcon = Info) => {
    setLog((l) => [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, icon, text, at: Date.now() }, ...l].slice(0, 20));
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify({ theme, palette }));
    } catch {
      /* ignore */
    }
  }, [theme, palette]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    let link = document.head.querySelector<HTMLLinkElement>('link[data-gpc-logo="1"]');
    if (!logo) {
      link?.remove();
      return;
    }
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      link.dataset.gpcLogo = "1";
      document.head.appendChild(link);
    }
    link.type = logo.startsWith("data:image/svg") ? "image/svg+xml" : "image/png";
    link.href = logo;
  }, [logo]);

  const loadPackages = useCallback(async () => {
    if (window.location.protocol === "file:") {
      setStaticPreview(true);
      return;
    }
    try {
      const res = await fetch("api/packages", { cache: "no-store" });
      if (!res.ok) {
        setStaticPreview(true);
        return;
      }
      const data = await res.json();
      if (Array.isArray(data?.packages) && data.packages.length) {
        setPkgs(data.packages as Pkg[]);
        setServerMode(true);
        setStaticPreview(false);
        setTokenRequired(Boolean(data?.capabilities?.tokenRequired));
      } else {
        setStaticPreview(true);
      }
    } catch {
      setStaticPreview(true);
    }
  }, []);

  useEffect(() => {
    void loadPackages();
  }, [loadPackages]);

  function openSheet(p: Pkg) {
    setSelectedKey(p.file);
  }

  function download(p: Pkg) {
    const a = document.createElement("a");
    a.href = `packages/${p.file}`;
    a.download = p.file;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setNotice(`开始下载 ${p.name}`);
    pushLog(`下载 ${p.name}`, Download);
  }

  async function toggleOnline(p: Pkg) {
    const next = p.online === false;
    if (!next && !window.confirm(`将「${p.name}」下线？下线后 DSM 套件中心不再显示它，已安装的不受影响。`)) return;
    if (!serverMode) {
      setPkgs((cur) => cur.map((item) => (item.file === p.file ? { ...item, online: next } : item)));
      const msg = next ? `「${p.name}」已在本地预览中上线（未同步服务）` : `「${p.name}」已在本地预览中下线（未同步服务）`;
      setNotice(msg);
      pushLog(msg, next ? Power : PowerOff);
      return;
    }
    try {
      let token = "";
      try {
        token = window.localStorage.getItem("gpc_token") || "";
      } catch {
        token = "";
      }
      const q = new URLSearchParams();
      if (token) q.set("token", token);
      const res = await fetch(`api/packages/${encodeURIComponent(p.file)}/status?${q}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ online: next }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        const msg = next ? `「${p.name}」已上线，DSM 套件中心可见` : `「${p.name}」已下线，DSM 套件中心不再显示`;
        setNotice(msg);
        pushLog(msg, next ? Power : PowerOff);
        void loadPackages();
      } else if (res.status === 403) {
        setNotice("需要管理令牌：请在「打包」页填写令牌后重试");
      } else {
        setNotice(data?.error || "操作失败");
      }
    } catch {
      setNotice("操作失败：无法连接服务");
    }
  }

  async function removePackage(p: Pkg) {
    if (!window.confirm(`从套件中心移除「${p.name}」？安装包文件也会一并删除。`)) return;
    if (!serverMode) {
      setPkgs((cur) => cur.filter((item) => item.file !== p.file));
      setSelectedKey(null);
      const msg = `已在本地预览中移除「${p.name}」（未同步服务）`;
      setNotice(msg);
      pushLog(msg, Trash2);
      return;
    }
    try {
      const res = await fetch(`api/packages/${encodeURIComponent(p.file)}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setSelectedKey(null);
        setNotice(`已移除 ${p.name}`);
        pushLog(`移除 ${p.name}`, Trash2);
        void loadPackages();
      } else {
        setNotice(data?.error || "移除失败");
      }
    } catch {
      setNotice("移除失败：无法连接服务");
    }
  }

  async function addLocalPackage(file: File) {
    const base = file.name.replace(/\.spk$/i, "");
    const { icon, info } = await readSpkMeta(file);
    const pid = (info.package || "").trim() || base;
    const name = (info.displayname || "").trim() || pid;
    const desc = (info.description || "").trim();
    const dsmMatch = /(\d+\.\d+)/.exec(info.os_min_ver || "");
    const pkg: Pkg = {
      id: `local-${Date.now().toString(36)}`,
      name,
      en: pid,
      cat: inferSpkCat(name, desc),
      v: (info.version || "").trim() || "1.0.0",
      desc: desc || "本地预览导入的套件（未写入服务器）。",
      long: desc || "本地预览导入的套件（未写入服务器）。连接服务后上传会写入 DSM 套件来源并自动解析版本、架构与图标。",
      arch: normSpkArch(info.arch || "noarch"),
      dsm: dsmMatch ? dsmMatch[1] : "7.0",
      ch: ["yes", "true", "1"].includes(String(info.beta || "").toLowerCase()) ? "beta" : "stable",
      file: file.name,
      size: fmtBytes(file.size),
      sizeBytes: file.size,
      icon,
      official: String(info.maintainer || "").toLowerCase().startsWith("synology"),
      maintainer: (info.maintainer || "").trim(),
      distributor: (info.distributor || "").trim(),
      released: fmtSpkDate(file.lastModified),
      real: false,
      origin: "local",
      online: true,
    };
    setPkgs((cur) => [pkg, ...cur.filter((item) => item.file !== pkg.file)]);
  }

  function handleLocalUpload(file: File) {
    void addLocalPackage(file);
    pushLog(`本地预览加入 ${file.name}`, UploadCloud);
  }

  function exportCsv(rows: Pkg[], label: string) {
    const head = ["名称", "标识", "版本", "架构", "DSM", "渠道", "分类", "大小", "状态", "文件名"];
    const body = rows.map((p) => [p.name, p.en, p.v, p.arch.join(" / "), p.dsm, p.ch, p.cat, p.size, p.online === false ? "已下线" : "已上线", p.file]);
    const csv = [head, ...body].map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(",")).join("\n");
    try {
      const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `套件清单-${label}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      /* 沙箱预览可能拦截下载，仍给出提示 */
    }
    setNotice(`已导出 套件清单-${label}.csv（${rows.length} 个套件）`);
  }

  function saveSiteName(next: string) {
    const v = next.trim() || "套件中心";
    setSiteName(v);
    try {
      window.localStorage.setItem(SITE_NAME_KEY, v);
    } catch {
      /* ignore */
    }
    setNotice("站点名称已保存");
  }

  function saveLogo(dataUrl: string) {
    setLogo(dataUrl);
    try {
      window.localStorage.setItem(LOGO_KEY, dataUrl);
      setNotice("站点 Logo 已更新");
      pushLog("更新站点 Logo", ImageIcon);
    } catch {
      setNotice("Logo 已应用，但浏览器本地存储空间不足，刷新后可能丢失");
      pushLog("更新站点 Logo（未持久化）", ImageIcon);
    }
  }

  function clearLogo() {
    setLogo("");
    try {
      window.localStorage.removeItem(LOGO_KEY);
    } catch {
      /* ignore */
    }
    setNotice("已恢复默认 Logo");
    pushLog("恢复默认站点 Logo", ImageIcon);
  }

  function saveAdmin(next: AdminProfile, message = "管理员信息已保存") {
    const clean: AdminProfile = {
      avatar: next.avatar.startsWith("data:image/") ? next.avatar : "",
      username: next.username.trim() || DEFAULT_ADMIN.username,
      displayName: next.displayName.trim() || DEFAULT_ADMIN.displayName,
      role: next.role.trim() || DEFAULT_ADMIN.role,
      email: next.email.trim(),
    };
    setAdmin(clean);
    try {
      window.localStorage.setItem(ADMIN_KEY, JSON.stringify(clean));
      setNotice(message);
      pushLog(message, UserRound);
    } catch {
      setNotice("管理员信息已应用，但浏览器本地存储空间不足，刷新后可能丢失");
      pushLog("更新管理员信息（未持久化）", UserRound);
    }
  }

  function saveSource(next: string) {
    const v = normalizeSourceUrl(next);
    if (!v) {
      setNotice("来源地址无效，请输入 http(s) 地址");
      return false;
    }
    setSource(v);
    try {
      window.localStorage.setItem(SOURCE_KEY, v);
    } catch {
      /* ignore */
    }
    setNotice("套件来源地址已保存");
    return true;
  }

  function resetSource() {
    try {
      window.localStorage.removeItem(SOURCE_KEY);
    } catch {
      /* ignore */
    }
    setSource(defaultSource());
    setNotice("已恢复默认来源地址");
  }

  function copySource() {
    const text = source;
    const done = () => setNotice("已复制套件来源地址");
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text: string, done: () => void) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      done();
    } catch {
      setNotice("复制失败，请手动选择地址复制");
    }
  }

  const logTime = (at: number) => {
    const diff = Math.max(0, Date.now() - at);
    if (diff < 60000) return "刚刚";
    if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
    return new Date(at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  };
  const onlineCount = pkgs.filter((p) => p.online !== false).length;
  const topItems: PillItem<TopTab>[] = [
    { id: "overview", label: "概览" },
    { id: "packages", label: "套件" },
    { id: "studio", label: "打包" },
    { id: "models", label: "机型" },
  ];
  const topValue: TopTab | null = view === "overview" || view === "packages" || view === "studio" || view === "models" ? view : null;

  return (
    <div className="cb corbel-app" data-theme={theme} data-palette={palette}>
      <style>{STYLE}</style>
      <div className="corbel-mesh cb-mesh" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      <aside className="corbel-dock" aria-label="快捷操作">
        <button type="button" className="cb-dock-btn" aria-label="上传套件" onClick={() => setUploadOpen(true)}>
          <UploadCloud size={19} aria-hidden="true" />
          <span className="cb-tipr">上传套件</span>
        </button>
        {DOCK_NAV.map((item) => (
          <button key={item.id} type="button" className="cb-dock-btn" aria-label={item.label} aria-current={view === item.id ? "page" : undefined} onClick={() => setView(item.id)}>
            <item.icon size={19} aria-hidden="true" />
            <span className="cb-tipr">{item.label}</span>
          </button>
        ))}
        <span className="corbel-dock-sep" aria-hidden="true" />
        <button type="button" className="cb-dock-btn" aria-label="通知" aria-expanded={alerts} onClick={() => setAlerts((v) => !v)}>
          <Bell size={19} aria-hidden="true" />
          {log.length > 0 && <i className="corbel-dot cb-breathe" aria-hidden="true" />}
          <span className="cb-tipr">通知</span>
        </button>
        <button type="button" className="cb-dock-btn" aria-label={theme === "dark" ? "切换到浅色主题" : "切换到深色主题"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
          <span className="cb-tipr">{theme === "dark" ? "浅色主题" : "深色主题"}</span>
        </button>
      </aside>

      <AnimatePresence>
        {alerts && (
          <>
            <div className="fixed inset-0 z-[55]" onClick={() => setAlerts(false)} aria-hidden="true" />
            <div className="corbel-alerts-anchor">
              <motion.div className="corbel-pop is-dock cb-float" initial={{ opacity: 0, x: -8, scale: 0.97 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: -6, scale: 0.97 }} transition={{ duration: 0.22, ease: BACK }}>
                <div className="mb-2 flex items-center justify-between px-1">
                  <b className="text-[13.5px] font-semibold">动态</b>
                  <button type="button" className="cb-faint text-xs font-semibold hover:text-[var(--cb-text)]" onClick={() => setAlerts(false)}>
                    关闭
                  </button>
                </div>
                <ul className="corbel-log">
                  {log.map((item) => (
                    <li key={item.id}>
                      <span className="cb-well mt-0.5 grid h-7 w-7 flex-none place-items-center rounded-full">
                        <item.icon size={14} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <b className="block text-[12.5px] font-semibold leading-snug">{item.text}</b>
                        <small className="cb-faint text-[11px]">{logTime(item.at)}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>

      <div className="corbel-shell">
        <header className="corbel-top">
          <div className="corbel-brand">
            <span className={`corbel-brand-mark${logo ? " has-logo" : ""}`} aria-hidden="true">
              {logo ? <img src={logo} alt="" /> : <Layers size={18} />}
            </span>
            <h1 className="truncate text-[15.5px] font-semibold leading-tight tracking-[-0.02em]">{siteName}</h1>
          </div>

          <div className="corbel-topnav">
            <PillTabs<TopTab>
              items={topItems}
              value={topValue}
              onSelect={(v) => setView(v)}
              label="顶部导航"
              variant="ink"
            />
          </div>

          <div className="corbel-top-right">
            <span
              className={`corbel-av corbel-admin-av${admin.avatar ? " has-img" : ""}`}
              role="img"
              aria-label={`${admin.displayName}（${admin.role}）`}
              title={`${admin.displayName} · ${admin.role}${admin.email ? ` · ${admin.email}` : ""}`}
            >
              {admin.avatar ? <img src={admin.avatar} alt="" /> : admin.displayName ? <b className="text-[13px] font-bold">{admin.displayName.charAt(0).toUpperCase()}</b> : <UserRound size={18} aria-hidden="true" />}
            </span>
          </div>
        </header>

        {view !== "about" && (
          <div className="corbel-pagehead">
            <h2 className="corbel-pagetitle">{PAGE_TITLES[view]}</h2>
            {view === "overview" && (
              <span className="corbel-live" role="status" aria-label={`${onlineCount} 个套件在线`}>
                <i className="corbel-live-dot cb-breathe" aria-hidden="true" />
                <b>
                  <Odometer value={onlineCount} />
                </b>
                <span>个套件在线</span>
              </span>
            )}
            {view === "models" && (
              <span className="corbel-live is-count" role="status" aria-label={`${MODEL_GROUPS.reduce((n, g) => n + g.models.length, 0)} 个机型在列`}>
                <i className="corbel-live-dot cb-breathe" aria-hidden="true" />
                <b>
                  <Odometer value={MODEL_GROUPS.reduce((n, g) => n + g.models.length, 0)} />
                </b>
                <span>个机型在列</span>
              </span>
            )}
          </div>
        )}

        <main>
          {view === "overview" && (
            <OverviewView pkgs={pkgs} onOpenPackages={(t) => { setPkgTab(t); setView("packages"); }} onExport={exportCsv} serverMode={serverMode} source={source} onCopySource={copySource} onSaveSource={saveSource} />
          )}
          {view === "packages" && (
            <PackagesView pkgs={pkgs} query={query} setQuery={setQuery} onOpen={openSheet} onDownload={download} onUpload={() => setUploadOpen(true)} tab={pkgTab} setTab={setPkgTab} />
          )}
          {/* 打包视图常驻挂载，切换页面后保留已填写的配置与已选文件 */}
          <div hidden={view !== "studio"}>
            <StudioView
              staticPreview={staticPreview}
              tokenRequired={tokenRequired}
              seed={studioSeed}
              onSeedApplied={clearStudioSeed}
              onToast={setNotice}
              onUploaded={(message) => {
                setNotice(message);
                pushLog(message, UploadCloud);
                if (!staticPreview) void loadPackages();
              }}
              onLocalUpload={handleLocalUpload}
            />
          </div>
          {view === "models" && (
            <ModelsView
              onUse={(arch, platform) => {
                setStudioSeed({ arch, archList: platform, key: Date.now() });
                setView("studio");
              }}
            />
          )}
          {view === "about" && <AboutView onGo={setView} />}
          {view === "settings" && (
            <SettingsView
              theme={theme}
              setTheme={setTheme}
              palette={palette}
              setPalette={setPalette}
              admin={admin}
              onSaveAdmin={saveAdmin}
              siteName={siteName}
              onSaveSiteName={saveSiteName}
              logo={logo}
              onSaveLogo={saveLogo}
              onClearLogo={clearLogo}
              source={source}
              onSaveSource={saveSource}
              onResetSource={resetSource}
              onCopySource={copySource}
              serverMode={serverMode}
              pkgs={pkgs}
            />
          )}
        </main>
      </div>

      <PkgSheet pkg={selected} onClose={() => setSelectedKey(null)} onDownload={download} onToggle={(p) => void toggleOnline(p)} onRemove={(p) => void removePackage(p)} />

      <Sheet open={uploadOpen} onClose={() => setUploadOpen(false)} title="上传套件">
        <p className="cb-faint -mt-1 text-[12.5px] leading-relaxed">把打包好的 .spk 拖进来，立刻出现在列表和 DSM 套件来源中。</p>
        <UploadPanel
          staticPreview={staticPreview}
          tokenRequired={tokenRequired}
          onUploaded={(message) => {
            setNotice(message);
            pushLog(message, UploadCloud);
            if (!staticPreview) void loadPackages();
          }}
          onLocalUpload={handleLocalUpload}
        />
      </Sheet>

      <AnimatePresence>
        {notice && (
          <motion.div className="corbel-toast" role="status" aria-live="polite" initial={{ opacity: 0, y: 12, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.25, ease: BACK }}>
            <Info size={15} aria-hidden="true" />
            {notice}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
