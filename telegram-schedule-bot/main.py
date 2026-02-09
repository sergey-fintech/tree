"""Entry point for the Telegram Schedule Bot."""

import asyncio
import logging
import sys

from telegram.ext import ApplicationBuilder

from config import BOT_TOKEN
from db.models import init_db
from bot.handlers import register_handlers

logging.basicConfig(
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger(__name__)


async def post_init(application) -> None:
    """Run after the application is initialized."""
    await init_db()
    logger.info("Database initialized")


def main() -> None:
    if not BOT_TOKEN:
        logger.error("BOT_TOKEN is not set. Create a .env file with BOT_TOKEN=your-token")
        sys.exit(1)

    app = ApplicationBuilder().token(BOT_TOKEN).post_init(post_init).build()
    register_handlers(app)

    logger.info("Bot started. Polling for updates...")
    app.run_polling()


if __name__ == "__main__":
    main()
