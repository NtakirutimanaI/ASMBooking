// Admin > Live map: the whole screen is the map, with every online car where it is
// (refreshed every 15 seconds). Active trips sit in a bottom panel, closed by default as on the
// driver Home: tap it to open it all the way up (the map and header make way), tap again to close.
// Tap a trip to close the panel and show that trip on the map.
import React, { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { View, Text, FlatList, StyleSheet, RefreshControl, ActivityIndicator, TouchableOpacity, LayoutAnimation, Platform, UIManager } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors } from "../../theme/colors";
import { MapPanel } from "../../components/MapPanel";
import { getAdminRides, getAdminStats } from "../../services/api";
import { Pager, usePaged } from "../../components/Pager";
import { SummaryBand, StatusPill, Empty, GREY } from "../../components/ui/Kit";
import { useLanguage } from "../../components/LanguageContext";
import { BrandLoader } from "../../components/BrandLoader";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) UIManager.setLayoutAnimationEnabledExperimental(true);

const idOf = (r) => String(r?._id || r?.id || "");
const point = (p) => (p?.coordinates ? { address: p.address, latitude: p.coordinates[1], longitude: p.coordinates[0] } : null);

export function AdminLiveMapScreen({ navigation }) {
  const { t } = useLanguage();
  const [rides, setRides] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [picked, setPicked] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, st] = await Promise.all([getAdminRides(), getAdminStats().catch(() => ({ data: {} }))]);
      setRides(r.data || []);
      setStats(st.data || {});
    } catch {
      setRides([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); const timer = setInterval(load, 15000); return () => clearInterval(timer); }, [load]));

  // Open: the panel takes the whole screen, so the page header steps aside too.
  useLayoutEffect(() => { navigation?.setOptions({ headerShown: !panelOpen }); }, [navigation, panelOpen]);
  const togglePanel = () => {
    if (Platform.OS !== "web") LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setPanelOpen((v) => !v);
  };
  const showTrip = (id) => {
    setPicked(id);
    if (panelOpen) togglePanel();
  };

  const active = useMemo(() => rides.filter((ride) => !["completed", "cancelled"].includes(ride.status)), [rides]);
  const selected = active.find((r) => idOf(r) === picked) || null;
  const paged = usePaged(active);
  const cars = stats.onlineDriverLocations || [];

  return (
    <View style={styles.page}>
      {panelOpen ? <SafeAreaView edges={["top"]} style={styles.topSafe} /> : null}

      <View style={[styles.mapWrap, panelOpen ? styles.mapHidden : null]}>
        <MapPanel fit pickup={point(selected?.pickup)} dropoff={point(selected?.dropoff)} nearbyDrivers={cars} centerKey={picked || `all-${cars.length ? 1 : 0}`} style={StyleSheet.absoluteFill} />
        <View style={styles.mapBadge} pointerEvents="none">
          <MaterialCommunityIcons name="car" size={15} color={Colors.primary} />
          <Text style={styles.mapBadgeText}>{cars.length} {t("cars online")}</Text>
        </View>
        {selected ? (
          <TouchableOpacity onPress={() => setPicked("")} style={styles.allBtn} accessibilityRole="button" testID="admin-live-all">
            <MaterialCommunityIcons name="arrow-expand-all" size={16} color={Colors.primary} />
            <Text style={styles.allText}>{t("All cars")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={[styles.panel, panelOpen ? styles.panelOpen : null]}>
        <TouchableOpacity onPress={togglePanel} activeOpacity={0.9} accessibilityRole="button" accessibilityState={{ expanded: panelOpen }} accessibilityLabel={panelOpen ? t("Close panel") : t("Open panel")} testID="admin-live-panel-toggle">
          <View style={styles.handle}>
            <View style={styles.handleBar} />
            <MaterialCommunityIcons name={panelOpen ? "chevron-double-down" : "chevron-double-up"} size={22} color={Colors.accent} />
          </View>
          {panelOpen ? (
            <SummaryBand items={[
              { value: stats.onlineDrivers ?? 0, label: t("Online drivers") },
              { value: active.length, label: t("Active trips") },
              { value: stats.offlineDrivers ?? 0, label: t("Offline drivers") },
            ]} />
          ) : <Text style={styles.handleText} keepColor>{active.length} {t("Active trips")} · {t("Tap to open")}</Text>}
        </TouchableOpacity>

        {panelOpen ? (
          loading ? <BrandLoader /> : (
            <FlatList
              data={paged.rows}
              keyExtractor={idOf}
              contentContainerStyle={styles.list}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[Colors.primary]} />}
              ListEmptyComponent={<Empty icon="car-off" title={t("No active trips")} sub={t("Trips in progress will appear here.")} />}
              ListFooterComponent={<Pager paged={paged} />}
              renderItem={({ item }) => {
                const on = idOf(item) === picked;
                return (
                  <TouchableOpacity style={[styles.card, on && styles.cardOn]} onPress={() => showTrip(idOf(item))} activeOpacity={0.85} testID={`admin-live-${idOf(item)}`}>
                    <View style={styles.cardTop}>
                      <StatusPill status={item.status} />
                      <Text style={styles.fare}>{Number(item.fare || 0).toLocaleString()} RWF</Text>
                    </View>
                    <Text style={styles.route} numberOfLines={1}>{item.pickup?.address || t("Pickup")} → {item.dropoff?.address || t("Destination")}</Text>
                    <View style={styles.cardFoot}>
                      <Text style={styles.meta} numberOfLines={1}>{item.driver?.name || t("Driver unassigned")}{item.assignedPlateNumber ? ` · ${item.assignedPlateNumber}` : ""} · {item.passenger?.name || t("Passenger")}</Text>
                      <MaterialCommunityIcons name="map-search-outline" size={18} color={Colors.primary} />
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F4F6F7" },
  topSafe: { backgroundColor: Colors.primaryDark },
  mapWrap: { flex: 1, backgroundColor: "#EEF1F3", minHeight: 160 },
  mapHidden: { flex: 0, minHeight: 0, height: 0, overflow: "hidden" }, // open panel: the map gives its space to the panel
  mapBadge: { position: "absolute", top: 10, left: 10, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(255,255,255,0.95)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, elevation: 3 },
  mapBadgeText: { fontSize: 12, fontWeight: "800", color: Colors.primary },
  allBtn: { position: "absolute", top: 10, right: 10, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: Colors.white, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, elevation: 3 },
  allText: { fontSize: 12, fontWeight: "800", color: Colors.primary },
  panel: { backgroundColor: Colors.white, borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: "hidden", marginTop: -12, elevation: 8, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: -2 } },
  panelOpen: { flex: 1, marginTop: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  handle: { backgroundColor: Colors.primaryDark, alignItems: "center", paddingTop: 6 },
  handleBar: { width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.35)" },
  handleText: { backgroundColor: Colors.primaryDark, color: "rgba(255,255,255,0.7)", fontSize: 11.5, fontWeight: "700", textAlign: "center", paddingBottom: 8, letterSpacing: 0.3 },
  list: { padding: 12, paddingBottom: 24, width: "100%", maxWidth: 900, alignSelf: "center" },
  card: { backgroundColor: Colors.white, borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: "#E9EDEF" },
  cardOn: { borderColor: Colors.primary, borderWidth: 2 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardFoot: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 },
  fare: { fontSize: 15, fontWeight: "900", color: Colors.textPrimary },
  route: { fontSize: 14, fontWeight: "600", color: Colors.textPrimary, marginTop: 8 },
  meta: { flex: 1, fontSize: 12.5, color: GREY },
});
