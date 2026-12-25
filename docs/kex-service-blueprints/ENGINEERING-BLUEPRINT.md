# KEX / BRAINK: logical execution, CI/CL and native Qwen continuity
**Architect A. Keddeh | Engineering interface specification R1 | 26 December 2026**

## What the architecture is intended to accomplish
A user or authorized software operator initiates an actual task, not a graphical representation of work. BRAINK identifies the operative capability; KEX retains identity and causal lineage, IL-LLM supplies source-bearing context, and the resident execution plane executes against an admitted namespace. A receipt binds the requested intent to observable results. Different carriers or presentations do not redefine the execution contract. 

### Logical clock
Each member advances its own retained P05 tick. A nine-member topology, with row and interlaced column triads, exchanges observations through authenticated KEX transport. The logical origin is 1 and phase hundredths are 100 + 297 × tick. This expresses an exact logical relationship, not a measured physical frequency. A member cannot set another's tick. Historical agreement survives restart; fresh observations must be renewed, and a certificate requires the complete admitted member set and identical epoch/proposal. Logical tick, freshness, completeness and physical clock drift are distinct measurements.

| Operative | Operand | Outcome |
|---|---|---|
| ADVANCE | Resident kernel, bounded positive integer count | New local exact reading |
| INGEST | Authenticated peer, typed sample, current epoch | Valid monotonic observation or explicit rejection |
| OBSERVE | Monotonic observation time and freshness bound | Complete/fresh flags, observed lower bound, retained certificate |
| ATTEST/CERTIFY | Unique members, epoch, proposal and valid lower bounds | Deterministically ordered complete logical certificate |
| RESTORE | Verified checkpoint and member identity | History retained; old freshness does not carry over |
| CALIBRATE | Independent time samples with uncertainty | Bounded physical offset/drift interval |

A public evidence projection and retained clock state have been observed. A separate local qualification used nine independent processes, interruption and recovery. That does not establish nine externally hosted peers, geographical resilience or physical drift performance. Transport authentication and independent hosted exchange remain deployment qualification obligations.

### CI/CL
The original CI/CL machinery connects a requested job to a source-pinned build and evidence-bearing artifact. SUBMIT accepts a stable job identity, bounded operation and configuration. CLAIM associates a scoped worker and lease. RUN executes the original pipeline, not an echo. RESULT carries stage outcomes, source/receipt digests and artifact descriptors. VERIFY independently checks actual process exit, output bytes and persistent readback. PROMOTE binds the exact qualified tree to a deployment and a recoverable prior version. Same-request replay must not create a duplicate, conflicting request must fail, and stale workers must not commit.

Existing local structural and runtime qualification is distinct from a hosted CI run. A queued job is not evidence of execution. The next gate for any release is actual runner admission, complete stage receipt, exact artifact digest, independent restore and production operation readback. Hardening requires bounded lease lifetime/fencing, CAS terminal state, mandatory receipt provenance, constrained artifact namespaces and readback.

### Qwen continuity
Qwen remains distinct from BRAINK: retain original model/package and existing KEX or Debian guest mechanics. A shared runtime may support multiple independently admitted contexts; user response storage and identity are separated from the immutable model/boot substrate. ADMIT accepts source pin and authorized principal. MOUNT verifies original content; BOOT attaches original guest/runtime; SUBSCRIBE binds a native mesh capability; DISPATCH accepts task scope/identity; RECOVER uses verified prior state; READBACK verifies actual persisted result. No blind replay of uncertain effects. Agent contexts cannot implicitly read another's files or modify their own promotion authority.

Actual public browser inference has previously been observed at the tested model configuration. The native continuity patch is separately local-qualified; production process and task execution, guest networking, persistent cross-restart readback and tenant isolation require fresh end-to-end evidence. These are software integration and evidence obligations, not claims of a particular hardware requirement.

## Acceptance matrix
| ID | Pass condition |
|---|---|
| LC-1 | Tampered, stale and wrong-epoch/unauthenticated samples cannot change retained state |
| LC-2 | Independent admitted nodes lose a peer, withhold new agreement, resume with valid recovered checkpoint |
| LC-3 | Physical drift reported solely from bounded independent time exchange |
| CI-1 | Same request idempotent, changed input conflict; stale lease rejected |
| CI-2 | Actual runner stages, source pin, mandatory digest-checked evidence and independent artifact readback |
| CI-3 | Real release operation verified on intended surface, prior code recoverable |
| QW-1 | Exact original source/seed verified; genuine guest process and inference |
| QW-2 | Actual native task changes admitted VFS state; restart readback matches |
| QW-3 | Foreign context/access denied, stale or uncertain operations safely handled |

Promote only upon applicable fresh passing evidence; never convert a source file, screen rendering or queued operation into a production claim. Keep original source licensing, prior release, privacy and independently verifiable evidence.
