"""Conversation routes — /api/conversations/*

All endpoints require a valid session cookie and are strictly scoped to
the authenticated user. Non-existent or non-owned threads return 404
(never 403) to avoid leaking existence.

GET    /api/conversations                  — list all conversations
GET    /api/conversations/{thread_id}      — conversation detail + messages
PATCH  /api/conversations/{thread_id}      — rename conversation title
DELETE /api/conversations/{thread_id}      — delete conversation + turns
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Path, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.google import current_user
from app.db.conversations import (
    delete_conversation,
    get_conversation,
    get_conversations,
    rename_conversation,
)
from app.db.session import get_db
from app.schemas import THREAD_ID_PATTERN

MAX_CONVERSATION_TITLE_LENGTH = 200

router = APIRouter(prefix="/conversations", tags=["conversations"])


class RenameConversationRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=MAX_CONVERSATION_TITLE_LENGTH)

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("Conversation title must not be blank.")
        return cleaned


@router.get("")
async def list_conversations(
    user: dict = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """List the authenticated user's conversations, newest first."""
    convs = await get_conversations(db, user["user_id"])
    return {"conversations": convs}


@router.get("/{thread_id}")
async def get_conversation_detail(
    thread_id: str = Path(..., pattern=THREAD_ID_PATTERN),
    user: dict = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return a conversation and its full message history.

    Returns 404 if the thread does not exist or belongs to another user.
    """
    conv = await get_conversation(db, user["user_id"], thread_id)
    if conv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    return conv


@router.patch("/{thread_id}")
async def rename_conversation_route(
    body: RenameConversationRequest,
    thread_id: str = Path(..., pattern=THREAD_ID_PATTERN),
    user: dict = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Rename a conversation owned by the authenticated user.

    Returns 404 if the thread does not exist or belongs to another user.
    """
    updated = await rename_conversation(db, user["user_id"], thread_id, body.title)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    return updated


@router.delete("/{thread_id}")
async def delete_conversation_route(
    thread_id: str = Path(..., pattern=THREAD_ID_PATTERN),
    user: dict = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Delete a conversation and all its turns.

    Returns 404 if the thread does not exist or belongs to another user.
    """
    deleted = await delete_conversation(db, user["user_id"], thread_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    return {"ok": True}
