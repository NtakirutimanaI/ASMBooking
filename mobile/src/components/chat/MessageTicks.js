import React from "react";
import MaterialCommunityIcons from "../../ui/icons";
import { CHAT } from "./chatUtils";

// WhatsApp-style status of an outgoing message:
//   pending   clock          (on this device, not yet accepted by the server)
//   sent      one grey tick  (stored by the server)
//   delivered two grey ticks (the recipient's device received it)
//   read      two green ticks (the recipient opened the conversation)
//   failed    red alert      (not sent; tap the message to retry)
const LOOK = {
  pending: { name: "clock-outline", color: CHAT.tick, label: "Sending" },
  sent: { name: "check", color: CHAT.tick, label: "Sent" },
  delivered: { name: "check-all", color: CHAT.tick, label: "Delivered" },
  read: { name: "check-all", color: CHAT.read, label: "Read" },
  failed: { name: "alert-circle", color: CHAT.failed, label: "Not sent" },
};

export function MessageTicks({ status, size = 16 }) {
  const look = LOOK[status];
  if (!look) return null;
  return <MaterialCommunityIcons name={look.name} size={status === "pending" ? size - 3 : size} color={look.color} keepColor accessibilityLabel={look.label} />;
}
