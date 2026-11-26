# Visual attribution and source provenance

The application retains Risk-P2P source at commit `f8ae6fe7b0a11d4ecc6c172e1a5d9a5b5025677a`, licensed under GNU AGPL-3.0. Root LICENSE and THIRD_PARTY_NOTICES.md remain intact. This derivative remains under that license.

The communication preview adapts the visual system, CSS, origin-based panel motion, accent contrast algorithm, check and companion SVG/CSS from Vila Oculta Task Assist Pilot, itself derived from BV Task Assist 2.0.0 by BV Technologies, identified as MIT by its package.json and ATTRIBUTION.md. The local reference was read without modification on 2026-11-23.

Source mapping:

- Vila `src/app.css` is preserved in `apps/web/src/vila-preview/tokens.css`.
- Vila `src/lib/anim.ts` informs `motion.ts`.
- Vila `src/lib/accent.ts` informs `appearance.ts`.
- Vila `src/lib/components/Check.svelte` and `src/lib/companion/CompanionFace.svelte` inform the SVG/CSS in `components.tsx` and `preview.css`.

React components, the synthetic session, preview entry and local launcher are additions for this project. The preview does not claim to be a connected calling application. No Tauri bridge, original user database or account credentials are imported.

The native process-audio module uses the WASAPI process-loopback/mixing approach of Briks v1.6.5, commit `6bd680c3ee907524a283e53c0039f2da2fb08f91`, `desktop-backend/src/p2p/process_audio.rs` (AGPL-3.0): https://github.com/ygorbetine/Briks/blob/6bd680c3ee907524a283e53c0039f2da2fb08f91/desktop-backend/src/p2p/process_audio.rs . The standalone Rust child, private IPC/stdin transport, route validation, bounded worklet and lifecycle safeguards are adaptations/additions for Vila. Preserve this provenance and the root AGPL license when redistributing. The floating companion was removed at the user's request.

MIT notice for the adapted BV Task Assist portions:

Copyright (c) BV Technologies

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
