// The page's own sidebar icon, animated and in colour (brand teal disc, orange and green accents).
// - PageWelcome: large, in the middle, while no tab is chosen (the tabs above are the way on, so no
//   shortcut buttons are repeated here).
// - PageIcon small: the open page's icon, small, beside its name in the top bar (Layout.jsx).
// Motion follows Settings > Display & animations (index.css, html.dr-motion).
import React from "react";
import Icon from "./Icon";

export function PageIcon({ icon, small = false, medium = false, className = "" }) {
  // Medium: the same design as the large one (rings, orbiting dots, floating teal disc), for empty states.
  if (medium) {
    return (
      <div className={`dr-pop-in relative flex h-28 w-28 items-center justify-center ${className}`} aria-hidden="true">
        <span className="dr-ring absolute inset-4 rounded-full border-2 border-[#00566C]" />
        <span className="dr-ring dr-ring2 absolute inset-4 rounded-full border-2 border-[#EBBD3D]" />
        <span className="dr-orbit absolute inset-0"><span className="absolute left-1/2 top-0.5 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#EBBD3D] shadow" /></span>
        <span className="dr-orbit dr-orbit2 absolute inset-2"><span className="absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-[#16A34A]" /></span>
        <span className="dr-float relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-[#0A7C96] to-[#00475D] text-white shadow-lg ring-4 ring-[#FFE3A3]">
          <Icon name={icon} size={28} strokeWidth={1.6} />
        </span>
      </div>
    );
  }
  if (small) {
    return (
      <span className={`dr-pop-in relative flex h-9 w-9 shrink-0 items-center justify-center ${className}`} aria-hidden="true">
        <span className="dr-ring absolute inset-0 rounded-full border-2 border-[#EBBD3D]" />
        <span className="dr-float relative flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#0A7C96] to-[#00475D] text-white shadow ring-2 ring-[#FFE3A3]">
          <Icon name={icon} size={18} strokeWidth={1.8} />
        </span>
      </span>
    );
  }
  return (
    <div className={`dr-pop-in relative flex h-44 w-44 items-center justify-center ${className}`} aria-hidden="true">
      <span className="dr-ring absolute inset-6 rounded-full border-2 border-[#00566C]" />
      <span className="dr-ring dr-ring2 absolute inset-6 rounded-full border-2 border-[#EBBD3D]" />
      <span className="dr-orbit absolute inset-0"><span className="absolute left-1/2 top-1 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-[#EBBD3D] shadow" /></span>
      <span className="dr-orbit dr-orbit2 absolute inset-3"><span className="absolute bottom-0 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-[#16A34A]" /></span>
      <span className="dr-float relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-[#0A7C96] to-[#00475D] text-white shadow-lg ring-4 ring-[#FFE3A3]">
        <Icon name={icon} size={44} strokeWidth={1.6} />
      </span>
    </div>
  );
}

export default function PageWelcome({ icon, title, text }) {
  return (
    <section className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-10 text-center" aria-label={title}>
      <PageIcon icon={icon} />
      <h2 className="mt-3 text-lg font-extrabold text-slate-900">{title}</h2>
      {text ? <p className="mt-1 max-w-md text-sm text-slate-500">{text}</p> : null}
    </section>
  );
}
