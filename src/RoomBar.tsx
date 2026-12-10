/** How much of the game's 250-character search box a search uses: dots fill up, and it turns red when it's too long. */
export const SEARCH_LIMIT = 250;

export function RoomBar({ used }: { used: number }) {
  const n = 20;
  const filled = Math.min(n, Math.ceil((used / SEARCH_LIMIT) * n));
  const over = used > SEARCH_LIMIT;
  return (
    <span className={`ss-room ${over ? "over" : ""}`} title={`${used} of ${SEARCH_LIMIT} characters used`}>
      <span className="ss-dots" aria-hidden>{"●".repeat(filled)}<span className="ss-dots-off">{"○".repeat(n - filled)}</span></span>
      <span>{over ? `${used - SEARCH_LIMIT} too many: take something out` : `${SEARCH_LIMIT - used} of ${SEARCH_LIMIT} left`}</span>
    </span>
  );
}
