# Replicant

A Chrome extension (Manifest V3) that observes the assets on a web page — main
text, images, any AI disclosure — and returns a **confidence score (0–100)
estimating how likely the displayed content is AI-generated**.

> **Honest framing:** Replicant returns a *heuristic signal*, not a verdict.
> Automated AI detection is genuinely uncertain, with well-documented false
> positives and negatives — it can unfairly flag non-native or formal writers.
> Use Replicant as one input, never as proof.

## Load it (Developer Mode)

1. Open Chrome → `chrome://extensions`
2. Toggle **Developer mode** (top-right)
3. Click **Load unpacked**
4. Select this `replicant/` folder
5. Pin the Replicant icon, browse to any page, click the icon.

## What it does

- Clicking the icon asks the page's content script to analyze it.
- The content script reads the main readable text, image assets, and any
  "AI-generated" disclosure, then scores them.
- The popup shows the composite score, a color band, and a **full breakdown of
  every signal** with its own score and evidence — no black box.
- The toolbar badge shows the score.

## The signals

| Signal | What it measures | Weight |
|---|---|---|
| AI-typical phrasing | density of hallmark LLM phrases | 0.22 |
| Sentence-length uniformity | burstiness (human prose varies more) | 0.18 |
| Explicit AI disclosure | a self-declared "AI-generated" label | 0.14 |
| Paragraph uniformity | structural regularity | 0.10 |
| Image assets | observed images (weak — see limits) | 0.10 |
| Hedging / vagueness | hedge-word density | 0.08 |
| Repetitive phrasing | repeated word pairs | 0.08 |

Bands: `0–24 likely human` · `25–49 inconclusive` · `50–74 leaning AI` ·
`75–100 likely AI`.

## Privacy

Everything runs **on your device**. The content script reads the page and the
popup renders the result; **nothing is sent off the machine** — no network
requests, no telemetry, no external servers.

## Known limits (v0.1)

- **Text detection is meaningful; image detection is not.** Without image
  metadata/EXIF or a vision model, image provenance isn't observable from the
  page, so the image signal is intentionally near-neutral.
- Short pages (< ~40 words) return an honest "not enough text" state instead of
  a misleading score.
- The phrase list is a curated heuristic, not ground truth. Sophisticated
  paraphrasing — or human writing that happens to use these phrases — will shift
  the score.
- This is a *starting point*, not a research-grade detector.

## Structure

```
replicant/
├── manifest.json         MV3 manifest
├── detector.js           the heuristic detector (UMD: browser + Node)
├── content.js            page observer (reads assets, answers the popup)
├── popup.html / popup.js score UI + signal breakdown
├── icons/                16 / 48 / 128 png
├── tools/make_icons.py   regenerates the icons (Pillow)
└── test/detector.test.js Node test for the detector
```

## Test

```
node test/detector.test.js
```