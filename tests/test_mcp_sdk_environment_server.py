"""Exact-source owner ingress, SDK discovery and native MCP transport tests."""
import json
import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from runtime.mcp_sdk_environment_server import app


def rpc_response(response):
    if response.headers.get("content-type", "").startswith("text/event-stream"):
        return json.loads(next(line[6:] for line in response.text.splitlines() if line.startswith("data: ")))
    return response.json()


class NativeMcpSdkTest(unittest.TestCase):
    def test_live_transport_with_real_resident_adapter(self):
        test_token = "test-only-bearer-01234567890123456789"
        initialize = {
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26", "capabilities": {},
                "clientInfo": {"name": "braink-native-test", "version": "1"},
            },
        }
        with tempfile.TemporaryDirectory() as state_dir, patch.dict(os.environ, {
            "BRAINK_MCP_STATE_DIR": state_dir,
            "BRAINK_MCP_HMAC_KEY_HEX": "ab" * 32,
            "BRAINK_MCP_INGRESS_BEARER": "",
        }), TestClient(app, base_url="http://localhost:8000", follow_redirects=False) as client:
            self.assertEqual(client.get("/health").status_code, 503)
            self.assertEqual(client.post("/mcp", json=initialize).status_code, 503)
            os.environ["BRAINK_MCP_INGRESS_BEARER"] = test_token
            self.assertEqual(client.post("/mcp", json=initialize).status_code, 401)
            response = client.get("/health")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["runtime"], "runtime://keddeh/mcp-sdk-environment")
            self.assertEqual(response.json()["environment"], "environment://keddeh/mcp-sdk")
            self.assertEqual(client.get("/environment").json()["mcp"]["endpoint"], "/mcp")
            self.assertEqual(client.get("/sdk").json()["manifest"], "/sdk/manifest")
            manifest = client.get("/sdk/manifest").json()
            self.assertEqual(manifest["sdk_id"], "sdk://keddeh/braink")
            self.assertIn("BRAINK_MCP_HMAC_KEY_HEX", manifest["configuration"]["required_environment"])
            self.assertIn("BRAINK_MCP_INGRESS_BEARER", manifest["configuration"]["required_environment"])
            self.assertEqual(client.get("/sdk/docs").status_code, 200)

            headers = {"Accept": "application/json, text/event-stream", "Authorization": "Bearer " + test_token}
            response = client.post("/mcp", json=initialize, headers=headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(rpc_response(response)["result"]["serverInfo"]["name"], "BRAINK Enterprise Capability Adapter")
            headers["Mcp-Session-Id"] = response.headers["mcp-session-id"]
            headers["MCP-Protocol-Version"] = "2025-03-26"
            response = client.post("/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"}, headers=headers)
            self.assertEqual(response.status_code, 202)

            def rpc(method, params, call_id):
                r = client.post("/mcp", json={
                    "jsonrpc": "2.0", "id": call_id, "method": method, "params": params,
                }, headers=headers)
                self.assertEqual(r.status_code, 200)
                data = rpc_response(r)
                self.assertNotIn("error", data)
                self.assertFalse(data["result"].get("isError", False), data)
                return data["result"]

            found = rpc("tools/list", {}, 2)["tools"]
            self.assertIn("braink_invoke_capability", [tool["name"] for tool in found])
            catalogue = rpc("tools/call", {"name": "braink_capability_manifest", "arguments": {}}, 3)["structuredContent"]["result"]
            self.assertIn("identity.resolve", [cap["capability_id"] for cap in catalogue])
            self.assertIn("vfs.seed.read", [cap["capability_id"] for cap in catalogue])
            identity = rpc("tools/call", {"name": "braink_resolve_identity", "arguments": {}}, 4)["structuredContent"]
            self.assertEqual(identity["operating_identity"]["business_name"], "Keddeh Systems")
            # Every request, including subsequent session requests, must authenticate.
            no_auth = {k: v for k, v in headers.items() if k != "Authorization"}
            self.assertEqual(client.post("/mcp", json={"jsonrpc": "2.0", "id": 5, "method": "tools/list"}, headers=no_auth).status_code, 401)
            self.assertEqual(client.post("/mcp/mcp", json=initialize, headers=headers).status_code, 404)
            print(f"Native transport discovered {len(found)} MCP tools and {len(catalogue)} resident capability contracts.")


if __name__ == "__main__":
    unittest.main()
