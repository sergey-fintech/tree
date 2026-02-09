"""Send personalized schedule notifications to users."""

from __future__ import annotations

import logging

from telegram import Bot

logger = logging.getLogger(__name__)


def format_schedule_message(full_name: str, entries: list[dict]) -> str:
    """Format a personalized schedule message for a user."""
    # Extract first name + patronymic for greeting
    parts = full_name.split()
    greeting_name = parts[1] if len(parts) >= 2 else full_name

    if len(parts) >= 3:
        greeting_name = f"{parts[1]} {parts[2]}"

    lines = [f"Здравствуйте, {greeting_name}! Ваше расписание:\n"]

    for entry in entries:
        room = f" (ауд. {entry['room']})" if entry.get("room") else ""
        lines.append(f"  {entry['time_slot']} — {entry['subject']}{room}")

    if not entries:
        lines.append("  (занятий не найдено)")

    return "\n".join(lines)


async def send_schedule_to_user(
    bot: Bot, telegram_id: int, full_name: str, entries: list[dict]
) -> bool:
    """Send a formatted schedule message to a single user.

    Returns True if message was sent successfully, False otherwise.
    """
    message = format_schedule_message(full_name, entries)
    try:
        await bot.send_message(chat_id=telegram_id, text=message)
        logger.info("Sent schedule to %s (id=%d)", full_name, telegram_id)
        return True
    except Exception:
        logger.exception("Failed to send schedule to %s (id=%d)", full_name, telegram_id)
        return False


async def broadcast_schedules(
    bot: Bot,
    matched_users: dict[str, int],
    entries_by_name: dict[str, list[dict]],
) -> dict[str, bool]:
    """Send personalized schedules to all matched users.

    Args:
        bot: Telegram Bot instance.
        matched_users: Mapping of full_name -> telegram_id.
        entries_by_name: Mapping of full_name -> list of schedule entries.

    Returns:
        Mapping of full_name -> success status.
    """
    results: dict[str, bool] = {}

    for parsed_name, telegram_id in matched_users.items():
        # Collect entries that match this parsed name
        user_entries = entries_by_name.get(parsed_name, [])
        # Also try matching by the user's registered name
        success = await send_schedule_to_user(bot, telegram_id, parsed_name, user_entries)
        results[parsed_name] = success

    return results
