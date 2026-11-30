# OLeaf 1.0 Offline Installer Implementation Plan

> Execute in the existing isolated worktree. User approved the three-screen preview and explicitly authorized implementation, offline only, minimum practical size and separate corresponding source. No publication or replacement of the real installed application is requested here.

**Goal:** Deliver a Windows x64 single-file offline Setup with the approved forest/mint visual, monochrome emblem opening, smooth transitions, progress and completion, with OLeaf 1.0.0.

**Architecture:** Native .NET Framework WPF host using Windows-provided assemblies, an embedded unmodified 7-Zip extractor and a SHA-256 verified LZMA2 payload appended to the host. No network code or download dependency in installation. Preserve the existing Electron application and all environments/media support.

**Global constraints:** Retain pt-BR and en-US Chromium locales; preserve all codecs/GPU fallbacks and legal notices; separate source ZIP; no automatic shutdown of user apps; no firewall change; no real-profile tests; no publication.

- [x] Test installer core first: invalid/unsafe paths, corrupted/truncated payload, SHA validation, running target block, cancellation, rollback, upgrade preserving unknown files, uninstallation preserving unknown files and profile.
- [x] Implement Core.cs (payload/manifest validation, staging, transactional swap, cancellation, scoped registration/shortcuts, manifest-only uninstall) and isolated C# contract harness.
- [x] Implement App.cs and Window.xaml: black/white four-symbol convergence, forest welcome/install/done, hover/focus, transform/opacity transitions, reduced motion and DPI-aware sizing; tests render actual WPF window and sample motion.
- [x] Build pipeline: bump all seven JS and two Rust version contracts to 1.0.0; rebuild actual renderer/native audio; stage only executable assets, all required runtime except unused locales; compile host with local Framework compiler, compress LZMA2 one worker; embed authenticated manifest/hash/length; export corresponding source separately without secrets; produce hashes and receipt.
- [x] Verify real final Setup in owned isolated folders: clean install, actual installed EXE first-use/themes/rooms, upgrade from 0.5.8 copy, active-process refusal, cancellation, corrupt package, uninstall/shortcuts/registration preservation, no installer network use, final checksums. Do not overwrite the live user install.
- [x] Independent code review; fix findings. Mirror changed sources with hash guards. Deliver Setup/source/reports and observed size, state remaining two-real-PC test honestly.
