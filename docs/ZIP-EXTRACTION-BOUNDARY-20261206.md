# ZIP Extraction Boundary

Checkpoint: December6,2026 Asia/Tokyo. Related scopes: K02/K03/O03.
No parent status changes or shared deployment.

## 手册要求

Installation and recovery must preserve retained inputs and unrelated data.
Source fixes, controlled Java tests, actual offline installation and complete
role/recovery acceptance require distinct evidence.

## 本地实现观察

The public runtime `ZipUtils.unzip` concatenated entry names into destination
paths and opened files directly. Parent traversal and existing links could
modify files outside the extraction root; a damaged entry could truncate an
existing file. Marketplace/version and extension-resource paths call this
same utility.

The candidate validates normalized/canonical containment, checks the real
parent and refuses final symlinks/directories. It rejects alternate absolute/
Windows/backslash syntax instead of renaming entries. Each file writes a
private temporary sibling, reads through CRC validation and then replaces
the directory entry. Cleanup removes an incomplete temporary file. A
preexisting hard link is replaced without modifying its outside target.
Ordinary nested paths, regular-file replacement and Unicode remain supported.

Maintained source SHA256:
`4771a77ee9a498c11dd4347fe2b92c41c8335ace9728b0b825d87a874260d6e9`.
Fourteen-test source SHA256:
`27bf86d48c6981b57621fdba541d22fc2b050561086a5f734253cbe8c7c88b6e`.
The runtime POM adds only a test-scoped parent-managed JUnit dependency.

## 当前版本验收证据

Fresh actual compilation and JUnit execution use the same14 declared methods
against candidate and original `ibiz-service-hub@92838383` sources.
Both compilations exit0. Candidate14/14 pass; original5 pass/9 fail, JUnit
exit1. No ignored or assumed tests. Positive nested/Unicode/ordinary overwrite
cases pass on both. Current guard failures have meaningful old-source
counterexamples, including traversal, links and corrupt-CRC preservation.

Three actual class/resource origins before/after match each fresh output
directory and its five emitted class hashes. All92 operative input bodies
are unchanged after execution. Both recorded JUnit PID/start identities are
absent and both owned test-temp directories empty. Raw output/failures remain
private; the root executor completes with observed exit0.

Each JVM has heap96MiB, metaspace64MiB, code32MiB, two CPUs, SerialGC and a
20-second process timeout. Observed compiler HWM values are121080/120396KiB;
JUnit HWM values52312/52108KiB; coordinator HWM70016KiB. Total elapsed time is
1399.874417ms. This focused utility run has no kernel network isolation or
aggregate cgroup cap; it is not evidence of a kernel-isolated installation.

The first two preflights stop before any JVM: one compares descriptive
`roles` metadata to a file pin; the other exceeds the unchanged Node HWM while
reading a large JDK file. Their failures remain intact. The corrected
executor compares exact path/bytes/SHA256 and hashes through a fixed buffer,
using a fresh third target and the original limits.

Private result SHA256:
`33df36fb7076fa9776d4ae05b0497b846421c8111185524401bac4c01ede5d7f`.
Input manifest SHA256:
`b81eb013423cc5141f5a93e044c70ddbc4f527f044881c7cb9a06345c72415cd`.

## 待决策/阻塞

Independent source review and reviewed task-only commit remain outstanding.
This is per-entry preservation, not whole-archive transaction/rollback,
ZIP-bomb limits or protection against concurrent OS-level ancestor replacement.
Callers must retain an owned destination. Real installation/registration/
merge/reload, offline update/recovery and current runtime bytes remain open.
No provider/JAR, live model, database, account, shared service or Docker changes
were applied.
