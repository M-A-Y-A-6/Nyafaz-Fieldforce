from typing import Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from app.database import get_supabase
from app.dependencies import get_current_user, get_manager_executive_ids

router = APIRouter()

@router.get("/summary", response_model=Dict[str, Any])
async def get_dashboard_summary(current_user: Dict[str, Any] = Depends(get_current_user)):
    """
    Computes high-level operational metrics directly from live Supabase tables.
    - When role == 'manager', scopes metrics strictly to the manager's assigned executives.
    - When role == 'admin' (or non-manager), returns organization-wide metrics.
    """
    try:
        db = get_supabase()
        salons = db.table("salons").select("salon_id, lead_status, assigned_executive_id").execute().data or []
        users = db.table("users").select("id, role, manager_id").execute().data or []
        visits = db.table("visits").select("id, status, executive_id").execute().data or []
        sales = db.table("sales_opportunities").select("total_amount, executive_id").execute().data or []

        if current_user.get("role") == "manager":
            allowed_exec_ids = set(get_manager_executive_ids(db, str(current_user["id"])))
            salons = [
                s for s in salons
                if str(s.get("assigned_executive_id") or "") in allowed_exec_ids
            ]
            visits = [
                v for v in visits
                if str(v.get("executive_id") or "") in allowed_exec_ids
            ]
            sales = [
                s for s in sales
                if str(s.get("executive_id") or "") in allowed_exec_ids
            ]
            total_executives = len(allowed_exec_ids)
        else:
            total_executives = len([u for u in users if u.get("role") == "executive"])

        total_salons = len(salons)
        completed_visits = len([v for v in visits if v.get("status") == "Completed"])
        pending_visits = len([v for v in visits if v.get("status") in ["Pending", "In Progress"]])
        converted_salons = len([s for s in salons if s.get("lead_status") in ["Converted", "Completed"]])
        total_sales = sum([float(s.get("total_amount") or 0) for s in sales])

        return {
            # snake_case (matching API specification)
            "total_salons": total_salons,
            "total_executives": total_executives,
            "completed_visits": completed_visits,
            "pending_visits": pending_visits,
            "converted_salons": converted_salons,
            "total_sales": round(total_sales, 2),
            # camelCase aliases for React UI components
            "totalSalons": total_salons,
            "totalExecutives": total_executives,
            "completedVisits": completed_visits,
            "pendingVisits": pending_visits,
            "convertedSalons": converted_salons,
            "totalSales": round(total_sales, 2)
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to compute dashboard summary: {str(e)}"
        )
