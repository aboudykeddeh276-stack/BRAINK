"""Independent OS-process ledger writers, fsync/readback and semantic verifier.
Architect: A. Keddeh. Real filesystem and multiprocessing; no mock workers.
"""
from __future__ import annotations
import json
import multiprocessing
from runtime.illlm_ledger import ILLLMImmutableLedger


def _writer(path, lane, barrier, failures):
    try:
        ledger = ILLLMImmutableLedger(path)
        barrier.wait(timeout=20)
        for n in range(10):
            ledger.append(source_uri=f"process://{lane}", source_level="PROCESS", semantic_type="NATIVE_TEST",
                          correlation_id=f"lane/{lane}/{n}", payload={"lane": lane, "n": n},
                          lexical_state={"lane": lane}, illlm_state={"n": n})
    except BaseException as exc:
        failures.put(repr(exc))
        raise


def test_six_native_writers_and_reopen(tmp_path):
    path = tmp_path / "interprocess-ledger.jsonl"
    ctx = multiprocessing.get_context("spawn")
    barrier, failures = ctx.Barrier(6), ctx.Queue()
    children = [ctx.Process(target=_writer, args=(str(path), lane, barrier, failures)) for lane in range(6)]
    for child in children: child.start()
    for child in children: child.join(45)
    for child in children:
        if child.is_alive(): child.terminate(); child.join(10)
    assert [p.exitcode for p in children] == [0] * 6
    assert failures.empty()
    verification = ILLLMImmutableLedger(path).verify()
    assert verification["status"] == "PASS", verification
    assert verification["events"] == 60
    assert len({json.loads(line)["event_id"] for line in path.read_text().splitlines()}) == 60
    assert ILLLMImmutableLedger(path).verify() == verification


def _v4_writer(path, lane, barrier, failures):
    from runtime.illlm_ledger import root
    try:
        ledger = ILLLMImmutableLedger(path)
        barrier.wait(timeout=20)
        for n in range(5):
            state = {
                "instance_id": f"resident-lane-{lane}",
                "source_sha256": "3cf4c7713e2fa4e38cfba840336854b3e488c899c35fd27e7a21e376b910b1d3",
                "observer": {"wholeIdentity": "1_BRAINK", "stateFormula": "O_AS_OBS=1_O⊗S_O(E)", "queryRoot": "source-bound"},
                "polygon": {"iteration": n + 1, "lastSuccessor": f"①_{n + 1}", "history_tail": []},
                "v4_receipt": {"id": f"R-lane-{lane}-{n}", "type": "POLYGON_100_ITERATION", "iteration": n + 1, "status": "PASS"},
            }
            source = state["source_sha256"]
            candidate = root(state)
            ledger.append(
                source_uri=f"braink://learning/v4/browser/{state['instance_id']}",
                source_level="OBSERVER_MIRROR_ONLY", semantic_type="POLYGON_MIRROR_CANDIDATE",
                correlation_id=root({"instance_id": state["instance_id"], "v4_receipt_id": state["v4_receipt"]["id"], "source_sha256": source}),
                payload={"candidate_hash": candidate, "sequence": n + 1, "observer_policy_digest": root({"candidate_must_be_mirror_only": True, "resident_capability_required": True}), "state": state, "promotion_state": "NOT_PROMOTED"},
                lexical_state={"source": "V4", "receipt": state["v4_receipt"], "polygon_lexical_context": state["polygon"]},
                illlm_state={"candidate": candidate, "observer": state["observer"], "source": source, "authority": "MIRROR_ONLY"},
                idempotency_payload_field="candidate_hash",
            )
    except BaseException as exc:
        failures.put(repr(exc))
        raise


