# KS-BRAINK-IL-LLM — Recursive VM, Hosting and DNS Requirements
**Document:** KEX-RH-DNS-REQ-001  
**Version:** 1.0.0  
**Architectural authority:** A. Keddeh  
**Status:** Requirements baseline; implementation and deployment gates are explicit below.  
**Base:** BRAINK PR #107 source commit `cea1f1b182bc6e739576afdb88c3ea202080ad51`  
**Change policy:** additive only. Preserve historical V4, V6.0 base and V6.1 overlay as separately addressable immutable artifacts.

## 1. Objective

Build KEDDEH's own hosting substrate so KEX can provision, run, network, name, observe, recover and recursively host its own software and descendants. VM orchestration, DNS, storage and runtime lifecycle must be native KEDDEH capabilities with provider adapters treated as replaceable execution backends, not as the architecture or authority.

The system must support:
- physical or externally hosted root machines;
- virtual machines and nested/hosted runtime descendants;
- service and application volumes independent of their carrier instances;
- multiple KEDDEH nodes hosting one another's services, replicas and control-plane components;
- authoritative DNS, delegated zones, service discovery, TLS identity and routing;
- recursive provisioning and recovery across generations;
- deterministic proofs of what actually ran, where, from which source, with which storage and network identity.

A browser projection, local fixture, logical capacity declaration, simulated quorum or queued workflow is never evidence of a running VM or independent host.

## 2. Architectural object model

Keep these object classes distinct and link them explicitly:

1. **Root machine** — physical or externally provisioned compute authority, with hardware/provider identity and root trust.
2. **Host runtime** — KEX-managed OS/hypervisor/runtime on a root machine.
3. **VM instance** — independently addressable guest with immutable instance ID, generation, resource contract, image/source digest, boot receipt and lifecycle state.
4. **Nested VM / child runtime** — descendant hosted by a parent VM or runtime. A child is not automatically an authority over its parent.
5. **Volume** — independently versioned storage object, with backing-store identity, capacity, quota, consistency and durability evidence.
6. **Service / application root** — logical software identity, independent of VM and carrier.
7. **Network identity** — interface, address lease, routing policy, firewall identity and service endpoint.
8. **DNS zone and record set** — authoritative naming objects, versioned separately from service routes and Sites projections.
9. **TLS identity** — certificate/key reference, issuer, SAN set, expiry, rotation state and proof of private-key custody. Never place private key material in manifests.
10. **Runtime process** — OS process identity, PID, executable digest, parent PID, namespace/cgroup, start time and heartbeat.
11. **Evidence receipt** — signed/hashed record binding source, instance, process, volume, network and observed result.

Logical identity, implementation surface, carrier, process and evidence must not be collapsed into a single registry row.

## 3. Recursive hosting and mutual hosting

### 3.1 Hosting relation

Represent hosting as typed, directed, versioned edges:
- `HOSTS(parent, child)`
- `RUNS(instance, runtime)`
- `MOUNTS(instance, volume)`
- `ATTACHES(instance, network)`
- `SERVES(endpoint, service)`
- `AUTHORIZES(parent, child)`
- `REPLICATES(source, replica)`
- `DELEGATES(parent_zone, child_zone)`
- `DEPENDS_ON(subject, dependency)`

Each edge carries owner, generation, validity interval, policy, source digest and evidence receipt. Edge mutation is transactional and append-only in the audit ledger.

### 3.2 Recursive creation

Any eligible VM/runtime may request descendants, subject to an inherited resource budget and policy. Provisioning is a recursive state machine:

`REQUESTED → ADMITTED → ALLOCATED → NETWORKED → STORAGE_BOUND → BOOTED → ATTESTED → SERVING`

Failure states are durable and non-terminal until reconciled:
`REJECTED`, `FAILED`, `DEGRADED`, `QUARANTINED`, `RECOVERY_REQUIRED`.

A child may create grandchildren only when:
- its own boot and source attestations are valid;
- its parent lease is current;
- remaining CPU, memory, storage, address and egress budgets are sufficient;
- recursion depth and total descendant quotas are within policy;
- its parent has delegated the required capabilities;
- its writes are scoped to child-owned resources.

No recursive step may silently widen authority or consume another tenant's budget.

### 3.3 Hosting each other without bootstrap deadlock

