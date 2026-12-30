# Mobile Compatibility Report

> Emulation note: Results below come from **headless Chromium Device Emulation**, **NOT** physical iOS Safari or physical Android hardware.

## 12-Viewport Sweep (`release_audit_e2e.mjs`)
| Viewport | Overflow X | Clipped Buttons | Visual Screenshot | Status |
|---|---|---|---|---|
| `320×568` (iPhone SE 1) | `false` (`320/320`) | `0` | Inspected (`03_universe_320x568`) — fixed `.lr3d-seed-cta` overlap | VERIFIED (emulation) |
| `360×800` | `false` (`360/360`) | `0` | — | VERIFIED (emulation) |
| `375×812` | `false` (`375/375`) | `0` | — | VERIFIED (emulation) |
| `390×844` | `false` (`390/390`) | `0` | Inspected (`universe_390`, `ecosystem_platform_390`) | VERIFIED (emulation) |
| `393×873` | `false` (`393/393`) | `0` | — | VERIFIED (emulation) |
| `412×915` | `false` (`412/412`) | `0` | — | VERIFIED (emulation) |
| `430×932` | `false` (`430/932`) | `0` | — | VERIFIED (emulation) |
| `768×1024` | `false` (`768/768`) | `0` | — | VERIFIED (emulation) |
| `1024×768` | `false` (`1009/1024`) | `0` | — | VERIFIED (emulation) |
| `1280×720` | `false` (`1265/1280`) | `0` | — | VERIFIED (emulation) |
| `1440×900` | `false` (`1425/1440`) | `0` | Inspected (all 5 core screens) | VERIFIED (emulation) |
| `1920×1080` | `false` (`1905/1920`) | `0` | — | VERIFIED (emulation) |

## Not Verified (Requires Physical Devices)
- Physical Android 16 / Android 17 hardware & emulator (`FLAG_SECURE` screenshot blocking, software keyboard resize, hardware Back feel, WebGL FPS).
- Physical iOS Safari WebKit (notch/Dynamic Island `env(safe-area-inset-*)`, virtual keyboard scroll, momentum scrolling).
- Native FCM Push delivery (`google-services.json` absent).
