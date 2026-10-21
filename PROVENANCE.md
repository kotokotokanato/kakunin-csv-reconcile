# Source provenance

Prepared on 2026-10-22. The author approved publishing this extraction on GitHub under the MIT license on that date. npm publication is not authorized.

The runtime core was extracted from the author's existing private application. The source file was originally introduced by GitHub account `kotokotokanato`. The available file history contains one introducing commit by that account; this is an authorship signal, not an independent audit of rights or code generation provenance.

- Source snapshot commit: `cfe8ab761d726f8116cf2baacd494e942fd1aea1`.
- Source Git blob: `5a811e5cc8647f21fe1ff1bd2882306263f7435e`.
- Extracted `lib/core.cjs` SHA-256: `aab1a1a2503c06b2b733429fa6d63ac39f8cb6ab6b6977b95d4a28540d369ba7` (byte-for-byte source match, verified by Git blob hash).
- `lib/core.cjs` retains the original runtime implementation, including the legacy browser global `KakuCore` and Japanese diagnostics.
- The regression suite retains the original 33 cases; only its import/resolve path was adapted to this package.
- This extraction adds module entry points, declarations, packaging, documentation, fictional examples and package integration checks.
- No runtime dependencies or vendored third-party code are added. TypeScript is a development dependency only and is excluded from the published tarball.
- No original application UI, customer CSVs, business correspondence, account credentials, or private repository URL is included in this package.

The original repository has no detected repository-wide license. This standalone release includes an MIT license with `kotokotokanato` as the copyright holder, as approved by the author. Publicly releasing this package does not change the license or visibility of the original private repository.
