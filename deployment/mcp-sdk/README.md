# KEDDEH MCP + SDK deployment surface

This package is a deployment surface of the resident KEDDEH/BRAINK fabric. It is not a separate hosted product and does not introduce an external deployment authority.

Canonical runtime:
- runtime://keddeh/mcp-sdk-environment
- environment://keddeh/mcp-sdk
- sdk://keddeh/braink

HTTP surfaces:
- /health
- /environment
- /sdk
- /sdk/manifest
- /sdk/docs
- /mcp

Deployment authority:
- KEDDEH Fabric / resident owner-host runtime
- GitHub self-hosted deployment runner
- Kubernetes deployment surface where the target host is the KEDDEH CloudWorkspace/Fabric cluster
- resident KEDDEH domain/publication fabric for external ingress

Promotion remains receipt-gated:

IMPLEMENTED
→ LOCAL_PASS
→ CI_PASS
→ TARGET_HOST_PASS
→ PROVIDER_PASS
→ DEPLOYED
→ EXTERNALLY_PROVEN

Required independent production secrets from the existing owner host mechanism:
- BRAINK_MCP_HMAC_KEY_HEX (existing envelope signing key, at least 32 bytes decoded)
- BRAINK_MCP_INGRESS_BEARER (separate high-entropy service credential, at least 32 characters)

Native MCP is an owner-only surface. The existing resident gateway must first
authenticate and authorize the full owner principal; it then forwards to the
private service with the ingress credential and strips any caller-supplied
Authorization header. Do not expose this bearer to browser code or an untrusted
client. Native tool-level scope, lease, approval and receipt controls remain in place.
Unauthenticated MCP requests return 401; missing configuration returns 503.
The SDK/environment metadata are read-only. Health confirms configuration, not
external host execution or the status of a capability.

Preserve the public frontage's catalogue-only /api/mcp and public /sdk guide.
Bind the exact authenticated owner MCP route through the existing ingress; on a
managed host that reserves /mcp, its MCP control-plane owner must enable the
actual route. The apex HTTP redirect must retain the path. Never replace the
domain authority or treat a carrier upload as a source deployment.

For the stateful MCP session transport, route all requests for one session
to the same process. The Kubernetes template uses one instance until separately
qualified shared session routing; external availability must be demonstrated.

Persistent state:
- BRAINK_MCP_STATE_DIR=/data/braink_mcp

No deployment claim is made until target-host start/readback and external ingress evidence are present.
