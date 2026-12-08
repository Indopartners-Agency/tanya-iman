"""Session lifecycle.

A session is a conversation window, not a login. It carries the platform the
user arrived on (F-24 web / widget / android) and the last few turns that the
engine gets as context (F-6).
"""

from __future__ import annotations

from datetime import UTC, datetime

from config import get_settings
from models import Question, Session, SessionHistoryResponse, SessionSummary, SessionTurn
from models.enums import Platform
from storage.base import Storage


def _now() -> datetime:
    return datetime.now(UTC)


def _is_expired(expires_at: datetime) -> bool:
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    return expires_at <= _now()


class SessionExpiredError(Exception):
    pass


class SessionNotFoundError(Exception):
    pass


async def start_session(
    storage: Storage,
    uid: str,
    platform: Platform,
    embed_origin: str | None = None,
) -> Session:
    settings = get_settings()
    return await storage.create_session(
        uid=uid,
        platform=platform,
        embed_origin=embed_origin,
        now=_now(),
        ttl_hours=settings.session_ttl_hours,
    )


def _derive_title(question_text: str | None) -> str | None:
    if not question_text:
        return None
    cleaned = " ".join(question_text.strip().split())
    if not cleaned:
        return None
    return cleaned[:56] + ("…" if len(cleaned) > 56 else "")


async def load_active_session(storage: Storage, session_id: str, uid: str) -> Session:
    """Fetch a session, verifying ownership.

    Signed-in users can resume and continue asking follow-up questions in any
    of their past sessions from the chat history sidebar, so owned sessions are
    reactivated on turn rather than rejected as expired.
    """
    session = await storage.get_session(session_id)
    if session is None or session.uid != uid:
        raise SessionNotFoundError(session_id)
    return session


async def record_turn(
    storage: Storage,
    session_id: str,
    question_text: str | None = None,
) -> None:
    settings = get_settings()
    await storage.record_turn(
        session_id,
        now=_now(),
        ttl_hours=settings.session_ttl_hours,
        title=_derive_title(question_text),
    )


async def list_sessions_for_user(
    storage: Storage,
    uid: str,
    limit: int = 50,
) -> list[SessionSummary]:
    sessions = await storage.list_user_sessions(uid=uid, limit=limit)
    summaries: list[SessionSummary] = []
    for s in sessions:
        title = s.title
        if not title:
            questions = await storage.recent_questions(s.id, limit=1)
            title = _derive_title(questions[0].question_text) if questions else None
        summaries.append(
            SessionSummary(
                session_id=s.id,
                title=title or "Percakapan",
                started_at=s.started_at,
                last_message_at=s.last_message_at,
                message_count=s.message_count,
            )
        )
    return summaries


async def get_session_history(
    storage: Storage,
    session_id: str,
    uid: str,
) -> SessionHistoryResponse:
    session = await storage.get_session(session_id)
    if session is None or session.uid != uid:
        raise SessionNotFoundError(session_id)

    questions = await storage.list_session_questions(session_id)
    turns: list[SessionTurn] = []
    for q in questions:
        liked = await storage.is_liked(uid, q.id) if q.answer_source.likeable else False
        turns.append(
            SessionTurn(
                question_id=q.id,
                question_text=q.question_text,
                answer_text=q.answer_text or "",
                answer_source=q.answer_source,
                citations=q.citations,
                likeable=q.answer_source.likeable,
                liked=liked,
                created_at=q.created_at,
            )
        )

    title = session.title
    if not title and questions:
        title = _derive_title(questions[0].question_text)

    return SessionHistoryResponse(
        session_id=session.id,
        title=title or "Percakapan",
        turns=turns,
    )


async def delete_user_session(
    storage: Storage,
    session_id: str,
    uid: str,
) -> None:
    session = await storage.get_session(session_id)
    if session is None or session.uid != uid:
        raise SessionNotFoundError(session_id)
    await storage.delete_session(session_id)


async def conversation_context(storage: Storage, session_id: str) -> list[Question]:
    """The last N turns handed to the engine as context (F-6).

    Bounded on purpose: an unbounded history is both a cost problem and a
    prompt-injection surface that grows with the length of the conversation.
    """
    settings = get_settings()
    if settings.context_turns == 0:
        return []
    return await storage.recent_questions(session_id, limit=settings.context_turns)
