# Design QA

- source visual truth: `/Users/mac/.codex/generated_images/019f7585-1d5e-7c81-ab6c-c906c2cda797/exec-3994f878-c0b3-4871-b6f1-bdca7fb9fdd4.png`
- implementation screenshot: `/private/tmp/rhythm-board-progress-option2-implementation.png`
- viewport: 1254 × 660 desktop
- state: one card is “进行中”, one card is “待开始”, and one card is “已完成”
- primary interactions tested: open an existing card, change its status from “进行中” to “待开始”, save it, reopen it, restore “进行中”, and save again
- console errors checked: none in a fresh browser tab after the final build

## Full-view comparison evidence

The source visual and rendered implementation were opened together in one comparison input. The implementation preserves the existing production board rather than copying the generated mock’s larger demonstration scale: the 50px sticky topbar, compact 38px cards, grid, label colors, direction row, and single-line titles are unchanged.

The selected status treatment is reproduced directly on the card. Only the “进行中” card shows a blue filled dot immediately before its first business label. “待开始” has no indicator and “已完成” keeps the existing muted title and strike-through treatment, so the three statuses remain visually distinct without adding card height.

## Focused region comparison evidence

- source crop: `/private/tmp/rhythm-progress-source-focus.png`
- implementation crop: `/private/tmp/rhythm-progress-implementation-focus.png`

The focused comparison confirms the chosen reading order: blue dot → first label → title. The icon is rendered from Phosphor’s filled Circle asset at 7px with a restrained blue halo. It stays vertically centered, does not compress the label, and remains visible at the product’s real 38px card height.

## Required fidelity surfaces

- Fonts and typography: existing PingFang/system font stack, title size, label size, weights, truncation, and single-line behavior are unchanged.
- Spacing and layout rhythm: no card, row, cell, or topbar dimensions changed. The dot uses the existing 7px content gap and does not introduce another wrapper or status row.
- Colors and visual tokens: the indicator uses cobalt blue `#2f7de1` and a low-opacity matching halo; existing label and direction colors are untouched.
- Image quality and asset fidelity: the status mark uses the Phosphor filled Circle icon rather than a text glyph, emoji, handcrafted SVG, or placeholder.
- Copy and content: dynamic labels and titles are unchanged. Status copy is limited to the editor/menu and screen-reader label.
- Accessibility: every card announces “待开始 / 进行中 / 已完成”; the editor exposes a native three-option status select, and completed/in-progress states are mutually exclusive when saved.

## Findings

- No actionable P0, P1, or P2 mismatch remains.

## Comparison history

- Initial implementation state: cards only distinguished completed versus not completed, so “进行中” could not be represented or announced.
- Fix: added a backward-compatible optional `inProgress` state, the selected blue-dot treatment, three-state editing, menu toggling, cloud validation, and status-specific accessible names.
- Post-fix evidence: browser rendering shows the dot before the first label without changing card height; the edit-save-edit interaction round trip correctly removes and restores both the visual indicator and the accessible “进行中” state.

## Follow-up polish

- P3 accepted difference: the ImageGen option enlarged cards to make the alternatives easy to compare. The implementation intentionally keeps the product’s established 38px compact card height, so the 7px dot and halo appear proportionally smaller while retaining the same treatment.

final result: passed
