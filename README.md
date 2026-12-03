# juanprg.github.io

Personal portfolio of Juan Rivera, software developer in Toronto. HTML, CSS and three.js (from jsDelivr, pinned to 0.170.0); no build step. Served by GitHub Pages from `main`.

| File | What |
|---|---|
| `index.html` | The site: hero, 3 case studies, more work, about, contact |
| `styles.css` | All styles; one dark theme taken from Black Powder Crusade |
| `crowd.js` | Hero: the game's Blighted Peasant crowd, one instanced draw, animated from the game's vertex animation textures |
| `assets/crowd/` | Packed peasant mesh + run/walk VAT rows (`peasant.bin` + `.json`), albedo and eye-glow textures |
| `tools/pack-crowd.mjs` | Rebuilds `assets/crowd/` from the game repo |
| `resume.html` | Print-styled resume (includes phone number, by owner's choice) |
| `resume.pdf` | Export of `resume.html`, linked from the site |
| `assets/` | WebP images from the project repos |

## Preview locally

From this folder:

```powershell
python -m http.server 8765
```

Then open http://127.0.0.1:8765. (Opening `index.html` as a file won't load the crowd: browsers block `fetch` from `file://`.)

## Rebuild the crowd assets

Needs Node. In a scratch folder outside this repo run `npm i three@0.170.0 @gltf-transform/core@4.1.1`, then from that folder:

```powershell
node <this repo>\tools\pack-crowd.mjs "<game repo>/art/3d/enemies/blighted_peasant" "<this repo>/assets/crowd/peasant"
```

Clip rows and bounds are copied from `blighted_peasant_crowd.tres`; update them in the script if the model is re-baked. The script decodes a few texels back and fails if they don't match the source. The albedo and eye textures were resized to 512 and 1024 px WebP by hand.

## Rebuild the resume PDF after editing `resume.html`

From this folder (Microsoft Edge, headless; the separate profile lets it run while Edge is open, and the `?t=` query stops it printing a cached copy):

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --disable-gpu --no-pdf-header-footer --user-data-dir="$env:TEMP\edge-pdf" --virtual-time-budget=8000 --print-to-pdf="$PWD\resume.pdf" "file:///$($PWD.Path -replace '\\','/')/resume.html?t=$(Get-Date -UFormat %s)"
```

## Still to add

- A short gameplay video for Black Powder Crusade (the card uses a device-harness screenshot).
- Check the hero's frame rate on a real phone (Pixel 6a); it was only measured on a desktop GPU.
- Live URL for the Nouran card, if public.
- Tailorune weekly-users number, once confirmed from the Chrome Web Store dashboard (not raw installs).
