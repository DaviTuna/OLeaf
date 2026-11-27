# Third-party notices

Risk is licensed under the GNU Affero General Public License v3.0 as described in the root `LICENSE` file. The components below are third-party dependencies used by the audio pipeline and retain their own licenses.

## RNNoise / Xiph.Org

- Component: RNNoise
- License: BSD 3-Clause
- Purpose in Risk: neural-network noise suppression core used by the RNNoise WebAssembly build.
- Copyright holders include Jean-Marc Valin, Amazon, Mozilla, Xiph.Org Foundation and Mark Borgerding.
- Full license text: `LICENSES/RNNoise-BSD-3-Clause.txt`
- Upstream: https://github.com/xiph/rnnoise

## @shiguredo/rnnoise-wasm 2022.2.0

- Component: WebAssembly build/glue for RNNoise
- License: Apache License 2.0
- Copyright 2021-2021, Takeru Ohta (Original Author)
- Copyright 2021-2021, Shiguredo Inc.
- Full license text: `LICENSES/Shiguredo-RNNoise-WASM-Apache-2.0.txt`
- Upstream: https://github.com/shiguredo/rnnoise-wasm

The generated RNNoise WebAssembly binary remains subject to the RNNoise/Xiph.Org license noted above. The `@sapphi-red/web-noise-suppressor` 0.3.5 build copies the RNNoise WebAssembly artifact from `@shiguredo/rnnoise-wasm` into its distributed package.

## @sapphi-red/web-noise-suppressor 0.3.5

- Component: Web Audio API / AudioWorklet wrapper used by Risk to run RNNoise off the renderer main thread.
- License: MIT
- Copyright (c) 2022 翠 / green
- Full license text: `LICENSES/Web-Noise-Suppressor-MIT.txt`
- Upstream: https://github.com/sapphi-red/web-noise-suppressor

These notices and the complete third-party license texts are distributed with packaged Risk desktop builds.

## PeerJS 1.5.5

- Component: direct WebRTC DataChannel negotiation using the public PeerJS rendezvous service.
- License: MIT
- Copyright (c) 2015 Michelle Bu and Eric Zhang.
- Full license text: `LICENSES/PeerJS-MIT.txt`
- Upstream: https://github.com/peers/peerjs
- OLeaf overrides the library ICE defaults with STUN-only configuration; no TURN credentials are configured.

Its bundled dependencies retain their licenses: `@msgpack/msgpack` 2.8.0 (ISC), `eventemitter3` 4.0.7 (MIT), `peerjs-js-binarypack` 2.1.0 (MIT), `webrtc-adapter` 9.0.6 (BSD-3-Clause), and `sdp` 3.2.3 (MIT). Their complete texts are included under `LICENSES/` with matching package names.
