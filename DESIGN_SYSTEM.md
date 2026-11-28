# The Buildstruct · Design system

**Name.** Wordmark: `THE BUILDSTRUCT` (caps, tracking .2em). In sentences: "The Buildstruct".
Legal entity: The Buildstruct Private Limited. Email and domain stay on ckabuildstruct.com for now.

**Logo.** `assets/brand/` — `mark.svg` (B built from three blocks with mortar joints), `mark-inverse.svg`,
`logo.svg` / `logo-inverse.svg` (mark + wordmark, text outlined), PNG exports, `og.png`.

**Colour.** One accent, used once per screen.

| Token | Value | Use |
|---|---|---|
| `--paper` | `#F5F5F7` | page background |
| `--card` | `#FFFFFF` | cards, white bands |
| `--ink` | `#111111` | text, primary buttons |
| `--muted` | `#6E6E73` | secondary text |
| `--line` | `#D2D2D7` | hairlines |
| `--accent` | `#FF4F00` | International Orange: kickers, one CTA, one 3D block |
| `--dark` | `#0B0B0C` | dark bands |

**Type.** Geist (self-hosted variable, `assets/fonts/`) for everything; Geist Mono for kickers, labels, figures.

**Files.** `assets/css/buildstruct.css` is the design layer loaded after `styles.css` on every public page.
`assets/js/three-scenes.js` + `assets/vendor/three.module.min.js` (three r160, self-hosted) render the homepage 3D.
Public pages boot through `public-catalogue.js` (live Supabase catalogue, real quote checkout), which then loads `app.js`.