KEDDEH nodes must be able to host one another's workloads and replicas. Mutual service hosting is supported; mutual bootstrap dependency is not allowed to become an unsatisfiable cycle.

Use two graphs:
- **Hosting graph:** may contain cycles. A hosts B's service while B hosts A's service is valid when each workload has an independently recoverable boot path.
- **Bootstrap/dependency graph:** must have a reachable root for every boot-critical component. Reject or quarantine any strongly connected component whose members require one another to boot and which has no independently available anchor.

Every mutually hosting cycle must have:
1. at least one independently bootable anchor outside the cycle, or an explicitly designated local recovery mode;
2. a quorum/lease rule that does not require all cycle members to be online simultaneously;
3. bounded retries and fencing against split-brain;
4. last-known-good immutable images and configuration;
5. a documented degraded mode;
6. a tested break-glass path controlled by the owner.

Never solve a cycle by inventing a successful heartbeat or treating a VM definition as a running VM.

### 3.4 Placement and migration

Placement must account for provider, region, rack/zone, power, network, storage and administrative failure domains. Replicas required for availability must not share the same failure domain. Migration is a two-phase operation: prepare and verify destination, then switch authority, then retire source only after independent readback. Preserve source until the destination passes health and data-integrity checks.

## 4. VM and host resource contract

Every root host and VM must publish:
- immutable `node_id` / `instance_id`, owner and parent ID;
- CPU architecture, vCPU allocation/limit, CPU features and scheduling policy;
- RAM allocation/limit and memory-pressure policy;
- boot image and kernel digest, firmware/boot mode, init system;
- root/data volume IDs, logical and physical capacity, filesystem and durability mode;
- network interfaces, MAC/IP allocation, route table, MTU, firewall policy;
- virtualization mode and nested-virtualization capability;
- cgroup/namespace or equivalent isolation boundary;
- monotonic boot generation, lease and fencing token;
- process inventory and signed boot/health receipts.

Support provider-neutral adapters for KVM/QEMU, cloud hypervisors and other authorised execution substrates. Adapter output must map to the same KEX contract. A provider adapter is an implementation detail, not a source of architectural naming.

Required operations: create, clone, snapshot, start, stop, pause, resume, reboot, resize, attach/detach volume, attach/detach network, migrate, quarantine, recover and destroy. Destruction requires explicit owner policy and immutable audit receipt; no implicit garbage collection of source artifacts.

## 5. Network, address and service fabric

Build an internal network control plane that supports:
- private IPv4 and IPv6 addressing;
- stable service identities independent of ephemeral VM addresses;
- overlay networking between hosts and nested descendants;
- route advertisement and withdrawal with authenticated node identity;
- per-tenant segmentation and explicit inter-zone policy;
- outbound-only node enrollment where inbound reachability is unavailable;
- health-aware service routing and fail-closed control endpoints;
- MTU, NAT, hairpin, split-horizon and IPv6 behaviour tests.

Each service endpoint must resolve from logical service identity to one or more current instance endpoints with health and provenance. Never publish an unverified address.

## 6. Authoritative DNS and domain space

The current KEDDEH DNS manifest declares `ns1.keddeh.com` and `ns2.keddeh.com`, UDP/TCP 53, separate 10 TB logical VFS contracts and a 100 TB immutable archive plane. Those are software contracts, not physical capacity or live nameservers until backing storage, process and network readbacks pass.

### 6.1 Required DNS topology

- Primary and secondary authoritative nodes must occupy independent provider and failure domains.
- Both nodes must have stable public addresses and independently verified storage.
- Serve authoritative zones over UDP/53 and TCP/53; disable public recursion on authoritative nodes.
- Support AXFR/IXFR only with authenticated, scoped transfer policy.
- Maintain SOA serial discipline, journal durability, atomic zone publication and rollback generations.
- DNSSEC signing keys must be protected, versioned and recoverable; signing and rollover must be tested.
- Preserve all existing MX, SPF, DKIM, DMARC, CAA, TXT, NS, A, AAAA, SRV and unrelated records during migration.
- Registrar glue for in-bailiwick nameservers must match the verified addresses.
- Validate from independent recursive resolvers and direct queries to both authorities.

### 6.2 Zone lifecycle

`DRAFT → COMPILED → SEMANTICALLY_VALIDATED → SIGNED → STAGED → DIRECTLY_VERIFIED → DELEGATED → MONITORED`

