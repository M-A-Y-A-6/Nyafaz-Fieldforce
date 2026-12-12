import os
import sys
from datetime import date, timedelta
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app
from app.database import get_supabase

client = TestClient(app)


def test_gps_geotagging_checkin_and_checkout():
    db = get_supabase()
    pid = os.getpid()
    today = date.today()
    sched_date = (today + timedelta(days=20)).isoformat()

    mgr_login = client.post("/api/auth/login", json={
        "email": "manager@nyafaz-demo.com",
        "password": "Demo@123",
    })
    assert mgr_login.status_code == 200, mgr_login.text
    mgr_headers = {"Authorization": f"Bearer {mgr_login.json()['access_token']}"}

    exec_login = client.post("/api/auth/login", json={
        "email": "priya@nyafaz-demo.com",
        "password": "Demo@123",
    })
    assert exec_login.status_code == 200, exec_login.text
    exec_id = exec_login.json()["user"]["id"]
    exec_headers = {"Authorization": f"Bearer {exec_login.json()['access_token']}"}

    salon_granted_id = f"SAL-GPS-OK-{pid}"
    salon_denied_id = f"SAL-GPS-NO-{pid}"

    # Pre-clean any stale visits on sched_date
    db.table("visits").delete().eq("executive_id", exec_id).eq("scheduled_date", sched_date).execute()

    try:
        print("--- 1. Allocate Two Visits for GPS Granted vs Denied Scenarios ---")
        alloc1 = client.post("/api/visits/allocate", headers=mgr_headers, json={
            "salon_id": salon_granted_id,
            "salon_name": "GPS Verified Salon",
            "address": "10 Geo Lane",
            "city": "Bengaluru",
            "executive_id": exec_id,
            "scheduled_date": sched_date,
        })
        assert alloc1.status_code == 200, alloc1.text
        v1_id = alloc1.json()["visit"]["id"]

        alloc2 = client.post("/api/visits/allocate", headers=mgr_headers, json={
            "salon_id": salon_denied_id,
            "salon_name": "GPS Denied Salon",
            "address": "20 Offline Street",
            "city": "Bengaluru",
            "executive_id": exec_id,
            "scheduled_date": sched_date,
        })
        assert alloc2.status_code == 200, alloc2.text
        v2_id = alloc2.json()["visit"]["id"]

        print("--- 2. Test Granted GPS Check-In & Check-Out ---")
        ci1 = client.post(f"/api/visits/{v1_id}/check-in", headers=exec_headers, json={
            "latitude": 12.97161,
            "longitude": 77.59462,
            "gps_verified": True,
        })
        assert ci1.status_code == 200, ci1.text
        ci1_data = ci1.json()
        assert ci1_data["check_in_gps_verified"] is True
        assert ci1_data["check_in_lat"] == 12.97161
        assert ci1_data["check_in_lng"] == 77.59462
        assert ci1_data["check_in"]["gps_verified"] is True
        assert ci1_data["check_in"]["latitude"] == 12.97161

        co1 = client.post(f"/api/visits/{v1_id}/check-out", headers=exec_headers, json={
            "latitude": 12.97205,
            "longitude": 77.59511,
            "gps_verified": True,
            "feedback": {
                "visit_outcome": "Successful",
                "customer_interest": "High",
                "notes": "GPS verified checkout test.",
            },
        })
        assert co1.status_code == 200, co1.text
        co1_data = co1.json()
        assert co1_data["check_out_gps_verified"] is True
        assert co1_data["check_out_lat"] == 12.97205
        assert co1_data["check_out_lng"] == 77.59511
        assert co1_data["check_out"]["gps_verified"] is True

        print("--- 3. Test Denied/Unavailable GPS Check-In & Check-Out (Non-Blocking) ---")
        ci2 = client.post(f"/api/visits/{v2_id}/check-in", headers=exec_headers, json={
            "latitude": None,
            "longitude": None,
            "gps_verified": False,
        })
        assert ci2.status_code == 200, ci2.text
        ci2_data = ci2.json()
        assert ci2_data["check_in_gps_verified"] is False
        assert ci2_data["check_in_lat"] is None
        assert ci2_data["check_in_lng"] is None
        assert ci2_data["check_in"]["status_text"] == "GPS Unavailable"

        # Even if client sends gps_verified=True without coords, backend must NOT mark verified
        co2 = client.post(f"/api/visits/{v2_id}/check-out", headers=exec_headers, json={
            "latitude": None,
            "longitude": None,
            "gps_verified": True,
            "feedback": {
                "visit_outcome": "Successful",
                "customer_interest": "Low",
                "notes": "Completed without GPS permission.",
            },
        })
        assert co2.status_code == 200, co2.text
        co2_data = co2.json()
        assert co2_data["check_out_gps_verified"] is False
        assert co2_data["check_out_lat"] is None
        assert co2_data["check_out_lng"] is None
        assert co2_data["check_out"]["gps_verified"] is False

        print("--- 4. Verify Executive (GET /api/visits) & Manager (GET /api/salons) Responses ---")
        visits_res = client.get(f"/api/visits?executive_id={exec_id}&date={sched_date}", headers=exec_headers)
        assert visits_res.status_code == 200
        visits_list = visits_res.json()
        gv = next(v for v in visits_list if v["id"] == v1_id)
        dv = next(v for v in visits_list if v["id"] == v2_id)
        assert gv["check_in"]["gps_verified"] is True and gv["check_in"]["latitude"] == 12.97161
        assert gv["check_out"]["gps_verified"] is True and gv["check_out"]["longitude"] == 77.59511
        assert dv["check_in"]["gps_verified"] is False and dv["check_in"]["latitude"] is None
        assert dv["check_out"]["gps_verified"] is False and dv["check_out"]["longitude"] is None

        salons_res = client.get("/api/salons", headers=mgr_headers)
        assert salons_res.status_code == 200
        salons_list = salons_res.json()
        gs = next(s for s in salons_list if s["salon_id"] == salon_granted_id)
        ds = next(s for s in salons_list if s["salon_id"] == salon_denied_id)
        assert gs["check_in"]["gps_verified"] is True and gs["check_in"]["lat"] == 12.97161
        assert gs["check_out"]["gps_verified"] is True and gs["check_out"]["lng"] == 77.59511
        assert ds["check_in"]["gps_verified"] is False and ds["check_in"]["status_text"] == "GPS Unavailable"
        assert ds["check_out"]["gps_verified"] is False and ds["check_out"]["status_text"] == "GPS Unavailable"

        print("ALL FR-04 GPS GEO-TAGGING TESTS PASSED!")
    finally:
        db.table("visits").delete().eq("salon_id", salon_granted_id).execute()
        db.table("visits").delete().eq("salon_id", salon_denied_id).execute()
        db.table("salons").delete().eq("salon_id", salon_granted_id).execute()
        db.table("salons").delete().eq("salon_id", salon_denied_id).execute()


if __name__ == "__main__":
    test_gps_geotagging_checkin_and_checkout()
