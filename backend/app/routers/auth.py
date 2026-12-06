from typing import Optional, Dict, Any
from pydantic import BaseModel, EmailStr
from fastapi import APIRouter, HTTPException, status, Depends
from app.database import get_supabase
from app.dependencies import get_current_user
from app.security import verify_password, get_password_hash, create_access_token

router = APIRouter()

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class SetPasswordRequest(BaseModel):
    new_password: str

class UserProfileResponse(BaseModel):
    id: str
    full_name: str
    email: str
    role: str
    manager_id: Optional[str] = None
    must_change_password: bool = False
    created_at: Optional[str] = None

class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfileResponse

def _to_user_profile(user: Dict[str, Any]) -> UserProfileResponse:
    return UserProfileResponse(
        id=str(user["id"]),
        full_name=user["full_name"],
        email=user["email"],
        role=user["role"],
        manager_id=str(user["manager_id"]) if user.get("manager_id") else None,
        must_change_password=bool(user.get("must_change_password", False)),
        created_at=str(user.get("created_at") or ""),
    )

@router.post("/login", response_model=LoginResponse)
async def login(request: LoginRequest):
    """
    Validates email and password credentials against Supabase users table.
    Returns a signed JWT access token and user profile including must_change_password and manager_id.
    """
    email = request.email.lower().strip()
    db = get_supabase()

    try:
        response = db.table("users").select(
            "id, full_name, email, password_hash, role, manager_id, must_change_password, created_at"
        ).eq("email", email).execute()
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database query error: {str(e)}"
        )

    users = response.data or []
    if not users and email == "admin@nyafaz-demo.com":
        # Auto-seed the demo Admin account cleanly if absent from Supabase
        try:
            seed_admin_payload = {
                "id": "a0000000-0000-0000-0000-000000000000",
                "full_name": "System Admin",
                "email": "admin@nyafaz-demo.com",
                "password_hash": get_password_hash("admin123"),
                "role": "admin",
                "manager_id": None,
                "must_change_password": False,
            }
            seed_res = db.table("users").upsert(seed_admin_payload, on_conflict="email").execute()
            users = seed_res.data or []
        except Exception:
            users = []

    if not users:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = users[0]
    if not verify_password(request.password, user.get("password_hash", "")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    must_change = bool(user.get("must_change_password", False))
    manager_id = str(user["manager_id"]) if user.get("manager_id") else None

    access_token = create_access_token(
        user_id=user["id"],
        role=user["role"],
        must_change_password=must_change,
        manager_id=manager_id,
    )

    return LoginResponse(
        access_token=access_token,
        token_type="bearer",
        user=_to_user_profile(user),
    )

@router.post("/set-password", response_model=UserProfileResponse)
async def set_password(
    request: SetPasswordRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
):
    """
    Allows an authenticated user to set a new personal password (min 6 chars)
    and clears must_change_password in Supabase.
    """
    if not request.new_password or len(request.new_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long."
        )

    db = get_supabase()
    hashed_password = get_password_hash(request.new_password)

    try:
        update_res = db.table("users").update({
            "password_hash": hashed_password,
            "must_change_password": False,
        }).eq("id", str(current_user["id"])).execute()

        if not update_res.data or len(update_res.data) == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Authenticated user record not found."
            )

        updated_user = update_res.data[0]
        return _to_user_profile(updated_user)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update password: {str(e)}"
        )

@router.get("/me", response_model=UserProfileResponse)
async def get_me(current_user: Dict[str, Any] = Depends(get_current_user)):
    """Returns the authenticated user's profile."""
    return _to_user_profile(current_user)