Registrar delegation is the final cutover gate, never an early provisioning step. Maintain previous zone, DNSSEC and registrar generations for rollback.

### 6.3 Recursive DNS versus recursive hosting

DNS recursion is a resolver behaviour and must not be confused with recursive VM creation. Authoritative nameservers should not offer open recursion. Internal resolvers may recursively resolve through explicitly trusted upstreams with loop detection, query limits and cache policy.

## 7. TLS, ingress and certificates

Every public service must have a stable service FQDN, valid certificate chain, correct SAN coverage, automated renewal, key rotation, expiry monitoring and revocation/recovery procedure. Terminate TLS at an explicitly identified KEX ingress or authorised proxy. Bind the TLS identity to the service and host receipts. Browser/Sites HTTPS is not proof that KEDDEH owns authoritative DNS or the underlying VM.

## 8. Storage and VFS/FAT integration

Treat logical capacity separately from provisioned backing storage. For each volume, record:
- volume UUID, backing device/provider and host/instance attachment;
- provisioned bytes, quota, used/free bytes and filesystem;
- mount namespace and mount options;
- atomic rename, fsync, locking and crash-consistency behaviour;
- snapshot/restore lineage, replication state and content hashes;
- independent write/readback and restart persistence receipts.

The declared DNS volumes (10 TB each) and archive (100 TB) cannot pass capacity gates until real quotas and backing-store readbacks are supplied. FAT/VFS compatibility must be tested without weakening the native durability contract.

## 9. Control plane, leases and evidence

Use the existing outbound broker for node enrollment. A node is admitted only after single-use pairing, authenticated registration, current heartbeat and a durable boot receipt. A BOOT_SUBSTRATE lease is issued only to an actually registered node.

Every command must include unique request ID, idempotency key, target node, source digest, expiry, allowed operations and expected state generation. Reject stale/replayed requests. Record command receipt, claim, start, heartbeat, completion and independent readback separately.

Minimum evidence:
- host/node ID and provider/region/failure domain;
- OS boot ID and process PID/start time;
- executable and source SHA-256;
- command and exit code;
- process heartbeat timestamps;
- volume and network bindings;
- durable ledger root and restart readback;
- verifier identity and independent observation channel.

A broker acknowledgement is not execution. A process start is not service readiness. A heartbeat is not proof of data durability.

## 10. Recursive safety, isolation and resource governance

Apply per-generation quotas for descendants, CPU, RAM, disk, IOPS, bandwidth, IPs, file descriptors, processes and concurrent boots. Enforce global ceilings and backpressure. Detect runaway recursive provisioning, orphaned children, lease expiry, resource exhaustion, fork bombs and dependency cycles.

Use capability-based delegation: a parent can grant only rights it possesses, with narrower scope and expiry. Separate owner authority, host authority, guest authority, service identity and DNS authority. Children cannot grant themselves registrar, root-host or owner privileges.

All lifecycle operations must be auditable and reversible where technically possible. Secrets remain in an authorised secret store and never in Git, logs, DNS records or receipts.

## 11. Availability, quorum and split-brain

Define quorum independently for:
- control-plane metadata;
- authoritative DNS publication;
- replicated storage;
- application/service health.

Do not infer independent quorum from multiple processes on one host or a simulated mesh. Quorum members must have independently attested identities and failure domains. Use leases, fencing tokens and monotonically increasing generations to prevent concurrent primaries. A two-node deployment requires a witness or explicit safe degraded policy for ambiguous partitions; it must not allow both nodes to publish conflicting authoritative state.

## 12. Verification and acceptance gates

No deployment or production claim until the relevant gate has machine-readable PASS evidence.

