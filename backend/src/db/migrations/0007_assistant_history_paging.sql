CREATE INDEX IF NOT EXISTS assistant_chats_active_cursor_idx
  ON assistant_chats (user_id, thread_id)
  WHERE deleted = false;
