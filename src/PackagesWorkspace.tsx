"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
} from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import LiquidNavbar, { type NimbusFx } from "./LiquidNavbar";
import LiquidGlassExpandableSidebar, { type GlassNavGroup } from "./LiquidGlassExpandableSidebar";
import {
  ArrowDownRight,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Calendar,
  Check,
  ChevronRight,
  CircleCheck,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Home,
  Layers,
  Moon,
  MoreHorizontal,
  Package,
  Paperclip,
  Pencil,
  Power,
  PowerOff,
  Search,
  Server,
  Settings2,
  Share2,
  ShieldCheck,
  Sun,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
  Boxes,
  Info,
  HardDrive,
  Hammer,
} from "lucide-react";
import { styles } from "./gw-styles";
import { PACKAGES, SOURCE, type Pkg } from "./packages.data";
import { MODEL_ARCHS, MODEL_GROUPS } from "./models.data";
import SpkStudio from "./SpkStudio";
import PackageUpload from "./PackageUpload";

gsap.registerPlugin(useGSAP);

export type GlassSettings = {
  blur: number;
  opacity: number;
  saturation: number;
  tint: string;
  edge: number;
};

// 全站统一玻璃外观的基准材质：高不透明中性磨砂，明暗主题自适应、不透出底层白块
const defaults: GlassSettings = {
  blur: 24,
  opacity: 0.88,
  saturation: 1.15,
  tint: "#ffffff",
  edge: 0.26,
};

// 与 SSPKS-IMNKS 上游 conf/sspks.yaml footer.columns 保持一致
const FRIEND_LINKS = [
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
      { label: "SSPKS-IMNKS", url: "https://github.com/tbc0309/sspks-imnks" },
    ],
  },
];

const tabs = [
  { id: "browse", label: "套件", icon: Home },
  { id: "studio", label: "打包", icon: Hammer },
  { id: "installed", label: "已收录", icon: Boxes },
  { id: "models", label: "机型", icon: Server },
  { id: "about", label: "关于", icon: Info },
] as const;
type View = (typeof tabs)[number]["id"];

// 每个 tab 在 Liquid Navbar 里播放的小动画，与 LiquidNavbar 的 items 顺序一一对应
const LIQUID_FX: NimbusFx[] = ["glow", "spin", "plane", "drop", "wave"];

const CATS = ["全部", "网络", "多媒体", "工具", "系统", "开发", "安全"] as const;
const ARCHS = ["x86_64", "armv8", "noarch"] as const;
const PKG_LABELS: Record<string, string> = {
  HelloPkg: "基础示例包",
  LocalDemo: "本地测试包",
  sspksrepo: "自托管套件中心",
};
const displayPkgId = (p: Pkg) => PKG_LABELS[p.en] ?? p.en;

const ARCH_COLORS = ["#3b82f6", "#8ab4f8", "#34d399"];

/** 环形图：按架构数量占比拆环，对应参考图第一张卡片的甜甜圈 */
function StatDonut({ data }: { data: { arch: string; count: number }[] }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  const radius = 20;
  const ring = 2 * Math.PI * radius;
  let acc = 0;
  return (
    <svg className="pc-stat-chart pc-stat-chart-donut" viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r={radius} fill="none" stroke="var(--gw-line)" strokeWidth="10" />
      {total > 0 &&
        data.map((d, i) => {
          if (!d.count) return null;
          const len = (d.count / total) * ring;
          const node = (
            <circle
              key={d.arch}
              cx="28"
              cy="28"
              r={radius}
              fill="none"
              stroke={ARCH_COLORS[i % ARCH_COLORS.length]}
              strokeWidth="10"
              strokeDasharray={`${Math.max(len - 2.6, 0.8)} ${ring}`}
              strokeDashoffset={-acc}
              transform="rotate(-90 28 28)"
            />
          );
          acc += len;
          return node;
        })}
    </svg>
  );
}

/** 折线图：把一组数值平滑连成走势线，对应参考图右侧的迷你曲线 */
function StatSpark({ values, color }: { values: number[]; color: string }) {
  const w = 86;
  const h = 42;
  const pad = 4;
  const pts = values.length >= 2 ? values : [values[0] ?? 0, values[0] ?? 0];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const step = (w - pad * 2) / (pts.length - 1);
  const coords = pts.map((v, i) => ({
    x: pad + i * step,
    y: h - pad - ((v - min) / span) * (h - pad * 2),
  }));
  let d = `M${coords[0].x.toFixed(2)},${coords[0].y.toFixed(2)}`;
  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1];
    const cur = coords[i];
    const dx = (cur.x - prev.x) / 2.6;
    d += ` C${(prev.x + dx).toFixed(2)},${prev.y.toFixed(2)} ${(cur.x - dx).toFixed(2)},${cur.y.toFixed(2)} ${cur.x.toFixed(2)},${cur.y.toFixed(2)}`;
  }
  return (
    <svg className="pc-stat-chart" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 柱状图：把一组数值画成等宽柱子，颜色由回调决定 */
function StatBars({ values, fill }: { values: number[]; fill: (index: number, value: number) => string }) {
  const count = Math.max(values.length, 1);
  const max = Math.max(...values, 1);
  const w = 86;
  const h = 42;
  const gap = 4;
  const bar = (w - gap * (count - 1)) / count;
  return (
    <svg className="pc-stat-chart" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {values.map((v, i) => {
        const height = Math.max(6, (v / max) * 32);
        return (
          <rect
            key={i}
            x={i * (bar + gap)}
            y={h - 5 - height}
            width={bar}
            height={height}
            rx="3"
            fill={fill(i, v)}
            opacity="0.92"
          />
        );
      })}
    </svg>
  );
}


const SOURCE_KEY = "wb_gpc_source_url";
const SITE_NAME_KEY = "gpc_site_name";
const SITE_LOGO_KEY = "gpc_site_logo";
const GLASS_KEY = "gpc_glass_settings";
type SourceCfg = {
  url: string;
  note: string;
  custom: boolean;
  origin: "link" | "saved" | "default";
};

function normalizeSourceUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value)
    ? value
    : `http://${value}`;
  try {
    const u = new URL(candidate);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
}

function currentSiteUrl(): string {
  // 部署后默认把「当前站点根地址」作为套件来源，避免一直显示写死的演示地址。
  // 仅file://（本地双击打开）回退到演示地址；http(s) 一律用当前 origin + pathname。
  try {
    const u = new URL(window.location.href);
    if (u.protocol === "http:" || u.protocol === "https:") {
      const path = u.pathname.replace(/\/index\.html$/i, "").replace(/\/+$/, "");
      return `${u.origin}${path}/`;
    }
  } catch {
    /* ignore */
  }
  return "";
}

