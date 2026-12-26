"use client";

import { useState, useEffect, useSyncExternalStore } from "react";
import {
  IconArrowUpRight,
  IconBrandGithub,
  IconMoon,
  IconSun,
  IconVolume,
  IconVolumeOff,
} from "@tabler/icons-react";
import FloatingPhotographs from "@/components/FloatingPhotographs";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { waterAudio } from "@/lib/waterAudio";

export default function Home() {
  const [isDark, setIsDark] = useState(false);

  const soundOn = useSyncExternalStore(
    waterAudio.subscribeSound,
    waterAudio.getSoundOn,
    () => true,
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  return (
    <main className="min-h-[170vh] pt-14 pb-32 flex flex-col">
      <header className="mx-auto w-full max-w-6xl px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="text-[11px] font-medium uppercase tracking-[0.22em] text-muted">
              WebGL2 Water Simulation
            </span>
            <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-heading">
              Floating Photographs
            </h1>
          </div>
          <p className="max-w-xs text-xs font-light leading-relaxed tracking-[0.04em] text-muted">
            Drag the Polaroids, move your cursor across the water, or scroll up and down to create waves.
          </p>
        </div>
      </header>

      <FloatingPhotographs id="gallery" />

      <footer className="mt-auto mx-auto w-full max-w-6xl px-6 pt-8 pb-4 flex justify-center">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted select-none">
          <span>Floating Photographs by</span>
          <a
            href="https://github.com/sourabhpy/floating-photographs"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-foreground underline underline-offset-2 hover:text-heading cursor-pointer touch-manipulation transition-colors"
          >
            <IconBrandGithub size={13} stroke={2.1} aria-hidden="true" />
            <span>Sourabh Sharma</span>
            <IconArrowUpRight size={12} stroke={2.2} aria-hidden="true" />
          </a>
        </div>
      </footer>

      {/* Floating LiquidGlass pill: Theme mode switch + Sound toggle */}
      <div className="fixed bottom-6 inset-x-0 z-40 px-4 pointer-events-none flex items-center justify-center">
        <div className="pointer-events-auto">
          <LiquidGlass
            radius={999}
            bevelDepth={100}
            scale={40}
            aberration={3}
            frost={4}
            tint={0.6}
            className="h-14 border border-white/50 shadow-[0_12px_36px_rgba(0,0,0,0.22),inset_0_1px_1px_rgba(255,255,255,0.75)] dark:border-white/20 dark:shadow-[0_12px_36px_rgba(0,0,0,0.5),inset_0_1px_1px_rgba(255,255,255,0.25)]"
            contentClassName="flex h-14 items-center gap-1.5 px-2"
          >
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              aria-pressed={isDark}
              title={isDark ? "Light mode" : "Dark mode"}
              className="flex h-10 w-10 items-center justify-center rounded-full text-black transition-transform duration-200 hover:scale-105 hover:bg-black/8 active:scale-95 cursor-pointer outline-none focus:outline-none focus-visible:outline-none"
            >
              {isDark ? (
                <IconSun size={20} stroke={2} aria-hidden="true" />
              ) : (
                <IconMoon size={20} stroke={2} aria-hidden="true" />
              )}
            </button>

            <span className="h-5 w-px bg-black/15" aria-hidden="true" />

            <button
              type="button"
              onClick={() => waterAudio.toggle()}
              aria-label={soundOn ? "Mute water sound" : "Enable water sound"}
              aria-pressed={soundOn}
              title={soundOn ? "Sound on" : "Sound off"}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer outline-none focus:outline-none focus-visible:outline-none ${
                soundOn
                  ? "bg-black text-white shadow-sm"
                  : "bg-black/10 text-black hover:bg-black/15"
              }`}
            >
              {soundOn ? (
                <IconVolume size={18} stroke={2.1} aria-hidden="true" />
              ) : (
                <IconVolumeOff size={18} stroke={2.1} aria-hidden="true" />
              )}
            </button>
          </LiquidGlass>
        </div>
      </div>
    </main>
  );
}
