# Public order book heatmap v0.1.0

## Goal

Compare L2 liquidity across ten public exchange feeds in an embeddable browser widget, a Node ESM library and a local CLI.

## Decisions

- Use SDK public REST methods with untouched attribution defaults. Ship no trading, credential, or order management interface. Exercise signed SDK requests only in isolated offline tests with disposable values.
- Normalize prices and base sizes, sort and aggregate levels, and compare quote notional within each venue's own mid-price bands. Identify the largest concentrations per side and report mid deviations from the median. Label actual market pairs and market types.
- Share deterministic fixtures and validated query options across the widget, library and CLI. Keep failures isolated per exchange. Serve static assets and bounded, cached public snapshots from a loopback server with configurable CORS and rate limits.
- Provide a framework-free mount helper with scoped styles, polling and cleanup, explicit demo state, dark and light themes, and standalone iframe pages.

## Acceptance criteria

All ten adapters preserve SDK defaults. JSON and table snapshots agree with the visible ladder, wall and imbalance calculations. Embeds work without credentials or runtime dependencies in the browser. Partial failures and fixture data are identifiable. Package installs on Node 20+ with ESM types, browser assets and a working executable.

## Test plan

Use offline SDK request interception, attribution assertions, metric edge cases, DOM and browser rendering checks, loopback HTTP and CLI tests. Run typecheck, build, lint, offline tests and packed installation smoke checks. Verify the live suite fails closed without opt-in. Do not contact live exchanges during development.
