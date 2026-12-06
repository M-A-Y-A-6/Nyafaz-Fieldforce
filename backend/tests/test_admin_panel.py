import os
import sys
from datetime import date, timedelta
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient

# Ensure backend root is on sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app
from app.database import get_supabase
from app.security import decode_access_token, get_password_hash
from app.utils.email import send_welcome_email

client = TestClient(app)


def test_admin_panel_email_password_and_scoping():
    db = get_supabase()
    pid = os.getpid()
    admin_email = f"test.admin.{pid}@nyafaz-demo.com"
    mgr1_email = f"test.mgr1.{pid}@nyafaz-demo.com"
    mgr2_email = f"test.mgr2.{pid}@nyafaz-demo.com"
    exec1_email = f"test.exec1.{pid}@nyafaz-demo.com"
    exec2_email = f"test.exec2.{pid}@nyafaz-demo.com"
    salon1_id = f"SAL-ADM1-{pid}"
    salon2_id = f"SAL-ADM2-{pid}"

    created_user_ids = []
    created_salon_ids = [salon1_id, salon2_id]

    try:
        print("--- 1. Provision Temporary Admin Account & Test Role Guards ---")
        admin_row = db.table("users").insert({
            "full_name": "Test Super Admin",
            "email": admin_email,
            "password_hash": get_password_hash("Admin@123"),
            "role": "admin",
            "must_change_password": False,
        }).execute().data[0]
        admin_id = str(admin_row["id"])
        created_user_ids.append(admin_id)

        admin_login = client.post("/api/auth/login", json={"email": admin_email, "password": "Admin@123"})
        assert admin_login.status_code == 200, admin_login.text
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
        assert admin_login.json()["user"]["role"] == "admin"
        assert admin_login.json()["user"]["must_change_password"] is False

        mgr_login = client.post("/api/auth/login", json={"email": "manager@nyafaz-demo.com", "password": "Demo@123"})
        assert mgr_login.status_code == 200
        demo_mgr_headers = {"Authorization": f"Bearer {mgr_login.json()['access_token']}"}

        exec_login = client.post("/api/auth/login", json={"email": "priya@nyafaz-demo.com", "password": "Demo@123"})
        assert exec_login.status_code == 200
        demo_exec_headers = {"Authorization": f"Bearer {exec_login.json()['access_token']}"}

        # Non-admins must be blocked from /api/admin/*
        assert client.get("/api/admin/users", headers=demo_mgr_headers).status_code == 403
        assert client.get("/api/admin/users", headers=demo_exec_headers).status_code == 403
        assert client.get("/api/admin/analytics", headers=demo_mgr_headers).status_code == 403
        print("[OK] require_admin blocks manager & executive with HTTP 403")

        # Admin can access manager routes too
        assert client.get("/api/users", headers=admin_headers).status_code == 200
        print("[OK] require_manager allows admin access")

        print("\n--- 2. Test Live SMTP Utility (Port 587 STARTTLS, Port 465 SSL, & Error Fallback) ---")
        with patch.dict(os.environ, {"SMTP_HOST": "", "SMTP_USER": "", "SMTP_PASSWORD": ""}, clear=False):
            sent_incomplete = send_welcome_email("Test User", "nobody@example.com", "executive", "Temp123456")
            assert sent_incomplete["email_sent"] is False
            assert "error" in sent_incomplete

        with patch.dict(
            os.environ,
            {
                "SMTP_HOST": "smtp.example.com",
                "SMTP_PORT": "587",
                "SMTP_USER": "noreply@nyafaz.com",
                "SMTP_PASSWORD": "secret",
                "SMTP_FROM": "Nyafaz <noreply@nyafaz.com>",
                "APP_LOGIN_URL": "https://nyafaz-fieldforce.vercel.app",
            },
            clear=False,
        ), patch("app.utils.email.smtplib.SMTP") as mock_smtp:
            smtp_instance = MagicMock()
            mock_smtp.return_value.__enter__.return_value = smtp_instance
            sent_587 = send_welcome_email("Priya Test", "priya.test@example.com", "executive", "Abc123!xyz")
            assert sent_587 == {"email_sent": True}
            smtp_instance.starttls.assert_called_once()
            smtp_instance.login.assert_called_once_with("noreply@nyafaz.com", "secret")
            smtp_instance.send_message.assert_called_once()
            dispatched_msg = smtp_instance.send_message.call_args[0][0]
            plain_part = dispatched_msg.get_payload()[0].get_payload(decode=True).decode()
            html_part = dispatched_msg.get_payload()[1].get_payload(decode=True).decode()
            assert "Priya Test" in plain_part and "Priya Test" in html_part
            assert "Abc123!xyz" in plain_part and "Abc123!xyz" in html_part
            assert "Login &amp; Set Password" in html_part
            assert "https://nyafaz-fieldforce.vercel.app" in plain_part and "https://nyafaz-fieldforce.vercel.app" in html_part

        with patch.dict(
            os.environ,
            {
                "SMTP_HOST": "smtp.example.com",
                "SMTP_PORT": "465",
                "SMTP_USER": "noreply@nyafaz.com",
                "SMTP_PASSWORD": "secret",
            },
            clear=False,
        ), patch("app.utils.email.smtplib.SMTP_SSL") as mock_ssl:
            ssl_instance = MagicMock()
            mock_ssl.return_value.__enter__.return_value = ssl_instance
            sent_465 = send_welcome_email("SSL Test", "ssl@example.com", "manager", "SslPass!99")
            assert sent_465 == {"email_sent": True}
            ssl_instance.login.assert_called_once_with("noreply@nyafaz.com", "secret")
            ssl_instance.send_message.assert_called_once()

        with patch.dict(
            os.environ,
            {
                "SMTP_HOST": "smtp.example.com",
                "SMTP_PORT": "587",
                "SMTP_USER": "noreply@nyafaz.com",
                "SMTP_PASSWORD": "secret",
            },
            clear=False,
        ), patch("app.utils.email.smtplib.SMTP", side_effect=RuntimeError("SMTP connection refused")):
            sent_err = send_welcome_email("Err Test", "err@example.com", "executive", "ErrPass!99")
            assert sent_err["email_sent"] is False
            assert "SMTP connection refused" in sent_err["error"]
        print("[OK] Email utility handles SMTP 587/465 dispatch and catches SMTP errors cleanly")

        print("\n--- 3. Test Admin User Creation & Hierarchy Assignment ---")
        # Reject invalid role
        bad_role_res = client.post("/api/admin/users", headers=admin_headers, json={
            "full_name": "Bad Role",
            "email": f"bad.{pid}@nyafaz-demo.com",
            "role": "admin",
        })
        assert bad_role_res.status_code == 400

        # Create Manager 1 with emergency fallback (SMTP unconfigured)
        mgr1_res = client.post("/api/admin/users", headers=admin_headers, json={
            "full_name": "Test Manager One",
            "email": mgr1_email,
            "role": "manager",
        })
        assert mgr1_res.status_code == 201, mgr1_res.text
        mgr1_data = mgr1_res.json()
        mgr1_id = mgr1_data["user"]["id"]
        created_user_ids.append(mgr1_id)
        assert mgr1_data["email_sent"] is False
        assert len(mgr1_data["temp_password"]) == 10
        assert mgr1_data["user"]["must_change_password"] is True

        # Create Manager 2 with live SMTP configured -> temp_password MUST be omitted
        with patch.dict(
            os.environ,
            {
                "SMTP_HOST": "smtp.example.com",
                "SMTP_PORT": "587",
                "SMTP_USER": "noreply@nyafaz.com",
                "SMTP_PASSWORD": "secret",
            },
            clear=False,
        ), patch("app.utils.email.smtplib.SMTP") as mock_smtp_mgr2:
            smtp_mgr2_inst = MagicMock()
            mock_smtp_mgr2.return_value.__enter__.return_value = smtp_mgr2_inst
            mgr2_res = client.post("/api/admin/users", headers=admin_headers, json={
                "full_name": "Test Manager Two",
                "email": mgr2_email,
                "role": "manager",
            })
        assert mgr2_res.status_code == 201, mgr2_res.text
        mgr2_data = mgr2_res.json()
        mgr2_id = mgr2_data["user"]["id"]
        created_user_ids.append(mgr2_id)
        assert mgr2_data["email_sent"] is True
        assert "temp_password" not in mgr2_data, "temp_password must be omitted when email_sent=True!"
        # Extract password from dispatched MIME message for later login test
        mgr2_msg_body = smtp_mgr2_inst.send_message.call_args[0][0].get_payload()[0].get_payload(decode=True).decode()
        mgr2_temp_pw = [line.split("Temporary Password: ")[1].strip() for line in mgr2_msg_body.splitlines() if "Temporary Password: " in line][0]

        # Duplicate email check
        dup_res = client.post("/api/admin/users", headers=admin_headers, json={
            "full_name": "Duplicate Manager",
            "email": mgr1_email,
            "role": "manager",
        })
        assert dup_res.status_code == 400

        # Create Executive 1 under Manager 1
        exec1_res = client.post("/api/admin/users", headers=admin_headers, json={
            "full_name": "Test Exec One",
            "email": exec1_email,
            "role": "executive",
            "manager_id": mgr1_id,
        })
        assert exec1_res.status_code == 201, exec1_res.text
        exec1_data = exec1_res.json()
        exec1_id = exec1_data["user"]["id"]
        exec1_temp_pw = exec1_data["temp_password"]
        created_user_ids.append(exec1_id)
        assert exec1_data["user"]["manager_id"] == mgr1_id
        assert exec1_data["user"]["manager_name"] == "Test Manager One"

        # Create Executive 2 unassigned, then assign to Manager 2 via PATCH
        exec2_res = client.post("/api/admin/users", headers=admin_headers, json={
            "full_name": "Test Exec Two",
            "email": exec2_email,
            "role": "executive",
        })
        assert exec2_res.status_code == 201, exec2_res.text
        exec2_id = exec2_res.json()["user"]["id"]
        created_user_ids.append(exec2_id)
        assert exec2_res.json()["user"]["manager_id"] is None

        assign_res = client.patch(
            f"/api/admin/users/{exec2_id}/assign-manager",
            headers=admin_headers,
            json={"manager_id": mgr2_id},
        )
        assert assign_res.status_code == 200, assign_res.text
        assert assign_res.json()["manager_id"] == mgr2_id
        assert assign_res.json()["manager_name"] == "Test Manager Two"
        print("[OK] Admin user creation & manager assignment verified")

        print("\n--- 4. Test Forced Password Change & Reset Flow ---")
        exec1_login_res = client.post("/api/auth/login", json={
            "email": exec1_email,
            "password": exec1_temp_pw,
        })
        assert exec1_login_res.status_code == 200, exec1_login_res.text
        exec1_login_json = exec1_login_res.json()
        assert exec1_login_json["user"]["must_change_password"] is True
        assert exec1_login_json["user"]["manager_id"] == mgr1_id
        claims = decode_access_token(exec1_login_json["access_token"])
        assert claims["must_change_password"] is True
        assert claims["manager_id"] == mgr1_id
        exec1_headers = {"Authorization": f"Bearer {exec1_login_json['access_token']}"}

        # Reject < 6 chars
        short_pw_res = client.post("/api/auth/set-password", headers=exec1_headers, json={"new_password": "12345"})
        assert short_pw_res.status_code == 400

        # Set valid personal password
        set_pw_res = client.post("/api/auth/set-password", headers=exec1_headers, json={"new_password": "PersonalPass@99"})
        assert set_pw_res.status_code == 200, set_pw_res.text
        assert set_pw_res.json()["must_change_password"] is False

        # Log in with new password
        relogin_res = client.post("/api/auth/login", json={"email": exec1_email, "password": "PersonalPass@99"})
        assert relogin_res.status_code == 200
        assert relogin_res.json()["user"]["must_change_password"] is False
        assert decode_access_token(relogin_res.json()["access_token"])["must_change_password"] is False

        # Admin resets Exec 2 password (fallback when email fails)
        reset_res = client.patch(f"/api/admin/users/{exec2_id}/reset-password", headers=admin_headers)
        assert reset_res.status_code == 200, reset_res.text
        reset_json = reset_res.json()
        reset_temp = reset_json["temp_password"]
        assert reset_json["email_sent"] is False
        assert len(reset_temp) == 10
        exec2_login_res = client.post("/api/auth/login", json={"email": exec2_email, "password": reset_temp})
        assert exec2_login_res.status_code == 200
        assert exec2_login_res.json()["user"]["must_change_password"] is True

        # Admin resets Exec 2 password with live SMTP -> temp_password omitted
        with patch.dict(
            os.environ,
            {
                "SMTP_HOST": "smtp.example.com",
                "SMTP_PORT": "587",
                "SMTP_USER": "noreply@nyafaz.com",
                "SMTP_PASSWORD": "secret",
            },
            clear=False,
        ), patch("app.utils.email.smtplib.SMTP"):
            reset_smtp_res = client.patch(f"/api/admin/users/{exec2_id}/reset-password", headers=admin_headers)
        assert reset_smtp_res.status_code == 200
        assert reset_smtp_res.json()["email_sent"] is True
        assert "temp_password" not in reset_smtp_res.json()
        print("[OK] Login claims, /api/auth/set-password, and admin reset-password verified")

        print("\n--- 5. Test Manager-Scoped Portal Filtering ---")
        # Manager 1 sets own password & logs in
        mgr1_login_temp = client.post("/api/auth/login", json={
            "email": mgr1_email,
            "password": mgr1_data["temp_password"],
        })
        assert mgr1_login_temp.status_code == 200
        mgr1_headers = {"Authorization": f"Bearer {mgr1_login_temp.json()['access_token']}"}

        mgr2_login_temp = client.post("/api/auth/login", json={
            "email": mgr2_email,
            "password": mgr2_temp_pw,
        })
        assert mgr2_login_temp.status_code == 200
        mgr2_headers = {"Authorization": f"Bearer {mgr2_login_temp.json()['access_token']}"}

        target_date = (date.today() + timedelta(days=15)).isoformat()
        # Manager 1 allocates visit to Exec 1
        alloc1 = client.post("/api/visits/allocate", headers=mgr1_headers, json={
            "salon_id": salon1_id,
            "salon_name": "Scoped Salon One",
            "address": "1 Scope St",
            "city": "Chennai",
            "executive_id": exec1_id,
            "scheduled_date": target_date,
        })
        assert alloc1.status_code == 200, alloc1.text

        # Manager 1 must NOT be allowed to allocate to Exec 2
        forbidden_alloc = client.post("/api/visits/allocate", headers=mgr1_headers, json={
            "salon_id": salon2_id,
            "salon_name": "Forbidden Salon",
            "address": "2 Scope St",
            "city": "Chennai",
            "executive_id": exec2_id,
            "scheduled_date": target_date,
        })
        assert forbidden_alloc.status_code == 403

        # Manager 2 allocates visit to Exec 2
        alloc2 = client.post("/api/visits/allocate", headers=mgr2_headers, json={
            "salon_id": salon2_id,
            "salon_name": "Scoped Salon Two",
            "address": "2 Scope St",
            "city": "Pune",
            "executive_id": exec2_id,
            "scheduled_date": target_date,
        })
        assert alloc2.status_code == 200, alloc2.text

        # Manager 1 scoped views
        m1_users = client.get("/api/users", headers=mgr1_headers).json()
        assert [u["id"] for u in m1_users] == [exec1_id], f"Expected only exec1, got {m1_users}"

        m1_visits = client.get("/api/visits", headers=mgr1_headers).json()
        assert len(m1_visits) == 1 and m1_visits[0]["executive_id"] == exec1_id
        assert client.get(f"/api/visits?executive_id={exec2_id}", headers=mgr1_headers).json() == []

        m1_salons = client.get("/api/salons", headers=mgr1_headers).json()
        assert [s["salon_id"] for s in m1_salons] == [salon1_id]

        m1_dash = client.get("/api/dashboard/summary", headers=mgr1_headers).json()
        assert m1_dash["total_executives"] == 1
        assert m1_dash["total_salons"] == 1
        assert m1_dash["pending_visits"] == 1

        # Admin sees everything
        admin_execs = client.get("/api/users", headers=admin_headers).json()
        admin_exec_ids = {u["id"] for u in admin_execs}
        assert exec1_id in admin_exec_ids and exec2_id in admin_exec_ids
        print("[OK] Manager-scoped filtering & Admin global visibility verified")

        print("\n--- 6. Test Admin Users Overview & Organization Analytics ---")
        all_admin_users = client.get("/api/admin/users", headers=admin_headers).json()
        mgr1_row = next(u for u in all_admin_users if u["id"] == mgr1_id)
        assert mgr1_row["assigned_executives_count"] == 1
        assert mgr1_row["assigned_visits"] == 1
        exec1_row = next(u for u in all_admin_users if u["id"] == exec1_id)
        assert exec1_row["manager_id"] == mgr1_id
        assert exec1_row["manager_name"] == "Test Manager One"

        analytics = client.get("/api/admin/analytics", headers=admin_headers).json()
        for key in [
            "total_managers",
            "total_executives",
            "total_salons",
            "visit_scheduled_count",
            "visited_count",
            "interested_count",
            "completed_deals_count",
            "total_revenue",
            "manager_breakdown",
            "executive_leaderboard",
        ]:
            assert key in analytics, f"Missing analytics key: {key}"
        assert analytics["total_managers"] >= 3
        assert analytics["total_executives"] >= 5
        assert len(analytics["manager_breakdown"]) >= 3
        assert "interested_leads" in analytics["manager_breakdown"][0]
        assert "interested_leads" in analytics["executive_leaderboard"][0]
        print("[OK] /api/admin/users and /api/admin/analytics verified")

        print("\n--- 7. Test Admin Delete User & Self-Delete Protection ---")
        self_del = client.delete(f"/api/admin/users/{admin_id}", headers=admin_headers)
        assert self_del.status_code == 400

        del_exec2 = client.delete(f"/api/admin/users/{exec2_id}", headers=admin_headers)
        assert del_exec2.status_code == 200
        created_user_ids.remove(exec2_id)
        assert db.table("users").select("id").eq("id", exec2_id).execute().data == []
        print("[OK] Self-delete protection and user deletion verified")

        print("\nALL ADMIN PANEL, EMAIL, PASSWORD RESET, AND SCOPING TESTS PASSED!")
    finally:
        for sid in created_salon_ids:
            db.table("visits").delete().eq("salon_id", sid).execute()
            db.table("salons").delete().eq("salon_id", sid).execute()
        for uid in created_user_ids:
            db.table("visits").delete().eq("executive_id", uid).execute()
            db.table("users").delete().eq("id", uid).execute()


if __name__ == "__main__":
    test_admin_panel_email_password_and_scoping()
