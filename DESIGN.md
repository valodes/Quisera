---
name: Quisera
description: A vivid, precise visual system for a private household's meal planning and cooking companion.
colors:
  forest: '#173D2C'
  terracotta: '#C74832'
  leaf: '#2F744E'
  sage: '#D7E8D6'
  peach: '#FCE3D8'
  shoot: '#DAF097'
  coral: '#F08262'
  tomato: '#E74D43'
typography:
  display:
    fontFamily: 'Manrope Variable, Manrope, sans-serif'
    fontSize: 'clamp(3rem, 7vw, 5.5rem)'
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: '-0.02em'
  h1:
    fontFamily: 'Manrope Variable, Manrope, sans-serif'
    fontSize: 'clamp(2.5rem, 5vw, 4rem)'
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: '-0.02em'
  h2:
    fontFamily: 'Manrope Variable, Manrope, sans-serif'
    fontSize: 'clamp(2rem, 4vw, 3rem)'
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: '-0.015em'
  h3:
    fontFamily: 'Manrope Variable, Manrope, sans-serif'
    fontSize: 'clamp(1.5rem, 3vw, 2rem)'
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: '-0.01em'
  h4:
    fontFamily: 'Manrope Variable, Manrope, sans-serif'
    fontSize: '1.25rem'
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: '0em'
  component:
    fontFamily: 'Manrope Variable, Manrope, sans-serif'
    fontSize: '1.125rem'
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: '0em'
  body-large:
    fontFamily: 'DM Sans Variable, DM Sans, sans-serif'
    fontSize: '1.125rem'
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: '0em'
  body:
    fontFamily: 'DM Sans Variable, DM Sans, sans-serif'
    fontSize: '1rem'
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: '0em'
  body-small:
    fontFamily: 'DM Sans Variable, DM Sans, sans-serif'
    fontSize: '0.875rem'
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: '0em'
  label:
    fontFamily: 'DM Sans Variable, DM Sans, sans-serif'
    fontSize: '0.875rem'
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: '0.01em'
  metadata:
    fontFamily: 'DM Sans Variable, DM Sans, sans-serif'
    fontSize: '0.75rem'
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: '0.01em'
  button:
    fontFamily: 'Manrope Variable, Manrope, sans-serif'
    fontSize: '0.9375rem'
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: '0em'
  indicator:
    fontFamily: 'DM Sans Variable, DM Sans, sans-serif'
    fontSize: '1rem'
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: '0em'
rounded:
  control: '4px'
  card: '8px'
spacing:
  '1': '4px'
  '2': '8px'
  '3': '12px'
  '4': '16px'
  '6': '24px'
  '8': '32px'
  '12': '48px'
components:
  button-primary:
    backgroundColor: '{colors.forest}'
    textColor: '{colors.peach}'
    rounded: '{rounded.control}'
    height: '44px'
    padding: '8px 16px'
  button-primary-hover:
    backgroundColor: '{colors.leaf}'
    textColor: '{colors.peach}'
  button-secondary:
    backgroundColor: '{colors.shoot}'
    textColor: '{colors.forest}'
    rounded: '{rounded.control}'
    height: '44px'
    padding: '8px 16px'
  button-ghost:
    backgroundColor: transparent
    textColor: '{colors.forest}'
    rounded: '{rounded.control}'
    height: '44px'
    padding: '8px 16px'
  button-ghost-hover:
    backgroundColor: '{colors.shoot}'
  badge-info:
    backgroundColor: '{colors.sage}'
    textColor: '{colors.forest}'
    rounded: '{rounded.control}'
    padding: '4px 8px'
  badge-success:
    backgroundColor: '{colors.leaf}'
    textColor: '{colors.peach}'
    rounded: '{rounded.control}'
    padding: '4px 8px'
  badge-warning:
    backgroundColor: '{colors.shoot}'
    textColor: '{colors.forest}'
    rounded: '{rounded.control}'
    padding: '4px 8px'
  badge-error:
    backgroundColor: '{colors.peach}'
    textColor: '{colors.forest}'
    rounded: '{rounded.control}'
    padding: '4px 8px'
  surface:
    backgroundColor: '{colors.sage}'
    textColor: '{colors.forest}'
    rounded: '{rounded.card}'
    padding: '16px'
  input:
    backgroundColor: '{colors.peach}'
    textColor: '{colors.forest}'
    rounded: '{rounded.control}'
    height: '44px'
    padding: '8px 12px'
  icon-button:
    backgroundColor: transparent
    textColor: '{colors.forest}'
    rounded: '{rounded.control}'
    height: '44px'
    width: '44px'
---

# Design System: Quisera

<!-- impeccable:design-map -->

Name: Quisera
Colors: primary: forest #173D2C; secondary: terracotta #C74832; tertiary: sage #D7E8D6; secondary: leaf #2F744E; tertiary: peach #FCE3D8; tertiary: shoot #DAF097; tertiary: coral #F08262 (+1 more in the sidecar)
Fonts: Manrope Variable (display, h1, h2, h3, h4, component, button); DM Sans Variable (body-large, body, body-small, label, metadata, indicator)
Spacing: 1 4px, 2 8px, 3 12px, 4 16px, 6 24px, 8 32px, 12 48px
Radius: control 4px, card 8px
North Star: “Le maraîchage éditorial”
Rules:

- The Palette-Only Rule. Use only the eight brand colors in interface elements.
- The Contrast Pairing Rule. Body text uses forest on pale brand surfaces.
- The Quiet-Depth Rule. Prefer tonal surfaces and clear spacing over stacked containers or decorative shadows.
  Don't:
- Do not show a serving count or an “Ajouter au planning” button.
- Don't use white, gray, brown, beige, black, or un-tokenized Tailwind colors in interface elements.
- Don't use terracotta for normal-sized text or place forest text on forest surfaces.
- Don't communicate error or availability by color alone.
- Don't generate recipe cards, application pages, or route demos as part of this foundation phase.
- Don't imply offline PWA support.
  Do:
- Do source all interface colors from `apps/web/src/styles/tokens.css`.
- Do keep French user-facing copy and English code identifiers and comments.
- Do preserve labels, keyboard operation, visible focus, and reduced-motion preferences.
- Do use local licensed font files and retain their license notices.
- Do verify food metrics before presenting them as real.
  Map: apps/web/src/styles/tokens.css
  Full: .impeccable/design-full.md (read a section when you need its detail)
