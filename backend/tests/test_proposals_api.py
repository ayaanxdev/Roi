"""Integration-style API tests using FastAPI TestClient with mocked Supabase, Resend, and PostHog."""

from copy import deepcopy
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import auth
from app.main import create_app
from app.routers import bootstrap as bootstrap_router
from app.routers import proposals as proposals_router
from app.routers import public as public_router


class _FakeResult:
    def __init__(self, data: list[dict[str, Any]], count: int | None = None) -> None:
        self.data = data
        self.count = count


class _FakeQuery:
    def __init__(self, store: dict[str, list[dict[str, Any]]], table_name: str) -> None:
        self._store = store
        self._table_name = table_name
        self._action = "select"
        self._payload: Any = None
        self._filters: list[tuple[str, str, Any]] = []
        self._order_col: str | None = None
        self._order_desc = False
        self._limit: int | None = None
        self._count_mode: str | None = None

    def select(self, _columns: str = "*", count: str | None = None) -> "_FakeQuery":
        self._action = "select"
        self._count_mode = count
        return self

    def insert(self, payload: dict[str, Any] | list[dict[str, Any]]) -> "_FakeQuery":
        self._action = "insert"
        self._payload = payload
        return self

    def update(self, payload: dict[str, Any]) -> "_FakeQuery":
        self._action = "update"
        self._payload = payload
        return self

    def delete(self) -> "_FakeQuery":
        self._action = "delete"
        return self

    def eq(self, column: str, value: Any) -> "_FakeQuery":
        self._filters.append(("eq", column, value))
        return self

    def in_(self, column: str, values: list[Any]) -> "_FakeQuery":
        self._filters.append(("in", column, set(values)))
        return self

    def order(self, column: str, desc: bool = False) -> "_FakeQuery":
        self._order_col = column
        self._order_desc = desc
        return self

    def limit(self, value: int) -> "_FakeQuery":
        self._limit = value
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        for op, col, val in self._filters:
            if op == "eq" and str(row.get(col)) != str(val):
                return False
            if op == "in" and str(row.get(col)) not in {str(v) for v in val}:
                return False
        return True

    def execute(self) -> _FakeResult:
        rows = self._store.setdefault(self._table_name, [])
        now_iso = datetime.now(timezone.utc).isoformat()

        if self._action == "insert":
            items = (
                self._payload if isinstance(self._payload, list) else [self._payload]
            )
            inserted: list[dict[str, Any]] = []
            for item in items:
                record = deepcopy(item)
                record.setdefault("id", str(uuid4()))
                if self._table_name == "profiles":
                    record.setdefault("created_at", now_iso)
                    record.setdefault("is_pro", False)
                if self._table_name == "proposals":
                    record.setdefault("view_count", 0)
                    record.setdefault("last_viewed_at", None)
                    record.setdefault("accepted_tier_id", None)
                    record.setdefault("accepted_at", None)
                    record.setdefault("created_at", now_iso)
                    record.setdefault("updated_at", now_iso)
                rows.append(record)
                inserted.append(deepcopy(record))
            return _FakeResult(inserted, count=len(inserted))

        if self._action == "update":
            updated: list[dict[str, Any]] = []
            for row in rows:
                if self._matches(row):
                    row.update(deepcopy(self._payload))
                    if self._table_name == "proposals":
                        row["updated_at"] = now_iso
                    updated.append(deepcopy(row))
            return _FakeResult(updated, count=len(updated))

        if self._action == "delete":
            kept: list[dict[str, Any]] = []
            deleted: list[dict[str, Any]] = []
            for row in rows:
                if self._matches(row):
                    deleted.append(deepcopy(row))
                else:
                    kept.append(row)
            self._store[self._table_name] = kept
            if self._table_name == "proposals":
                deleted_ids = {str(r["id"]) for r in deleted}
                self._store["proposal_tiers"] = [
                    t
                    for t in self._store.get("proposal_tiers", [])
                    if str(t.get("proposal_id")) not in deleted_ids
                ]
            return _FakeResult(deleted, count=len(deleted))

        matched = [deepcopy(row) for row in rows if self._matches(row)]
        if self._order_col is not None:
            matched.sort(
                key=lambda r: r.get(self._order_col) or "",
                reverse=self._order_desc,
            )
        total_count = len(matched) if self._count_mode == "exact" else None
        if self._limit is not None:
            matched = matched[: self._limit]
        return _FakeResult(matched, count=total_count)


