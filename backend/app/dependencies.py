"""
Centralized FastAPI authentication, role-guard dependencies, and scoping helpers.
"""
from typing import List
from app.security import (
    bearer_scheme,
    get_current_user,
    require_manager,
    require_admin,
)

def get_manager_executive_ids(db, manager_id: str) -> List[str]:
    """Returns the list of executive user IDs assigned to the given manager."""
    res = (
        db.table("users")
        .select("id")
        .eq("role", "executive")
        .eq("manager_id", str(manager_id))
        .execute()
    )
    return [str(u["id"]) for u in (res.data or [])]

__all__ = [
    "bearer_scheme",
    "get_current_user",
    "require_manager",
    "require_admin",
    "get_manager_executive_ids",
]
