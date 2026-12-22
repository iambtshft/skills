# Eyeballing Rubric, Anchors & Reviewer Prompts

## 1. Unified 8-Category Rubric (`0.0-10.0`, 0.1 Precision)

| Category | What It Evaluates |
| :--- | :--- |
| **Typography** | Font hierarchy, weights, sizes, line-height, tracking, tabular numerals, monospace legibility, zero awkward wrapping or truncation. |
| **Hierarchy** | Visual focal points, primary vs. secondary CTA clarity, grouping, scanning order, first-glance comprehension. |
| **Spacing & density** | Padding rhythm, alignment grid, breathing room, balanced density calibrated to the target audience (neither cramped nor empty dead space). |
| **Color & contrast** | Palette cohesion, foreground/background legibility, semantic status tones, clear hover/active/disabled distinction. |
| **Iconography** | Stroke/weight/size consistency, alignment with labels, unmistakable metaphor fit, brand restraint (zero blurry or squished assets). |
| **Consistency & polish** | Cross-screen uniformity (headers, tables, badges, buttons, drawers, tabs, borders, radii), micro-details, zero visual glitches. |
| **Clarity** | Unambiguous copy, domain labels, status indicators, wayfinding, low cognitive load across routine and edge states. |
| **Usability & modality fit** | Input-modality ergonomics, slip prevention & destructive-action isolation, progressive disclosure, decision-set compression, calm smart defaults. |
| **Overall** | Arithmetic mean of the 8 categories, rounded to 1 decimal place. |

### Fixed Score Anchors

- `0.0-4.9`: Broken layout, severe legibility failure, or confusing flow blocking routine tasks.
- `5.0-6.4`: Functional but visibly rough, inconsistent, cramped, or dated.
- `6.5-7.4`: Solid baseline with noticeable rough edges, visual clutter, or uneven polish.
- `7.5-8.2`: Clean, cohesive product UI with concrete high-leverage improvement opportunities.
- `8.3-8.9`: Crisp, refined, production-grade craft rivaling top-tier tools in its category.
- `9.0-10.0`: Benchmark-level craft across every sampled view and interactive state.

Mark properties screenshots cannot prove (keyboard tab order, screen-reader labels, exact WCAG contrast ratios, and dynamic interaction or tactile feedback such as `<100ms` tap reaction, throttled loading states, double-tap safety, gesture drag/cancel, and haptics) as **verification questions** rather than guessed deductions.

## 2. Context Calibration Rules

Apply the Context Card's audience and calibration overrides when interpreting defects, without inflating numeric anchors:

- **Pro / creative / developer tools** (IDEs, motion editors, timelines, audio/video tools): Canvas real estate and rapid tool access beat padded cards. Icon-only toolbar buttons with tooltips and higher information density are valid when metaphors, grouping, and active states are unmistakable.
- **Consumer / walk-up-and-use / onboarding UI:** First-glance comprehension beats density. Ambiguous icon-only controls, hidden affordances, or ungrouped choices are Clarity and Usability defects.
- **Data / ops dashboards:** Tabular alignment, scan rhythm, quiet nominal states, and crisp alert contrast outweigh decorative styling.

## 3. Motivated-UI & Anti-Slop Checks

Every visual flourish, border, badge, animation, and line of copy must communicate state, hierarchy, or action. Deduct for:

- **Context leakage (*Clarity*):** Raw DB/status enums, internal service/package names, env vars, PIDs, or schema versions exposed in end-user UI outside diagnostics.
- **Fake or nominal-state telemetry (*Clarity*, *Consistency & polish*):** Pulsing dots on idle/static states, or status pills (`Active`, `Ready`, `Verified`) stamped onto normal default states.
- **Unmotivated chrome, card inception & fake glyphs (*Hierarchy*, *Spacing & density*, *Iconography*):** Decorative uppercase monospace eyebrows (`01 // ...`), emojis used as UI icons, fabricated placeholder glyphs standing in for real brand/provider icons, stacked multi-elevation shadow smudges, or bordered cards nested inside bordered cards/drawers/modals where spacing or hairline dividers suffice.
- **Performative microcopy & sterile over-pruning (*Clarity*, *Hierarchy*):** Marketing slogans, helper text restating the adjacent heading/button, or disabled buttons relabelled with instructions; conversely, do not over-prune essential labels, structure, or visual cues into flat, low-affordance "Dribbble" sterility.

## 4. Modality Ergonomics (`Usability & modality fit`)

Evaluate strictly against the Context Card's declared modality:

