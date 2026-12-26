# Radio Calls design

The product is a radio on top of a chart.

**Idea.** The FAA chart is the page. It fills the screen; a radio sits on it. The chart's own two inks carry meaning everywhere: **chart blue = them** (controllers, other stations), **chart magenta = you** (the learner). Nothing else uses those two colours.

**Colour** (light / night)
- `--paper` #F3F5EC / #10201F  ground (lowland tint; at night deep instrument green-blue)
- `--panel` #FFFFFF / #172B2A
- `--ink` #14262B / #E8EFE6 ; `--ink-2` #52656A / #9DB0AC ; `--line` #CFD8CC / #2A4240
- `--them` #0B5A92 / #6DB6EA
- `--you` #A81E5E / #F07FB0
- `--terrain` #C9DDB4 / #1E3A33 ; `--buff` #EBD9A6 / #4A4328 (rising ground; used for "nearly right"/caution fields)
- result: hit = `--good` #2C7A4B/#74C994, wrong = `--bad` #B3391F/#F08A6C, missing = `--ink-2` with a dashed outline. Never colour alone: each has an icon and word.

**Type.** Jost Variable (the geometric sans chart lettering comes from) for titles, buttons, big frequencies. B612 (drawn for Airbus cockpit displays) for body text, captions and transmissions. Tabular figures for frequencies. Body 16–17px, nothing under 13px. Sentence case everywhere; no tracked caps, no mono, no eyebrows, no "A · B · C" strings, no arrows on buttons, no emoji.

**Shape.** Chart is full bleed. The radio is one solid object with 22px corners; inside it things are divided by space, not boxes. Lists are rows, not card grids. No drop-shadow cards, no gradients, no glass.

**The one bold thing.** The transmit key: a large round key. Press and it fills with magenta and your live voice level ripples out across the chart from the aeroplane; when they talk, the same ripple comes in blue from the station's real position. That is the only ambient motion. Everything else moves only to show what changed (≤ 260 ms, ease-out). Respect prefers-reduced-motion.

**Fit.** Phone portrait (360+): chart on top ~42%, radio sheet below, key within thumb reach above the safe area. Phone landscape: chart left, radio right. iPad portrait: chart top half; landscape: chart fills, radio docks right 420px. Laptop: chart fills, radio docks right 440px, space bar = transmit. Any width from 320 to 2560 and any height from 360 works, including split screen. Use container/size queries, `100dvh`, `env(safe-area-inset-*)`. Touch targets ≥ 44px. Any sheet with a grab handle must drag down to dismiss, tracking the finger 1:1, content not scrolling while it is dragged.

**Words.** Say what a thing does. "Transmit", "Hear it again", "Show the call", "Next". Never mention AI, models, engines or generation in the interface. The app never pretends to be a person: feedback is written by the app about the call, terse and specific: "Missing: hold short of runway 23." 

**Width (David, 2026-12-26).** Never center a narrow column with empty margins while content is squeezed. Pages fill the space they're given; long lists and settings run in two or three columns; a table's short columns keep words whole and long ones share the rest. Only running text has a maximum line length.
**Keyboard and zoom.** The tapped field is always visible above the keyboard, fields are at least 16px, and the page never zooms from a tap, double tap or pinch (the chart may).

**Voices on the chart (David, 2026-12-26).** Rings start at whoever is talking: the tower or approach airport, the center's building (at the screen edge if it's off the chart), or the other airplane. Never at the learner's airplane unless the learner is talking. Small, thin and slow: findable, not distracting.
**Controls on the chart.** Close and title top left, tools top right, Recenter bottom left. Nothing floats mid-screen, and prompts never cover a button.
