---
name: "Still-Flying? — Precision Aviation Index"
description: "Minimalist, German-engineered design system inspired by Audi and Porsche digital architecture for tracking surviving aircraft, locations, and operators."
---

## Overview

Still-Flying? is a global aviation registry and fleet intelligence interface built for plane spotters, aviation enthusiasts, and historians. Taking cues from Audi and Porsche digital design systems, the interface prioritizes architectural clarity, strict typographic hierarchy, and zero visual clutter. Every pixel serves one purpose: answering whether an aircraft type still exists, where each surviving airframe sits, and who operates it.

The aesthetic is **Architectural Minimalism**: gallery-white and technical silver surfaces in light mode, deep carbon cockpit surfaces in dark mode, razor-sharp hairline rules, and a single surgical crimson accent reserved strictly for active airworthy status and primary focal actions.

## Colors

The palette pairs carbon black (`#000000` / `#1A1B22`) with crisp gallery surfaces (`#FFFFFF` / `#FBF8FF`) in light mode, and deep cockpit charcoal (`#12131A` / `#0D0E15`) in dark mode, accented by precision crimson (`#BB0027` / `#FFB3B1`). Status hues (`status-airworthy`, `status-static`, `status-stored`, and their `-dark` counterparts) carry semantic meaning only and are never used decoratively.

- **Primary:** Deep carbon ink for primary actions, active navigation, and high-contrast headings.
- **Secondary:** Precision crimson (`#BB0027`) used sparingly for airworthy telemetry, active map pins, and primary focal highlights.
- **Surfaces:** Layered architectural planes (`surface-container-lowest` `#FFFFFF` over `surface` `#FBF8FF` in light; `#0D0E15` over `#12131A` in dark) separated by 1px `outline-variant` hairlines.

```yaml
colors:
  status-airworthy: "#0F7B4C"
  status-static: "#5C5F60"
  status-stored: "#B45309"
  status-airworthy-dark: "#4ADE80"
  status-static-dark: "#A1A1AA"
  status-stored-dark: "#FBBF24"
  light:
    primary: "#000000"
    on-primary: "#FFFFFF"
    primary-container: "#1C1B1B"
    on-primary-container: "#858383"
    secondary: "#BB0027"
    on-secondary: "#FFFFFF"
    secondary-container: "#E0283C"
    on-secondary-container: "#FFFBFF"
    tertiary: "#000000"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#1C1B1A"
    on-tertiary-container: "#868381"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FBF8FF"
    on-background: "#1A1B22"
    surface: "#FBF8FF"
    surface-dim: "#DAD9E3"
    surface-bright: "#FBF8FF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F4F2FD"
    surface-container: "#EEEDF7"
    surface-container-high: "#E8E7F1"
    surface-container-highest: "#E3E1EC"
    on-surface: "#1A1B22"
    surface-variant: "#E0E3E3"
    on-surface-variant: "#444748"
    outline: "#747878"
    outline-variant: "#C4C7C7"
    inverse-surface: "#2F3038"
    inverse-on-surface: "#F1EFFA"
    inverse-primary: "#C8C6C5"
  dark:
    primary: "#C8C6C5"
    on-primary: "#313030"
    primary-container: "#141414"
    on-primary-container: "#807E7E"
    secondary: "#FFB3B1"
    on-secondary: "#680011"
    secondary-container: "#BF0229"
    on-secondary-container: "#FFCCCA"
    tertiary: "#CAC6C4"
    on-tertiary: "#32302F"
    tertiary-container: "#151413"
    on-tertiary-container: "#817E7C"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#12131A"
    on-background: "#E3E1EC"
    surface: "#12131A"
    surface-dim: "#12131A"
    surface-bright: "#383941"
    surface-container-lowest: "#0D0E15"
    surface-container-low: "#1A1B22"
    surface-container: "#1E1F26"
    surface-container-high: "#292931"
    surface-container-highest: "#33343C"
    on-surface: "#E3E1EC"
    surface-variant: "#444748"
    on-surface-variant: "#C4C7C7"
    outline: "#8E9192"
    outline-variant: "#444748"
    inverse-surface: "#E3E1EC"
    inverse-on-surface: "#2F3038"
    inverse-primary: "#5F5E5E"
```

