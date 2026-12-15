# Visual review

The initial prototypes use synthetic records. Their portfolio chart, role names and operational observations are illustrative. No private records were used.

- [Complete rendered gallery](prototypes/gallery-full.webp)
- [Command Centre at the narrow viewport](prototypes/portrait.webp)
- [Landscape Cyberdeck reference](prototypes/cyberdeck.webp)
- [Self-contained source](prototypes/index.html)

Chromium rendered 14 product layouts plus loading and empty. The render check asserted the expected layout count, fixture labels, no horizontal overflow in each sample at 393 CSS pixels and a wide Cyberdeck at 1600 CSS pixels. These captures are prototype evidence. Actual Android rendering, device performance, before/after comparisons and final module scores are open in the release checklist.

## Prototype and source review

| View | Reviewed interaction | Native acceptance still needs |
| --- | --- | --- |
| Command Centre | Daily communication above progression and operations; host warnings are conditional on the response. | Verify focus order and useful first-screen priorities with large text. |
| Overseer text and voice | The fixture separates the composer and voice controls. Native screens label the paired and legacy transports and show actual voice state. | Verify keyboard, long replies, permission callbacks, audio focus, mute, interruption and navigation lifecycle. |
| Character and Quest Log | Read-only attribute gauges, separate class/vitality tabs, and quest detail with a server-confirmed completion action. | Verify real owner profile sharing, calibration, confirmed class changes, skill unlocks, vitality editing, and duplicate quest taps. |
| Inner Circle | The fixture shows a proposed profile screen. The native Social Codex and Theo dashboard present supported goals and commitments. | Verify native actions against the existing owner account and the retained Village workflow. The full profile API remains open. |
| Vault and Workshop | Search, collection and record levels; compact project summaries, lifecycle filtering and project detail. | Verify live search shape and provenance, revision-safe editing parity, and direct project-to-Vault routing. |
| Trade Hall and Village | Paper trading is labelled; market snapshots distinguish stale values; agents group using available registry metadata. | Verify real paper-only control, recorded equity history and art integration. Further trader actions and fully mapped Village districts remain contract-dependent. |
| Diagnostics and Cyberdeck | Readings have labelled gauges and declared infrastructure is listed separately from observations. The landscape fixture has a side rail and two work areas. | Verify actual readings, safe details, landscape transitions, focus and touch on the S20 FE. |
| Cookbook | Fixture separates ingredients, steps and cooking progress. Native screens wire checklist, editor and confirmation to the existing CRUD. | Verify editing, deletion, step navigation, large text and draft behavior on Android. |
| System and Reminders | Settings group device and legacy connection functions. Reminders show access and delivery status. | Verify the existing pairing record, notification behavior, update integrity and installation workflow. |

Final numeric scorecards require the unexecuted native checks above. Fixture review evidence should not be used to score physical performance or functional completeness.

The native Village header reuses the original Temple sprite from `chernobog-village` commit `2c2c24ab69e49960fe1f9728d39496359f4e573a`, path `public/village/temple-chernobog.png`. The artwork is independent of agent status.
