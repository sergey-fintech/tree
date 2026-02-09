"""Telegram bot command and message handlers."""

from __future__ import annotations

import logging

from telegram import Update
from telegram.ext import (
    Application,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

from config import ADMIN_IDS
from db import repository as repo
from ocr.recognizer import recognize
from parser.schedule_parser import parse_schedule, match_names_to_users
from bot.notifications import broadcast_schedules

logger = logging.getLogger(__name__)


def is_admin(user_id: int) -> bool:
    return user_id in ADMIN_IDS


# ── User commands ──────────────────────────────────────────────────────


async def cmd_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle /start — greet and register user."""
    user = update.effective_user
    await update.message.reply_text(
        f"Привет, {user.first_name}!\n\n"
        "Чтобы привязать ФИО к вашему аккаунту, отправьте:\n"
        "/myname Фамилия Имя Отчество\n\n"
        "После этого вы будете получать персональное расписание."
    )


async def cmd_myname(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle /myname — bind full name to Telegram account."""
    if not context.args or len(context.args) < 2:
        await update.message.reply_text(
            "Использование: /myname Фамилия Имя Отчество"
        )
        return

    full_name = " ".join(context.args)
    telegram_id = update.effective_user.id
    await repo.add_user(telegram_id, full_name)
    await update.message.reply_text(
        f"Готово! Ваше ФИО сохранено: {full_name}"
    )
    logger.info("User %d registered as '%s'", telegram_id, full_name)


async def cmd_schedule(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle /schedule — show current user's schedule."""
    telegram_id = update.effective_user.id
    user = await repo.get_user(telegram_id)

    if not user:
        await update.message.reply_text(
            "Вы ещё не зарегистрированы. Используйте /myname Фамилия Имя Отчество"
        )
        return

    entries = await repo.get_schedule_for_user(user["full_name"])
    if not entries:
        await update.message.reply_text("Расписание для вас пока не загружено.")
        return

    from bot.notifications import format_schedule_message

    msg = format_schedule_message(user["full_name"], entries)
    await update.message.reply_text(msg)


# ── Admin commands ─────────────────────────────────────────────────────


async def cmd_users(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle /users — list all registered users (admin only)."""
    if not is_admin(update.effective_user.id):
        await update.message.reply_text("У вас нет прав администратора.")
        return

    users = await repo.get_all_users()
    if not users:
        await update.message.reply_text("Нет зарегистрированных пользователей.")
        return

    lines = ["Зарегистрированные пользователи:\n"]
    for u in users:
        lines.append(f"  {u['full_name']} (id: {u['telegram_id']})")

    await update.message.reply_text("\n".join(lines))


async def cmd_upload(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle /upload — instruct admin to send an image or PDF."""
    if not is_admin(update.effective_user.id):
        await update.message.reply_text("У вас нет прав администратора.")
        return

    await update.message.reply_text(
        "Отправьте изображение (фото) или PDF-файл с расписанием."
    )


async def handle_photo(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle incoming photo — process schedule image (admin only)."""
    if not is_admin(update.effective_user.id):
        return

    await update.message.reply_text("Обрабатываю изображение...")

    photo = update.message.photo[-1]  # Highest resolution
    file = await photo.get_file()
    file_bytes = await file.download_as_bytearray()

    await _process_schedule(update, context, bytes(file_bytes), "photo.jpg")


async def handle_document(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Handle incoming document — process PDF or image file (admin only)."""
    if not is_admin(update.effective_user.id):
        return

    doc = update.message.document
    filename = doc.file_name or "document"

    supported_ext = (".pdf", ".png", ".jpg", ".jpeg", ".bmp", ".tiff")
    if not filename.lower().endswith(supported_ext):
        await update.message.reply_text(
            f"Неподдерживаемый формат. Поддерживаются: {', '.join(supported_ext)}"
        )
        return

    await update.message.reply_text(f"Обрабатываю файл {filename}...")

    file = await doc.get_file()
    file_bytes = await file.download_as_bytearray()

    await _process_schedule(update, context, bytes(file_bytes), filename)


async def _process_schedule(
    update: Update,
    context: ContextTypes.DEFAULT_TYPE,
    file_bytes: bytes,
    filename: str,
) -> None:
    """Common pipeline: OCR -> parse -> save -> notify."""
    admin_id = update.effective_user.id

    # Step 1: OCR
    raw_text = recognize(file_bytes, filename)
    if not raw_text.strip():
        await update.message.reply_text(
            "Не удалось распознать текст. Попробуйте более чёткое изображение."
        )
        return

    # Step 2: Parse
    entries = parse_schedule(raw_text)
    if not entries:
        await update.message.reply_text(
            "Текст распознан, но не удалось извлечь записи расписания.\n\n"
            f"Распознанный текст:\n{raw_text[:2000]}"
        )
        return

    # Step 3: Save to DB
    upload_id = await repo.create_upload(admin_id, raw_text)
    await repo.add_schedule_entries(upload_id, entries)

    # Step 4: Match names to registered users
    parsed_names = list({e["full_name"] for e in entries})
    all_users = await repo.get_all_users()
    matched = match_names_to_users(parsed_names, all_users)

    # Step 5: Notify matched users
    entries_by_name: dict[str, list[dict]] = {}
    for entry in entries:
        entries_by_name.setdefault(entry["full_name"], []).append(entry)

    results = await broadcast_schedules(
        context.bot, matched, entries_by_name
    )

    # Step 6: Report to admin
    sent = sum(1 for v in results.values() if v)
    failed = sum(1 for v in results.values() if not v)
    unmatched = len(parsed_names) - len(matched)

    report_lines = [
        f"Обработка завершена!",
        f"  Записей распознано: {len(entries)}",
        f"  Преподавателей найдено: {len(parsed_names)}",
        f"  Уведомлений отправлено: {sent}",
    ]
    if failed:
        report_lines.append(f"  Ошибок отправки: {failed}")
    if unmatched:
        unmatched_names = [n for n in parsed_names if n not in matched]
        report_lines.append(f"  Не зарегистрированы: {', '.join(unmatched_names)}")

    await update.message.reply_text("\n".join(report_lines))


def register_handlers(app: Application) -> None:
    """Register all handlers with the application."""
    app.add_handler(CommandHandler("start", cmd_start))
    app.add_handler(CommandHandler("myname", cmd_myname))
    app.add_handler(CommandHandler("schedule", cmd_schedule))
    app.add_handler(CommandHandler("users", cmd_users))
    app.add_handler(CommandHandler("upload", cmd_upload))
    app.add_handler(MessageHandler(filters.PHOTO, handle_photo))
    app.add_handler(MessageHandler(filters.Document.ALL, handle_document))
