from typing import Any, Dict, Optional
from fastapi import HTTPException, status
from app.config import settings
from app.security import generate_temp_password, get_password_hash
from app.utils.email import send_onboarding_email


def provision_user_account(
    db: Any,
    full_name: str,
    email: str,
    role: str,
    manager_id: Optional[str] = None,
    email_role_label: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Shared user provisioning workflow for Admins and Sales Managers:
    - Validates non-empty name, allowed role, and unique email
    - Validates optional manager_id belongs to an existing manager (for executives)
    - Generates a 10-character temporary password, hashes with bcrypt, sets must_change_password=True
    - Dispatches onboarding email via send_onboarding_email
    - Returns { user, temp_password, email_sent, mocked }
    """
    clean_name = full_name.strip()
    clean_email = email.lower().strip()
    clean_role = role.strip().lower()
    clean_manager_id = (
        manager_id.strip() if isinstance(manager_id, str) and manager_id.strip() else None
    )

    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name cannot be empty.",
        )
    if clean_role not in ("manager", "executive"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role must be either 'manager' or 'executive'.",
        )

    try:
        existing_res = db.table("users").select("id").eq("email", clean_email).execute()
        if existing_res.data and len(existing_res.data) > 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An account with this email already exists.",
            )

        manager_name: Optional[str] = None
        if clean_role == "executive" and clean_manager_id:
            mgr_res = (
                db.table("users")
                .select("id, full_name, role")
                .eq("id", clean_manager_id)
                .execute()
            )
            if not mgr_res.data:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Manager with ID '{clean_manager_id}' not found.",
                )
            mgr_row = mgr_res.data[0]
            if mgr_row.get("role") != "manager":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Assigned manager_id must belong to a user with role 'manager'.",
                )
            manager_name = mgr_row.get("full_name")
        elif clean_role == "manager":
            clean_manager_id = None

        temp_password = generate_temp_password(10)
        hashed_password = get_password_hash(temp_password)

        insert_payload = {
            "full_name": clean_name,
            "email": clean_email,
            "password_hash": hashed_password,
            "role": clean_role,
            "manager_id": clean_manager_id,
            "must_change_password": True,
        }

        insert_res = db.table("users").insert(insert_payload).execute()
        if not insert_res.data or len(insert_res.data) == 0:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create user record.",
            )

        created = insert_res.data[0]
        email_result = send_onboarding_email(
            full_name=clean_name,
            email=clean_email,
            role=email_role_label or clean_role,
            temp_password=temp_password,
            login_url=settings.APP_LOGIN_URL,
            is_reset=False,
        )

        email_sent = bool(email_result.get("email_sent"))
        response_payload: Dict[str, Any] = {
            "user": {
                "id": str(created["id"]),
                "full_name": created["full_name"],
                "email": created["email"],
                "role": created["role"],
                "manager_id": str(created["manager_id"]) if created.get("manager_id") else None,
                "manager_name": manager_name,
                "must_change_password": bool(created.get("must_change_password", True)),
                "created_at": str(created.get("created_at") or ""),
            },
            "email_sent": email_sent,
        }
        if not email_sent:
            response_payload["temp_password"] = temp_password
            if email_result.get("error"):
                response_payload["email_error"] = email_result["error"]

        return response_payload
    except HTTPException:
        raise
    except Exception as e:
        err_msg = str(e).lower()
        if "duplicate" in err_msg or "unique" in err_msg or "23505" in err_msg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="An account with this email already exists.",
            )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error creating user: {str(e)}",
        )