def test_native_v4_interprocess_semantic_rehash_rejected(tmp_path):
    from runtime.illlm_ledger import root
    path = tmp_path / "v4-interprocess.jsonl"
    ctx = multiprocessing.get_context("spawn")
    barrier, failures = ctx.Barrier(4), ctx.Queue()
    children = [ctx.Process(target=_v4_writer, args=(str(path), lane, barrier, failures)) for lane in range(4)]
    for child in children: child.start()
    for child in children: child.join(45)
    for child in children:
        if child.is_alive(): child.terminate(); child.join(10)
    assert [p.exitcode for p in children] == [0] * 4
    assert failures.empty()
    verified = ILLLMImmutableLedger(path).verify()
    assert verified["status"] == "PASS" and verified["events"] == 20, verified
    events = [json.loads(line) for line in path.read_text().splitlines()]
    assert len({event["correlation_id"] for event in events}) == 20
    # A privileged out-of-band writer can rehash the chain; semantic readback
    # must still reject a forged admission-policy digest at event 7.
    events[6]["payload"]["observer_policy_digest"] = "0" * 64
    previous = events[5]["event_root"]
    for event in events[6:]:
        event["previous_event_root"] = previous
        event["event_root"] = root({k: v for k, v in event.items() if k != "event_root"})
        previous = event["event_root"]
    path.write_text("".join(json.dumps(e, sort_keys=True, separators=(",", ":")) + "\n" for e in events))
    assert ILLLMImmutableLedger(path).verify() == {
        "status": "FAILED", "reason": "SEMANTIC_V4_ADMISSION_POLICY", "index": 6,
    }


// R17.1 additive regressions: correlation-idempotency must hold across
// independent OS processes, not merely threads or one interpreter.
def _idempotency_writer(path, payload, barrier, results):
    try:
        ledger = ILLLMImmutableLedger(path)
        barrier.wait(timeout=20)
        event = ledger.append(
            source_uri="braink://tests/illlm/interprocess-idempotency",
            source_level="SOURCE",
            semantic_type="TEST",
            correlation_id="test/illlm/shared-correlation",
            payload=payload,
            lexical_state={"lexical": "stable"},
            illlm_state={"state": 1},
            idempotency_payload_field="candidate_hash",
        )
        results.put({"status": "ACCEPTED", "event_root": event.event_root})
    except BaseException as exc:
        results.put({"status": "REJECTED", "error_type": type(exc).__name__, "error": str(exc)})


def _run_idempotency_pair(path, payloads):
    from queue import Empty

    ctx = multiprocessing.get_context("spawn")
    barrier = ctx.Barrier(2)
    results = ctx.Queue()
    children = [
        ctx.Process(target=_idempotency_writer, args=(str(path), payload, barrier, results))
        for payload in payloads
    ]
    for child in children:
        child.start()
    for child in children:
        child.join(30)
    for child in children:
        if child.is_alive():
            child.terminate()
            child.join(5)
    assert [child.exitcode for child in children] == [0, 0]
    received = []
    for _ in children:
        try:
            received.append(results.get(timeout=5))
        except Empty:
            raise AssertionError("MISSING_IDEMPOTENCY_PROCESS_RESULT")
    return received


def test_two_process_identical_correlation_replay_has_one_physical_event(tmp_path):
    path = tmp_path / "identical-replay.jsonl"
    payload = {"candidate_hash": "stable-candidate", "semantic": "same-payload"}
    results = _run_idempotency_pair(path, [payload, payload])
    assert all(result["status"] == "ACCEPTED" for result in results), results
    assert len({result["event_root"] for result in results}) == 1, results
    ledger = ILLLMImmutableLedger(path)
    verification = ledger.verify()
    assert verification["status"] == "PASS" and verification["events"] == 1, verification
    assert len(ledger.read_by_correlation("test/illlm/shared-correlation")) == 1


def test_two_process_conflicting_correlation_replay_fails_closed(tmp_path):
    path = tmp_path / "conflicting-replay.jsonl"
    payloads = [
        {"candidate_hash": "same-key", "semantic": "payload-A"},
        {"candidate_hash": "same-key", "semantic": "payload-B"},
    ]
    results = _run_idempotency_pair(path, payloads)
    accepted = [result for result in results if result["status"] == "ACCEPTED"]
    rejected = [result for result in results if result["status"] == "REJECTED"]
    assert len(accepted) == 1 and len(rejected) == 1, results
    assert rejected[0]["error_type"] == "ValueError", rejected
    assert rejected[0]["error"] == "CORRELATION_REPLAY_CONFLICT", rejected
    ledger = ILLLMImmutableLedger(path)
    verification = ledger.verify()
    assert verification["status"] == "PASS" and verification["events"] == 1, verification
    assert len(ledger.read_by_correlation("test/illlm/shared-correlation")) == 1
