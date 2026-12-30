// Push token kind classification — the iOS delivery fix (Phase 5).
//
// The bug: @capacitor/push-notifications on iOS returns the RAW APNs
// device token (64 hex chars), but the server sends every stored token
// through FCM HTTP v1, which only accepts FCM registration tokens.
// Android's Capacitor token IS an FCM token (google-services), so
// Android worked and iOS could never deliver. The fix has two halves:
//   1. Client (web/src/scripts/push.ts): on iOS, register through the
//      Firebase Messaging plugin (@capacitor-firebase/messaging in the
//      native shell), whose getToken() returns a real FCM registration
//      token; if that plugin is absent from the shell, do not register
//      the raw APNs token as if it were FCM (fail closed).
//   2. Server (here): every stored token carries token_kind
//      ('fcm' | 'apns'); senders only ever hand 'fcm' tokens to FCM.
//      Legacy rows (kind NULL) are classified by platform+shape:
//      Android legacy = fcm, iOS legacy = apns (never sent via FCM).
// Raw APNs tokens are kept (not deleted) so a future direct-APNs sender
// could use them; they simply never enter the FCM path.

export const TOKEN_KINDS = ["fcm", "apns"];

// APNs device tokens are hex (32 bytes = 64 chars today; Apple may
// lengthen them, so accept 64..200 even-length hex with no separators).
// FCM registration tokens contain ':' and '-'/'_' and are never pure hex.
export function looksLikeRawApnsToken(token) {
  const t = typeof token === "string" ? token.trim() : "";
  return t.length >= 64 && t.length <= 200 && t.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(t);
}

// Classify a registration. Declared kind from a current client wins,
// except a declared 'fcm' token that is plainly a raw APNs token is
// downgraded — shape beats declaration, that mismatch is the old bug.
// Undeclared (legacy client): Android Capacitor token = fcm; iOS
// Capacitor token = raw apns.
export function classifyTokenKind({ platform, token, declared } = {}) {
  const d = typeof declared === "string" ? declared.trim().toLowerCase() : "";
  if (looksLikeRawApnsToken(token)) return "apns";
  if (TOKEN_KINDS.includes(d)) return d;
  return platform === "android" ? "fcm" : "apns";
}

// May this stored row be handed to FCM? kind column when present,
// legacy classification otherwise.
export function isFcmSendable(row) {
  if (!row || typeof row.token !== "string" || !row.token) return false;
  const kind = TOKEN_KINDS.includes(row.token_kind)
    ? row.token_kind
    : classifyTokenKind({ platform: row.platform, token: row.token });
  return kind === "fcm" && !looksLikeRawApnsToken(row.token);
}
