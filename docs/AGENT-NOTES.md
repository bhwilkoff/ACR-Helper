# ACR Helper: agent notes

The longer material behind `AGENTS.md`. Its rules bind as if written there.

## Which skill

| When | Skill |
|---|---|
| **Deciding what to build** | |
| Proposing or reviewing ANY feature, especially AI or automation | `learning-orientation-design` |
| Starting any feature change | `feature-shipping-discipline` |
| Logging an architecture decision | `architectural-decision-log` |
| UI work once `ADDON-DESIGN.md` exists | `binding-design-doc-discipline` |
| Feedback on how human-shaped the add-on is | `human-shaped-review` |
| A reviewer's demo video (Google OAuth, Marketplace, app review) | `review-demo-video` |
| **The add-on** | |
| Anything Meet: side panel, main stage, activities, messages between frames, testing in a call, the Marketplace | `google-meet-addon` (then `docs/MEET-ADDON.md`) |
| Several people in one call sharing live state, turns, a queue | `live-learning-sessions` |
| Google sign-in, the Cloud project, OAuth scopes, Drive, Sheets, Calendar | `github-and-google-learning-infrastructure` |
| Any web UI, routing, data, offline work | `web-platform-patterns` |
| Designing any view | `mobile-first-density-design` + `native-platform-first` + `frontend-design` |
| A list, a sheet's rows, anything that loads | `universal-feature-states` |
| What each role sees (who decides, who watches) | `learner-experience-design` |
| **Data** | |
| A server, a database, or shared state beyond the sheet | `zero-cost-hosted-backend` |
| A stable ID for each row, or matching a row to another source | `canonical-entity-identity` |
| Deciding what another source may say about a row (provenance, wrong matches, stale data) | `evidence-gated-catalog-curation` |
| Adding a third-party data source, or one is withdrawn | `third-party-revocation-resilience` |
| ANY key, token, password, or client secret | `secrets-without-bookkeeping` |
| Reading a web page as a source for a row | `web-content-extraction` |
| Figures from someone else's listings or data, shown honestly | `provenance-honest-market-data` |
| A second client reads the same data | `shared-data-plane-contract` |
| **Keeping it working** | |
| User pushback after 3+ rounds of "still broken" | `3d-feature-debug-loop` (the method is general) |
| Adding or editing a scheduled workflow, or CI noise | `ci-fleet-engineering` |
| Running an unattended multi-tick loop | `autonomous-loop-cadence` |
| Coordinating with a second AI agent surface | `two-agent-handoff` |

## Debugging philosophy

**Do not iterate blindly on behavior you cannot observe.** When the root
cause is not clear from reading the code, the first move is diagnostics,
not another implementation attempt.

1. **Add observability before another implementation.** Write what you
   *expect* to see vs. what would *indicate* the bug.
2. **Isolate layers**: the sheet, the token, the panel, the message to
   the stage, the stage. The bug is in the layer whose actual output
   diverges from its expected output.
3. **Inside Meet nobody can read the frames' console.** Put errors and
   diagnostic numbers on the panel or stage itself ("Something went
   wrong: <message>"), so a test and a real person can report them.
4. **Two tabs are not Meet.** Anything crossing panel and stage, or
   anything a second person sees, is verified only in a real call with
   a second Chrome profile (`google-meet-addon`, "Testing").
5. **Make diagnostics permanent but switched off by a flag when the bug
   class recurs** (`?diag=1`). One-off diagnostics are removed before
   declaring a fix complete.

After 3+ rounds of "still broken," invoke `3d-feature-debug-loop` and
reset to research and observable evidence. Stop trying fixes; start
measuring.

## Binding design doc

Past about five views, add `ADDON-DESIGN.md`, seeded from
`docs/templates/WEB-DESIGN-template.md` and the Human Shaped panel's
rules summarized in `docs/MEET-ADDON.md`. Once created, it is binding:
quote the rule before proposing UI work; fix the doc, then the feature.
The panel and stage wear Minerva University's brand (Ben, November 19,
2026, `MU-BrandStandards-Jan2025.pdf`): Obsidian, White, Charcoal and the
warm grays for surfaces, Goldenrod and Tangerine only as accents, type in
Neue Haas Grotesk with Helvetica Neue, Helvetica, Arial as fallbacks, in
light and dark. The Minerva logo is never redrawn, recolored, put in a
shape, or shown under 0.65 inches, so the add-on's icon is an ACR mark
in brand colors, not the Minerva logo.

## Automation, CI, and verification

- **`docs/AUTONOMOUS-LOOPS.md`**: the agent is never the tester; ship
  only on external observation; verified vs merely-fixed is a
  load-bearing distinction in every session log.
- **`docs/ENGINEERING-PROCESS.md`**: the engineering disciplines, each
  with its incident (absence is not evidence; a test is not a test
  until seen to fail).
- **`docs/CI-FLEET.md`**: a green run must have done something, a red
  run must mean something, and no run may destroy work. Much of it was
  written for app stores and devices; the principles hold here.

Those three documents came from a template that also builds native
apps. Where they mention a simulator, a device, or a store, read it as
"a real Meet call" and skip what does not apply.
