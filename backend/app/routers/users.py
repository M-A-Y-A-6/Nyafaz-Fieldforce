from typing import List, Optional, Dict, Any
from pydantic import BaseModel, EmailStr, Field
from fastapi import APIRouter, HTTPException, status, Depends
from app.database import get_supabase
from app.dependencies import require_manager
from app.config import settings
from app.utils.user_provisioning import provision_user_account

router = APIRouter()

class CreateExecutiveRequest(BaseModel):
    full_name: str
    email: EmailStr
    manager_id: Optional[str] = None

class ExecutiveUserPayload(BaseModel):
    id: str
    full_name: str
    email: str
    role: str
    manager_id: Optional[str] = None
    manager_name: Optional[str] = None
    must_change_password: bool = True
    created_at: Optional[str] = None

class ExecutiveCreatedResponse(BaseModel):
    user: ExecutiveUserPayload
    email_sent: bool
    temp_password: Optional[str] = None
    email_error: Optional[str] = None

class ExecutivePerformanceResponse(BaseModel):
    id: str
    full_name: str
    name: Optional[str] = None  # Frontend convenience alias
    email: str
    role: str
    manager_id: Optional[str] = None
    created_at: Optional[str] = None
    assigned_visits: int = 0
    pending_visits: int = 0
    completed_visits: int = 0
    conversions: int = 0
    daily_task_counts: Dict[str, int] = Field(default_factory=dict)
    blocked_dates: List[str] = Field(default_factory=list)

@router.get("", response_model=List[ExecutivePerformanceResponse])
@router.get("/executives", response_model=List[ExecutivePerformanceResponse])
async def list_executives(
    current_user: Dict[str, Any] = Depends(require_manager)
):
    """
    List sales executives ordered by full_name with computed performance metrics:
    - assigned_visits (total visits scheduled for this executive)
    - pending_visits (visits with status 'Pending' or 'In Progress')
    - completed_visits (visits with status 'Completed')
    - conversions (sales opportunities / salons converted by this executive)
    Protected by manager role.
    """
    db = get_supabase()
    try:
        # Fetch executive users ordered by full_name; scope managers to their assigned team
        query = db.table("users").select(
            "id, full_name, email, role, manager_id, created_at"
        ).eq("role", "executive")
        if current_user.get("role") == "manager":
            query = query.eq("manager_id", str(current_user["id"]))

        users_res = query.order("full_name").execute()
        executives = users_res.data or []

        if not executives:
            return []

        # Fetch visits to compute assignment and status counts
        visits_res = db.table("visits").select("id, executive_id, status, scheduled_date").execute()
        visits = visits_res.data or []

        # Fetch sales_opportunities to compute sales conversions
        sales_res = db.table("sales_opportunities").select("id, executive_id, salon_id").execute()
        sales = sales_res.data or []

        # Fetch salons to compute salon conversions
        salons_res = db.table("salons").select("salon_id, assigned_executive_id, lead_status").execute()
        salons = salons_res.data or []

        result = []
        for exec_user in executives:
            exec_id = str(exec_user["id"])
            exec_visits = [v for v in visits if str(v.get("executive_id")) == exec_id]
            assigned_count = len(exec_visits)
            pending_count = len([v for v in exec_visits if v.get("status") in ["Pending", "In Progress"]])
            completed_count = len([v for v in exec_visits if v.get("status") == "Completed"])

            # Compute daily task counts and blocked dates
            daily_task_counts: Dict[str, int] = {}
            for v in exec_visits:
                sched_d = str(v.get("scheduled_date") or "").strip()
                if sched_d:
                    daily_task_counts[sched_d] = daily_task_counts.get(sched_d, 0) + 1

            blocked_dates = sorted([
                d for d, count in daily_task_counts.items()
                if count >= settings.DAILY_ASSIGNMENT_LIMIT
            ])
            
            # Count conversions from sales_opportunities and/or salons with lead_status 'Converted' or 'Completed'
            sales_conversions = len([s for s in sales if str(s.get("executive_id")) == exec_id])
            salon_conversions = len([
                s for s in salons
                if str(s.get("assigned_executive_id")) == exec_id and s.get("lead_status") in ["Converted", "Completed"]
            ])
            conversions_count = max(sales_conversions, salon_conversions)

            result.append(
                ExecutivePerformanceResponse(
                    id=exec_id,
                    full_name=exec_user["full_name"],
                    name=exec_user["full_name"],
                    email=exec_user["email"],
                    role=exec_user["role"],
                    manager_id=str(exec_user["manager_id"]) if exec_user.get("manager_id") else None,
                    created_at=str(exec_user.get("created_at") or ""),
                    assigned_visits=assigned_count,
                    pending_visits=pending_count,
                    completed_visits=completed_count,
                    conversions=conversions_count,
                    daily_task_counts=daily_task_counts,
                    blocked_dates=blocked_dates
                )
            )
        return result
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch executives: {str(e)}"
        )

@router.post(
    "/executives",
    response_model=ExecutiveCreatedResponse,
    response_model_exclude_none=True,
    status_code=status.HTTP_201_CREATED
)
async def create_executive(
    request: CreateExecutiveRequest,
    current_user: Dict[str, Any] = Depends(require_manager)
):
    """
    Creates a new Sales Executive account with an auto-generated 10-character
    temporary password, must_change_password=True, and live SMTP onboarding email dispatch.
    - Allowed for both 'manager' and 'admin' roles via require_manager.
    - Automatically assigns manager_id = current_user['id'] when called by a manager.
    - Accepts optional manager_id when called by an admin.
    - Omits temp_password from JSON response when email_sent=True (returns it only if email_sent=False).
    """
    target_manager_id = (
        str(current_user["id"])
        if current_user.get("role") == "manager"
        else request.manager_id
    )

    result = provision_user_account(
        db=get_supabase(),
        full_name=request.full_name,
        email=request.email,
        role="executive",
        manager_id=target_manager_id,
        email_role_label="Sales Executive",
    )

    return ExecutiveCreatedResponse(
        user=ExecutiveUserPayload(**result["user"]),
        email_sent=result["email_sent"],
        temp_password=result.get("temp_password"),
        email_error=result.get("email_error"),
    )
