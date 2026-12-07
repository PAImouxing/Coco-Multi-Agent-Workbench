# AGENTS.md — Chat composer and its neighbours

The composer never renders alone. Any change to the composer, or to anything rendered above or
below it, must consider every component around it:

- find bar (overlay, top right of the transcript)
- Jump to latest
- worker island: folded pill and open list
- docked task list
- goal banner
- question card (replaces the composer; the goal banner hides while it shows)
- queued messages
- the composer itself (`editor/NativeChatComposerField.tsx`)
- the usage-limit dock state (`../usage/native-chat-usage-limit-dock-state.ts`), joined to the top of the composer or of the
  question card standing in for it (`../pane/dock/native-chat-dock-joined-card.tsx`)

For each change, check:

- stacking order: rows keep the order they render in on main (`../NativeChatStructuredSession.tsx`)
- gaps between rows, and that nothing overlaps or covers another row
- shared left and right edges, and that the icon column lines up
- the narrowest width (320px) as well as 390px and 720px, in both dark and light themes

Render the composer control fixtures (under `controls/*.fixture.tsx`, e.g. `NativeChatComposerNotices.fixture.tsx` / `NativeChatComposerDetails.fixture.tsx`) before and after the change and compare:

```bash
pnpm fixtures:shot native-chat/composer/controls/NativeChatComposerNotices --theme both
```

When you add a neighbour or change where one renders, update the matching fixture under `controls/` and the list above.
