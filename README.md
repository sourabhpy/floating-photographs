# Floating Photographs

Interactive WebGL2 Polaroid photographs floating inside a programmatic borosilicate glass water container, built with Next.js, TypeScript, Tailwind CSS, and procedural Web Audio synthesis.

## Previews

### Light Mode
![Floating Photographs — Light Mode](./docs/screenshots/light-mode.jpg)

### Dark Mode
![Floating Photographs — Dark Mode](./docs/screenshots/dark-mode.jpg)

## Features

- **WebGL2 Water & Glass Container**: Programmatic borosilicate glass rim, sloped inner walls, underwater base refraction, and light/dark blue palettes.
- **Interactive Polaroid Physics**: Drag & throw Polaroid prints with corner-grab torque, natural buoyancy, smooth repellent separation, and bounded rotation.
- **Fluid Ripples & Scroll Waves**: Direction-aware cursor trails, speed-scaled circular ripples, photo-drag wake ripples, and scroll-triggered waves that converge and burst into smaller ripples on wall impact.
- **Analog Polaroid Shader**: Subtle full-photo water undulation, panoramic color grading, film grain, and white paper frame styling.
- **Procedural Water Audio**: Dynamic Web Audio synthesizer (`lib/waterAudio.ts`) generating intensity-based Minnaert bubble cascades, droplet spray, and deeper resonant glugs for heavy waves.
- **Liquid Glass Controls**: Floating bottom pill with Light/Dark mode switch and sound mute/unmute toggle.

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Project Structure

```text
├── app/
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── FloatingPhotographs.tsx
│   └── ui/liquid-glass.tsx
├── lib/
│   ├── utils.ts
│   └── waterAudio.ts
├── public/
│   └── photos/photo-1.jpg ... photo-7.jpg
└── docs/
    └── screenshots/
```
