import React from "react";
import { ChatRoom } from "../../components/chat/ChatRoom";

// Driver <-> passenger chat of a trip (opened with { rideId }), using the shared real-time chat.
export function DriverChatScreen({ route, navigation }) {
  return <ChatRoom params={route?.params || {}} navigation={navigation} />;
}