| Gate | Required proof |
|---|---|
| G0 Source | Immutable source/archive hashes; preserved V4/V6.0/V6.1 identities |
| G1 Root host | Real provider/physical identity, OS boot ID and current heartbeat |
| G2 VM lifecycle | Create/start/reboot/stop and process/PID readbacks on actual VM |
| G3 Recursion | At least 3 generations created, attested, stopped and recovered; quota/cycle tests |
| G4 Mutual hosting | A↔B service hosting works; bootstrap graph remains recoverable under either host loss |
| G5 Storage | Real provisioned capacity, fsync/atomicity tests, restart and independent readback |
| G6 Network | Stable addressing, segmentation, route failover and IPv4/IPv6 tests |
| G7 DNS | Both authorities answer UDP/TCP; transfer, SOA, DNSSEC and independent resolver validation |
| G8 TLS | Certificate chain/SAN/renewal and key custody verified |
| G9 Control | Pairing, lease, replay denial, fencing, durable ledger and independent verifier |
| G10 Recovery | Host/VM/network/DNS/storage failure injection and rollback |
| G11 Service | Actual source digest, process, endpoint and served-version readback |
| G12 Governance | Owner approval, no source overwrite, auditable change and bounded authority |

A local fixture may pass unit tests but cannot satisfy G1–G11. A browser mirror may validate projection behaviour but cannot satisfy VM, process, DNS or host gates.

## 13. Minimum adverse test suite

1. Attempt A hosts B and B hosts A with both service links active; verify service continuity.
2. Remove A during boot; verify B's independent recovery path.
3. Remove B during boot; verify A's independent recovery path.
4. Construct a boot-critical A↔B dependency cycle; verify admission rejects or quarantines it.
5. Expire parent lease while a child is running; verify policy-defined fencing/degraded handling.
6. Replay a boot request and stale generation; verify rejection.
7. Fill a child quota; verify parent and sibling isolation.
8. Corrupt a zone journal and storage ledger; verify detection and recovery from immutable generation.
9. Partition DNS primary and secondary; verify no split-brain publication.
10. Rotate TLS identity and DNSSEC keys; verify staged rollover and rollback.
11. Reboot a VM and its host; verify process and durable-volume readbacks.
12. Verify a child cannot self-elevate to owner, root host or registrar authority.

## 14. Implementation sequence

**Phase A — contracts and graph:** define typed host/VM/volume/network/DNS/TLS/process/receipt schemas; graph validation; cycle classification; generation and authority rules.

**Phase B — root substrate:** implement host agent, outbound enrollment, lease/fencing, VM adapter interface, process supervisor and durable event ledger.

**Phase C — VM lifecycle:** implement provider adapters and lifecycle operations; nested descendants, resource quotas, snapshots and migration.

**Phase D — network and DNS:** stable service identity, overlay routes, authoritative primary/secondary, zone compiler, DNSSEC, transfer, registrar inventory and rollback.

**Phase E — recursive hosting:** multi-generation provisioning, A↔B mutual service hosting, bootstrap-cycle prevention, failure-domain placement and recovery.

**Phase F — storage and TLS:** real volume binding, durability proofs, certificate lifecycle and ingress routing.

**Phase G — acceptance:** run G0–G12 and adverse tests on actual independent nodes; publish evidence only after readback.

## 15. Current known blockers (must be re-read before action)

The authoritative DNS manifest currently reports:
- state `SOFTWARE_READY_AWAITING_NODE_AND_REGISTRAR_ACTIVATION`;
- `ns1.keddeh.com` and `ns2.keddeh.com` have null public addresses;
- the two 10 TB VFS and 100 TB archive are logical contracts, not verified physical allocations;
- four domain/Sites registrations are DNS-pending;
- registrar delegation is blocked pending inventory, storage, addresses, glue, UDP/TCP, DNSSEC and independent validation.

The outbound self-host broker currently reports:
- broker ACTIVE, transport NODE_OUTBOUND_ONLY;
- zero registered and zero online external nodes;
- zero queued commands, no current boot and no latest failure.

The Genesis/IL-LLM manifest records 2 genesis inputs, 6 first-generation child records, 12 front returns and 12 subscriptions. These are materialized logical relations, not proof of independent physical hosts or quorum.

## 16. Definition of done

The requirement is met only when KEDDEH can, from its own root-machine authority:
1. provision and operate real VMs and nested descendants;
2. host services mutually across independent nodes without bootstrap deadlock;
3. recover each recursive generation after parent/peer loss;
4. bind durable storage and stable network identities;
5. operate authoritative DNS and TLS under KEDDEH control;
6. publish and roll back zones without losing existing records;
7. prove each process, source, VM, volume, route, certificate and DNS generation by independent readback;
8. demonstrate that the architecture continues to work when a hosting peer or provider fails.

Until those conditions pass, describe the estate as software-ready or partially materialized, not self-hosting production infrastructure.
