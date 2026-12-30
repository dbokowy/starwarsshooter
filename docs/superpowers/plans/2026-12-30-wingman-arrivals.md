# Wingman Arrivals and Battle Introductions

**Goal:** Show wingmen arriving from behind and maintaining a visible formation between fights, introduce arrivals on both maps, present the Lambda boss, and increase capital-shot speed by 50%.

**Architecture:** Extend the existing escort controller with arrival, formation and first-map preview states. Reuse the existing enemy arrival and type-focus camera; schedule the second map's first wave with the same ten-second delay as the first map. Keep combat on level two, preserve the current wave and damage logic, and use the existing pooled capital fire.

**Constraints:** No installs, downloads, uploads, firewall changes, other user processes, or publishing. Browser tests use only the verified loopback preview without CR90.

- Add and run failing tests for arrival, formation, restoration, first-map preview, boss focus, wave timing, and 18,000-unit capital shots.
- Implement the escort states and reset handling; test both target pursuit and no-target formation.
- Integrate first-map cameo and level-two delayed spawning, camera focus and Lambda presentation; retain cancellation and reset behavior.
- Run all tests and builds; verify the safe preview and exercise the relevant transitions locally. Report limits and warnings.
