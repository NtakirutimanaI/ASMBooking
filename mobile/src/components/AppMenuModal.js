import React from "react";
import { Modal, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Colors, spacing, radius } from "../theme/colors";

export function AppMenuModal({ visible, onClose, title, items }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <View style={styles.panel}>
          <Text style={styles.title}>{title || "Menu"}</Text>
          {items.map((it) => (
            <TouchableOpacity key={it.key} style={styles.item} onPress={() => { onClose(); it.onPress && it.onPress(); }}>
              <Text style={styles.itemText}>{it.label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.close} onPress={onClose}><Text style={styles.closeText}>Close</Text></TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: spacing.md },
  panel: { width: "100%", maxWidth: 210, maxHeight: "85%", backgroundColor: "#fff", borderRadius: radius.lg, padding: spacing.md, elevation: 8, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  title: { fontSize: 16, fontWeight: "800", color: Colors.textPrimary, marginBottom: 10 },
  item: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  itemText: { fontSize: 15, color: Colors.textPrimary, fontWeight: "600" },
  close: { marginTop: 10, alignSelf: "flex-end" },
  closeText: { color: Colors.primary, fontWeight: "700" },
});
