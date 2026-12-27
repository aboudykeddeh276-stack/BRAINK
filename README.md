# BRAINK

**Architect A. Keddeh · BRAINK/KEX engineering repository**

This repository is an application and engineering source boundary within the KEDDEH ecosystem. The separate [GENERAL-GOVERNANCE- repository](https://github.com/aboudykeddeh276-stack/GENERAL-GOVERNANCE-) remains the canonical governance root. This README now distinguishes repository identity from the retained original governance standard below.

## Source entry points

- [NativeChatBot](NativeChatBot/README.md): original SwiftUI macOS application, deterministic local routing, optional runtime bridge and build instructions.
- [Agentic intelligence CLI](docs/governance/agentic-intelligence-cli.md): original documented command-line interface and governance contracts.
- [Public service agent fabric](docs/public/BRAINK_PUBLIC_SERVICE_AGENT_FABRIC.md): source-defined service agent registry and orchestrator; separate runtime deployment evidence is required.
- [Original repository governance checker](scripts/validate-governance.py): validates required source artifacts and their current manifest hashes.
- [KEDDEH Systems](https://www.keddeh.com/): the public engineering estate, independent of this repository's build and deployment proof.

`WHOLE_NAME: WHOLE_BRAINK_ENGINEERING_REPOSITORY` | `WHOLE_OWNER_LINEAGE: a.keddeh` | `GOVERNANCE_ROOT: GENERAL-GOVERNANCE-`

`REPOSITORY_STATE: STATE_MODEL_LOCAL` describes the source checkout only; follow the actual application build, tests and runtime readback before assigning a release state.

## Retained original governance baseline

The original README content follows intact for historical governance and bootstrap lineage.

# GENERAL-GOVERNANCE-

GENERAL-GOVERNANCE- is the root repository-management standard for BRAINK/KEX repositories.
It defines how repository updates are routed from one main governance repo into dependent application and engineering repositories.

## Anchor

- Owner lineage: `a.keddeh`
- System anchor: `BRAINK`
- Processing anchor: `KEX`
- Governance role: source-of-truth standards for repository identity, environments, states, functions, and wholes.

## Required repository baseline

Every governed repository must include:

1. `README.md` — repository identity, purpose, environment map, state map, and update route.
2. `LICENSE` — explicit usage boundary.
3. `.gitignore` — environment-safe ignored outputs.
4. `docs/governance/repository-governance-standard.md` — naming, state, function, and whole-identification rules.
5. `docs/governance/manifest.json` — tracked governance artifacts and hashes.
6. `scripts/validate-governance.py` — executable local checker for required governance artifacts.

## Direction model

```text
GENERAL-GOVERNANCE-
  -> application repositories
  -> engineering repositories
  -> standards updates
  -> local validation
  -> recorded proof status
```

A repository is governed only when the required artifacts exist and the checker passes locally.
External adoption by other repositories remains pending until those repositories pull or copy the standard and pass their own checks.


## GitHub repository bootstrap

Use the executable bootstrap script when this governance working tree is ready to become the GitHub repository `GENERAL-GOVERNANCE-`:

```bash
./scripts/bootstrap-general-governance.sh
```

The script performs the explicit command-line route from GitHub's empty-repository instructions:

```text
git remote add origin https://github.com/aboudykeddeh276-stack/GENERAL-GOVERNANCE-.git
git branch -M main
git push -u origin main
```

If `origin` already exists, the script updates its URL instead of failing. The push still requires authenticated GitHub credentials.

## Status

- Local governance artifact status: `MODEL-LOCAL`
- External repository adoption status: `PENDING`
- External GitHub remote creation/push status: `PENDING`
