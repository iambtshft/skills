# Interaction Checks, Platform Benchmarks & Live Probe Recipes

## 1. Timing & Layout-Stability Thresholds

| Window / Metric | Expected UX Contract | Common Failure |
| :--- | :--- | :--- |
| **`0-100ms`** | Immediate pressed/active visual response (tint, scale, ripple, highlight) on pointer/touch down. | Silent tap: user taps again thinking the click missed. |
| **`150-300ms`** | Show pending/loading state only after a short grace window (or instantaneously for obviously slow actions) to avoid jarring 50ms spinner flashes. | Spinner flashes for 20ms on cached calls, or never appears on 2s calls. |
| **`> 1,000ms`** | Visible progress state + safe cancellation or escape path; disable duplicate submission while keeping the screen responsive. | Frozen button, duplicate POSTs, or trapped modal with no way out. |
| **Layout shift (`dx/dy`)** | `<= 1px` unintended shift tolerance on hover, press, spinner swap, or adjacent toggle (`tabular-nums`, reserved spinner slot, fixed control widths). | Spinner widens button, shifting sibling CTA right under the user's finger. |
| **Disabled causality** | Disabled primary CTA must visibly explain why (inline helper, checklist, counter, or accessible explanation on tap/hover), or stay enabled and validate on tap. | Greyed-out "Continue" button with no clue which field is invalid. |

## 2. Modality-Gated Tactile & Gesture Audit Cues

Apply strictly to the detected platform; skip irrelevant platforms cleanly.

- **iOS (SwiftUI / UIKit):**
  - Look for `.sensoryFeedback(...)`, `UIImpactFeedbackGenerator`, `UISelectionFeedbackGenerator`, `UINotificationFeedbackGenerator`.
  - High-value moments: picker/detent ticks (`selection`), drag pickup/snap/threshold cross (`impact` light/medium), destructive confirmation or error (`notification` warning/error), long-press activation.
  - Anti-patterns: haptics inside `onScroll`/continuous high-frequency drag without detent gating; custom horizontal pan gestures that swallow the system left-edge swipe-back; `simultaneousGesture` missing on scrollable drag targets; missing `UIButton`/SwiftUI pressed style on custom tap surfaces.
- **Android (Compose / Views):**
  - Look for `LocalHapticFeedback.current.performHapticFeedback(...)`, `HapticFeedbackConstants` (`CONFIRM`, `REJECT`, `LONG_PRESS`, `SEGMENT_TICK`, `GESTURE_START`/`GESTURE_END`), ripple/indication (`indication = ripple()` instead of silently stripping indication with `indication = null`).
  - Anti-patterns: `clickable(indication = null)` leaving dead taps; missing `enabled` visual distinction; back-gesture conflicts near screen edges.
- **Web & Desktop (React / Vue / Svelte / Electron / macOS):**
  - Do **not** flag missing mobile haptics.
  - Audit `:active`, `:hover`, `:focus-visible`, `aria-busy`, `aria-disabled`, `disabled` button double-submit guards, pointer capture (`setPointerCapture`) during drag/scrub so fast drags outside the element do not drop silently, `Escape` / outside-click cancel with focus restoration, and `prefers-reduced-motion` safety.
  - Anti-patterns: hover-only delete/edit icons with no keyboard or touch path; optimistic UI that never rolls back on 500/network failure; disappearing elements without transition or feedback when a filter/toggle hides the active item.

## 3. Live Stress Probe Recipes (Zero Production Code Edits)

Allocate a fresh isolated OS temp directory (`TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/feel.XXXXXX")"` on macOS/Linux, or a fresh subfolder under `%TEMP%` on Windows) for all frames, recordings, and temporary scripts, and remove it when finished unless the user explicitly asks to keep the artifacts. Only run mutating probes when downstream services are confirmed disposable or intercepted/mocked.

- **Web (Playwright / headless browser):**
  1. **Throttled submit + double-click:** Intercept target API route (`page.route(...)`) and **hold the first mock response open** on a deferred promise (never rely on two sequential `locator.click()` calls, which auto-wait for a disabled button to re-enable and cause false duplicate-submit reports). Read the button's `boundingBox()`, dispatch two fixed-coordinate `page.mouse.click(cx, cy)` events `~80ms` apart while the first request is still held, assert `requestCount === 1` BEFORE releasing the response, capture `01-idle.png`, `02-press.png`, `03-pending.png`, `04-settled.png`, and assert `boundingBox()` drift on the clicked button and neighbors is `<= 1px`.
  2. **Error recovery:** Intercept route with HTTP `500` or abort; verify pending state clears, error message is visible with a retry action, and user form input remains intact.
  3. **Drag / scrub:** Dispatch `mouse.move` -> `mouse.down` -> incremental `mouse.move(..., { steps: 10 })` -> capture mid-drag -> test both valid drop and `Escape` / out-of-bounds release.
  4. **Keyboard / focus:** Tab through controls, open modal/menu, press `Escape`, verify `document.activeElement` returns cleanly.
- **iOS Simulator / Android Emulator / Desktop:**
  1. Drive real tap, long-press, drag, and back actions against confirmed disposable or mocked local fixtures (never production endpoints).
  2. Record a short `.mp4` clip into `"$TMP_DIR/clip.mp4"` (`xcrun simctl io booted recordVideo` on iOS, `adb shell screenrecord` on Android, or screen capture) during the gesture or state transition.
  3. Verify the clip covers the full transition window with enough source frames, then slice a single `6x3` contact sheet (`~30-60ms/frame`) into a non-existing path inside `"$TMP_DIR"` when `ffmpeg` is available (use `-n` to forbid overwrites and `-frames:v 1` to cap at one sheet; fall back to labeled individual frames if `ffmpeg` is absent):
     ```sh
     ffmpeg -n -ss 0 -t 0.8 -i "$TMP_DIR/clip.mp4" -vf "fps=22,tile=6x3" -frames:v 1 "$TMP_DIR/contact-sheet.png"
     ```
  4. Never claim simulator runs verified physical Taptic Engine or vibration feel; record verified haptic call sites as `[Code-Verified]` and list physical feel under the **Human-Hand Checklist**.
