# PlanWeave macOS Icon Refresh Design

## Goal

Replace the current nested icon treatment with a cleaner macOS-style application icon that removes the outer brown rounded frame and the inner white square.

## Approved visual direction

- Use the PlanWeave board itself as the full icon silhouette.
- Preserve the recognizable left direction rail, top status dots, grid, and colored task cards.
- Give the board a macOS-native rounded-square silhouette with dimensional depth, a restrained light material, subtle edge highlights, and a soft drop shadow.
- Keep generous internal spacing so the board remains legible at Dock and Finder sizes.
- Do not add a separate backing tile, white canvas, text, or decorative frame.
- Export the source PNG with transparent corners so macOS does not display a square background around the rounded board.

## Asset and packaging changes

- Replace `macos/Resources/AppIcon-1024.png` with a square 1024 × 1024 RGBA master asset.
- Rebuild `macos/Resources/AppIcon.icns` from the master asset using the existing macOS packaging flow.
- Rebuild the Apple Silicon application ZIP so the local distributable contains the refreshed icon.

## Validation

- Confirm the PNG is 1024 × 1024 and contains an alpha channel with transparent corners.
- Confirm every required iconset size is generated and `iconutil` produces a valid ICNS.
- Inspect the icon at large and small sizes against light and dark backgrounds.
- Build the macOS app, verify its signature and Apple Silicon runtime, and test ZIP integrity.

