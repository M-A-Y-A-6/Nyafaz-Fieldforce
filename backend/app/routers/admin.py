from typing import List, Optional, Dict, Any
from pydantic import BaseModel, EmailStr
from fastapi import APIRouter, Body, Depends, HTTPException, status
from app.database import get_supabase
from app.dependencies import require_admin
from app.security import generate_temp_password, get_password_hash
from app.routers.salons import map_salon_lead_status
from app.utils.email import send_onboarding_email
from app.utils.user_provisioning import provision_user_account

router = APIRouter()

class AdminCreateUserRequest(BaseModel):
    full_name: str
    email: EmailStr
    role: str
    manager_id: Optional[str] = None

class AssignManagerRequest(BaseModel):
    manager_id: Optional[str] = None

class AdminResetPasswordRequest(BaseModel):
    new_password: Optional[str] = None

def _compute_exec_metrics(
    exec_id: str,
    visits: List[Dict[str, Any]],
    sales: List[Dict[str, Any]],
    salons: List[Dict[str, Any]],
) -> Dict[str, Any]:
    exec_visits = [v for v in visits if str(v.get("executive_id") or "") == exec_id]
    assigned_visits = len(exec_visits)
    completed_visits = len([v for v in exec_visits if v.get("status") == "Completed"])
    pending_visits = len([v for v in exec_visits if v.get("status") in ["Pending", "In Progress"]])

    exec_salons = [s for s in salons if str(s.get("assigned_executive_id") or "") == exec_id]
    exec_sales = [s for s in sales if str(s.get("executive_id") or "") == exec_id]
    sales_salon_ids = {s.get("salon_id") for s in sales if s.get("salon_id")}

    interested_leads = len([
        s for s in exec_salons
        if map_salon_lead_status(s.get("lead_status"), s.get("salon_id") in sales_salon_ids, exec_id) == "Interested"
    ])
    sales_conversions = len(exec_sales)
    salon_conversions = len([
        s for s in exec_salons
        if s.get("lead_status") in ["Converted", "Completed"]
    ])
    conversions = max(sales_conversions, salon_conversions)
    revenue = round(sum(float(s.get("total_amount") or 0) for s in exec_sales), 2)

    return {
        "assigned_visits": assigned_visits,
        "completed_visits": completed_visits,
        "pending_visits": pending_visits,
        "interested_leads": interested_leads,
        "conversions": conversions,
        "revenue": revenue,
    }

@router.get("/users", response_model=List[Dict[str, Any]])
async def list_all_users(current_user: Dict[str, Any] = Depends(require_admin)):
    """
    Lists all users (admin, manager, executive) enriched with hierarchy info
    (executive's manager_id/manager_name, manager's assigned_executives_count)
    and activity metrics (assigned_visits, completed_visits, conversions).
    """
    db = get_supabase()
    try:
        users_res = db.table("users").select(
            "id, full_name, email, role, manager_id, must_change_password, created_at"
        ).order("full_name").execute()
        users = users_res.data or []

        if not users:
            return []

        visits = db.table("visits").select("id, executive_id, status").execute().data or []
        sales = db.table("sales_opportunities").select("id, executive_id, salon_id, total_amount").execute().data or []
        salons = db.table("salons").select("salon_id, assigned_executive_id, lead_status").execute().data or []

        user_name_by_id = {str(u["id"]): u["full_name"] for u in users}
        execs_by_manager: Dict[str, List[str]] = {}
        for u in users:
            if u.get("role") == "executive" and u.get("manager_id"):
                mid = str(u["manager_id"])
                execs_by_manager.setdefault(mid, []).append(str(u["id"]))

        exec_metrics_map: Dict[str, Dict[str, Any]] = {}
        for u in users:
            if u.get("role") == "executive":
                uid = str(u["id"])
                exec_metrics_map[uid] = _compute_exec_metrics(uid, visits, sales, salons)

        enriched: List[Dict[str, Any]] = []
        for u in users:
            uid = str(u["id"])
            role = u.get("role")
            raw_manager_id = str(u["manager_id"]) if u.get("manager_id") else None
            manager_name = user_name_by_id.get(raw_manager_id) if raw_manager_id else None

            assigned_executives_count = 0
            assigned_visits = 0
            completed_visits = 0
            conversions = 0

            if role == "executive":
                m = exec_metrics_map.get(uid, {})
                assigned_visits = m.get("assigned_visits", 0)
                completed_visits = m.get("completed_visits", 0)
                conversions = m.get("conversions", 0)
            elif role == "manager":
                team_ids = execs_by_manager.get(uid, [])
                assigned_executives_count = len(team_ids)
                for eid in team_ids:
                    m = exec_metrics_map.get(eid, {})
                    assigned_visits += m.get("assigned_visits", 0)
                    completed_visits += m.get("completed_visits", 0)
                    conversions += m.get("conversions", 0)

            enriched.append({
                "id": uid,
                "full_name": u["full_name"],
                "name": u["full_name"],
                "email": u["email"],
                "role": role,
                "manager_id": raw_manager_id,
                "manager_name": manager_name,
                "must_change_password": bool(u.get("must_change_password", False)),
                "created_at": str(u.get("created_at") or ""),
                "assigned_executives_count": assigned_executives_count,
                "assigned_visits": assigned_visits,
                "completed_visits": completed_visits,
                "conversions": conversions,
            })

        return enriched
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch users: {str(e)}"
        )