function readSource(): SourceCfg {
  const site = currentSiteUrl();
  const fallback: SourceCfg = site
    ? {
        url: site,
        note: `此地址为当前站点的访问地址，自动识别。若你的 SSPKS 源是另一个地址，请点「修改」直接填写并保存；DSM 套件中心需在 NAS 本机添加来源。`,
        custom: false,
        origin: "default",
      }
    : {
        url: SOURCE.url,
        note: SOURCE.note,
        custom: false,
        origin: "default",
      };
  try {
    const params = new URLSearchParams(window.location.search);
    let fromLink = false;
    if (params.has("source")) {
      const next = normalizeSourceUrl(params.get("source") || "");
      if (next) {
        window.localStorage.setItem(SOURCE_KEY, next);
        fromLink = true;
      }
      try {
        const clean = new URL(window.location.href);
        clean.searchParams.delete("source");
        window.history.replaceState(
          null,
          "",
          `${clean.pathname}${clean.search}${clean.hash}`,
        );
      } catch {
        /* file:// 等场景可能不允许改写地址，忽略 */
      }
    }
    const saved = normalizeSourceUrl(
      window.localStorage.getItem(SOURCE_KEY) || "",
    );
    if (saved) {
      return {
        url: saved,
        note: `当前地址来自${fromLink ? "本次访问链接" : "本机保存的设置"}，只存在此浏览器里；DSM 套件中心需在 NAS 本机添加来源。点「重置」恢复默认演示地址。`,
        custom: true,
        origin: fromLink ? "link" : "saved",
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

const bounded = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const normalize = (v: Partial<GlassSettings>): GlassSettings => ({
  blur: bounded(v.blur ?? defaults.blur, 0, 40, defaults.blur),
  opacity: bounded(v.opacity ?? defaults.opacity, 0.08, 0.9, defaults.opacity),
  saturation: bounded(
    v.saturation ?? defaults.saturation,
    0.5,
    2,
    defaults.saturation,
  ),
  edge: bounded(v.edge ?? defaults.edge, 0, 1, defaults.edge),
  tint: /^#[0-9a-f]{6}$/i.test(v.tint ?? "") ? v.tint! : defaults.tint,
});
const readGlass = (): GlassSettings => {
  try {
    const raw = window.localStorage.getItem(GLASS_KEY);
    return raw ? normalize(JSON.parse(raw) as Partial<GlassSettings>) : normalize(defaults);
  } catch {
    return normalize(defaults);
  }
};

function ArchIcon({ arch }: { arch: string }) {
  return arch === "noarch" ? <ShieldCheck size={14} aria-hidden="true" /> : <Cpu size={14} aria-hidden="true" />;
}

export default function PackagesWorkspace({
  brand = "套件中心",
  userName,
  backgroundImage,
  className = "",
  style,
  useHostTheme = true,
  theme = "system",
}: {
  brand?: string;
  userName?: string;
  backgroundImage?: string;
  className?: string;
  style?: CSSProperties;
  useHostTheme?: boolean;
  theme?: "system" | "light" | "dark";
}) {
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const id = useId().replace(/:/g, "");
  const [view, setView] = useState<View>("browse");
  // 点击上传/设置这类"动作项"时临时接管 active，让水滴滑过去再弹回（不改变实际 view）。
  const [liquidPulse, setLiquidPulse] = useState<number | null>(null);
  const liquidPulseTimer = useRef<number | null>(null);
  useEffect(() => () => { if (liquidPulseTimer.current) window.clearTimeout(liquidPulseTimer.current); }, []);
  function pulseLiquid(idx: number) {
    setLiquidPulse(idx);
    if (liquidPulseTimer.current) window.clearTimeout(liquidPulseTimer.current);
    liquidPulseTimer.current = window.setTimeout(() => setLiquidPulse(null), 900);
  }
  const [material, setMaterial] = useState(readGlass);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 站点设置中心的当前分区：站点信息 / 上传套件 / 玻璃外观
  type SettingsSection = "site" | "upload" | "glass";
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("site");
  const [localTheme, setLocalTheme] = useState(theme);
  const [filter, setFilter] = useState("");
  const [cat, setCat] = useState<string>("全部");
  const [arch, setArch] = useState<string>("全部");
  const [channel, setChannel] = useState<string>("全部");
  const [modelQuery, setModelQuery] = useState("");
  const [modelArch, setModelArch] = useState<string>("全部");
  const [notice, setNotice] = useState("");
  const [alerts, setAlerts] = useState(false);
  const [selected, setSelected] = useState<Pkg | null>(null);
  const [source, setSource] = useState<SourceCfg>(readSource);
  const [editingSource, setEditingSource] = useState(false);
  const [sourceDraft, setSourceDraft] = useState("");
  // 运行时列表：容器内的服务返回内置 + 上传 + 扫描到的套件；静态打开时回落到内置数据
  const [pkgs, setPkgs] = useState<Pkg[]>(PACKAGES);
  const [serverMode, setServerMode] = useState(false);
  const [staticPreview, setStaticPreview] = useState(() => window.location.protocol === "file:");
  const [tokenRequired, setTokenRequired] = useState(false);
  // 站点品牌定制：名称与 Logo 存在浏览器本地，纯静态页面也能生效
  const [siteName, setSiteName] = useState<string>(() => {
    try { return window.localStorage.getItem(SITE_NAME_KEY) || brand; } catch { return brand; }
  });
  const [siteLogo, setSiteLogo] = useState<string>(() => {
    try { return window.localStorage.getItem(SITE_LOGO_KEY) || ""; } catch { return ""; }
  });
  const [siteNameDraft, setSiteNameDraft] = useState("");
  const [editingSiteName, setEditingSiteName] = useState(false);
  const siteLogoInput = useRef<HTMLInputElement>(null);

  const loadPackages = async () => {
    try {
      const res = await fetch("api/packages", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.packages) && data.packages.length) {
        setPkgs(data.packages as Pkg[]);
        setServerMode(true);
        setStaticPreview(false);
        setTokenRequired(Boolean(data?.capabilities?.tokenRequired));
      }
    } catch {
      // 以 file:// 或静态托管打开时没有接口，继续用内置数据与本地演示
      setStaticPreview(true);
    }
  };

  useEffect(() => {
    void loadPackages();
  }, []);

  // SPK 工作室上传成功后通知列表刷新
  useEffect(() => {
    const refresh = () => void loadPackages();
    window.addEventListener("gpc:packages-updated", refresh);
    return () => window.removeEventListener("gpc:packages-updated", refresh);
  }, []);

  // 页脚等外部入口可直接打开设置中心并定位到指定分区
  useEffect(() => {
    const open = (event: Event) => {
      const section = (event as CustomEvent<{ section?: SettingsSection }>).detail?.section;
      if (section === "site" || section === "upload" || section === "glass") setSettingsSection(section);
      setSettingsOpen(true);
      setAlerts(false);
    };
    window.addEventListener("gpc:open-settings", open);
    return () => window.removeEventListener("gpc:open-settings", open);
  }, []);

  // 静态预览下把选择的 .spk 作为本地演示套件插入列表，便于验证上传与详情交互
  const addLocalPackage = (file: File) => {
    const base = file.name.replace(/\.spk$/i, "");
    const pkg: Pkg = {
      id: `local-${Date.now().toString(36)}`,
      name: base,
      en: base,
      cat: "工具",
      v: "1.0",
      desc: "本地预览演示上传的套件，未写入 DSM 服务器。",
      long: "本地预览演示上传的套件，未写入 DSM 服务器。",
      arch: ["noarch"],
      dsm: "7.0",
      ch: "stable",
      file: file.name,
      size: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
      sizeBytes: file.size,
      icon: PACKAGES[0]?.icon ?? "",
      official: false,
      real: false,
      origin: "upload",
      online: true,
    };
    setPkgs((cur) => [pkg, ...cur.filter((item) => item.file !== pkg.file)]);
  };

  const removePackage = async (p: Pkg) => {
    if (!window.confirm(`从套件中心移除「${p.name}」？安装包文件也会一并删除。`)) return;
    if (staticPreview) {
      setPkgs((cur) => cur.filter((item) => item.file !== p.file));
      setSelected(null);
      setNotice(`已在本地预览中移除「${p.name}」（未同步服务）`);
      return;
    }
    try {
      const res = await fetch(`api/packages/${encodeURIComponent(p.file)}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setSelected(null);
        setNotice(`已移除 ${p.name}`);
        void loadPackages();
      } else {
        setNotice(data?.error || "移除失败");
      }
    } catch {
      setNotice("移除失败：无法连接服务");
    }
  };

  // 上线 / 下线：下线后该套件不再出现在 DSM 套件来源清单，页面保留并标注
  const setOnline = async (p: Pkg, online: boolean) => {
    if (!online && !window.confirm(`将「${p.name}」下线？下线后 DSM 套件中心不再显示它，已安装的不受影响。`)) return;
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
        body: JSON.stringify({ online }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setNotice(online ? `「${p.name}」已上线，DSM 套件中心可见` : `「${p.name}」已下线，DSM 套件中心不再显示`);
        setSelected((cur) => (cur && cur.file === p.file ? { ...cur, online } : cur));
        void loadPackages();
      } else if (res.status === 403) {
        setNotice("需要管理令牌：请在设置中心的上传套件里填写令牌后重试");
      } else {
        setNotice(data?.error || "操作失败");
      }
    } catch {
      setNotice("操作失败：无法连接服务");
    }
  };

  // 详情弹窗统一入口：服务模式走后端状态接口，静态预览仅切换本地展示状态
  const toggleOnline = (p: Pkg) => {
    const next = p.online === false;
    if (!serverMode) {
      if (!next && !window.confirm(`将「${p.name}」下线？此操作仅在本地预览中生效，不会同步到 DSM 套件中心。`)) return;
      setPkgs((cur) => cur.map((item) => (item.file === p.file ? { ...item, online: next } : item)));
      setSelected((cur) => (cur && cur.file === p.file ? { ...cur, online: next } : cur));
      setNotice(next ? `「${p.name}」已在本地预览中上线（未同步服务）` : `「${p.name}」已在本地预览中下线（未同步服务）`);
      return;
    }
    void setOnline(p, next);
  };

  useEffect(() => setLocalTheme(theme), [theme]);
  useEffect(() => {
    if (settingsOpen)
      root.current
        ?.querySelector<HTMLButtonElement>(".gpc-settings-close")
        ?.focus();
  }, [settingsOpen]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const fmtBytes = (n: number) =>
    n >= 1024 * 1024
      ? `${(n / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(n / 1024))} KB`;

  const totalBytes = pkgs.reduce((s, p) => s + p.sizeBytes, 0);
  const archCounts = ARCHS.map((a) => ({
    arch: a,
    count: pkgs.filter((p) => p.arch.includes(a)).length,
  }));

  // 统计卡片的数据源
  const stableCount = pkgs.filter((p) => p.ch === "stable").length;
  const betaCount = pkgs.length - stableCount;
  const onlineCount = pkgs.filter((p) => p.online !== false).length;
  const offlineCount = pkgs.length - onlineCount;
  const share = (n: number) => (pkgs.length ? Math.round((n / pkgs.length) * 100) : 0);
  const archTop = archCounts.reduce((a, b) => (b.count > a.count ? b : a), archCounts[0]);
  const avgBytes = pkgs.length ? totalBytes / pkgs.length : 0;
  const sizeCurve = (() => {
    const sorted = pkgs.map((p) => p.sizeBytes).sort((a, b) => a - b);
    let acc = 0;
    return sorted.map((v) => (acc += v));
  })();
  const maxBytes = sizeCurve.length ? sizeCurve[sizeCurve.length - 1] : 0;
  const maxSingle = pkgs.reduce((m, p) => Math.max(m, p.sizeBytes), 0);

  const visible = useMemo(
    () =>
      pkgs.filter((p) => {
        const hay = `${p.name} ${p.en} ${p.desc} ${p.cat} ${p.arch.join(" ")}`.toLowerCase();
        if (filter && !hay.includes(filter.toLowerCase())) return false;
        if (cat !== "全部" && p.cat !== cat) return false;
        if (arch !== "全部" && !p.arch.includes(arch)) return false;
        if (channel !== "全部" && p.ch !== channel) return false;
        return true;
      }),
    [filter, cat, arch, channel, pkgs],
  );

  const filteredModels = useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    return MODEL_GROUPS
      .filter((g) => modelArch === "全部" || g.arch === modelArch)
      .map((g) => {
        const platformHit = !!q && g.platform.toLowerCase().includes(q);
        const models = !q || platformHit
          ? g.models
          : g.models.filter((m) => m.toLowerCase().includes(q));
        return { ...g, models };
      })
      .filter((g) => !q || g.models.length > 0);
  }, [modelQuery, modelArch]);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const panels = content.current?.querySelectorAll(".gw-reveal");
        if (!panels?.length) return;
        gsap.fromTo(
          panels,
          { y: 12, opacity: 0.45, filter: "blur(3px)" },
          {
            y: 0,
            opacity: 1,
            filter: "blur(0px)",
            duration: 0.48,
            stagger: 0.045,
            ease: "power3.out",
            clearProps: "transform,opacity,filter",
          },
        );
      });
      return () => mm.revert();
    },
    { scope: root, dependencies: [view, cat, arch, channel], revertOnUpdate: true },
  );

  function updateGlass(patch: Partial<GlassSettings>) {
    const next = normalize({ ...material, ...patch });
    setMaterial(next);
    try {
      window.localStorage.setItem(GLASS_KEY, JSON.stringify(next));
    } catch {
      /* 隐私模式下可能禁用存储，忽略 */
    }
  }
  function closeSettings() {
    setSettingsOpen(false);
  }
  function changeView(next: View) {
    setView(next);
    setAlerts(false);
    setSelected(null);
  }
  // 上传与设置都进入同一个「站点设置」中心，只是定位到不同分区。
  function openUpload() {
    setSettingsSection("upload");
    setSettingsOpen(true);
    setAlerts(false);
    setSelected(null);
  }
  function toggleSettings() {
    setSettingsOpen((v) => {
      if (!v) setSettingsSection("site");
      return !v;
    });
    setAlerts(false);
  }

  // 液态导航 6 项顺序：套件·打包·已收录·机型·设置·关于
  // 上传已收进「站点设置中心」，左侧只保留设置入口。
  const LIQUID_SETTINGS_IDX = 4;
  const LIQUID_VIEW_IDX = [0, 1, 2, 3, 5]; // tabs 索引 → 液态项索引（关于在第 5 位）
  const liquidItems = useMemo(() => {
    const tabItem = (i: number) => {
      const Icon = tabs[i].icon;
      return {
        label: tabs[i].label,
        icon: <Icon size={18} strokeWidth={1.7} aria-hidden="true" />,
        fx: LIQUID_FX[i] ?? "pop",
      };
    };
    return [
      tabItem(0), tabItem(1), tabItem(2), tabItem(3),
      { label: "站点设置", icon: <Settings2 size={18} strokeWidth={1.7} aria-hidden="true" />, fx: "spin" as NimbusFx },
      tabItem(4),
    ];
  }, []);
  const liquidActive = LIQUID_VIEW_IDX[Math.max(0, tabs.findIndex((t) => t.id === view))];

  // 站点设置中心的左侧导航（新玻璃侧边栏）：3 个分区
  const settingsGroups: GlassNavGroup[] = [
    {
      label: "站点",
      items: [
        { id: "site", label: "站点信息", href: "#site", icon: <Settings2 size={17} aria-hidden="true" /> },
        { id: "upload", label: "上传套件", href: "#upload", icon: <Upload size={17} aria-hidden="true" /> },
      ],
    },
    {
      label: "外观",
      items: [
        { id: "glass", label: "玻璃外观", href: "#glass", icon: <Layers size={17} aria-hidden="true" /> },
      ],
    },
  ];

  // 跟随宿主明暗主题（main.tsx 把主题写在 documentElement 的 data-host-theme 上）。
  const [liquidTone, setLiquidTone] = useState<"light" | "dark">(() => {
    const host = document.documentElement.getAttribute("data-host-theme");
    const sysDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    return (host ?? (sysDark ? "dark" : "light")) === "dark" ? "dark" : "light";
  });
  useEffect(() => {
    const sync = () => {
      const host = document.documentElement.getAttribute("data-host-theme");
      const sysDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
      setLiquidTone((host ?? (sysDark ? "dark" : "light")) === "dark" ? "dark" : "light");
    };
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-host-theme"] });
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    mq?.addEventListener?.("change", sync);
    return () => {
      mo.disconnect();
      mq?.removeEventListener?.("change", sync);
    };
  }, []);
  function toggleTheme() {
    const style = document.createElement("style");
    style.textContent = "*,*::before,*::after{transition:none !important}";
    document.head.appendChild(style);
    void document.body.offsetHeight;
    requestAnimationFrame(() => requestAnimationFrame(() => style.remove()));
    setTimeout(() => style.remove(), 100);
    const scheme = root.current
      ? getComputedStyle(root.current).colorScheme
      : "normal";
    const isDark =
      scheme === "dark" ||
      (scheme !== "light" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    setLocalTheme(isDark ? "light" : "dark");
  }
  function copySource() {
    const text = source.url;
    const done = () => setNotice("套件来源地址已复制");
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  }
  function fallbackCopy(text: string, done: () => void) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); done(); } catch { /* ignore */ }
    document.body.removeChild(ta);
  }
  function resetSource() {
    try {
      window.localStorage.removeItem(SOURCE_KEY);
    } catch {
      /* 隐私模式下可能禁用存储，忽略 */
    }
    const site = currentSiteUrl();
    setSource({
      url: site || SOURCE.url,
      note: site
        ? `已恢复为当前站点地址。若你的 SSPKS 源是另一个地址，请点「修改」直接填写。`
        : SOURCE.note,
      custom: false,
      origin: "default",
    });
    setNotice("已恢复为当前站点地址");
  }
  function applySourceEdit() {
    const next = normalizeSourceUrl(sourceDraft);
    if (!next) {
      setNotice("地址无效，请使用 http:// 或 https:// 开头的地址");
      return;
    }
    try {
      window.localStorage.setItem(SOURCE_KEY, next);
    } catch {
      /* 隐私模式下可能禁用存储，忽略 */
    }
    setSource({
      url: next,
      note: "当前地址已保存到本机浏览器，刷新后依然生效；DSM 套件中心需在 NAS 本机添加来源。",
      custom: true,
      origin: "saved",
    });
    setEditingSource(false);
    setNotice("套件来源地址已保存");
  }
  // ---- 站点品牌定制 ----
  function saveSiteName() {
    const next = siteNameDraft.trim().slice(0, 40);
    if (!next) {
      setNotice("站点名称不能为空");
      return;
    }
    setSiteName(next);
    try { window.localStorage.setItem(SITE_NAME_KEY, next); } catch { /* ignore */ }
    setEditingSiteName(false);
    setNotice("站点名称已保存");
  }
  function resetSiteName() {
    setSiteName(brand);
    try { window.localStorage.removeItem(SITE_NAME_KEY); } catch { /* ignore */ }
    setEditingSiteName(false);
    setNotice("站点名称已恢复默认");
  }
  // 把上传的图片压缩到 128×128 的 PNG data URL，避免撑爆 localStorage。
  function handleSiteLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("请选择图片文件");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 128;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) { setNotice("图片处理失败"); return; }
        // 居中裁成正方形，保持清晰
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        const data = canvas.toDataURL("image/png");
        setSiteLogo(data);
        try { window.localStorage.setItem(SITE_LOGO_KEY, data); } catch { setNotice("Logo 太大，保存失败"); return; }
        setNotice("站点 Logo 已更新");
      };
      img.onerror = () => setNotice("图片读取失败");
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }
  function resetSiteLogo() {
    setSiteLogo("");
    try { window.localStorage.removeItem(SITE_LOGO_KEY); } catch { /* ignore */ }
    setNotice("站点 Logo 已恢复默认");
  }

  function download(p: Pkg) {
    const a = document.createElement("a");
    a.href = `packages/${p.file}`;
    a.download = p.file;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setNotice(`开始下载 ${p.name}`);
  }

  const nav = (compact = false) => (
    <nav
      className={compact ? "gw-rail gw-glass" : "gw-dock gw-glass"}
      aria-label={compact ? "快速导航" : "套件中心视图"}
    >
      {tabs.map((tab, i) => (
        <button
          key={tab.id}
          type="button"
          aria-label={compact ? tab.label : undefined}
          title={compact ? tab.label : undefined}
          aria-current={view === tab.id ? "page" : undefined}
          onClick={() => changeView(tab.id)}
          onKeyDown={(e) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
            e.preventDefault();
            const next =
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? tabs.length - 1
                  : (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
            changeView(tabs[next].id);
            (e.currentTarget.parentElement?.children[next] as HTMLButtonElement)?.focus();
          }}
        >
          <tab.icon size={18} strokeWidth={1.7} aria-hidden="true" />
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );

  const pkgCard = (p: Pkg) => (
    <article
      className={`pc-card gw-panel gw-reveal${p.online === false ? " is-offline" : ""}`}
      key={p.file}
      tabIndex={0}
      role="button"
      aria-label={`查看 ${p.name} 详情`}
      onClick={() => setSelected(p)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(p); }
      }}
    >
      <div className="pc-card-top">
        {p.icon ? (
          <img className="pc-icon" src={p.icon} alt="" />
        ) : (
          <span className="pc-icon pc-icon-fallback"><Package size={22} aria-hidden="true" /></span>
        )}
        <div className="pc-card-title">
          <strong>{p.name}</strong>
          <span>{displayPkgId(p)}</span>
        </div>
        <span className="pc-ver">版本 {p.v}</span>
      </div>
      <p className="pc-desc">{p.desc}</p>
      <div className="pc-tags">
        <span className="pc-tag">{p.cat}</span>
        {p.arch.map((a) => (
          <span className="pc-tag pc-tag-arch" key={a}><ArchIcon arch={a} />{a}</span>
        ))}
        <span className="pc-tag">DSM {p.dsm}+</span>
        {p.origin && p.origin !== "builtin" && <span className="pc-tag pc-tag-local">本地导入</span>}
        {p.online === false && <span className="pc-tag pc-tag-offline">已下线</span>}
      </div>
      <div className="pc-card-foot">
        <span className="pc-size"><HardDrive size={13} aria-hidden="true" />{p.size}</span>
        <span className="pc-channel">{p.ch === "stable" ? "稳定版" : "测试版"}</span>
        <button
          type="button"
          className="gw-button pc-dl"
          onClick={(e) => { e.stopPropagation(); download(p); }}
        >
          <Download size={13} aria-hidden="true" />下载安装包
        </button>
      </div>
    </article>
  );

  const sourceAddress = (
    <>
      <section className="gw-panel gw-reveal pc-source-card">
        <div className="pc-source-row">
          <span className="pc-source-icon"><Layers size={22} strokeWidth={1.4} aria-hidden="true" /></span>
          <div className="pc-source-main">
            <p>套件来源地址</p>
            {editingSource ? (
              <input
                className="pc-source-input"
                value={sourceDraft}
                autoFocus
                spellCheck={false}
                aria-label="套件来源地址"
                placeholder="https://your-nas.example.com/sspks/"
                onChange={(e) => setSourceDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applySourceEdit();
                  if (e.key === "Escape") setEditingSource(false);
                }}
              />
            ) : (
              <strong className="pc-source-strong">{source.url}</strong>
            )}
          </div>
          <div className="pc-source-actions">
            {editingSource ? (
              <>
                <button type="button" className="gw-button pc-copy" onClick={applySourceEdit}>
                  <Check size={14} aria-hidden="true" />保存
                </button>
                <button type="button" className="gw-button pc-copy" onClick={() => setEditingSource(false)}>
                  <X size={14} aria-hidden="true" />取消
                </button>
              </>
            ) : (
              <>
                <button type="button" className="gw-button pc-copy pc-source-copy" onClick={copySource}>
                  <Copy size={14} aria-hidden="true" />复制地址
                </button>
                <button
                  type="button"
                  className="gw-button pc-copy pc-source-edit"
                  onClick={() => { setSourceDraft(source.url); setEditingSource(true); }}
                >
                  <Pencil size={14} aria-hidden="true" />修改
                </button>
                {source.custom && (
                  <button type="button" className="gw-button pc-copy pc-source-copy" onClick={resetSource}>
                    <X size={14} aria-hidden="true" />重置
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="pc-source-divider" />
        <div className="gw-panel-title pc-guide-title">
          <h2>在 DSM 中添加</h2>
          <span>3 步完成</span>
        </div>
        <ol className="pc-steps pc-steps-inline">
          <li><strong>打开套件中心</strong><span>DSM 桌面 → 套件中心 → 设置</span></li>
          <li><strong>新增套件来源</strong><span>「套件来源」→「新增」，粘贴上面复制的地址</span></li>
          <li><strong>安装套件</strong><span>确认后即可在列表中看到并安装本站套件</span></li>
        </ol>
      </section>

      <section className="gw-savings-note gw-reveal pc-source-note">
        <Info size={18} aria-hidden="true" />
        <p>{source.note}</p>
      </section>
    </>
  );

  return (
    <div
      ref={root}
      className={`gw-root ${className}`}
      data-theme={useHostTheme ? "system" : localTheme}
      data-host-theme={useHostTheme}
      style={
        {
          "--gw-blur": `${material.blur}px`,
          "--gw-opacity": material.opacity,
          "--gw-saturation": material.saturation,
          "--gw-tint": useHostTheme
            ? `color-mix(in srgb, var(--color-background, Canvas) 80%, ${material.tint})`
            : material.tint,
          "--gw-edge": material.edge,
          // 全站共享的玻璃材质变量：所有视图、卡片与弹窗都从此处派生
          "--gpc-glass-opacity": `${Math.round(material.opacity * 100)}%`,
          "--gpc-glass-level": material.opacity,
          "--gpc-glass-edge": `${Math.round(material.edge * 100)}%`,
          ...style,
        } as CSSProperties
      }
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (settingsOpen) closeSettings();
          if (selected) setSelected(null);
          setAlerts(false);
        }
      }}
    >
      <style>{styles}</style>
      <style>{pcStyles}</style>
      {/* 背景由页面级 .gpc-backdrop 统一提供，这里不再叠加局部图片与遮罩 */}
      <div className="gw-workspace">
        <header className="gw-topbar gw-glass">
          <a
            className="gw-brand"
            href="#"
            onClick={(e) => { e.preventDefault(); changeView("browse"); }}
          >
            <span className="gw-brand-icon">
              {siteLogo
                ? <img src={siteLogo} alt="" className="gw-brand-logo" />
                : <Layers size={18} strokeWidth={1.7} aria-hidden="true" />}
            </span>
            <strong>{siteName}</strong>
            <span className="gw-brand-divider" />
            <span className="gw-personal">群晖 DSM 7 · 自建套件源</span>
          </a>
          <div className="gw-toolbar">
            <button
              type="button"
              className="gw-icon-button gw-tool-mobile"
              aria-label="上传套件"
              title="上传"
              onClick={openUpload}
            >
              <Upload size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="gw-icon-button gw-tool-mobile"
              aria-label="设置"
              title="设置"
              onClick={toggleSettings}
              aria-expanded={settingsOpen}
              aria-controls={`${id}-material`}
            >
              <Settings2 size={17} aria-hidden="true" />
            </button>
            {!useHostTheme && (
              <button type="button" className="gw-icon-button" aria-label="切换明暗主题" onClick={toggleTheme}>
                <Sun className="gw-sun" size={17} aria-hidden="true" />
                <Moon className="gw-moon" size={17} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="gw-icon-button gw-bell"
              aria-label="通知"
              aria-expanded={alerts}
              onClick={() => { setAlerts(!alerts); setSettingsOpen(false); }}
            >
              <Bell size={17} aria-hidden="true" />
              <i />
            </button>
            {userName && (
              <span className="gw-avatar" title={userName}>{userName.slice(0, 1).toUpperCase()}</span>
            )}
          </div>
        </header>

        <div className="gw-stage">
          <aside className="gpc-rail-tools" aria-label="工具">
            <div className="gpc-rail-nav-wrap">
              <LiquidNavbar
                items={liquidItems}
                active={liquidPulse ?? liquidActive}
                tone={liquidTone}
                compact
                vertical
                onChange={(i) => {
                  if (i === LIQUID_SETTINGS_IDX) { pulseLiquid(i); toggleSettings(); }
                  else {
                    setLiquidPulse(null);
                    const tabIdx = LIQUID_VIEW_IDX.indexOf(i);
                    if (tabIdx >= 0) changeView(tabs[tabIdx].id);
                  }
                }}
              />
            </div>
          </aside>
          <main className="gw-main gw-glass">
            <div className="gw-view-heading">
              <div>
                <p className="gw-greeting">
                  {view === "browse"
                    ? "浏览可用套件，一键下载安装。"
                    : view === "studio"
                      ? "在浏览器里打包你自己的 DSM 7 套件。"
                      : view === "installed"
                        ? "当前套件源收录的全部套件。"
                          : view === "models"
                            ? "按架构与平台查询支持的 Synology 机型。"
                            : "关于这个套件中心演示。"}
                </p>
                <h1>
                  {view === "browse"
                    ? "套件中心"
                    : view === "studio"
                      ? "SPK 工作室"
                      : view === "installed"
                        ? "已收录套件"
                        : view === "models"
                          ? "机型列表"
                          : "关于"}
                </h1>
              </div>
              <div className="gw-heading-action">
                <span className="gw-date">
                  <CircleCheck size={14} aria-hidden="true" />
                  {view === "models"
                    ? `${MODEL_GROUPS.reduce((n, g) => n + g.models.length, 0)} 个机型 · ${MODEL_GROUPS.length} 个平台`
                    : `${pkgs.length} 个套件 · ${fmtBytes(totalBytes)}`}
                </span>
              </div>
            </div>
            <div className="gw-mobile-nav">{nav()}</div>

            <div ref={content} key={view} className="gw-view">
              {view === "browse" && (
                <>
                  {sourceAddress}

                  <div className="pc-stats">
                    <article className="gw-panel pc-stat gw-reveal">
                      <div className="pc-stat-head">
                        <span className="pc-stat-label"><Package size={14} aria-hidden="true" />套件总数</span>
                        <Info size={13} className="pc-stat-info" aria-hidden="true" />
                      </div>
                      <div className="pc-stat-body">
                        <div className="pc-stat-main">
                          <strong className="pc-stat-value">{pkgs.length}</strong>
                          <span className="pc-stat-sub">{stableCount} 稳定版 · {betaCount} 测试版</span>
                        </div>
                        <StatDonut data={archCounts} />
                      </div>
                      <p className="pc-stat-foot">
                        <span>详情</span>
                        <em className="is-up">
                          <ArrowUpRight size={12} aria-hidden="true" />稳定率 {share(stableCount)}%
                        </em>
                      </p>
                    </article>

                    <article className="gw-panel pc-stat gw-reveal">
                      <div className="pc-stat-head">
                        <span className="pc-stat-label"><CircleCheck size={14} aria-hidden="true" />在线套件</span>
                        <Info size={13} className="pc-stat-info" aria-hidden="true" />
                      </div>
                      <div className="pc-stat-body">
                        <div className="pc-stat-main">
                          <strong className="pc-stat-value">{onlineCount}</strong>
                          <span className="pc-stat-sub">
                            {offlineCount ? `${offlineCount} 个已下线` : "全部在线可安装"}
                          </span>
                        </div>
                        <StatBars
                          values={pkgs.map((p) => (p.online !== false ? 1 : 0.38))}
                          fill={(_, v) => (v > 0.5 ? "var(--gw-accent)" : "#dc2626")}
                        />
                      </div>
                      <p className="pc-stat-foot">
                        <span>详情</span>
                        <em className={offlineCount ? "is-down" : "is-up"}>
                          {offlineCount
                            ? <ArrowDownRight size={12} aria-hidden="true" />
                            : <ArrowUpRight size={12} aria-hidden="true" />}
                          在线率 {share(onlineCount)}%
                        </em>
                      </p>
                    </article>

                    <article className="gw-panel pc-stat gw-reveal">
                      <div className="pc-stat-head">
                        <span className="pc-stat-label"><Cpu size={14} aria-hidden="true" />架构种类</span>
                        <Info size={13} className="pc-stat-info" aria-hidden="true" />
                      </div>
                      <div className="pc-stat-body">
                        <div className="pc-stat-main">
                          <strong className="pc-stat-value">{ARCHS.length}</strong>
                          <span className="pc-stat-sub">
                            {archCounts.map((a) => `${a.arch} ${a.count}`).join(" · ")}
                          </span>
                        </div>
                        <StatBars
                          values={archCounts.map((a) => a.count)}
                          fill={(i) => ARCH_COLORS[i % ARCH_COLORS.length]}
                        />
                      </div>
                      <p className="pc-stat-foot">
                        <span>详情</span>
                        <em className="is-up">
                          <ArrowUpRight size={12} aria-hidden="true" />最多 {archTop.arch} {share(archTop.count)}%
                        </em>
                      </p>
                    </article>

                    <article className="gw-panel pc-stat gw-reveal">
                      <div className="pc-stat-head">
                        <span className="pc-stat-label"><HardDrive size={14} aria-hidden="true" />总大小</span>
                        <Info size={13} className="pc-stat-info" aria-hidden="true" />
                      </div>
                      <div className="pc-stat-body">
                        <div className="pc-stat-main">
                          <strong className="pc-stat-value is-text">{fmtBytes(totalBytes)}</strong>
                          <span className="pc-stat-sub">平均 {fmtBytes(avgBytes)} / 个</span>
                        </div>
                        <StatSpark values={sizeCurve} color="#3b82f6" />
                      </div>
                      <p className="pc-stat-foot">
                        <span>详情</span>
                        <em className="is-up">
                          <ArrowUpRight size={12} aria-hidden="true" />最大 {fmtBytes(maxSingle)}
                        </em>
                      </p>
                    </article>
                  </div>

                  <div className="pc-section-head gw-reveal">
                    <div>
                      <h2>全部套件</h2>
                      <span>共 {visible.length} 个结果</span>
                    </div>
                  </div>
                  <div className="pc-filters gw-reveal">
                    <label className="gw-search pc-search">
                      <Search size={15} aria-hidden="true" />
                      <input
                        aria-label="搜索套件"
                        placeholder="搜索名称、分类或架构…"
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                      />
                      {filter && (
                        <button type="button" aria-label="清除搜索" onClick={() => setFilter("")}>
                          <X size={14} aria-hidden="true" />
                        </button>
                      )}
                    </label>
                    <div className="gw-segment" role="group" aria-label="架构筛选">
                      {["全部", ...ARCHS].map((a) => (
                        <button key={a} type="button" aria-pressed={arch === a} onClick={() => setArch(a)}>{a}</button>
                      ))}
                    </div>
                  </div>
                  <div className="pc-grid">
                    {visible.length ? visible.map(pkgCard) : (
                      <div className="gw-empty pc-empty">
                        <Search size={23} aria-hidden="true" />
                        <h3>没有匹配的套件</h3>
                        <p>换个关键词或筛选条件试试。</p>
                        <button type="button" onClick={() => { setFilter(""); setCat("全部"); setArch("全部"); setChannel("全部"); }}>
                          清除筛选
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              {view === "studio" && <SpkStudio />}

              {view === "installed" && (
                <section className="gw-panel gw-reveal">
                  <div className="gw-panel-title">
                    <h2>已收录 <span className="gw-count">{pkgs.length}</span></h2>
                    <div className="gw-segment" role="group" aria-label="渠道筛选">
                      {["全部", "stable", "beta"].map((c) => (
                        <button key={c} type="button" aria-pressed={channel === c} onClick={() => setChannel(c)}>
                          {c === "全部" ? "全部" : c === "stable" ? "稳定" : "测试"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="pc-list">
                    {visible.length ? visible.map((p) => (
                      <div className="pc-list-row" key={p.file}>
                        {p.icon ? <img className="pc-icon-sm" src={p.icon} alt="" /> : <span className="pc-icon-sm pc-icon-fallback"><Package size={15} /></span>}
                        <div className="pc-list-name">
                          <strong>{p.name}</strong>
                          <span>{p.cat} · {p.dsm}+</span>
                        </div>
                        <span className="pc-tag pc-tag-arch">{p.arch.join(" · ")}</span>
                        {p.origin && p.origin !== "builtin" && <span className="pc-tag pc-tag-local">本地</span>}
                        {p.online === false && <span className="pc-tag pc-tag-offline">已下线</span>}
                        <span className="pc-list-size">{p.size}</span>
                        <button type="button" className="gw-button" onClick={() => download(p)}>
                          <Download size={13} aria-hidden="true" />下载
                        </button>
                        <button type="button" className="gw-icon-button" aria-label={`查看 ${p.name} 详情`} onClick={() => setSelected(p)}>
                          <ChevronRight size={18} aria-hidden="true" />
                        </button>
                      </div>
                    )) : (
                      <div className="gw-empty">
                        <Boxes size={23} aria-hidden="true" />
                        <h3>该渠道暂无套件</h3>
                        <p>切换到「全部」查看所有套件。</p>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {view === "models" && (
                <>
                  <div className="pc-filters gw-reveal">
                    <label className="gw-search pc-search">
                      <Search size={15} aria-hidden="true" />
                      <input
                        aria-label="搜索机型或平台"
                        placeholder="搜索型号（如 DS920+）或平台…"
                        value={modelQuery}
                        onChange={(e) => setModelQuery(e.target.value)}
                      />
                      {modelQuery && (
                        <button type="button" aria-label="清除机型搜索" onClick={() => setModelQuery("")}>
                          <X size={14} aria-hidden="true" />
                        </button>
                      )}
                    </label>
                    <div className="gw-segment" role="group" aria-label="机型架构筛选">
                      {["全部", ...MODEL_ARCHS].map((a) => (
                        <button key={a} type="button" aria-pressed={modelArch === a} onClick={() => setModelArch(a)}>{a}</button>
                      ))}
                    </div>
                  </div>

                  {filteredModels.length ? (
                    <div className="pc-model-grid">
                      {filteredModels.map((g) => (
                        <section className="gw-panel pc-model-card gw-reveal" key={g.platform}>
                          <div className="pc-model-head">
                            <span className="pc-tag pc-tag-arch"><ArchIcon arch={g.arch} />{g.arch}</span>
                            <strong>{g.platform}</strong>
                            <span>{g.models.length} 款</span>
                          </div>
                          <div className="pc-model-list">
                            {g.models.map((m) => <span key={m}>{m}</span>)}
                          </div>
                        </section>
                      ))}
                    </div>
                  ) : (
                    <div className="gw-empty pc-empty">
                      <Server size={23} aria-hidden="true" />
                      <h3>没有匹配的机型</h3>
                      <p>换个型号或平台关键词试试。</p>
                      <button type="button" onClick={() => { setModelQuery(""); setModelArch("全部"); }}>
                        清除筛选
                      </button>
                    </div>
                  )}
                </>
              )}

              {view === "about" && (
                <>
                  <div className="gw-report-stats gw-reveal">
                    {[
                      { label: "套件总数", value: pkgs.length, icon: Package },
                      { label: "架构类型", value: ARCHS.length, icon: Cpu },
                      { label: "总大小", value: totalBytes, icon: HardDrive },
                    ].map((s, i) => (
                      <section className="gw-panel" key={s.label}>
                        <div className="gw-panel-title">
                          <span>{s.label}</span>
                          <s.icon size={17} aria-hidden="true" />
                        </div>
                        <strong>{i === 2 ? fmtBytes(s.value as number) : s.value}</strong>
                        <span>SSPKS-IMNKS 套件源</span>
                      </section>
                    ))}
                  </div>
                  <div className="gw-reports-grid">
                    <section className="gw-panel gw-reveal">
                      <div className="gw-panel-title">
                        <h2>架构分布</h2>
                        <span>按套件数</span>
                      </div>
                      <div className="pc-arch-bars pc-arch-bars-lg">
                        {archCounts.map((a) => (
                          <div className="pc-arch-row" key={a.arch}>
                            <span className="pc-arch-name"><ArchIcon arch={a.arch} />{a.arch}</span>
                            <span className="gw-category-track pc-arch-track">
                              <i style={{ width: `${pkgs.length ? (a.count / pkgs.length) * 100 : 0}%` }} />
                            </span>
                            <strong>{a.count}</strong>
                          </div>
                        ))}
                      </div>
                    </section>
                    <section className="gw-panel gw-reveal">
                      <div className="gw-panel-title">
                        <h2>关于此演示</h2>
                        <span>v2 · 玻璃版</span>
                      </div>
                      <p className="pc-about">
                        本页采用玻璃工作台的玻璃拟态设计语言重制，数据来自本地 SSPKS-IMNKS 套件源中的真实 SPK（{pkgs.length} 个）。
                        点击左侧的<strong>设置</strong>打开设置中心，可修改站点名称、Logo、玻璃材质，以及上传套件。
                      </p>
                      <a
                        className="gw-button pc-about-link"
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink size={14} aria-hidden="true" />查看套件来源
                      </a>
                    </section>
                  </div>
                </>
              )}
            </div>

            <div className="gw-desktop-dock">{nav()}</div>
          </main>
        </div>

        <footer className="pc-friends" aria-label="友情链接">
          <span className="pc-friends-title">友情链接</span>
          {FRIEND_LINKS.map((col) => (
            <div className="pc-friends-col" key={col.title}>
              <strong>{col.title}</strong>
              {col.links.map((link) => (
                <a href={link.url} key={link.url} target="_blank" rel="noopener noreferrer">
                  {link.label}
                </a>
              ))}
            </div>
          ))}
        </footer>

        {alerts && (
          <aside className="gw-notifications gw-glass" aria-label="通知">
            <div>
              <h2>一切正常</h2>
              <button type="button" aria-label="关闭通知" onClick={() => setAlerts(false)}>
                <X size={17} aria-hidden="true" />
              </button>
            </div>
            <p>已收录 {pkgs.length} 个套件，无新通知。</p>
          </aside>
        )}

        {settingsOpen && (
          <div
            className="gpc-settings-mask"
            id={`${id}-material`}
            onClick={(e) => { if (e.target === e.currentTarget) closeSettings(); }}
          >
            <section className="gpc-settings-center" role="dialog" aria-modal="true" aria-label="站点设置">
              <button type="button" className="gpc-settings-close gw-icon-button" aria-label="关闭设置" onClick={closeSettings}>
                <X size={18} aria-hidden="true" />
              </button>

              <div className="gpc-settings-nav">
                <LiquidGlassExpandableSidebar
                  groups={settingsGroups}
                  activeId={settingsSection}
                  brand={siteName}
                  brandDetail="站点设置中心"
                  brandIcon={siteLogo
                    ? <img src={siteLogo} alt="" />
                    : <Settings2 size={17} aria-hidden="true" />}
                  theme={liquidTone}
                  accent="Highlight"
                  defaultExpanded
                  selectionLight={1}
                  onNavigate={(item, event) => {
                    event.preventDefault();
                    if (item.id === "site" || item.id === "upload" || item.id === "glass") {
                      setSettingsSection(item.id as SettingsSection);
                    }
                  }}
                />
              </div>

              <div className="gpc-settings-pane">
                {settingsSection === "site" && (
                  <div className="gpc-settings-section">
                    <h2 className="gpc-settings-h2">站点信息</h2>
                    <p className="gpc-settings-lead">名称与 Logo 保存在本机浏览器，刷新后依然生效。</p>
                    <div className="gw-site-name">
                      {editingSiteName ? (
                        <>
                          <input
                            className="gw-site-name-input"
                            value={siteNameDraft}
                            autoFocus
                            maxLength={40}
                            aria-label="站点名称"
                            onChange={(e) => setSiteNameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveSiteName();
                              if (e.key === "Escape") setEditingSiteName(false);
                            }}
                          />
                          <button type="button" className="gw-button pc-copy" onClick={saveSiteName}>
                            <Check size={14} aria-hidden="true" />保存
                          </button>
                          <button type="button" className="gw-button pc-copy" onClick={() => setEditingSiteName(false)}>
                            <X size={14} aria-hidden="true" />取消
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="gw-site-name-value">{siteName}</span>
                          <button
                            type="button"
                            className="gw-button pc-copy"
                            onClick={() => { setSiteNameDraft(siteName); setEditingSiteName(true); }}
                          >
                            <Pencil size={14} aria-hidden="true" />修改名称
                          </button>
                          {siteName !== brand && (
                            <button type="button" className="gw-button pc-copy" onClick={resetSiteName}>
                              <X size={14} aria-hidden="true" />重置
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    <div className="gw-site-logo-row">
                      <span className="gw-site-logo-preview">
                        {siteLogo
                          ? <img src={siteLogo} alt="站点 Logo 预览" />
                          : <Layers size={20} strokeWidth={1.6} aria-hidden="true" />}
                      </span>
                      <div className="gw-site-logo-actions">
                        <button type="button" className="gw-button pc-copy" onClick={() => siteLogoInput.current?.click()}>
                          <Upload size={14} aria-hidden="true" />{siteLogo ? "更换 Logo" : "上传 Logo"}
                        </button>
                        {siteLogo && (
                          <button type="button" className="gw-button pc-copy" onClick={resetSiteLogo}>
                            <X size={14} aria-hidden="true" />移除
                          </button>
                        )}
                      </div>
                      <input
                        ref={siteLogoInput}
                        type="file"
                        accept="image/*"
                        className="gw-site-logo-file"
                        aria-label="上传站点 Logo 图片"
                        onChange={handleSiteLogo}
                      />
                    </div>
                    <p className="gw-set-hint">Logo 自动压缩为 128×128，名称为纯本地展示设置。</p>
                  </div>
                )}

                {settingsSection === "upload" && (
                  <div className="gpc-settings-section gpc-embedded-upload">
                    <h2 className="gpc-settings-h2">上传套件</h2>
                    <p className="gpc-settings-lead">把打包好的 .spk 拖进来，立刻出现在列表和 DSM 套件来源中。</p>
                    <PackageUpload
                      open
                      embedded
                      onClose={closeSettings}
                      tokenRequired={tokenRequired}
                      staticPreview={staticPreview}
                      onLocalUpload={addLocalPackage}
                      onUploaded={(message) => {
                        setNotice(message);
                        void loadPackages();
                      }}
                    />
                  </div>
                )}

                {settingsSection === "glass" && (
                  <div className="gpc-settings-section">
                    <h2 className="gpc-settings-h2">玻璃外观</h2>
                    <p className="gpc-settings-lead">调整整个工作区中的玻璃材质。</p>
                    <div className="gw-material-sample" aria-hidden="true">
                      <Layers size={28} strokeWidth={1.1} />
                      <span>实时材质预览</span>
                    </div>
                    <p className="gw-material-readout">
                      模糊 {Math.round(material.blur)}px · 不透明度 {Math.round(material.opacity * 100)}% · 饱和度 {Math.round(material.saturation * 100)}% · 边缘光 {Math.round(material.edge * 100)}%
                    </p>
                    <div className="gw-presets" aria-label="玻璃预设">
                      {[
                        { name: "清透", value: { blur: 8, opacity: 0.12, saturation: 1.1, edge: 0.8 } },
                        { name: "磨砂", value: defaults },
                        { name: "实心", value: { blur: 32, opacity: 0.9, saturation: 1, edge: 0.2 } },
                      ].map((p) => (
                        <button
                          key={p.name}
                          type="button"
                          aria-pressed={Math.round(material.blur) === p.value.blur && Math.round(material.opacity * 100) === Math.round(p.value.opacity * 100) && Math.round(material.saturation * 100) === Math.round(p.value.saturation * 100) && Math.round(material.edge * 100) === Math.round(p.value.edge * 100)}
                          onClick={() => updateGlass(p.value)}
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                    {[
                      { key: "blur", label: "模糊", min: 0, max: 40, step: 1, value: `${Math.round(material.blur)} 像素` },
                      { key: "opacity", label: "不透明度", min: 0.08, max: 0.9, step: 0.01, value: `${Math.round(material.opacity * 100)}%` },
                      { key: "saturation", label: "饱和度", min: 0.5, max: 2, step: 0.05, value: `${Math.round(material.saturation * 100)}%` },
                      { key: "edge", label: "边缘光", min: 0, max: 1, step: 0.05, value: `${Math.round(material.edge * 100)}%` },
                    ].map((c) => (
                      <label className="gw-range" key={c.key}>
                        <span>{c.label}<output>{c.value}</output></span>
                        <input
                          type="range"
                          aria-label={c.label}
                          min={c.min}
                          max={c.max}
                          step={c.step}
                          value={material[c.key as keyof GlassSettings]}
                          onChange={(e) => updateGlass({ [c.key]: Number(e.target.value) })}
                        />
                      </label>
                    ))}
                    <label className="gw-tint">
                      玻璃色调{" "}
                      <input type="color" value={material.tint} onChange={(e) => updateGlass({ tint: e.target.value })} />
                    </label>
                    <button className="gw-reset" type="button" onClick={() => updateGlass(normalize(defaults))}>
                      重置外观
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </div>

      {selected && (() => {
        const originLabel =
          selected.origin === "upload"
            ? "本地上传"
            : selected.origin === "scan"
              ? "目录自动扫描"
              : "本地构建 · SSPKS-IMNKS";
        const copyText = (text: string, message: string) => {
          const done = () => setNotice(message);
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
          } else fallbackCopy(text, done);
        };
        const detailRows = [
          { label: "分类", group: "基本信息", status: "已确认", tone: "done", value: selected.cat },
          { label: "版本", group: "版本", status: "已发布", tone: "done", value: selected.v },
          { label: "支持架构", group: "兼容性", status: "已适配", tone: "done", value: selected.arch.join(" · ") },
          { label: "最低 DSM", group: "兼容性", status: "已适配", tone: "done", value: `DSM ${selected.dsm}+` },
          {
            label: "渠道",
            group: "发布",
            status: selected.ch === "stable" ? "稳定版" : "测试版",
            tone: selected.ch === "stable" ? "done" : "progress",
            value: selected.ch === "stable" ? "稳定" : "测试",
          },
          { label: "体积", group: "分发", status: "可下载", tone: "done", value: selected.size },
          {
            label: "来源",
            group: "来源",
            status: selected.online === false ? "已下线" : "在线",
            tone: selected.online === false ? "pending" : "done",
            value: originLabel,
          },
        ];
        return (
          <div className="pc-modal-mask" onClick={() => setSelected(null)}>
            <section
              className="pd-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="pd-detail-title"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="pd-head">
                <nav className="pd-crumbs" aria-label="详情路径">
                  <span>{siteName}</span>
                  <span className="pd-crumb-sep" aria-hidden="true">/</span>
                  <span>全部套件</span>
                  <span className="pd-crumb-sep" aria-hidden="true">/</span>
                  <span className="pd-crumb-current">{selected.name}</span>
                </nav>
                <div className="pd-head-actions">
                  <button
                    type="button"
                    className="pd-ghost-btn"
                    aria-label="复制套件来源地址"
                    title="复制套件来源地址"
                    onClick={() => copyText(currentSiteUrl() || source.url, "套件来源地址已复制")}
                  >
                    <Share2 size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="pd-ghost-btn" aria-label="关闭详情" onClick={() => setSelected(null)}>
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              </header>

              <div className="pd-body">
                <div className="pd-title-row pd-reveal" style={{ animationDelay: "0ms" }}>
                  {selected.icon ? (
                    <img className="pd-icon" src={selected.icon} alt="" />
                  ) : (
                    <span className="pd-icon pd-icon-fallback"><Package size={24} aria-hidden="true" /></span>
                  )}
                  <div className="pd-title-text">
                    <h2 className="pd-title" id="pd-detail-title">{selected.name}</h2>
                    <span className="pd-subtitle">{displayPkgId(selected)}</span>
                  </div>
                </div>

                <div className="pd-meta">
                  <div className="pd-meta-item pd-reveal" style={{ animationDelay: "100ms" }}>
                    <span className="pd-meta-label"><MoreHorizontal size={15} aria-hidden="true" />状态</span>
                    <span className={`pd-state-badge ${selected.online === false ? "is-off" : "is-on"}`}>
                      <span className="pd-dot" aria-hidden="true" />
                      {selected.online === false ? "已下线 · DSM 不显示" : "已上线 · DSM 可见"}
                    </span>
                  </div>
                  <div className="pd-meta-item pd-reveal" style={{ animationDelay: "100ms" }}>
                    <span className="pd-meta-label"><Users size={15} aria-hidden="true" />来源</span>
                    <span className="pd-meta-value">{originLabel}</span>
                  </div>
                  <div className="pd-meta-item pd-reveal" style={{ animationDelay: "100ms" }}>
                    <span className="pd-meta-label"><Calendar size={15} aria-hidden="true" />版本 / DSM</span>
                    <span className="pd-meta-value pd-nums">
                      {selected.v} <ArrowRight size={14} className="pd-arrow" aria-hidden="true" /> DSM {selected.dsm}+
                    </span>
                  </div>
                  <div className="pd-meta-item pd-reveal" style={{ animationDelay: "200ms" }}>
                    <span className="pd-meta-label"><Tag size={15} aria-hidden="true" />标签</span>
                    <div className="pd-tags">
                      <span className="pd-chip">{selected.cat}</span>
                      {selected.arch.map((a) => (
                        <span className="pd-chip" key={a}><ArchIcon arch={a} />{a}</span>
                      ))}
                      <span className="pd-chip">{selected.ch === "stable" ? "稳定版" : "测试版"}</span>
                    </div>
                  </div>
                  <div className="pd-meta-item pd-meta-wide pd-reveal" style={{ animationDelay: "200ms" }}>
                    <span className="pd-meta-label"><FileText size={15} aria-hidden="true" />描述</span>
                    <p className="pd-desc">{selected.long}</p>
                  </div>
                </div>

                <section className="pd-section pd-reveal" style={{ animationDelay: "300ms" }}>
                  <div className="pd-section-head">
                    <h3><Paperclip size={16} aria-hidden="true" />安装包 <span className="pd-count">1</span></h3>
                  </div>
                  <div className="pd-attach-grid">
                    <button type="button" className="pd-attach" onClick={() => download(selected)}>
                      <span className="pd-file-icon"><Package size={22} aria-hidden="true" /></span>
                      <span className="pd-attach-text">
                        <strong>{selected.file}</strong>
                        <span className="pd-nums">{selected.size} · SPK</span>
                      </span>
                    </button>
                  </div>
                </section>

                <section className="pd-section pd-reveal" style={{ animationDelay: "400ms" }}>
                  <h3 className="pd-section-title">详细信息</h3>
                  <div className="pd-table-wrap">
                    <table className="pd-table">
                      <thead>
                        <tr>
                          <th scope="col" className="pd-col-no">No</th>
                          <th scope="col">项目</th>
                          <th scope="col">类别</th>
                          <th scope="col">状态</th>
                          <th scope="col" className="pd-col-val">值</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailRows.map((row, i) => (
                          <tr key={row.label}>
                            <td className="pd-muted pd-nums">{i + 1}</td>
                            <td className="pd-strong">{row.label}</td>
                            <td className="pd-muted">{row.group}</td>
                            <td><span className={`pd-row-badge is-${row.tone}`}>{row.status}</span></td>
                            <td className="pd-val pd-nums">{row.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <div className="pd-foot pd-reveal" style={{ animationDelay: "500ms" }}>
                  <button type="button" className="pd-primary" onClick={() => download(selected)}>
                    <ArrowDownToLine size={16} aria-hidden="true" />下载安装包（{selected.size}）
                  </button>
                  <div className="pd-foot-actions">
                    <button
                      type="button"
                      className="pd-secondary"
                      onClick={() => toggleOnline(selected)}
                    >
                      {selected.online === false ? (
                        <Power size={14} aria-hidden="true" />
                      ) : (
                        <PowerOff size={14} aria-hidden="true" />
                      )}
                      {selected.online === false ? "上线" : "下线"}
                    </button>
                    {serverMode && selected.origin && selected.origin !== "builtin" && (
                      <button
                        type="button"
                        className="pd-secondary is-danger"
                        onClick={() => void removePackage(selected)}
                      >
                        <Trash2 size={14} aria-hidden="true" />从套件中心移除
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        );
      })()}

      {notice && (
        <div className="gw-toast" role="status">
          <Check size={16} aria-hidden="true" />
          {notice}
        </div>
      )}
    </div>
  );
}

const pcStyles = `
.gpc-rail-tools{flex:none;width:60px;margin-top:50px;display:flex;flex-direction:column;align-items:center;gap:10px;position:relative;z-index:3}
/* 竖向液态导航旋转 90° 后视觉高度=原宽度，用固定占位块撑开布局；7 项约 318px */
.gpc-rail-nav-wrap{flex:none;width:54px;height:318px;display:flex;align-items:center;justify-content:center;position:relative}
.gpc-rail-tools .nimbus-nav{transform-origin:center center}
.gw-tool-mobile{display:none}
.gw-brand-logo{width:100%;height:100%;border-radius:inherit;object-fit:cover;display:block}
.gw-set-group{border-top:1px solid var(--gw-line);padding-top:16px;margin-top:4px}
.gw-set-group:first-of-type{border-top:0;padding-top:0;margin-top:0}
.gw-set-group-title{font-size:12px;font-weight:600;color:var(--gw-ink);margin:0 0 12px}
.gw-set-group>p{font-size:11px;color:var(--gw-muted);margin:2px 0 14px}
.gw-site-name{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.gw-site-name-value{font-size:13px;font-weight:600;color:var(--gw-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.gw-site-name-input{flex:1;min-width:0;padding:6px 9px;border-radius:8px;border:1px solid var(--gw-accent);background:var(--gw-panel);color:var(--gw-text);font-size:12px}
.gw-site-logo-row{display:flex;align-items:center;gap:12px;margin-top:14px}
.gw-site-logo-preview{width:46px;height:46px;border-radius:13px;flex:none;display:grid;place-items:center;overflow:hidden;background:var(--gw-brand);color:var(--gw-brand-ink)}
.gw-site-logo-preview img{width:100%;height:100%;object-fit:cover}
.gw-site-logo-actions{display:flex;gap:8px;flex-wrap:wrap}
.gw-site-logo-file{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.gw-set-hint{font-size:10px;color:var(--gw-muted);line-height:1.55;margin:12px 0 0}
@media (max-width:1050px){
  .gpc-rail-tools{display:none}
  .gw-tool-mobile{display:grid}
}
.pc-card{cursor:pointer;display:flex;flex-direction:column;gap:12px;transition:transform 150ms ease-out,box-shadow 150ms ease-out}
@media (hover: hover) and (prefers-reduced-motion: no-preference){
  .pc-card:hover{transform:translateY(-3px)}
}
@media (prefers-reduced-motion: no-preference){
  .pc-card:focus-visible{transform:translateY(-3px)}
}
.pc-card-top{display:flex;align-items:center;gap:11px}
.pc-icon{width:46px;height:46px;border-radius:11px;object-fit:cover;flex:none;background:rgba(127,127,127,.12)}
.pc-icon-sm{width:32px;height:32px;border-radius:8px;object-fit:cover;flex:none;background:rgba(127,127,127,.12)}
.pc-icon-lg{width:72px;height:72px;border-radius:16px;object-fit:cover;flex:none}
.pc-icon-fallback{display:grid;place-items:center;color:var(--gw-accent)}
.pc-card-title{display:flex;flex-direction:column;min-width:0;flex:1}
.pc-card-title strong{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pc-card-title span{font-size:10px;color:var(--gw-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pc-ver{font-size:10px;color:var(--gw-muted);background:var(--gw-segment);padding:3px 7px;border-radius:6px;white-space:nowrap;flex:none}
.pc-desc{font-size:11.5px;color:var(--gw-muted);line-height:1.55;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:36px}
.pc-tags{display:flex;gap:6px;flex-wrap:wrap}
.pc-tag{display:inline-flex;align-items:center;gap:4px;font-size:10px;padding:3px 8px;border-radius:6px;background:var(--gw-goal-surface);color:var(--gw-muted)}
.pc-tag-arch{color:var(--gw-accent);background:var(--gw-income-surface)}
.pc-card-foot{display:flex;align-items:center;gap:8px;border-top:1px solid var(--gw-line);padding-top:11px;margin-top:auto}
.pc-size{display:inline-flex;align-items:center;gap:4px;font-size:10px;color:var(--gw-muted)}
.pc-channel{font-size:10px;color:var(--gw-muted)}
.pc-dl{margin-left:auto;padding:6px 10px;font-size:10px !important;border-radius:7px}
.pc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.pc-empty{grid-column:1/-1}
.pc-section-head{display:flex;align-items:center;justify-content:space-between;margin:4px 0 14px}
.pc-section-head h2,.pc-section-head div{font-size:14px;font-weight:600}
.pc-section-head span{font-size:11px;color:var(--gw-muted)}
.pc-filters{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px}
.pc-search{flex:1;min-width:210px}
.pc-search input{width:100%;min-width:0}
.pc-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
.gw-panel.pc-stat{padding:16px 17px 14px;border-radius:14px;display:flex;flex-direction:column;gap:0}
.pc-stat-head{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--gw-muted);white-space:nowrap}
.pc-stat-label{display:inline-flex;align-items:center;gap:6px;font-weight:500;min-width:0}
.pc-stat-label svg{flex:none;opacity:.85}
.pc-stat-info{margin-left:auto;flex:none;opacity:.4}
.pc-stat-body{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;flex:1;min-width:0}
.pc-stat-main{display:flex;flex-direction:column;gap:5px;min-width:0}
.pc-stat-value{font-size:27px;font-weight:700;letter-spacing:-.03em;line-height:1.05;color:var(--gw-ink)}
.pc-stat-value.is-text{font-size:21px;letter-spacing:-.02em}
.pc-stat-sub{font-size:10.5px;color:var(--gw-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc-stat-chart{width:62px;height:44px;flex:none;overflow:visible}
.pc-stat-chart-donut{width:50px;height:50px}
.pc-model-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.gw-panel.pc-model-card{padding:15px 16px;border-radius:14px;display:flex;flex-direction:column;gap:12px}
.pc-model-head{display:flex;align-items:center;gap:8px;min-width:0}
.pc-model-head strong{font-size:12px;font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pc-model-head>span:last-child{margin-left:auto;font-size:10px;color:var(--gw-muted);white-space:nowrap;flex:none}
.pc-model-list{display:flex;flex-wrap:wrap;gap:6px}
.pc-model-list span{font-size:10px;padding:3px 7px;border-radius:6px;background:var(--gw-goal-surface);color:var(--gw-ink);white-space:nowrap}
.pc-friends{width:min(1280px,100%);margin:14px auto 0;padding:13px 19px;border-radius:16px;display:flex;align-items:center;gap:18px 26px;flex-wrap:wrap;border:1px solid var(--gw-line);background:color-mix(in srgb,var(--gw-surface) calc(var(--gw-opacity) * 100%),transparent);backdrop-filter:blur(var(--gw-blur)) saturate(var(--gw-saturation));-webkit-backdrop-filter:blur(var(--gw-blur)) saturate(var(--gw-saturation))}
.pc-friends-title{font-size:11px;font-weight:600;color:var(--gw-ink);white-space:nowrap}
.pc-friends-col{display:flex;align-items:center;gap:9px 12px;flex-wrap:wrap}
.pc-friends-col strong{font-size:10.5px;font-weight:500;color:var(--gw-muted);white-space:nowrap}
.pc-friends-col a{font-size:10.5px;color:var(--gw-accent);text-decoration:none;white-space:nowrap}
@media (hover: hover){
  .pc-friends-col a:hover{text-decoration:underline}
}
.pc-stat-foot{display:flex;align-items:baseline;gap:6px;margin:13px 0 0;font-size:11px}
.pc-stat-foot>span{font-weight:600;color:var(--gw-ink)}
.pc-stat-foot em{display:inline-flex;align-items:center;gap:2px;font-style:normal;font-weight:600;white-space:nowrap}
.pc-stat-foot em.is-up{color:#16a34a}
.pc-stat-foot em.is-down{color:#dc2626}
html[data-host-theme="dark"] .pc-stat-foot em.is-up{color:#4ade80}
html[data-host-theme="dark"] .pc-stat-foot em.is-down{color:#f87171}
@media (max-width:1100px){.pc-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:560px){.pc-stats{grid-template-columns:1fr}.pc-stat-chart{width:72px;height:48px}}
.pc-arch-bars{display:flex;flex-direction:column;gap:15px;padding:6px 0 4px}
.pc-arch-row{display:flex;align-items:center;gap:12px;font-size:11px}
.pc-arch-name{display:inline-flex;align-items:center;gap:6px;width:88px;flex:none}
.pc-arch-track{flex:1;height:6px;margin:0}
.pc-arch-row strong{font-size:12px;font-weight:600;width:20px;text-align:right}
.pc-arch-bars-lg{gap:22px;padding:10px 0}
.pc-arch-foot{display:flex;gap:7px;flex-wrap:wrap;margin-top:22px}
.pc-mini-tag{font-size:10px;color:var(--gw-muted);background:var(--gw-goal-surface);padding:4px 9px;border-radius:6px}
.pc-list{display:flex;flex-direction:column}
.pc-list-row{display:flex;align-items:center;gap:11px;padding:12px 0;border-top:1px solid var(--gw-line)}
.pc-list-row:first-child{border-top:0;padding-top:0}
.pc-list-name{display:flex;flex-direction:column;flex:1;min-width:0}
.pc-list-name strong{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pc-list-name span{font-size:10px;color:var(--gw-muted)}
.pc-list-size{font-size:10px;color:var(--gw-muted);white-space:nowrap}
.pc-list-row .gw-button{padding:7px 11px;font-size:10px !important;border-radius:7px}
.pc-source-card{padding:18px 22px 22px;border-radius:14px;background:color-mix(in srgb,var(--color-card,Canvas) 92%,transparent)}
.pc-source-row{display:flex;align-items:center;gap:16px}
.pc-source-icon{width:52px;height:52px;flex:none;display:grid;place-items:center;border-radius:14px;background:color-mix(in srgb,#0f766e 14%,var(--color-card,Canvas));color:#0f766e;box-shadow:inset 0 1px 0 color-mix(in srgb,var(--color-glass-highlight,#fff) 40%,transparent)}
.pc-source-main{min-width:0;flex:1}
.pc-source-main p{font-size:12px;color:var(--gw-muted);margin:0 0 4px}
.pc-source-strong{font-size:clamp(15px,1.7vw,20px) !important;font-weight:500 !important;letter-spacing:-0.02em !important;word-break:break-all;color:var(--gw-ink)}
.pc-source-input{width:100%;font-size:clamp(13px,1.5vw,17px) !important;padding:8px 10px;border:1px solid var(--gw-accent) !important;border-radius:8px !important;background:var(--gw-panel) !important;color:var(--gw-text) !important}
.pc-copy{white-space:nowrap}
.pc-source-actions{display:flex;gap:8px;flex:none;flex-wrap:wrap}
.pc-source-actions .gw-button{font-size:11px !important;padding:8px 13px;border-radius:8px}
.pc-source-copy{background:color-mix(in srgb,var(--color-card,Canvas) 70%,transparent) !important;color:var(--gw-ink) !important;border:1px solid var(--gw-line) !important}
.pc-source-edit{background:#0f6159 !important;color:#fff !important;border-color:transparent !important}
.pc-source-divider{height:1px;background:var(--gw-line);margin:18px 0 14px}
.pc-guide-title{margin-bottom:12px}
.pc-guide-title h2{font-size:13px}
.pc-guide-title span{font-size:11px}
.pc-steps{padding:0;margin:0;list-style:none;counter-reset:step}
.pc-steps-inline{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px}
.pc-steps li{counter-increment:step;display:flex;flex-direction:column;gap:3px;padding-left:32px;position:relative;min-width:0}
.pc-steps li:before{content:counter(step);position:absolute;left:0;top:1px;width:20px;height:20px;border-radius:50%;background:#0f6159;color:#fff;display:grid;place-items:center;font-size:10px;font-weight:600}
.pc-steps strong{font-size:12px;font-weight:600;color:var(--gw-ink)}
.pc-steps span{font-size:11px;color:var(--gw-muted);line-height:1.5}
.pc-source-note{align-items:flex-start;padding:12px 4px 0}
.pc-source-note svg{flex:none;color:var(--gw-accent)}
.pc-about{font-size:12px;line-height:1.75;color:var(--gw-muted)}
.pc-about strong{color:var(--gw-ink)}
.pc-about-link{margin-top:18px;text-decoration:none}
.gw-badge{padding:3px 6px;border-radius:5px}
.pc-modal-mask{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.42);backdrop-filter:blur(4px);display:flex;align-items:flex-start;justify-content:center;overflow:auto;overscroll-behavior:contain;padding:32px 16px}
/* 套件详情：项目详情视图（面包屑 + 元信息网格 + 附件 + 明细表） */
.pd-card{width:min(760px,100%);border-radius:22px;border:1px solid transparent;background:var(--gw-popover);box-shadow:0 0 0 1px oklch(0 0 0/.06),0 1px 2px -1px oklch(0 0 0/.06),0 2px 4px 0 oklch(0 0 0/.04);overflow:hidden;overscroll-behavior:contain}
html[data-host-theme="dark"] .pd-card{box-shadow:0 0 0 1px oklch(1 0 0/.08)}
.pd-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 20px;border-bottom:1px solid var(--gw-line);background:color-mix(in srgb,var(--gw-goal-surface) 50%,transparent)}
.pd-crumbs{display:flex;align-items:center;gap:7px;min-width:0;flex-wrap:wrap;font-size:12px;color:var(--gw-muted);line-height:1.5}
.pd-crumb-sep{opacity:.55}
.pd-crumb-current{color:var(--gw-ink);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:min(280px,45vw)}
.pd-head-actions{display:flex;align-items:center;gap:4px;flex:none}
.pd-ghost-btn{display:grid;place-items:center;width:32px;height:32px;border-radius:9px;color:var(--gw-muted);transition:background-color 150ms ease-out,color 150ms ease-out,scale 150ms ease-out}
.pd-ghost-btn svg{stroke-width:1.6}
.pd-body{padding:24px 28px 26px;display:flex;flex-direction:column;gap:24px}
.pd-title-row{display:flex;align-items:center;gap:14px;min-width:0}
.pd-icon{width:52px;height:52px;flex:none;border-radius:14px;object-fit:cover;outline:1px solid oklch(0 0 0/.1);outline-offset:-1px}
html[data-host-theme="dark"] .pd-icon{outline-color:oklch(1 0 0/.1)}
.pd-icon-fallback{display:grid;place-items:center;background:var(--gw-income-surface);color:var(--gw-accent);outline:none}
.pd-title-text{min-width:0;display:flex;flex-direction:column;gap:3px}
.pd-title{font-size:26px;font-weight:700;line-height:1.2;letter-spacing:-.02em;color:var(--gw-ink);text-wrap:balance;overflow-wrap:anywhere}
.pd-subtitle{font-size:12px;color:var(--gw-muted);line-height:1.4}
.pd-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px 20px}
.pd-meta-item{min-width:0;display:flex;flex-direction:column;gap:7px}
.pd-meta-wide{grid-column:1 / -1}
.pd-meta-label{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:var(--gw-muted);line-height:1.4}
.pd-meta-label svg{flex:none;stroke-width:1.6}
.pd-meta-value{font-size:13px;font-weight:500;color:var(--gw-ink);line-height:1.5;display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;overflow-wrap:anywhere}
.pd-arrow{color:var(--gw-muted);flex:none;stroke-width:1.6}
.pd-nums{font-variant-numeric:tabular-nums}
.pd-state-badge{display:inline-flex;align-items:center;gap:7px;width:fit-content;max-width:100%;padding:4px 10px;border-radius:8px;border:1px solid var(--gw-line);font-size:12px;font-weight:600;line-height:1.4;white-space:nowrap}
.pd-state-badge.is-on{color:var(--gw-accent);background:var(--gw-panel);border-color:var(--gw-accent)}
.pd-state-badge.is-off{color:#b42318;background:var(--gw-panel);border-color:#b42318}
html[data-host-theme="dark"] .pd-state-badge.is-off{color:#f87171;border-color:#f87171}
.pd-dot{width:7px;height:7px;flex:none;border-radius:50%;background:currentColor}
@media (prefers-reduced-motion: no-preference){
  .pd-state-badge.is-on .pd-dot{animation:pd-pulse 2s ease-in-out infinite}
}
@keyframes pd-pulse{50%{opacity:.35}}
.pd-tags{display:flex;flex-wrap:wrap;gap:6px}
.pd-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:7px;border:1px solid var(--gw-line);background:var(--gw-goal-surface);color:var(--gw-ink);font-size:11.5px;font-weight:500;line-height:1.45;white-space:nowrap}
.pd-chip svg{width:12px;height:12px;stroke-width:1.6;color:var(--gw-muted)}
.pd-desc{font-size:13px;line-height:1.6;color:var(--gw-ink);opacity:.85;max-width:68ch;text-wrap:pretty;overflow-wrap:anywhere}
.pd-section{display:flex;flex-direction:column;gap:12px}
.pd-section-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.pd-section-head h3,.pd-section-title{display:inline-flex;align-items:center;gap:7px;font-size:14px;font-weight:600;color:var(--gw-ink);line-height:1.4}
.pd-section-head h3 svg{stroke-width:1.6;color:var(--gw-muted)}
.pd-count{padding:1px 7px;border-radius:6px;background:var(--gw-goal-surface);color:var(--gw-muted);font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}
.pd-attach{display:flex;align-items:center;gap:10px;min-width:0;min-height:64px;padding:10px 12px;border-radius:12px;border:1px solid var(--gw-line);background:var(--gw-goal-surface);text-align:start;transition:background-color 150ms ease-out,border-color 150ms ease-out,scale 150ms ease-out}
.pd-file-icon{display:grid;place-items:center;width:40px;height:40px;flex:none;border-radius:10px;background:var(--gw-income-surface);color:var(--gw-accent)}
.pd-file-icon svg{stroke-width:1.6}
.pd-attach-text{display:flex;flex-direction:column;gap:3px;min-width:0}
.pd-attach-text strong{font-size:12px;font-weight:600;color:var(--gw-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pd-attach-text>span{font-size:11px;color:var(--gw-muted)}
.pd-table-wrap{overflow-x:auto;overscroll-behavior:contain;border:1px solid var(--gw-line);border-radius:12px}
.pd-table{width:100%;min-width:470px;border-collapse:collapse;font-size:12.5px;text-align:start}
.pd-table th{padding:9px 12px;font-size:11px;font-weight:600;color:var(--gw-muted);background:var(--gw-goal-surface);border-bottom:1px solid var(--gw-line);white-space:nowrap}
.pd-table td{padding:10px 12px;border-bottom:1px solid var(--gw-line);line-height:1.45;vertical-align:middle}
.pd-table tbody tr:last-child td{border-bottom:0}
.pd-col-no{width:44px}
.pd-col-val{text-align:end;white-space:nowrap}
.pd-val{text-align:end;font-weight:500;color:var(--gw-ink);white-space:nowrap}
.pd-muted{color:var(--gw-muted)}
.pd-strong{font-weight:600;color:var(--gw-ink);white-space:nowrap}
.pd-row-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:600;line-height:1.5;white-space:nowrap}
.pd-row-badge.is-done{color:var(--gw-accent);background:var(--gw-panel)}
.pd-row-badge.is-progress{color:#b45309;background:color-mix(in srgb,#b45309 12%,var(--color-card))}
.pd-row-badge.is-pending{color:var(--gw-muted);background:var(--gw-goal-surface)}
html[data-host-theme="dark"] .pd-row-badge.is-progress{color:#fbbf24}
.pd-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-top:2px}
.gw-root button.pd-primary{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:9px 18px 9px 16px;border-radius:11px;border:1px solid transparent;background:var(--gw-accent);color:var(--gw-brand-ink);font-size:13px;font-weight:600;line-height:1.4;white-space:nowrap;transition:opacity 150ms ease-out,scale 150ms ease-out}
.pd-primary svg{stroke-width:1.8}
.pd-foot-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gw-root button.pd-secondary{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:7px 12px 7px 10px;border-radius:10px;border:1px solid var(--gw-line);background:var(--gw-goal-surface);color:var(--gw-ink);font-size:12px;font-weight:500;white-space:nowrap;transition:background-color 150ms ease-out,scale 150ms ease-out}
.pd-secondary svg{stroke-width:1.6}
.gw-root button.pd-secondary.is-danger{color:#b42318;border-color:rgba(180,35,24,.35)}
html[data-host-theme="dark"] .gw-root button.pd-secondary.is-danger{color:#f87171;border-color:rgba(248,113,113,.4)}
.pd-card button:not(:disabled):active{scale:.96}
@media (hover: hover){
  .pd-ghost-btn:hover{background:var(--gw-goal-surface);color:var(--gw-ink)}
  .pd-attach:hover{border-color:var(--gw-accent)}
  .gw-root button.pd-secondary:hover{background:var(--gw-income-surface)}
  .gw-root button.pd-primary:hover{opacity:.9}
}
@media (prefers-reduced-motion: reduce){
  .pd-reveal{animation:pd-fade 300ms ease-out both}
}
@media (prefers-reduced-motion: no-preference){
  .pd-reveal{animation:pd-enter 300ms cubic-bezier(0.2, 0, 0, 1) both}
}
@keyframes pd-enter{from{opacity:0;filter:blur(4px);transform:translateY(12px)}to{opacity:1;filter:blur(0);transform:translateY(0)}}
@keyframes pd-fade{from{opacity:0}to{opacity:1}}
@media (max-width:700px){
  .pd-body{padding:20px 16px 22px;gap:20px}
  .pd-meta{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
  .pd-title{font-size:22px}
  .pd-icon{width:44px;height:44px;border-radius:12px}
}
@media (max-width:440px){
  .pd-meta{grid-template-columns:1fr}
  .pd-foot{align-items:stretch}
  .pd-primary,.pd-foot-actions{width:100%}
  .pd-foot-actions .pd-secondary{flex:1}
}
@media (max-width:700px){
  .pc-search{min-width:100%}
  .pc-list-size{display:none}
  .pc-source-card{padding:16px}
  .pc-source-row{align-items:flex-start;flex-wrap:wrap;gap:12px}
  .pc-source-icon{width:44px;height:44px;border-radius:12px}
  .pc-source-main{flex:1 1 calc(100% - 60px)}
  .pc-source-strong{font-size:16px !important}
  .pc-source-actions{width:100%;justify-content:flex-end}
  .pc-source-divider{margin:14px 0 12px}
  .pc-steps-inline{grid-template-columns:1fr;gap:14px}
  .pc-friends{padding:14px 16px;gap:12px 16px}
  .pc-friends-col{width:100%}
}
.pc-tag-local{color:var(--gw-accent);background:var(--gw-income-surface);font-weight:600}
.pc-tag-offline{color:#d9534f;background:rgba(217,83,79,.12);font-weight:600}
.pc-card.is-offline{opacity:.7}
.pc-card.is-offline .pc-icon{filter:grayscale(.6)}
.pc-state-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;padding:9px 12px;border-radius:11px;background:var(--gw-goal-surface);border:1px solid var(--gw-line)}
.pc-state{font-size:11.5px;color:var(--gw-muted);line-height:1.45}
.pc-state.is-on{color:#2f9e6f}
.pc-state.is-off{color:#d9534f}
.pc-state-btn{padding:6px 12px;font-size:11px !important;border-radius:8px;white-space:nowrap}
.pc-remove{margin-top:10px;width:100%;justify-content:center;color:#d9534f;border-color:rgba(217,83,79,.35) !important}
.pc-up{width:min(520px,100%);border-radius:22px;padding:24px;background:var(--gw-popover);border:1px solid var(--gw-line)}
.pc-up-embedded{width:100%;max-width:none;border-radius:16px;padding:18px;background:transparent;border:0;box-shadow:none}
.gpc-embedded-upload{margin:0}
.gpc-embedded-upload .pc-up-drop{padding:24px 14px}
.pc-up-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin-bottom:16px}
.pc-up-head h2{font-size:18px;font-weight:600;letter-spacing:-0.02em}
.pc-up-head p{font-size:11.5px;color:var(--gw-muted);line-height:1.6;margin-top:5px}
.pc-up-drop{position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;text-align:center;padding:30px 18px;border-radius:16px;border:1.5px dashed var(--gw-line);background:var(--gw-goal-surface);cursor:pointer;transition:border-color 150ms ease-out,background-color 150ms ease-out,transform 150ms ease-out}
.pc-up-file{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;z-index:2}
.pc-up-drop-inner{display:flex;flex-direction:column;align-items:center;gap:7px;pointer-events:none}
.pc-up-preview-note{margin:10px 0 0;font-size:11px;line-height:1.55;color:var(--gw-muted)}
@media (hover: hover){
  .pc-up-drop:hover{border-color:var(--gw-accent)}
}
@media (hover: hover) and (prefers-reduced-motion: no-preference){
  .pc-up-drop:hover{transform:translateY(-1px)}
}
.pc-up-drop.is-drag{border-color:var(--gw-accent);border-style:solid;background:var(--gw-income-surface)}
.pc-up-drop.has-file{border-style:solid;border-color:var(--gw-accent)}
.pc-up-drop strong{font-size:12.5px;font-weight:600;word-break:break-all}
.pc-up-drop span{font-size:11px;color:var(--gw-muted)}
.pc-up-icon{display:grid;place-items:center;width:46px;height:46px;border-radius:13px;background:var(--gw-income-surface);color:var(--gw-accent);margin-bottom:2px}
.pc-up-token{display:flex;flex-direction:column;gap:6px;margin-top:14px;font-size:11px;color:var(--gw-muted)}
.pc-up-token input{padding:8px 10px;border-radius:8px;border:1px solid var(--gw-line);background:var(--gw-panel);color:var(--gw-text);font-size:12px}
.pc-up-progress{position:relative;height:22px;border-radius:7px;background:var(--gw-goal-surface);overflow:hidden;margin-top:14px}
.pc-up-progress span{position:absolute;inset:0 auto 0 0;background:var(--gw-accent);opacity:.35;transition:width .2s ease}
.pc-up-progress em{position:absolute;inset:0;display:grid;place-items:center;font-size:10.5px;font-style:normal;color:var(--gw-text);font-weight:600}
.pc-up-msg{display:flex;align-items:center;gap:8px;margin-top:14px;padding:10px 12px;border-radius:10px;font-size:11.5px;line-height:1.5}
.pc-up-msg svg{flex:none}
.pc-up-msg.is-error{background:rgba(217,83,79,.1);color:#d9534f}
.pc-up-msg.is-done{background:var(--gw-income-surface);color:var(--gw-text);align-items:flex-start}
.pc-up-msg.is-done div{display:flex;flex-direction:column;gap:2px}
.pc-up-msg.is-done span{font-size:10.5px;color:var(--gw-muted)}
.pc-up-foot{display:flex;justify-content:flex-end;gap:9px;margin-top:18px}
.pc-up-send{background:var(--gw-accent) !important;color:#fff !important;border-color:transparent !important}
.pc-up-send:disabled{opacity:.5;cursor:not-allowed}
.pc-spin{animation:pc-spin .9s linear infinite}
@keyframes pc-spin{to{transform:rotate(360deg)}}

/* ===== 站点设置中心：左侧可展开玻璃侧边栏 + 右侧分区内容 ===== */
.gpc-settings-mask{position:fixed;inset:0;z-index:70;display:grid;place-items:center;padding:18px;background:color-mix(in srgb,var(--gw-shadow,#000) 32%,transparent);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}
.gpc-settings-center{position:relative;width:min(900px,100%);height:min(600px,calc(100svh - 36px));display:flex;gap:16px;padding:16px 18px 16px 16px;border-radius:28px;background:color-mix(in srgb,var(--gw-panel) 88%,var(--gw-ink) 12%);border:1px solid color-mix(in srgb,var(--gw-line) 80%,transparent);box-shadow:0 30px 90px var(--gw-popover-shadow),inset 0 1px 0 color-mix(in srgb,var(--color-glass-highlight,#fff) 26%,transparent);-webkit-backdrop-filter:blur(24px) saturate(1.15);backdrop-filter:blur(24px) saturate(1.15)}
.gpc-settings-close{position:absolute;top:14px;right:14px;z-index:5}
.gpc-settings-nav{position:relative;flex:none;display:flex;align-items:stretch;justify-content:center;padding-top:13px}
/* 左右分区之间只留一条 1px 竖线，不再用矩形描边容器区分 */
.gpc-settings-nav:after{content:"";position:absolute;top:10px;bottom:10px;right:-8px;width:1px;background:color-mix(in srgb,var(--gw-ink) 14%,transparent);pointer-events:none}
.gpc-settings-nav .gn-sidebar{height:100%;min-block-size:0;max-block-size:none;padding-top:2px}
/* 去掉侧边栏白色实底，仅保留与弹窗一致的通透玻璃质感 */
.gpc-settings-nav .gn-sidebar-surface{background:transparent;-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:none}
.gpc-settings-pane{flex:1;min-width:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:12px 26px 24px;border:0;border-radius:0;background:transparent;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;--gw-muted:color-mix(in srgb,var(--gw-ink) 78%,transparent)}
/* 右侧内容区不再挂 gw-glass：强制透明无框，避免统一玻璃规则重新注入矩形描边 */
.gw-root .gpc-settings-pane{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
.gpc-settings-section{max-width:520px;margin:0 auto}
.gpc-settings-h2{font-size:20px;font-weight:600;letter-spacing:-.03em;color:var(--gw-ink);margin:0 0 6px}
.gpc-settings-lead{font-size:12px;color:color-mix(in srgb,var(--gw-ink) 82%,transparent);line-height:1.6;margin:0 0 22px}
.gpc-settings-pane .gw-set-hint{font-size:11px;color:color-mix(in srgb,var(--gw-ink) 78%,transparent)}
.gpc-settings-section .gw-material-sample{margin-bottom:8px}
.gpc-settings-section .gw-reset{margin-top:18px}
@media (max-width:720px){
  .gpc-settings-center{height:min(620px,calc(100svh - 24px));padding:12px;gap:10px;border-radius:20px}
  .gpc-settings-nav{padding-top:11px}
  .gpc-settings-nav:after{right:-5px}
  .gpc-settings-pane{padding:11px 16px 18px}
  .gpc-settings-h2{font-size:17px}
}
@media (max-width:520px){
  .gpc-settings-mask{padding:8px}
  .gpc-settings-center{flex-direction:column;height:calc(100svh - 16px);overflow:auto;overscroll-behavior:contain}
  .gpc-settings-nav{flex:none;height:auto;padding-top:0;align-items:center}
  .gpc-settings-nav:after{top:auto;bottom:-5px;left:8px;right:8px;width:auto;height:1px}
  .gpc-settings-pane{padding:14px 16px 18px}
  .gpc-settings-h2{margin:4px 0 6px}
  .gpc-settings-nav .gn-scope,.gpc-settings-nav .gn-sidebar{height:auto;max-inline-size:none;inline-size:100%;min-block-size:0}
  .gpc-settings-nav .gn-sidebar .gn-sidebar-body{max-block-size:150px}
  .gpc-settings-pane{overflow:visible}
}

/* ===== 全站统一玻璃外观：所有视图、卡片与弹窗共享同一材质 ===== */
.gw-root{
  --gw-muted:color-mix(in srgb,var(--gw-ink) 78%,transparent);
  /* 由 --gw-panel 与主题自适应色调合成底色，再按不透明度透明化：避免清透预设把文字色 --gw-ink 混进背景导致整块变黑 */
  --gpc-glass-tint:color-mix(in srgb,var(--gw-panel) 82%,var(--gw-tint));
  /* 不透明度做非线性映射：默认 88% 接近实心（透出约 3%，文字不重影），清透 12% 保留约 39% 透出 */
  --gpc-glass-alpha:calc((var(--gpc-glass-level,0.88) * 48 + 55) * 1%);
  --gpc-glass-bg:color-mix(in srgb,var(--gpc-glass-tint) var(--gpc-glass-alpha),transparent);
  --gpc-glass-border:1px solid color-mix(in srgb,var(--gw-line) 80%,transparent);
  --gpc-glass-shadow:0 30px 90px var(--gw-popover-shadow),inset 0 1px 0 color-mix(in srgb,var(--color-glass-highlight,#fff) var(--gpc-glass-edge),transparent);
  --gpc-glass-blur:blur(var(--gw-blur)) saturate(var(--gw-saturation));
  --gpc-glass-muted:color-mix(in srgb,var(--gw-ink) 78%,transparent);
  --gw-field:color-mix(in srgb,var(--gw-ink) 6%,var(--gpc-glass-tint));
}
.gw-root .gw-glass:before{opacity:0}
.gw-root .gw-glass,.gw-root .gw-panel,.gw-root .pc-card,.gw-root .pc-friends,.gw-root .pc-source-card,.gw-root .pd-card,.gw-root .pc-up,.gw-root .gpc-settings-center,.gw-root .sp-panel,.gw-root .gw-material-sample{
  background:var(--gpc-glass-bg);
  border:var(--gpc-glass-border);
  box-shadow:var(--gpc-glass-shadow);
  -webkit-backdrop-filter:var(--gpc-glass-blur);
  backdrop-filter:var(--gpc-glass-blur);
}
.pc-up-embedded{background:transparent!important;border:0!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
.gw-root .nimbus-nav .nimbus-glass,.gw-root .nimbus-nav[data-refract="on"] .nimbus-glass{
  background:var(--gpc-glass-bg);
  box-shadow:var(--gpc-glass-shadow);
  -webkit-backdrop-filter:var(--gpc-glass-blur);
  backdrop-filter:var(--gpc-glass-blur);
  --n-fg:var(--gw-ink);
  --n-fg-soft:var(--gpc-glass-muted);
}
`;
