---
name: civ6-mechanics-audit
description: Audit and correct this project's Civilization VI mechanics across the whole game. Use for parity reviews or when continuing an existing Civ VI audit; not for generic web-game development.
---

# Civ VI mechanics audit

Use this workflow when reviewing this repository for Civilization VI parity.

1. Read the existing audit ledger at `skills/civ6-mechanics-audit/audit-ledger.md` first, then inspect only the relevant game code and UI paths. Update the ledger as findings change so later passes do not repeat completed research.
2. Cover the whole ruleset, not only combat: city founding/growth/yields/production, citizens and tiles, districts/buildings, research/civics/governments, diplomacy/trade, units/movement/visibility, combat/siege, religion, culture/tourism, resources, policies, victories, AI and turn processing. Adapt this list to the project's actual scope.
3. For each mechanic, establish the intended ruleset/version (for example, base game or Gathering Storm) and verify claims against reliable sources. Prefer official manuals, Civilopedia/game text, and patch notes; use reputable references for details unavailable in primary sources. Record links and distinguish confirmed rules from interpretation.
4. Trace the complete implementation path, including state transitions, UI affordances, turn updates, save/load and interactions with adjacent mechanics. A mechanic is not correct merely because a button or data field exists.
5. Classify findings as `correct`, `approximate`, `incorrect`, `missing`, or `unverified`. State the Civ VI rule, observed project behavior, evidence, impact, and relevant files. Do not call an approximate implementation exact.
6. Fix supported defects in coherent, small changes. Preserve the project's current scope and platform behavior. Do not claim parity for mechanics that remain unverified.
7. Summarize fixed items and remaining gaps. Run builds or checks only when the user asks for verification or they are necessary to validate a requested change. Commit locally only when requested; never deploy or push without an explicit request.

Keep the ledger concise and append/update findings instead of restating completed research. If sources conflict or the project's ruleset is unclear, mark the item unverified and explain the uncertainty rather than guessing.