class _FakeAuth:
    def __init__(self, users_by_token: dict[str, dict[str, str]]) -> None:
        self._users_by_token = users_by_token

    def get_user(self, token: str) -> SimpleNamespace:
        user_data = self._users_by_token.get(token)
        if not user_data:
            raise ValueError("Invalid token")
        return SimpleNamespace(
            user=SimpleNamespace(id=user_data["id"], email=user_data["email"])
        )


class FakeSupabaseClient:
    def __init__(self, users_by_token: dict[str, dict[str, str]]) -> None:
        self.store: dict[str, list[dict[str, Any]]] = {
            "profiles": [],
            "proposals": [],
            "proposal_tiers": [],
        }
        self.auth = _FakeAuth(users_by_token)

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self.store, name)


def _sample_proposal_payload(
    *,
    client_name: str = "Acme Dental",
    hide_branding: bool = False,
    currency: str = "USD",
    booking_url: str | None = "https://cal.com/agency/kickoff",
) -> dict[str, Any]:
    return {
        "client_name": client_name,
        "client_email": "owner@acmedental.com",
        "vertical_preset": "dental",
        "currency": currency,
        "booking_url": booking_url,
        "hide_branding": hide_branding,
        "scenario_mode": "realistic",
        "roi_inputs": {
            "staff_count": 2,
            "hours_per_week": 10,
            "hourly_rate": 50,
            "missed_jobs_per_month": 4,
            "avg_ticket_value": 1250,
            "gut_estimate_hours": 40,
            "target_hourly_rate": 150,
        },
        "discovery_fee": 1500,
        "monthly_retainer": 500,
        "faq_items": [{"question": "Timeline?", "answer": "4 weeks."}],
        "tiers": [
            {
                "tier_key": "small",
                "name": "Starter",
                "build_fee": 8000,
                "is_recommended": False,
                "deliverables": ["Intake form"],
                "scope_boundaries": "Single clinic",
                "revision_cap": 1,
            },
            {
                "tier_key": "core",
                "name": "Growth",
                "build_fee": 15000,
                "is_recommended": True,
                "deliverables": ["Intake form", "CRM sync"],
                "scope_boundaries": "Up to 3 clinics",
                "revision_cap": 2,
            },
            {
                "tier_key": "full",
                "name": "Scale",
                "build_fee": 24000,
                "is_recommended": False,
                "deliverables": ["Full automation suite"],
                "scope_boundaries": "Unlimited clinics",
                "revision_cap": 3,
            },
        ],
    }


