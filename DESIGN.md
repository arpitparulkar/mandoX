# Mandate: design system

Quiet, precise, trustworthy. Use the light theme tokens below and keep the interface left-aligned. Content and numbers are the design; avoid decoration.

## Hard bans
- No neon, glow, glassmorphism, blur backdrops, gradients, emoji, sparkle/AI magic iconography, stacked shadow cards, oversized corners (max 6px), bouncy or looping motion, stock illustrations, fake testimonials, placeholder stats, or centered body content.
- Use no more than two font weights per screen.

## Tokens
Define CSS variables and use these values: `--bg: #FAFAF9`, `--surface: #FFFFFF`, `--line: #E7E5E4`, `--line-strong: #D6D3D1`, `--text: #1C1917`, `--text-2: #57534E`, `--text-3: #78716C`, `--accent: #1C1917`, `--accent-fg: #FAFAF9`, `--allow: #2F7D4F`, `--escalate: #A16207`, `--block: #B42318`.

## Typography and layout
- Inter or Geist; JetBrains Mono or Geist Mono for IDs and amounts.
- Scale: 12 / 13 / 14 / 16 / 20 / 28px. Body 14px, labels 12px, page titles 20px.
- Tabular numerals for money/counts; right-align numeric columns. Format money as `$34.00 USD`.
- 4px spacing base, content max-width 1120px, slim 200px left navigation, generous whitespace.
- Borders over shadows. Panel radius 6px; controls 4px.

## Components and accessibility
- Buttons 32px high (36px main action), inputs with visible labels, verdict badges include text, not color alone.
- Keep proposal cards flat; images max 56px. Budget meter is 4px with exact numbers.
- Respect reduced motion; transitions only 120–150ms. Contrast >=4.5:1, visible focus ring, keyboard navigation, labels for controls.
- Copy is plain and factual. Errors say what failed and what to do next.

Follow these rules for all UI work. Before finishing a UI task, check the hard bans and state what you verified.
