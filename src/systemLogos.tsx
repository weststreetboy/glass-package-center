import * as React from "react";

/* ------------------------------------------------------------------ */
/*  系统标识：授权记录里的系统名 → 对应 logo                            */
/*  命中不到就退化成首字方块，保证任何系统名都有可看的标识。            */
/* ------------------------------------------------------------------ */

/** Crabapple Panel 海棠花标识（64×64 透明底，内联避免额外请求、便于随 JS 一起内联进 Worker） */
const CRABAPPLE_LOGO = "data:image/png;base64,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";

type Kind = "crabapple" | "teacher" | "generic";

function systemKind(label: string): Kind {
  const s = String(label || "").trim();
  if (!s) return "generic";
  if (/crabapple|海棠|sun[\s._-]*panel/i.test(s)) return "crabapple";
  if (/^nav$|^panel$|^导航$/i.test(s)) return "crabapple";
  if (/师课通|师課通|教师|教师课时|课时|teacher|shiketong/i.test(s)) return "teacher";
  return "generic";
}

/** 师课通：靛蓝圆角方块 + 白色学士帽（与站点 favicon 同源） */
function TeacherMark() {
  return (
    <svg viewBox="0 0 64 64" className="size-full" aria-hidden>
      <defs>
        <linearGradient id="lc-teacher-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b82f6" />
          <stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#lc-teacher-g)" />
      <path d="M32 14 12 23l20 9 16-7.2V40h4V23L32 14Z" fill="#fff" />
      <path d="M20 32v9c0 1 5.4 5 12 5s12-4 12-5v-9l-12 5.4L20 32Z" fill="#fff" opacity="0.85" />
    </svg>
  );
}

export function SystemLogo({ label, size = 26 }: { label: string; size?: number }) {
  const kind = systemKind(label);
  const box: React.CSSProperties = { width: size, height: size, borderRadius: Math.round(size * 0.28) };

  if (kind === "teacher") {
    return (
      <span
        className="block shrink-0 overflow-hidden"
        style={{ ...box, boxShadow: "0 1px 2px oklch(0.32 0.08 270 / 0.35)" }}
        aria-hidden
      >
        <TeacherMark />
      </span>
    );
  }

  if (kind === "crabapple") {
    const inner = Math.round(size * 0.84);
    return (
      <span
        className="grid shrink-0 place-items-center overflow-hidden"
        style={{
          ...box,
          background: "oklch(1 0 0 / 0.94)",
          boxShadow: "inset 0 0 0 1px oklch(0.62 0.06 40 / 0.16), 0 1px 2px oklch(0.42 0.08 40 / 0.22)",
        }}
        aria-hidden
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={CRABAPPLE_LOGO}
          alt=""
          width={inner}
          height={inner}
          draggable={false}
          className="block object-contain"
          style={{ width: inner, height: inner }}
        />
      </span>
    );
  }

  const ch = Array.from(String(label || "").trim())[0] || "?";
  return (
    <span
      className="grid shrink-0 place-items-center font-bold leading-none"
      style={{
        ...box,
        background: "oklch(1 0 0 / 0.9)",
        color: "oklch(0.44 0.06 40)",
        fontSize: Math.round(size * 0.52),
        boxShadow: "inset 0 0 0 1px oklch(0.62 0.06 40 / 0.16), 0 1px 2px oklch(0.42 0.08 40 / 0.18)",
      }}
      aria-hidden
    >
      {ch}
    </span>
  );
}
