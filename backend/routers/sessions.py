from __future__ import annotations

from fastapi import APIRouter, HTTPException, Response, status

from models import (
    CreateSessionRequest,
    CreateSessionResponse,
    SessionHistoryResponse,
    SessionSummary,
)
from routers.deps import CurrentUser, StorageDep
from services.sessions import (
    SessionNotFoundError,
    delete_user_session,
    get_session_history,
    list_sessions_for_user,
    start_session,
)

router = APIRouter(prefix="/sessions", tags=["sessions"])


@router.post("", response_model=CreateSessionResponse, status_code=201)
async def create_session(
    payload: CreateSessionRequest,
    user: CurrentUser,
    storage: StorageDep,
) -> CreateSessionResponse:
    session = await start_session(
        storage,
        uid=user.uid,
        platform=payload.platform,
        embed_origin=payload.embed_origin,
    )
    return CreateSessionResponse(session_id=session.id)


@router.get("", response_model=list[SessionSummary])
async def list_sessions(
    user: CurrentUser,
    storage: StorageDep,
) -> list[SessionSummary]:
    return await list_sessions_for_user(storage, uid=user.uid)


@router.get("/{session_id}", response_model=SessionHistoryResponse)
async def get_session(
    session_id: str,
    user: CurrentUser,
    storage: StorageDep,
) -> SessionHistoryResponse:
    try:
        return await get_session_history(storage, session_id=session_id, uid=user.uid)
    except SessionNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="session not found") from exc


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_session(
    session_id: str,
    user: CurrentUser,
    storage: StorageDep,
) -> Response:
    try:
        await delete_user_session(storage, session_id=session_id, uid=user.uid)
    except SessionNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="session not found") from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
