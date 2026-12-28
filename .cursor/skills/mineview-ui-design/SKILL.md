---
name: mineview-ui-design
description: MineView Cloud 3D studio visual system. Use when editing MineView layout, controls, Cesium globe, command palette, or studio chrome so the UI stays a dark mining workspace inspired by shadcn/ui, Speckle, Leapfrog, and Linear.
---

# MineView Cloud studio design

MineView Cloud is a dark 3D mining studio. Keep the viewport unobstructed and the chrome compact.

## Layout

- Outer shell: `h-screen w-screen overflow-hidden`.
- One 48px top bar. No second mode row.
- Left sidebar 272px, right sidebar 304px, both collapsible. Canvas is `min-w-0 flex-1`.
- Sidebars scroll internally. Nothing may clip at 1280×720, 1440×900, or 1920×1080.
- Tools live in one bottom glass dock: `backdrop-blur-md bg-slate-950/80 border border-white/10 rounded-xl`.
- Top-right of the viewport holds only the north compass and a compact performance pill.

## Palette

- Canvas `#090d16`, panels `#0f1623`, cards `#161f30`.
- Hairline `1px solid rgba(255,255,255,0.08)`.
- Primary accent mining gold `#f59e0b`. Secondary cyan/emerald.
- Numbers use tabular figures.

## Controls

- Use Radix/shadcn-style Switch, Slider, Select, and Dialog. Do not ship native blue checkboxes or range inputs.
- Command palette is `cmdk`, opened with Cmd/Ctrl+K.
- Icons come from `lucide-react`.

## Cesium

The globe must show a lit Earth. Use local Natural Earth imagery, atmosphere, and sun lighting. Frame the Mongolian mine with the pit footprint, license polygon, and drillhole collars.

## Verification

Capture 1280×800 screenshots of the open pit, globe, resource report, point cloud, VTK view, and share viewer. Confirm the header does not wrap and the right sidebar is fully visible.
