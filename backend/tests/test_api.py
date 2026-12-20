import io
import json
import math
import os
import tempfile

os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/test.db"

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

from app import main
from app.main import app, detector

client = TestClient(app)

GENUINE = ("I bought this blender in March. The lid cracked after two weeks and customer "
           "service took nine days to answer, so I returned it for a refund.")
PROMO = "Best product ever!!! Buy now at www.superdeals-shop.com and use code SAVE50 for 50% off"


@pytest.fixture(autouse=True)
def reset_rate_limit():
    main._hits.clear()


def upload(name, data, **form):
    return client.post("/api/bulk", files={"file": (name, data)}, data=form)


def test_health():
    assert client.get("/api/health").json()["status"] == "ok"


def test_analyze_shape_and_ranges():
    r = client.post("/api/analyze", json={"text": GENUINE}).json()
    assert r["label"] in {"Genuine", "Suspicious", "Fake", "Bot-generated"}
    assert 0 <= r["risk_score"] <= 100
    assert math.isclose(r["fake_probability"] + r["genuine_probability"], 1, abs_tol=1e-3)
    assert r["confidence"] in {"Low", "Medium", "High"} and r["reasons"] and r["disclaimer"]


def test_explanation_is_exact_for_linear_model():
    # intercept + sum of all contributions must reproduce the model's log-odds.
    exp = detector().generated
    x = exp.features.transform([GENUINE])
    logit = exp.intercept + float(x.multiply(exp.coef).sum())
    p = exp.proba([GENUINE])[0]
    assert math.isclose(logit, math.log(p / (1 - p)), rel_tol=1e-6)


def test_promotional_detected_and_highlighted():
    r = client.post("/api/analyze", json={"text": PROMO}).json()
    assert r["label"] == "Promotional spam"
    assert any(h["source"] == "rule" for h in r["highlights"])
    for h in r["highlights"]:
        assert 0 <= h["start"] < h["end"] <= len(PROMO)


@pytest.mark.parametrize("text", ["", "   ", "x" * 6000])
def test_analyze_rejects_bad_input(text):
    assert client.post("/api/analyze", json={"text": text}).status_code == 422


def test_bulk_csv_with_duplicates_and_dates():
    csv = ("review,date\n"
           f"\"{GENUINE}\",2026-01-02\n"
           "\"Great product, works perfectly, highly recommend to everyone!\",2026-01-03\n"
           "\"Great product, works perfectly, highly recommend to everyone!!\",2026-01-04\n"
           f"\"{PROMO}\",2026-01-05\n"
           "\"=HYPERLINK(\"\"http://evil\"\")\",not-a-date\n"
           ",2026-01-06\n")
    r = upload("reviews.csv", csv.encode())
    assert r.status_code == 200, r.text
    body = r.json()
    s = body["summary"]
    assert s["total"] == 5 and s["skipped_empty"] == 1
    assert s["genuine"] + s["suspicious"] + s["fake"] + s["promotional"] + s["duplicates"] + s["irrelevant"] == 5
    assert s["duplicates"] == 2 and body["duplicate_groups"] == [[1, 2]]
    assert body["date_column"] == "date" and body["results"][4]["date"] is None
    assert body["results"][4]["text"].startswith("=HYPERLINK")  # kept as inert data


def test_bulk_xlsx_json_txt():
    wb = Workbook()
    wb.active.append(["id", "comment"])
    wb.active.append([1, GENUINE])
    wb.active.append([2, PROMO])
    buf = io.BytesIO()
    wb.save(buf)
    assert upload("r.xlsx", buf.getvalue()).json()["summary"]["total"] == 2
    assert upload("r.json", json.dumps([GENUINE, {"text": PROMO}]).encode()).status_code == 200
    assert upload("r.json", json.dumps({"reviews": [GENUINE, PROMO]}).encode()).json()["summary"]["total"] == 2
    assert upload("r.txt", f"{GENUINE}\n\n{PROMO}\n".encode()).json()["summary"]["total"] == 2


def test_bulk_explicit_column_and_errors():
    assert upload("r.csv", b"a,b\nhello there friend,x\n", text_column="a").json()["text_column"] == "a"
    assert upload("r.csv", b"a,b\n1,2\n", text_column="zzz").status_code == 422
    assert upload("r.exe", b"MZ").status_code == 422
    assert upload("r.xlsx", b"not a zip").status_code == 422
    assert upload("r.json", b"{broken").status_code == 422
    assert upload("r.csv", b"").status_code == 422
    big = b"review\n" + b"a" * (main.MAX_UPLOAD_BYTES + 1)
    assert upload("r.csv", big).status_code == 413


def test_compare():
    a = "Great product, works perfectly, highly recommend to everyone!"
    r = client.post("/api/compare", json={"texts": [a, a + "!", GENUINE]}).json()
    pair = {(p["a"], p["b"]): p for p in r["pairs"]}
    assert pair[(0, 1)]["similarity"] > 0.95 and pair[(0, 2)]["similarity"] < 0.5
    assert "highly recommend" in pair[(0, 1)]["common_phrases"]
    assert len(r["analyses"]) == 3 and r["style"]
    assert client.post("/api/compare", json={"texts": [a]}).status_code == 422


def test_storage_is_opt_in_and_analytics():
    client.delete("/api/history")
    client.post("/api/analyze", json={"text": GENUINE})
    assert client.get("/api/analytics").json()["total"] == 0
    client.post("/api/analyze", json={"text": PROMO, "store": True})
    upload("r.csv", f"review,date\n\"{GENUINE}\",2025-06-01\n".encode(), store="true")
    a = client.get("/api/analytics").json()
    assert a["total"] == 2 and a["labels"]["Promotional spam"] == 1
    assert any("buy now" == p["phrase"] for p in a["top_phrases"])
    only_2025 = client.get("/api/analytics", params={"start": "2025-01-01", "end": "2025-12-31"}).json()
    assert only_2025["total"] == 1
    assert client.delete("/api/history").json()["deleted"] == 2


def test_model_info_has_real_metrics():
    m = client.get("/api/model").json()
    t = m["tasks"]["generated"]
    assert t["deployed_model"] in t["models"] and 0 < t["models"][t["deployed_model"]]["test"]["f1"] <= 1


def test_rate_limit(monkeypatch):
    monkeypatch.setattr(main, "RATE_LIMIT_PER_MINUTE", 3)
    codes = [client.get("/api/health").status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
