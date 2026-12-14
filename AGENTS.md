# Notes for coding agents

T.O. Monitor web app. The API lives in the sibling repository `to-backendapi-v1`.

- Read the permanent monitoring rules first: `../to-backendapi-v1/docs/to-monitor-understandable-observability.md`.
- Current state, APIs, switches and test commands: `../to-backendapi-v1/docs/to-monitor-phase2b-report.md`.
- `release/phase2a` is pinned. Phase 2B work stays on `dev/phase2b-log-explorer` until its release is approved.
- Do not push to main, deploy, run hosted migrations or change hosted settings without explicit approval for that action.
- Use disposable local PostgreSQL for tests, never customer data.
- Do not discard or reset uncommitted work you find.
- Files in `public/*.cjs` are copies of the backend's `examples/monitoring-node/`. Edit them there.