@pytest.fixture
def api_env(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    user_a = {"id": str(uuid4()), "email": "alice@agency.com"}
    user_b = {"id": str(uuid4()), "email": "bob@other.com"}
    user_pro = {"id": str(uuid4()), "email": "pro@studio.com"}

    fake_db = FakeSupabaseClient(
        {
            "token-a": user_a,
            "token-b": user_b,
            "token-pro": user_pro,
        }
    )
    fake_db.store["profiles"].extend(
        [
            {
                "id": user_a["id"],
                "email": user_a["email"],
                "agency_name": "Alice Agency",
                "default_hourly_rate": "150.00",
                "default_currency": "USD",
                "is_pro": False,
                "created_at": datetime.now(timezone.utc).isoformat(),
            },
            {
                "id": user_b["id"],
                "email": user_b["email"],
                "agency_name": "Bob Agency",
                "default_hourly_rate": "120.00",
                "default_currency": "EUR",
                "is_pro": False,
                "created_at": datetime.now(timezone.utc).isoformat(),
            },
            {
                "id": user_pro["id"],
                "email": user_pro["email"],
                "agency_name": "Pro Studio",
                "default_hourly_rate": "200.00",
                "default_currency": "USD",
                "is_pro": True,
                "created_at": datetime.now(timezone.utc).isoformat(),
            },
        ]
    )

    mock_send_proposal = MagicMock(return_value=True)
    mock_send_acceptance = MagicMock(return_value=True)
    mock_track_sent = MagicMock(return_value=True)
    mock_track_viewed = MagicMock(return_value=True)
    mock_track_accepted = MagicMock(return_value=True)

    for module in (auth, bootstrap_router, proposals_router, public_router):
        monkeypatch.setattr(module, "get_supabase_client", lambda: fake_db)

    monkeypatch.setattr(proposals_router, "send_proposal_email", mock_send_proposal)
    monkeypatch.setattr(
        public_router, "send_acceptance_notification", mock_send_acceptance
    )
    monkeypatch.setattr(proposals_router, "track_proposal_sent", mock_track_sent)
    monkeypatch.setattr(public_router, "track_proposal_viewed", mock_track_viewed)
    monkeypatch.setattr(public_router, "track_proposal_accepted", mock_track_accepted)

    client = TestClient(create_app())
    return {
        "client": client,
        "db": fake_db,
        "user_a": user_a,
        "user_b": user_b,
        "user_pro": user_pro,
        "headers_a": {"Authorization": "Bearer token-a"},
        "headers_b": {"Authorization": "Bearer token-b"},
        "headers_pro": {"Authorization": "Bearer token-pro"},
        "mock_send_proposal": mock_send_proposal,
        "mock_send_acceptance": mock_send_acceptance,
        "mock_track_sent": mock_track_sent,
        "mock_track_viewed": mock_track_viewed,
        "mock_track_accepted": mock_track_accepted,
    }


def test_health_check_returns_200(api_env: dict[str, Any]) -> None:
    resp = api_env["client"].get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_protected_routes_require_valid_bearer_token(api_env: dict[str, Any]) -> None:
    client: TestClient = api_env["client"]
    dummy_id = str(uuid4())
    invalid_headers = {"Authorization": "Bearer not-a-real-token"}

    routes = [
        ("GET", "/api/bootstrap", None),
        ("POST", "/api/proposals", _sample_proposal_payload()),
        ("GET", f"/api/proposals/{dummy_id}", None),
        ("PATCH", f"/api/proposals/{dummy_id}", {"client_name": "Updated"}),
        ("DELETE", f"/api/proposals/{dummy_id}", None),
        ("POST", f"/api/proposals/{dummy_id}/send", None),
    ]

    for method, path, body in routes:
        resp_missing = client.request(method, path, json=body)
        assert resp_missing.status_code == 401, f"Expected 401 for missing auth on {method} {path}"

        resp_invalid = client.request(method, path, headers=invalid_headers, json=body)
        assert resp_invalid.status_code == 401, f"Expected 401 for invalid auth on {method} {path}"


def test_free_tier_limit_and_pro_unlimited(api_env: dict[str, Any]) -> None:
    client: TestClient = api_env["client"]
    headers_a = api_env["headers_a"]
    headers_pro = api_env["headers_pro"]

    for i in range(3):
        resp = client.post(
            "/api/proposals",
            headers=headers_a,
            json=_sample_proposal_payload(client_name=f"Client {i + 1}"),
        )
        assert resp.status_code == 201

    fourth_free = client.post(
        "/api/proposals",
        headers=headers_a,
        json=_sample_proposal_payload(client_name="Client 4"),
    )
    assert fourth_free.status_code == 403
    assert fourth_free.json()["detail"] == "PRO_LIMIT_REACHED"

    for i in range(4):
        resp = client.post(
            "/api/proposals",
            headers=headers_pro,
            json=_sample_proposal_payload(client_name=f"Pro Client {i + 1}"),
        )
        assert resp.status_code == 201


def test_hide_branding_requires_pro(api_env: dict[str, Any]) -> None:
    client: TestClient = api_env["client"]
    headers_a = api_env["headers_a"]
    headers_pro = api_env["headers_pro"]

    free_create = client.post(
        "/api/proposals",
        headers=headers_a,
        json=_sample_proposal_payload(hide_branding=True),
    )
    assert free_create.status_code == 403
    assert free_create.json()["detail"] == "PRO_REQUIRED_FOR_BRANDING"

    ok_create = client.post(
        "/api/proposals",
        headers=headers_a,
        json=_sample_proposal_payload(hide_branding=False),
    )
    assert ok_create.status_code == 201
    prop_id = ok_create.json()["id"]

    free_patch = client.patch(
        f"/api/proposals/{prop_id}",
        headers=headers_a,
        json={"hide_branding": True},
    )
    assert free_patch.status_code == 403
    assert free_patch.json()["detail"] == "PRO_REQUIRED_FOR_BRANDING"

    pro_create = client.post(
        "/api/proposals",
        headers=headers_pro,
        json=_sample_proposal_payload(hide_branding=True),
    )
    assert pro_create.status_code == 201
    assert pro_create.json()["hide_branding"] is True


def test_idor_protection_returns_404(api_env: dict[str, Any]) -> None:
    client: TestClient = api_env["client"]
    created = client.post(
        "/api/proposals",
        headers=api_env["headers_a"],
        json=_sample_proposal_payload(),
    )
    assert created.status_code == 201
    proposal_id = created.json()["id"]

    headers_b = api_env["headers_b"]
    assert client.get(f"/api/proposals/{proposal_id}", headers=headers_b).status_code == 404
    assert (
        client.patch(
            f"/api/proposals/{proposal_id}",
            headers=headers_b,
            json={"client_name": "Hijacked"},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/proposals/{proposal_id}", headers=headers_b).status_code == 404

    still_there = client.get(
        f"/api/proposals/{proposal_id}", headers=api_env["headers_a"]
    )
    assert still_there.status_code == 200
    assert still_there.json()["client_name"] == "Acme Dental"


def test_public_view_strips_private_fields_and_forces_branding_for_free(
    api_env: dict[str, Any],
) -> None:
    client: TestClient = api_env["client"]
    db: FakeSupabaseClient = api_env["db"]

    created = client.post(
        "/api/proposals",
        headers=api_env["headers_a"],
        json=_sample_proposal_payload(hide_branding=False),
    )
    assert created.status_code == 201
    data = created.json()
    slug = data["slug"]
    proposal_id = data["id"]

    # Owner view DOES contain floor_price, gut_estimate_hours, target_hourly_rate
    assert data["floor_price"] == "12000.00"
    assert data["roi_inputs"]["gut_estimate_hours"] == "40"
    assert data["roi_inputs"]["target_hourly_rate"] == "150"
    assert data["below_floor"] is True
    assert data["above_ceiling"] is True

    # Simulate DB row having hide_branding=True for a Free owner (e.g. after downgrade)
    for row in db.store["proposals"]:
        if row["id"] == proposal_id:
            row["hide_branding"] = True
            row["status"] = "sent"

    pub_resp = client.get(f"/api/public/proposals/{slug}")
    assert pub_resp.status_code == 200
    pub_json = pub_resp.json()
    raw_text = pub_resp.text

    assert "floor_price" not in raw_text
    assert "gut_estimate_hours" not in raw_text
    assert "target_hourly_rate" not in raw_text
    assert "below_floor" not in raw_text
    assert "above_ceiling" not in raw_text
    assert "client_email" not in raw_text
    assert "owner_id" not in raw_text

    assert pub_json["show_branding"] is True
    assert pub_json["agency_name"] == "Alice Agency"
    assert pub_json["booking_url"] == "https://cal.com/agency/kickoff"
    assert pub_json["status"] == "viewed"
    assert api_env["mock_track_viewed"].call_count == 1

    # Confirm view_count and last_viewed_at updated
    owner_view = client.get(f"/api/proposals/{proposal_id}", headers=api_env["headers_a"])
    assert owner_view.json()["view_count"] == 1
    assert owner_view.json()["last_viewed_at"] is not None

    # Pro owner with hide_branding=True gets show_branding=False
    pro_created = client.post(
        "/api/proposals",
        headers=api_env["headers_pro"],
        json=_sample_proposal_payload(hide_branding=True),
    )
    assert pro_created.status_code == 201
    pro_pub = client.get(f"/api/public/proposals/{pro_created.json()['slug']}")
    assert pro_pub.status_code == 200
    assert pro_pub.json()["show_branding"] is False


def test_public_accept_marks_accepted_and_triggers_email_and_analytics(
    api_env: dict[str, Any],
) -> None:
    client: TestClient = api_env["client"]
    created = client.post(
        "/api/proposals",
        headers=api_env["headers_a"],
        json=_sample_proposal_payload(),
    )
    assert created.status_code == 201
    proposal = created.json()
    slug = proposal["slug"]
    core_tier = next(t for t in proposal["tiers"] if t["tier_key"] == "core")

    # Wrong tier_id is rejected
    bad_accept = client.post(
        f"/api/public/proposals/{slug}/accept",
        json={"tier_id": str(uuid4()), "client_name": "Jane CEO"},
    )
    assert bad_accept.status_code == 400
    assert bad_accept.json()["detail"] == "INVALID_TIER_ID"

    accept_resp = client.post(
        f"/api/public/proposals/{slug}/accept",
        json={"tier_id": core_tier["id"], "client_name": "Jane CEO"},
    )
    assert accept_resp.status_code == 200
    accepted_data = accept_resp.json()
    assert accepted_data["status"] == "accepted"
    assert accepted_data["accepted_tier_id"] == core_tier["id"]
    assert accepted_data["accepted_at"] is not None

    api_env["mock_track_accepted"].assert_called_once()
    api_env["mock_send_acceptance"].assert_called_once()
    notify_args = api_env["mock_send_acceptance"].call_args.args
    assert notify_args[0] == "alice@agency.com"
    assert notify_args[1] == "Jane CEO"
    assert notify_args[2] == "Growth"
    assert f"/p/{slug}" in notify_args[3]
