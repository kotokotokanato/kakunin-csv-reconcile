# Contributing

Use Node.js 22 or newer. Run `npm ci --ignore-scripts` and `npm run check`.
Tests cover reconciliation boundaries, module entry points, declarations, and the actual packed artifact installed in a temporary project.

Use only fictional CSVs in examples and issues. For behavior changes, add a small reproducer and a regression test. Keep the runtime dependency-free. Do not add network access or telemetry to the core.

Status codes and issue kinds are for programmatic use. Japanese diagnostic strings are for people; do not treat their exact wording as an API contract.
