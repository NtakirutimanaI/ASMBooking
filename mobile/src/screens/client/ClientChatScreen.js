import React from "react";
import { ChatRoom } from "../../components/chat/ChatRoom";

// Passenger <-> driver chat of a booking (opened with { rideId }), using the shared real-time chat.
export function ClientChatScreen({ route, navigation }) {
  return <ChatRoom params={route?.params || {}} navigation={navigation} />;
}
