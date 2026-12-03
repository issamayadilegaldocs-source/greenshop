import type { MouseEvent } from "react";

const allowed = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(hover: hover) and (prefers-reduced-motion: no-preference)").matches;

/** 3D relief: the element leans toward the mouse. Direct style writes, no re-render. */
export const tilt = {
  onMouseMove(e: MouseEvent<HTMLElement>) {
    if (!allowed()) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg)`;
    el.style.boxShadow = "0 22px 36px -12px rgb(0 0 0 / 0.22)";
  },
  onMouseLeave(e: MouseEvent<HTMLElement>) {
    e.currentTarget.style.transform = "";
    e.currentTarget.style.boxShadow = "";
  },
};