- **Touch / Mobile:** Hit targets meet platform minimums (`>= 44x44 pt` iOS, `>= 48x48 dp` Android, WCAG 2.2 AA `>= 24x24 px` floor with spacing buffer). No tightly packed action clusters causing fat-finger slips; routine primary actions sit in thumb-reachable zones.
- **Desktop Pointer & Keyboard:** Clear hover/focus/active states (zero hover layout shift/wiggle), clean Escape/Tab focus trapping in drawers/modals, no hover-only traps hiding critical controls, and zero clipping on short-height desktop viewports (`< 860px`).
- **Affordance, State Integrity & Layout Stability:** Flag active controls styled like disabled controls (while respecting intentional recessed states noted in the Context Card), mystery-meat or no-op controls, asymmetric edge insets, live dynamic-width jitter as counters/timers grow, and dead-end views with no clear navigation back home.
- **TV / 10-Foot D-Pad:** Predictable orthogonal Up/Down/Left/Right focus graph with zero dead zones, unmistakable 10-foot focus indicators distinct from selection, minimal D-pad hops, minimal virtual-keyboard entry.
- **Slip Prevention & Destructive Isolation:** Destructive actions (`Delete`, `Clear`, `Reset`, `Revoke`) never hold primary visual weight and never sit flush beside routine safe actions. Prefer **Undo** for reversible actions; use spatial isolation + confirmation for irreversible ones.
- **Progressive Disclosure & Calm Defaults:** Focus default views on the 80% task; defer expert knobs into drawers, disclosures, or step flows. Compress >5 equal-weight ungrouped choices via presets, grouping, or smart defaults. Keep proactive automation transparent, stable during interaction (zero control jump under finger/cursor), and one-action overridable.

## 5. Reference Dual-Scoring Protocol

When reference image(s) (`ref-*.png` or `REFERENCE`-labeled panels) are attached:

1. **Keep roles explicit:** Never score a reference as part of the subject UI, and never ask to clone brand colors or unrelated features from a **Craft ceiling** reference.
2. **Anchor first:** Score the Reference(s) across the 8 categories first to establish the session's visible benchmark bar (e.g., `Reference: 9.1 overall`).
3. **Score Subject against that bar:** Score the Subject UI on the exact same scale.
4. **Name Top 3 Craft Gaps vs. Reference:** Each gap must cite an observable difference (proportion, negative space, visual weight, typography contrast, toolbar rhythm, state clarity) between the reference and subject panels.

## 6. Cold Reviewer Prompt Templates

### Round 1 Baseline (or Cold Single-Pass Review)

```text
You are an independent UI/UX reviewer evaluating rendered screenshots cold.
Treat every claim empirically from visible pixels only; mark non-visual checks
(keyboard order, screen-reader labels, exact contrast ratios, and dynamic interaction/tactile
feedback such as tap latency, loading states, double-tap safety, gestures, and haptics) as
verification questions.

Context Card:
<paste 5-6 line Context Card>

Attachments:
- References (benchmark only, if any): <list ref-*.png + role: Craft ceiling | Pattern reference>
- Subject UI boards: <list ui-*.png + brief board label>

Instructions:
1. If references are attached, score the Reference(s) first across the 8 categories to anchor your scale, then score Subject UI on that same scale.
2. Output the 8-category + Overall scorecard (0.0-10.0, 0.1 precision) applying the Motivated-UI checks, Modality Ergonomics, and Context Card overrides.
3. List Top 3-5 highest-leverage improvements citing exact board filename, visible region, and target rubric category (plus Top 3 Craft Gaps vs. Reference if benchmarked).
4. Call out any screen, empty state, or control flow that is structurally broken or requires IA/layout rework rather than cosmetic polish.
5. Keep total output concise (<= 400 words).
```

### Round 2+ Blind A/B

```text
You are an independent UI/UX reviewer comparing two neutrally labeled variants (Variant A vs. Variant B) per board cold.
Each board is randomized independently; do not assume Variant A is the same build across different boards, and do not guess which variant is newer. Judge strictly from visible pixels.

Context Card:
<paste 5-6 line Context Card>

Instructions:
1. For EACH board/pair separately, score BOTH Variant A and Variant B across all 8 categories + Overall (0.0-10.0, 0.1 precision). Do not average Variant A or Variant B across multiple boards (the parent aggregates after unmasking).
2. Pick a winner per board (A | B | Tie) with concrete visible evidence.
3. Flag any visual or usability regressions in either variant on each board.
4. Explicitly call out if both variants share a structural bottleneck needing layout/IA rework instead of further polish.
5. List at most 3 remaining high-leverage improvements for the stronger variant (<= 400 words total).
```
