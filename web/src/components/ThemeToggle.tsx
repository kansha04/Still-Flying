"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("sf-theme", next ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light gallery mode" : "Switch to dark cockpit mode"}
      title={dark ? "Light gallery mode" : "Dark cockpit mode"}
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-outline-variant bg-surface-lowest text-on-surface-variant hover:border-primary hover:text-on-surface transition-colors duration-120 cursor-pointer"
    >
      {mounted && dark ? (
        <>
          <Sun className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="font-mono text-[11px] uppercase hidden sm:inline">Light</span>
        </>
      ) : (
        <>
          <Moon className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="font-mono text-[11px] uppercase hidden sm:inline">Cockpit</span>
        </>
      )}
    </button>
  );
}
