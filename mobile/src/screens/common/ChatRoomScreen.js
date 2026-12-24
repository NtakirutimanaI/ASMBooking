import React from "react";
import { ChatRoom } from "../../components/chat/ChatRoom";

// A conversation, for every role. Params: { conversationId } | { rideId } | { support: true } | { supportUserId }.
export function ChatRoomScreen({ route, navigation }) {
  return <ChatRoom params={route?.params || {}} navigation={navigation} />;
}
