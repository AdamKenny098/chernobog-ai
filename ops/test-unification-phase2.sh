#!/usr/bin/env bash
set -euo pipefail
umask 077
core=$(realpath -e -- "${1:?Supply the built Core checkout}")
village=$(realpath -e -- "${2:?Supply the built Village checkout}")
stage=$(mktemp -d)
for port in 3300 3320 3330; do
  if ss -H -ltn "sport = :$port" | grep -q .; then exit 1; fi
done
mkdir "$stage/authority" "$stage/core"
(cd "$core" && CHERNOBOG_DATA_DIR="$stage/authority" node --import tsx -e '
  import("./packages/personal-assistance/src/mobile/store.ts").then(({default: fallback, ...module}) => {
    const m = module.createPersonalAssistanceMobileEnrollment ? module : fallback;
    const { pairingCode } = m.createPersonalAssistanceMobileEnrollment();
    const result = m.enrollPersonalAssistanceMobileDevice({ pairingCode, installationId: "11111111-2222-4333-8444-555555555555", displayName: "Isolated fixture" });
    process.stdout.write(JSON.stringify({ id: result.device.deviceId, token: result.token }));
  });
') >"$stage/device.json"
owner=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["id"])' "$stage/device.json")
key=$(openssl rand -hex 32)
(
  cd "$core"
  export CHERNOBOG_DATA_DIR="$stage/authority"
  exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3330
) >"$stage/authority.log" 2>&1 &
authority_pid=$!
(
  cd "$village"
  export VILLAGE_LIFE_DB="$stage/life.sqlite" VILLAGE_PROGRESSION_KEY="$key"
  export VILLAGE_TRACKER_FILE="$stage/tracker.json" VILLAGE_TRACKER_KEY="$key"
  exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3320
) >"$stage/village.log" 2>&1 &
village_pid=$!
(
  cd "$core"
  export CHERNOBOG_DATA_DIR="$stage/core"
  export CHERNOBOG_UNIFICATION_OWNER_DEVICES="$owner"
  export CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN=http://127.0.0.1:3330
  export CHERNOBOG_UNIFICATION_VILLAGE_ORIGIN=http://127.0.0.1:3320
  export CHERNOBOG_UNIFICATION_VILLAGE_PROGRESSION_TOKEN="$key"
  export CHERNOBOG_UNIFICATION_VILLAGE_TOKEN="$key"
  export CHERNOBOG_UNIFICATION_COOKBOOK_FILE="$stage/cookbook.sqlite"
  export CHERNOBOG_UNIFICATION_REGISTRY_FILE="$stage/registry.json"
  if [[ "${PERSONA_READ_SMOKE:-0}" == 1 ]]; then
    export CHERNOBOG_PERSONA_TELEMETRY_FILE="$stage/telemetry.sqlite"
  fi
  exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3300
) >"$stage/core.log" 2>&1 &
core_pid=$!
trap 'kill "$authority_pid" "$village_pid" "$core_pid" 2>/dev/null || true; printf "Smoke logs: %s\n" "$stage"' EXIT

for port in 3300 3320 3330; do
  for attempt in $(seq 1 30); do
    if curl -s -o /dev/null "http://127.0.0.1:$port/"; then break; fi
    sleep 1
  done
  curl -s -o /dev/null "http://127.0.0.1:$port/"
done

python3 - "$stage" <<'PY'
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import json, os, pathlib, sys, uuid
stage = pathlib.Path(sys.argv[1])
token = json.loads((stage / "device.json").read_text())["token"]
def request(path, method="GET", body=None, authenticated=True, expected=200):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"}
    if authenticated: headers["Authorization"] = "Bearer " + token
    target = Request("http://127.0.0.1:3300/api/unification/v1/" + path, data, headers, method=method)
    try:
        with urlopen(target, timeout=15) as result:
            assert result.status == expected
            response = json.load(result)
            assert response["ok"]
            return response["data"]
    except HTTPError as error:
        assert error.code == expected, f"{path}: HTTP {error.code}, expected {expected}"
        return None
assert request("diagnostics", authenticated=False, expected=401) is None
if os.environ.get("PERSONA_READ_SMOKE") == "1":
    for route in ("companion-health", "telemetry"):
        request(route, authenticated=False, expected=401)
        request(route, "POST", {}, expected=405)
    health = request("companion-health")
    assert health["status"] in ("unknown", "degraded", "critical", "operational")
    assert health["observedAt"] and health["services"]
    result = request("telemetry")
    assert result["storage"] == "available" and len(result["samples"]) == 1
    assert result["samples"][0]["observedAt"] == result["observedAt"]
    assert result["current"]["receivedBytes"] is None
    print("Paired Persona health and bounded telemetry smoke passed over HTTP.")

initial = request("progression")
assert initial["level"] == 1 and initial["totalXp"] == 0
quest = initial["quests"][0]
request("progression", "POST", {"action":"completeQuest", "id":quest["id"]})
assert request("progression")["totalXp"] == quest["xp"]
request("progression", "POST", {"action":"completeQuest", "id":quest["id"]}, expected=400)
assert request("diagnostics")["registryPersisted"]
assert "Nitro observations" in request("overseer", "POST", {"operation":"nitroDiagnostics"})["reply"]
recipe = request("cookbook", "POST", {"title":"Soup", "ingredients":["Water"], "steps":["Boil"]}, expected=201)
path = "cookbook/" + recipe["id"]
assert request(path)["title"] == "Soup"
assert request(path, "PUT", dict(recipe, title="Stock"))["title"] == "Stock"
request(path, "DELETE")
assert request("cookbook")["recipes"] == []
if os.environ.get("RENAISSANCE_NATIVE_SMOKE") == "1":
    progress = request("progression")
    assert progress["characterId"] == initial["characterId"]
    assert any(item["earned"] for item in progress["achievements"])
    assert any(event["id"] == quest["id"] for event in progress["chronicle"]["events"])
    assert request("relationships", authenticated=False, expected=401) is None
    assert request("relationships")["entries"] == []
    entry = {"action": "create", "board": "companion", "entryId": str(uuid.uuid4()),
             "title": "Isolated goal", "detail": ""}
    assert request("relationships", "POST", entry)["entries"][0]["entry_id"] == entry["entryId"]
    status = {"action": "status", "board": entry["board"], "entryId": entry["entryId"]}
    assert request("relationships", "POST", dict(status, entryAction="complete"))["entries"][0]["completed"] == 1
    request("relationships", "POST", dict(status, entryAction="delete"), expected=400)
    assert request("relationships", "POST", dict(status, entryAction="delete", confirmDelete="yes"))["entries"] == []
    board = request("tracker")
    project = {"id": str(uuid.uuid4()), "name": "Fixture", "kind": "Project", "version": "",
               "objective": "Verify writes", "highlight": "", "implemented": "", "cards": []}
    submitted = dict(board, projects=[project])
    assert request("tracker", "PUT", submitted)["projects"][0]["name"] == "Fixture"
    request("tracker", "PUT", submitted, expected=409)
    assert request("tracker")["projects"][0]["name"] == "Fixture"
    print("Native relationship confirmation/privacy boundary and Tracker revision fixture passed.")
print("Paired authority, native progression rules, diagnostics, Overseer status and Cookbook CRUD passed over HTTP.")
PY