@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user_as_admin(
    request: AdminCreateUserRequest,
    current_user: Dict[str, Any] = Depends(require_admin),
):
    """
    Creates a new Manager or Sales Executive account with an auto-generated
    10-character temporary password, sets must_change_password=True, and
    dispatches an onboarding email. Strictly enforces role in ['manager', 'executive'].
    """
    clean_role = (request.role or "").strip().lower()
    if clean_role not in ("manager", "executive"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role must be either 'manager' or 'executive'."
        )

    return provision_user_account(
        db=get_supabase(),
        full_name=request.full_name,
        email=request.email,
        role=clean_role,
        manager_id=request.manager_id,
    )

@router.patch("/users/{user_id}/assign-manager")
async def assign_manager_to_executive(
    user_id: str,
    request: AssignManagerRequest,
    current_user: Dict[str, Any] = Depends(require_admin),
):
    """Assigns or reassigns a sales executive to a manager (or clears assignment when manager_id is null)."""
    db = get_supabase()
    try:
        user_res = db.table("users").select("id, full_name, email, role, manager_id, must_change_password, created_at").eq("id", user_id).execute()
        if not user_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"User with ID '{user_id}' not found."
            )
        target_user = user_res.data[0]
        if target_user.get("role") != "executive":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only sales executives can be assigned to a manager."
            )

        clean_manager_id = request.manager_id.strip() if isinstance(request.manager_id, str) and request.manager_id.strip() else None
        manager_name: Optional[str] = None
        if clean_manager_id:
            mgr_res = db.table("users").select("id, full_name, role").eq("id", clean_manager_id).execute()
            if not mgr_res.data:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Manager with ID '{clean_manager_id}' not found."
                )
            if mgr_res.data[0].get("role") != "manager":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Target manager_id must belong to a user with role 'manager'."
                )
            manager_name = mgr_res.data[0].get("full_name")

        update_res = db.table("users").update({
            "manager_id": clean_manager_id
        }).eq("id", user_id).execute()

        updated = update_res.data[0] if update_res.data else {**target_user, "manager_id": clean_manager_id}
        return {
            "id": str(updated["id"]),
            "full_name": updated["full_name"],
            "email": updated["email"],
            "role": updated["role"],
            "manager_id": str(updated["manager_id"]) if updated.get("manager_id") else None,
            "manager_name": manager_name,
            "must_change_password": bool(updated.get("must_change_password", False)),
            "created_at": str(updated.get("created_at") or ""),
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to assign manager: {str(e)}"
        )

@router.patch("/users/{user_id}/reset-password")
async def reset_user_password(
    user_id: str,
    request: Optional[AdminResetPasswordRequest] = Body(default=None),
    current_user: Dict[str, Any] = Depends(require_admin),
):
    """
    Resets a user's password (using provided new_password or auto-generating a 10-char temp password),
    forces must_change_password=True, and dispatches an email notification.
    """
    provided_pw = request.new_password if request and request.new_password else None
    if provided_pw is not None:
        if len(provided_pw) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password must be at least 6 characters long."
            )
        raw_password = provided_pw
    else:
        raw_password = generate_temp_password(10)

    db = get_supabase()
    try:
        user_res = db.table("users").select("id, full_name, email, role").eq("id", user_id).execute()
        if not user_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"User with ID '{user_id}' not found."
            )
        target = user_res.data[0]

        hashed_password = get_password_hash(raw_password)
        db.table("users").update({
            "password_hash": hashed_password,
            "must_change_password": True,
        }).eq("id", user_id).execute()

        email_result = send_onboarding_email(
            full_name=target["full_name"],
            email=target["email"],
            role=target["role"],
            temp_password=raw_password,
            is_reset=True,
        )

        email_sent = bool(email_result.get("email_sent"))
        payload: Dict[str, Any] = {
            "message": (
                "Password reset email sent successfully."
                if email_sent
                else "Password reset, but onboarding email delivery failed."
            ),
            "email_sent": email_sent,
        }
        if not email_sent:
            payload["temp_password"] = raw_password
            if email_result.get("error"):
                payload["email_error"] = email_result["error"]

        return payload
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to reset password: {str(e)}"
        )

@router.delete("/users/{user_id}")
async def delete_user(
    user_id: str,
    current_user: Dict[str, Any] = Depends(require_admin),
):
    """Deletes a user account. Prevents an admin from deleting their own account."""
    if str(user_id) == str(current_user["id"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own currently logged-in admin account."
        )

    db = get_supabase()
    try:
        user_res = db.table("users").select("id, role").eq("id", user_id).execute()
        if not user_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"User with ID '{user_id}' not found."
            )

        # Detach executives if deleting a manager so hierarchy references remain clean
        if user_res.data[0].get("role") == "manager":
            db.table("users").update({"manager_id": None}).eq("manager_id", user_id).execute()

        db.table("users").delete().eq("id", user_id).execute()
        return {
            "message": "User deleted successfully.",
            "deleted_user_id": str(user_id),
        }
    except HTTPException:
        raise
    except Exception as e:
        err_msg = str(e).lower()
        if "foreign key" in err_msg or "23503" in err_msg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot delete user because they have finalized sales records linked to their account."
            )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete user: {str(e)}"
        )