## Typography

A three-role technical type system: **Jost** (geometric sans) delivers Bauhaus-inspired precision for aircraft designations and section headers; **Radio Canada Big** provides crisp, legible neo-grotesque clarity for operator records and specifications; **Red Hat Mono** handles ICAO type codes, tail registrations, MSN numbers, and geographic coordinates with `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Jost"
    fontSize: 56px
    fontWeight: 500
    lineHeight: 60px
    letterSpacing: -1.2px
  display-lg-mobile:
    fontFamily: "Jost"
    fontSize: 32px
    fontWeight: 500
    lineHeight: 36px
    letterSpacing: -0.6px
  display-md:
    fontFamily: "Jost"
    fontSize: 40px
    fontWeight: 500
    lineHeight: 44px
    letterSpacing: -0.8px
  display-md-mobile:
    fontFamily: "Jost"
    fontSize: 28px
    fontWeight: 500
    lineHeight: 32px
    letterSpacing: -0.4px
  headline-lg:
    fontFamily: "Jost"
    fontSize: 32px
    fontWeight: 500
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-lg-mobile:
    fontFamily: "Jost"
    fontSize: 24px
    fontWeight: 500
    lineHeight: 30px
    letterSpacing: -0.3px
  headline-md:
    fontFamily: "Jost"
    fontSize: 24px
    fontWeight: 500
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Jost"
    fontSize: 18px
    fontWeight: 500
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Radio Canada Big"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Radio Canada Big"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Radio Canada Big"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Radio Canada Big"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Radio Canada Big"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.8px
  mono-md:
    fontFamily: "Red Hat Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Red Hat Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.3px
```

## Layout & Spacing

The layout uses a **12-column Fixed-Max-Width Grid** (`max-w-[1440px]`) on desktop (`1280px+`) with generous `32px` page margins and `24px` column gutters, collapsing cleanly to a single-column fluid grid on mobile (`16px` margins). Every spacing token is a strict multiple of a `4px` base unit.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 32px
```

## Elevation & Depth

Airframe uses **Flat Architectural Planes & Hairline Borders**—no heavy drop shadows, no glassmorphism, and no backdrop blurs. Hierarchy is established through generous negative space, crisp `1px` `outline-variant` borders, and subtle tonal contrast between `surface` (`#FBF8FF`) and `surface-container-lowest` (`#FFFFFF`).

## Shapes

Precision-milled, minimal corner radii inspired by automotive instrument clusters and physical specification plates. Interactive buttons and data containers use `2px` to `4px` radii; status pills use `full` (`9999px`) only for small telemetry dots or filter chips.

```yaml
rounded:
  none: 0px
  sm: 2px
  DEFAULT: 4px
  md: 6px
  lg: 8px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, mechanical, and restrained. State transitions complete in `120ms` with zero overshoot; drawers and detail panels decelerate cleanly in `220ms`. Nothing loops, pulses, or moves decoratively.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  surface-exit:
    duration: 140ms
    delay: 0ms
    timingFunction: cubic-bezier(0.4, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Factual, authoritative, concise—like an engineering specification sheet. Avoid marketing fluff ("Discover", "Explore the skies", "Amazing").
- **Capitalisation:** Sentence case for headings, labels, and actions; uppercase only for `label-sm` micro-headers and ICAO/IATA codes.
- **Terminology:** Always use *Airframe* (individual hull), *Type* (aircraft model), *Airworthy* (active/flying), *Static* (museum/display), *Stored* (preserved/non-flying), and *Operator* (airline, air force, or custodian).
- **Numbers & Telemetry:** Always format registrations (`G-BOAC`, `N7470`), MSN serials (`MSN 20235`), coordinates (`51.4700° N, 0.4543° W`), and fleet counts (`18 / 20 surviving`) in monospace `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
