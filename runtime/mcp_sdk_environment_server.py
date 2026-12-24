from __future__ import annotations

import os
import hmac
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
# The SDK's regular installed "mcp" package otherwise shadows the
# repository's namespace directory (mcp/braink_process_adapter).
import mcp as mcp_sdk
adapter_root = str(Path(__file__).resolve().parents[1] / "mcp")
if adapter_root not in mcp_sdk.__path__:
    mcp_sdk.__path__.append(adapter_root)

from mcp.braink_process_adapter.main import app as mcp_app, mcp

ENVIRONMENT_ID = "environment://keddeh/mcp-sdk"
RUNTIME_ID = "runtime://keddeh/mcp-sdk-environment"
SDK_ID = "sdk://keddeh/braink"

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Mounted ASGI applications do not receive their own lifespan events.
    async with mcp.session_manager.run():
        yield


app = FastAPI(
    lifespan=lifespan,
    title="KEDDEH MCP + SDK Environment",
    version="1.0.0",
    docs_url="/sdk/docs",
    redoc_url=None,
)

def configuration_ready() -> bool:
    try:
        signing_key_ready = len(bytes.fromhex(os.environ.get("BRAINK_MCP_HMAC_KEY_HEX", ""))) >= 32
    except ValueError:
        signing_key_ready = False
    return signing_key_ready and len(os.environ.get("BRAINK_MCP_INGRESS_BEARER", "")) >= 32


@app.middleware("http")
async def owner_mcp_ingress(request: Request, call_next):
    # The ingress credential is independent of the envelope signing key.
    # The resident owner gateway supplies it only after validating its
    # authenticated principal and authorization scope.
    if request.url.path == "/mcp" or request.url.path.startswith("/mcp/"):
        configured = os.environ.get("BRAINK_MCP_INGRESS_BEARER", "")
        if not configuration_ready():
            return JSONResponse({"error": "OWNER_INGRESS_NOT_CONFIGURED"}, status_code=503)
        provided = request.headers.get("authorization", "")
        if not hmac.compare_digest(provided.encode("utf-8"), ("Bearer " + configured).encode("utf-8")):
            return JSONResponse(
                {"error": "OWNER_AUTHENTICATION_REQUIRED"},
                status_code=401,
                headers={"WWW-Authenticate": "Bearer"},
            )
    return await call_next(request)


@app.get("/health")
def health() -> JSONResponse:
    ready = configuration_ready()
    payload = {
        "status": "ACTIVE" if ready else "CONFIGURATION_REQUIRED",
        "configuration_ready": ready,
        "environment": ENVIRONMENT_ID,
        "runtime": RUNTIME_ID,
        "mcp_endpoint": "/mcp",
        "sdk_surface": "/sdk",
    }
    return JSONResponse(payload, status_code=200 if ready else 503)


@app.get("/environment")
def environment() -> dict[str, Any]:
    return {
        "schema": "kex.keddeh.environment.v1",
        "environment_id": ENVIRONMENT_ID,
        "runtime_id": RUNTIME_ID,
        "sdk_id": SDK_ID,
        "mcp": {
            "endpoint": "/mcp",
            "transport": "streamable-http",
            "source": "mcp.braink_process_adapter.main:app",
        },
        "sdk": {
            "manifest": "/sdk/manifest",
            "docs": "/sdk/docs",
            "authority": "BRAINK governed capability contracts",
        },
        "state": "READY" if configuration_ready() else "CONFIGURATION_REQUIRED",
    }


@app.get("/sdk/manifest")
def sdk_manifest() -> dict[str, Any]:
    return {
        "schema": "kex.keddeh.sdk-manifest.v1",
        "sdk_id": SDK_ID,
        "runtime": RUNTIME_ID,
        "environment": ENVIRONMENT_ID,
        "protocols": ["MCP"],
        "mcp_endpoint": "/mcp",
        "capability_discovery": "/mcp",
        "governance": {
            "invocation": "braink_invoke_capability",
            "typed_contracts": True,
            "idempotency": True,
            "durable_receipts": True,
        },
        "configuration": {
            "required_environment": ["BRAINK_MCP_HMAC_KEY_HEX", "BRAINK_MCP_INGRESS_BEARER"],
            "state_directory_env": "BRAINK_MCP_STATE_DIR",
        },
    }


@app.get("/sdk")
def sdk() -> dict[str, Any]:
    return {
        "sdk_id": SDK_ID,
        "runtime": RUNTIME_ID,
        "manifest": "/sdk/manifest",
        "docs": "/sdk/docs",
        "mcp_endpoint": "/mcp",
        "authentication": "resident owner gateway bearer",
    }


# FastMCP already declares its streamable HTTP route at /mcp. Mounting
# under /mcp would create /mcp/mcp instead. Keep this mount after SDK routes.
app.mount("/", mcp_app)
