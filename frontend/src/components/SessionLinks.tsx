import { useState } from "react";
import { Btn, Icon } from "./primitives";

/**
 * Compact pair of buttons for sharing the invite + audit URLs.
 * Drop into any page header where the user might want to send a link.
 */
export function SessionLinks({ sessionId }: { sessionId: string }) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const inviteUrl = `${origin}/invite/${sessionId}`;
  const auditUrl = `${origin}/audit/${sessionId}`;

  function copy(key: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  }

  return (
    <div style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
      <Btn variant="ghost" size="sm" onClick={() => copy("invite", inviteUrl)}>
        <Icon name={copiedKey === "invite" ? "check" : "copy"} />{" "}
        {copiedKey === "invite" ? "Copied" : "Invite link"}
      </Btn>
      <Btn variant="ghost" size="sm" onClick={() => copy("audit", auditUrl)}>
        <Icon name={copiedKey === "audit" ? "check" : "copy"} />{" "}
        {copiedKey === "audit" ? "Copied" : "Audit link"}
      </Btn>
    </div>
  );
}