@router.get("/analytics", response_model=Dict[str, Any])
async def get_admin_analytics(current_user: Dict[str, Any] = Depends(require_admin)):
    """
    Organization-wide KPIs, Manager-wise Performance Breakdown,
    and Executive-wise Leaderboard.
    """
    db = get_supabase()
    try:
        users = db.table("users").select("id, full_name, email, role, manager_id").execute().data or []
        salons = db.table("salons").select("salon_id, lead_status, assigned_executive_id").execute().data or []
        visits = db.table("visits").select("id, executive_id, status").execute().data or []
        sales = db.table("sales_opportunities").select("id, salon_id, executive_id, total_amount").execute().data or []

        managers = [u for u in users if u.get("role") == "manager"]
        executives = [u for u in users if u.get("role") == "executive"]
        manager_name_map = {str(m["id"]): m["full_name"] for m in managers}

        sales_salon_ids = {s.get("salon_id") for s in sales if s.get("salon_id")}

        visit_scheduled_count = 0
        visited_count = 0
        interested_count = 0
        completed_deals_count = 0

        for salon in salons:
            has_sale = salon.get("salon_id") in sales_salon_ids
            mapped = map_salon_lead_status(
                salon.get("lead_status"),
                has_sale,
                salon.get("assigned_executive_id"),
            )
            if mapped == "Visit Scheduled":
                visit_scheduled_count += 1
            elif mapped == "Visited":
                visited_count += 1
            elif mapped == "Interested":
                interested_count += 1
            elif mapped == "Completed":
                completed_deals_count += 1

        total_revenue = round(sum(float(s.get("total_amount") or 0) for s in sales), 2)

        # Build executive leaderboard
        executive_leaderboard: List[Dict[str, Any]] = []
        exec_stats_by_id: Dict[str, Dict[str, Any]] = {}
        for ex in executives:
            eid = str(ex["id"])
            mid = str(ex["manager_id"]) if ex.get("manager_id") else None
            m = _compute_exec_metrics(eid, visits, sales, salons)
            row = {
                "id": eid,
                "executive_id": eid,
                "full_name": ex["full_name"],
                "email": ex["email"],
                "manager_id": mid,
                "manager_name": manager_name_map.get(mid) if mid else None,
                "assigned_visits": m["assigned_visits"],
                "completed_visits": m["completed_visits"],
                "pending_visits": m["pending_visits"],
                "interested_leads": m["interested_leads"],
                "converted_deals": m["conversions"],
                "conversions": m["conversions"],
                "revenue": m["revenue"],
            }
            executive_leaderboard.append(row)
            exec_stats_by_id[eid] = row

        executive_leaderboard.sort(
            key=lambda x: (x["converted_deals"], x["revenue"], x["completed_visits"]),
            reverse=True,
        )

        # Build manager-wise breakdown
        manager_breakdown: List[Dict[str, Any]] = []
        for mgr in managers:
            mid = str(mgr["id"])
            team = [ex for ex in executives if str(ex.get("manager_id") or "") == mid]
            team_ids = [str(ex["id"]) for ex in team]

            total_visits = sum(exec_stats_by_id[eid]["assigned_visits"] for eid in team_ids)
            completed_visits = sum(exec_stats_by_id[eid]["completed_visits"] for eid in team_ids)
            pending_visits = sum(exec_stats_by_id[eid]["pending_visits"] for eid in team_ids)
            interested_leads = sum(exec_stats_by_id[eid]["interested_leads"] for eid in team_ids)
            converted_deals = sum(exec_stats_by_id[eid]["converted_deals"] for eid in team_ids)
            mgr_revenue = round(sum(exec_stats_by_id[eid]["revenue"] for eid in team_ids), 2)

            manager_breakdown.append({
                "manager_id": mid,
                "id": mid,
                "manager_name": mgr["full_name"],
                "full_name": mgr["full_name"],
                "email": mgr["email"],
                "assigned_executives_count": len(team_ids),
                "total_visits": total_visits,
                "completed_visits": completed_visits,
                "pending_visits": pending_visits,
                "interested_leads": interested_leads,
                "converted_deals": converted_deals,
                "revenue": mgr_revenue,
            })

        manager_breakdown.sort(
            key=lambda x: (x["converted_deals"], x["total_visits"]),
            reverse=True,
        )

        return {
            "total_managers": len(managers),
            "total_executives": len(executives),
            "total_salons": len(salons),
            "visit_scheduled_count": visit_scheduled_count,
            "visited_count": visited_count,
            "interested_count": interested_count,
            "completed_deals_count": completed_deals_count,
            "total_revenue": total_revenue,
            "manager_breakdown": manager_breakdown,
            "executive_leaderboard": executive_leaderboard,
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to compute admin analytics: {str(e)}"
        )
