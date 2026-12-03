/** SQL that removes assistant chats from a backup copy (when "Include assistant chats" is off). */
export const STRIP_CHATS_SQL = 'DELETE FROM chat_messages; DELETE FROM chat_threads;';
