import asyncio
import sys
import os
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi import HTTPException
from fastapi.testclient import TestClient
from app.main import app
from app.database import get_supabase
from app.security import verify_password
from app.routers.users import list_executives, create_executive, CreateExecutiveRequest


def test_users_api():
    print("--- Testing Users & Executive Management API ---")
    db = get_supabase()
    client = TestClient(app)

    manager_context = {
        "id": "a0000000-0000-0000-0000-000000000001",
        "full_name": "Aarav Menon",
        "email": "manager@nyafaz-demo.com",
        "role": "manager",
    }

    admin_login = client.post("/api/auth/login", json={
        "email": "admin@nyafaz-demo.com",
        "password": "admin123",
    })
    assert admin_login.status_code == 200, admin_login.text
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    mgr_login = client.post("/api/auth/login", json={
        "email": "manager@nyafaz-demo.com",
        "password": "Demo@123",
    })
    assert mgr_login.status_code == 200, mgr_login.text
    mgr_headers = {"Authorization": f"Bearer {mgr_login.json()['access_token']}"}

    created_ids = []
    try:
        # 1. Test duplicate email validation
        print("\n1. Testing duplicate email rejection...")
        dup_request = CreateExecutiveRequest(
            full_name="Duplicate Priya",
            email="priya@nyafaz-demo.com",
        )
        try:
            asyncio.run(create_executive(dup_request, current_user=manager_context))
            assert False, "Duplicate email should have raised HTTPException 400"
        except HTTPException as e:
            print(f"   Received status: {e.status_code}, detail: {e.detail}")
            assert e.status_code == 400, f"Expected 400, got {e.status_code}"
            assert e.detail == "An account with this email already exists."
            print("   [OK] Correct duplicate error message returned!")

        # 2. Test manager creating a new executive via POST /api/users/executives with live SMTP
        test_email = f"test.exec.{os.getpid()}@nyafaz-demo.com"
        print(f"\n2. Testing manager creation of new executive via live SMTP: {test_email}...")
        with patch.dict(
            os.environ,
            {
                "SMTP_HOST": "smtp.example.com",
                "SMTP_PORT": "587",
                "SMTP_USER": "noreply@nyafaz.com",
                "SMTP_PASSWORD": "secret",
            },
            clear=False,
        ), patch("app.utils.email.smtplib.SMTP") as mock_smtp:
            smtp_inst = MagicMock()
            mock_smtp.return_value.__enter__.return_value = smtp_inst
            create_res = client.post(
                "/api/users/executives",
                headers=mgr_headers,
                json={"full_name": "Ananya Sharma", "email": test_email},
            )
        assert create_res.status_code == 201, create_res.text
        payload = create_res.json()
        print("   Created response:", payload)
        assert "user" in payload
        assert payload["email_sent"] is True
        assert "temp_password" not in payload, "temp_password must be omitted when email_sent=True!"

        # Extract temp password from dispatched MIME message
        plain_part = smtp_inst.send_message.call_args[0][0].get_payload()[0].get_payload(decode=True).decode()
        sent_temp_pw = [
            line.split("Temporary Password: ")[1].strip()
            for line in plain_part.splitlines()
            if "Temporary Password: " in line
        ][0]
        assert len(sent_temp_pw) == 10

        created_user = payload["user"]
        created_ids.append(created_user["id"])
        assert created_user["full_name"] == "Ananya Sharma"
        assert created_user["email"] == test_email
        assert created_user["role"] == "executive"
        assert created_user["manager_id"] == manager_context["id"]
        assert created_user["must_change_password"] is True

        # Verify password hash & must_change_password in DB
        db_user = db.table("users").select("*").eq("id", created_user["id"]).single().execute().data
        assert db_user is not None
        assert db_user["must_change_password"] is True
        assert verify_password(sent_temp_pw, db_user["password_hash"])
        print("   [OK] Temp password omitted from API response, sent via SMTP, and verified!")

        # 2b. Verify newly created executive logs in with temp password & triggers forced password setup
        exec_login_res = client.post(
            "/api/auth/login",
            json={"email": test_email, "password": sent_temp_pw},
        )
        assert exec_login_res.status_code == 200, exec_login_res.text
        exec_login_data = exec_login_res.json()
        assert exec_login_data["user"]["must_change_password"] is True
        exec_headers = {"Authorization": f"Bearer {exec_login_data['access_token']}"}
        set_pw_res = client.post(
            "/api/auth/set-password",
            headers=exec_headers,
            json={"new_password": "ExecutivePass@123"},
        )
        assert set_pw_res.status_code == 200, set_pw_res.text
        assert set_pw_res.json()["must_change_password"] is False
        print("   [OK] First-login must_change_password=True and /api/auth/set-password verified!")

        # 3. Test admin creation via POST /api/users/executives when SMTP fails/unconfigured -> fallback temp_password returned
        admin_exec_email = f"test.adm.exec.{os.getpid()}@nyafaz-demo.com"
        print(f"\n3. Testing fallback temp_password when email_sent=False: {admin_exec_email}...")
        admin_create_res = client.post(
            "/api/users/executives",
            headers=admin_headers,
            json={
                "full_name": "Vikash AdminExec",
                "email": admin_exec_email,
                "manager_id": manager_context["id"],
            },
        )
        assert admin_create_res.status_code == 201, admin_create_res.text
        admin_payload = admin_create_res.json()
        created_ids.append(admin_payload["user"]["id"])
        assert admin_payload["email_sent"] is False
        assert "temp_password" in admin_payload and len(admin_payload["temp_password"]) == 10
        assert admin_payload["user"]["manager_id"] == manager_context["id"]
        assert admin_payload["user"]["manager_name"] == "Aarav Menon"
        assert admin_payload["user"]["must_change_password"] is True
        print("   [OK] Fallback temp_password returned cleanly when email_sent=False!")

        # 4. Test listing executives ordered by full_name
        print("\n4. Testing GET /api/users listing...")
        executives = asyncio.run(list_executives(current_user=manager_context))
        names = [ex.full_name for ex in executives]
        assert names == sorted(names), f"Executives are not ordered by full_name: {names}"
        new_in_list = next((ex for ex in executives if ex.id == created_user["id"]), None)
        assert new_in_list is not None, "Newly created executive not found in GET /api/users"
        print("   [OK] Executives properly ordered and include newly created user!")

        print("\n--- All Users API Tests Passed Successfully! ---")
    finally:
        for uid in created_ids:
            db.table("users").delete().eq("id", uid).execute()
        print("   [OK] Cleaned up temporary test users.")


if __name__ == "__main__":
    test_users_api()
