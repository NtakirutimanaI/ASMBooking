import React, { useCallback, useState, useMemo } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator,
  FlatList, RefreshControl, TextInput, Alert, SafeAreaView, StatusBar,
} from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { Colors, spacing, radius } from "../../theme/colors";
import { getMyEarnings, requestWithdrawal, getWithdrawals } from "../../services/api";
import { methodLabel } from "../../constants/payments";

const NAVY = "#101C32";
const GREEN = "#16A34A";
const LIGHT_GREEN = "#ECFDF5";
const BACKGROUND = "#F8FAFC";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const WHITE = "#FFFFFF";
const RED = "#DC2626";
const ORANGE = "#D97706";
const LIGHT_ORANGE = "#FEF3C7";
const DARK_ORANGE = "#92400E";
const BLUE = "#2563EB";
const LIGHT_BLUE = "#DBEAFE";
const GRAY = "#94A3B8";
const LIGHT_GRAY = "#F1F5F9";

const MIN_WITHDRAWAL = 1000;

const formatMoney = (value) =>
  value == null ? "--" : `${Number(value).toLocaleString()} RWF`;

const formatDate = (value) => {
  if (!value) return "--";
  try {
    return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  } catch { return "--"; }
};

const formatTime = (value) => {
  if (!value) return "--";
  try {
    return new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  } catch { return "--"; }
};

const STATUS_CONFIG = {
  pending: { label: "Pending", color: ORANGE, bg: LIGHT_ORANGE },
  approved: { label: "Approved", color: GREEN, bg: LIGHT_GREEN },
  rejected: { label: "Rejected", color: RED, bg: "#FEE2E2" },
  paid: { label: "Paid", color: BLUE, bg: LIGHT_BLUE },
  completed: { label: "Completed", color: GREEN, bg: LIGHT_GREEN },
  cancelled: { label: "Cancelled", color: RED, bg: "#FEE2E2" },
  in_progress: { label: "In Progress", color: BLUE, bg: LIGHT_BLUE },
};

export function DriverEarningsScreen({ navigation }) {
  const [data, setData] = useState(null);
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [period, setPeriod] = useState("today");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const load = useCallback(async () => {
    try {
      setError("");
      const [earn, wd] = await Promise.all([
        getMyEarnings(),
        getWithdrawals().catch(() => null),
      ]);
      setData(earn.data || null);
      setWithdrawals(Array.isArray(wd?.data) ? wd.data : []);
    } catch (e) {
      setError(e.message || "Failed to load earnings");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const doWithdraw = async () => {
    const num = Number(amount);
    if (!num || num <= 0) {
      Alert.alert("Invalid amount", "Enter a valid withdrawal amount.");
      return;
    }
    if (num < MIN_WITHDRAWAL) {
      Alert.alert("Minimum withdrawal", `The minimum withdrawal amount is ${formatMoney(MIN_WITHDRAWAL)}.`);
      return;
    }
    setWithdrawing(true);
    try {
      await requestWithdrawal(num, "mobile_money");
      setAmount("");
      Alert.alert("Withdrawal request submitted", "It will be processed by support.");
      load();
    } catch (e) {
      Alert.alert("Failed", e.message || "Could not submit withdrawal");
    } finally { setWithdrawing(false); }
  };

  const periodData = useMemo(() => {
    if (!data) return null;
    switch (period) {
      case "week": return data.week;
      case "month": return data.month;
      case "today":
      default: return data.today;
    }
  }, [data, period]);

  const filteredTransactions = useMemo(() => {
    if (!data || !data.recent) return [];
    return data.recent.filter((t) => {
      const matchesSearch = search === "" ||
        String(t.bookingReference || "").toLowerCase().includes(search.toLowerCase()) ||
        String(t.pickup?.address || "").toLowerCase().includes(search.toLowerCase()) ||
        String(t.dropoff?.address || "").toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter === "all" || String(t.paymentStatus || "").toLowerCase() === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [data, search, statusFilter]);

  const periodLabel = useMemo(() => {
    switch (period) {
      case "week": return "This Week";
      case "month": return "This Month";
      case "today":
      default: return "Today";
    }
  }, [period]);

  const netEarnings = data?.driverNetEarnings ?? 0;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={WHITE} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton} accessibilityLabel="Go back">
          <MaterialCommunityIcons name="chevron-left" size={24} color={NAVY} />
        </TouchableOpacity>
        <Text style={styles.title}>Earnings</Text>
        <View style={{ width: 44 }} />
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <MaterialCommunityIcons name="alert-circle-outline" size={20} color={RED} style={{ marginRight: 8 }} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} colors={[GREEN]} />
        }
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={GREEN} />
          </View>
        ) : data ? (
          <>
            {/* EARNINGS OVERVIEW */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Earnings Overview</Text>
                <View style={styles.periodTabs}>
                  {["today", "week", "month"].map((key) => (
                    <TouchableOpacity
                      key={key}
                      style={[styles.periodTab, period === key && styles.periodTabActive]}
                      onPress={() => setPeriod(key)}
                    >
                      <Text style={[styles.periodTabText, period === key && styles.periodTabTextActive]}>
                        {key === "today" ? "Today" : key === "week" ? "This Week" : "This Month"}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.statsRow}>
                <View style={styles.statCardLarge}>
                  <View style={styles.statIconWrapBlue}>
                    <MaterialCommunityIcons name="cash-multiple" size={20} color={BLUE} />
                  </View>
                  <Text style={styles.statLabel}>Gross Earnings</Text>
                  <Text style={styles.statValueBig}>{formatMoney(periodData?.earnings ?? 0)}</Text>
                  <Text style={styles.statSubtitle}>{periodData?.trips ?? 0} completed trips</Text>
                </View>

                <View style={styles.statCardLarge}>
                  <View style={styles.statIconWrapOrange}>
                    <MaterialCommunityIcons name="wallet-outline" size={20} color={ORANGE} />
                  </View>
                  <Text style={styles.statLabel}>DIRECT RIDE Commission</Text>
                  <Text style={styles.statValueBig}>{formatMoney(data.commission ?? 0)}</Text>
                  <Text style={styles.statSubtitle}>20% platform fee</Text>
                </View>

                <View style={styles.statCardLarge}>
                  <View style={styles.statIconWrapPurple}>
                    <MaterialCommunityIcons name="cash-check" size={20} color="#7C3AED" />
                  </View>
                  <Text style={styles.statLabel}>Net Earnings</Text>
                  <Text style={styles.statValueBig}>{formatMoney(netEarnings)}</Text>
                  <Text style={styles.statSubtitle}>Available balance</Text>
                </View>
              </View>
            </View>

            {/* WITHDRAWAL SECTION */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Withdrawal</Text>
              </View>

              <View style={styles.withdrawCard}>
                <View style={styles.balanceRow}>
                  <Text style={styles.balanceLabel}>Available Balance</Text>
                  <Text style={styles.balanceValue}>{formatMoney(netEarnings)}</Text>
                </View>

                <View style={styles.minWithdrawalRow}>
                  <MaterialCommunityIcons name="information-outline" size={16} color={MUTED} style={{ marginRight: 6 }} />
                  <Text style={styles.minText}>Minimum withdrawal: {formatMoney(MIN_WITHDRAWAL)}</Text>
                </View>

                <View style={styles.withdrawForm}>
                  <TextInput
                    style={styles.input}
                    value={amount}
                    onChangeText={setAmount}
                    placeholder="Enter amount (RWF)"
                    keyboardType="numeric"
                    maxLength={10}
                  />
                  <TouchableOpacity
                    style={[styles.withdrawBtn, withdrawing && { opacity: 0.7 }]}
                    disabled={withdrawing}
                    onPress={doWithdraw}
                  >
                    {withdrawing ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="send-outline" size={18} color="#fff" style={{ marginRight: 8 }} />
                        <Text style={styles.withdrawText}>Request Withdrawal</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>

                <View style={styles.withdrawHistoryHeader}>
                  <Text style={styles.sectionTitle}>Withdrawal History</Text>
                </View>

                {(withdrawals || []).length === 0 ? (
                  <View style={styles.emptyState}>
                    <MaterialCommunityIcons name="cash-remove" size={40} color={GRAY} />
                    <Text style={styles.emptyTitle}>No withdrawal requests</Text>
                    <Text style={styles.emptySubtitle}>Request a withdrawal to see it here.</Text>
                  </View>
                ) : (
                  <FlatList
                    data={withdrawals}
                    keyExtractor={(item) => String(item._id || item.id)}
                    renderItem={({ item }) => {
                      const cfg = STATUS_CONFIG[String(item.status || "pending").toLowerCase()] || STATUS_CONFIG.pending;
                      return (
                        <View key={String(item._id || item.id)} style={styles.wdRow}>
                          <View style={styles.wdInfo}>
                            <Text style={styles.wdAmount}>{formatMoney(item.amount)}</Text>
                            <Text style={styles.wdDate}>{formatDate(item.createdAt)}</Text>
                          </View>
                          <View style={styles.wdStatusWrap}>
                            <View style={[styles.wdStatusBadge, { backgroundColor: cfg.bg }]}>
                              <Text style={[styles.wdStatusText, { color: cfg.color }]}>{cfg.label}</Text>
                            </View>
                          </View>
                        </View>
                      );
                    }}
                  />
                )}
              </View>
            </View>

            {/* TRANSACTION HISTORY */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View>
                  <Text style={styles.sectionTitle}>Transaction History</Text>
                  <Text style={styles.sectionSubtitle}>Completed trips and earnings breakdown</Text>
                </View>
              </View>

              <View style={styles.transactionFilters}>
                <View style={styles.searchWrap}>
                  <MaterialCommunityIcons name="magnify" size={18} color={MUTED} style={{ marginRight: 8 }} />
                  <TextInput
                    style={styles.searchInput}
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Search booking reference, pickup or destination..."
                  />
                </View>

                <View style={styles.statusFilterWrap}>
                  <Text style={styles.filterLabel}>Status</Text>
                  <View style={styles.statusFilterRow}>
                    {[
                      { key: "all", label: "All" },
                      { key: "pending", label: "Pending" },
                      { key: "completed", label: "Completed" },
                      { key: "cancelled", label: "Cancelled" },
                    ].map((s) => (
                      <TouchableOpacity
                        key={s.key}
                        style={[styles.statusFilterChip, statusFilter === s.key && styles.statusFilterChipActive]}
                        onPress={() => setStatusFilter(s.key)}
                      >
                        <Text style={[styles.statusFilterChipText, statusFilter === s.key && styles.statusFilterChipTextActive]}>
                          {s.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>

              {(filteredTransactions || []).length === 0 ? (
                <View style={styles.emptyState}>
                  <MaterialCommunityIcons name="map-marker-remove" size={40} color={GRAY} />
                  <Text style={styles.emptyTitle}>No transactions found</Text>
                  <Text style={styles.emptySubtitle}>
                    {search || statusFilter !== "all"
                      ? "Try adjusting your search or filter."
                      : "Your completed trips will appear here."}
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={filteredTransactions}
                  keyExtractor={(item) => String(item.id || item._id)}
                  contentContainerStyle={{ paddingBottom: 20 }}
                  renderItem={({ item }) => {
                    const paymentCfg = STATUS_CONFIG[String(item.paymentStatus || "pending").toLowerCase()] || STATUS_CONFIG.pending;
                    const commission = Math.round(Number(item.fare || 0) * 0.2);
                    const net = Number(item.fare || 0) - commission;
                    return (
                      <View key={String(item.id || item._id)} style={styles.transactionRow}>
                        <View style={styles.transactionInfo}>
                          <View style={styles.transactionRefWrap}>
                            <Text style={styles.transactionRef}>#{item.bookingReference}</Text>
                            <Text style={styles.transactionDate}>
                              {formatDate(item.rideEndTime || item.createdAt)} � {formatTime(item.rideEndTime || item.createdAt)}
                            </Text>
                          </View>
                          <View style={styles.transactionRoute}>
                            <Text style={styles.transactionPickup}>{item.pickup?.address || "Pickup location"}</Text>
                            <View style={styles.transactionArrow}>
                              <MaterialCommunityIcons name="arrow-right" size={14} color={GRAY} />
                            </View>
                            <Text style={styles.transactionDropoff}>{item.dropoff?.address || "Destination"}</Text>
                          </View>
                          <View style={styles.transactionMetaRow}>
                            <View style={[styles.paymentBadge, { backgroundColor: paymentCfg.bg }]}>
                              <Text style={[styles.paymentBadgeText, { color: paymentCfg.color }]}>{paymentCfg.label}</Text>
                            </View>
                            <Text style={styles.paymentMethod}>
                              {methodLabel(item.paymentMethod || "cash")}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.transactionAmounts}>
                          <View style={styles.amountColumn}>
                            <Text style={styles.amountLabel}>Gross Fare</Text>
                            <Text style={styles.amountValue}>{formatMoney(item.fare)}</Text>
                          </View>
                          <View style={styles.amountColumn}>
                            <Text style={styles.amountLabel}>Commission</Text>
                            <Text style={styles.amountValueDeducted}>{`-${formatMoney(commission)}`}</Text>
                          </View>
                          <View style={styles.amountColumn}>
                            <Text style={styles.amountLabel}>Net to Driver</Text>
                            <Text style={styles.amountValueNet}>{formatMoney(net)}</Text>
                          </View>
                        </View>
                      </View>
                    );
                  }}
                />
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.md,
    backgroundColor: WHITE,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },

  backButton: {
    padding: 6,
  },

  title: {
    fontSize: 18,
    fontWeight: "800",
    color: NAVY,
    fontFamily: "sans-serif",
  },

  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEE2E2",
    borderRadius: radius.md,
    padding: spacing.md,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: "#FECACA",
  },

  errorText: {
    color: RED,
    fontWeight: "700",
    fontSize: 13,
    fontFamily: "sans-serif",
  },

  scrollContent: {
    padding: spacing.md,
    paddingBottom: 40,
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  section: {
    marginBottom: 16,
  },

  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },

  sectionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: NAVY,
    fontFamily: "sans-serif",
  },

  sectionSubtitle: {
    fontSize: 11,
    color: MUTED,
    fontFamily: "sans-serif",
    marginTop: 2,
  },

  periodTabs: {
    flexDirection: "row",
    backgroundColor: LIGHT_GRAY,
    borderRadius: radius.md,
    padding: 4,
    marginTop: 8,
  },

  periodTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: radius.sm,
  },

  periodTabActive: {
    backgroundColor: WHITE,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
    borderWidth: 1,
    borderColor: BORDER,
  },

  periodTabText: {
    fontSize: 11,
    color: MUTED,
    fontWeight: "700",
    fontFamily: "sans-serif",
  },

  periodTabTextActive: {
    color: GREEN,
  },

  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  statCardLarge: {
    flex: 1,
    minWidth: "48%",
    backgroundColor: WHITE,
    borderRadius: radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },

  statIconWrapBlue: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: LIGHT_BLUE,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },

  statIconWrapOrange: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: LIGHT_ORANGE,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },

  statIconWrapPurple: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#EDE9FE",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },

  statLabel: {
    fontSize: 10,
    color: MUTED,
    fontWeight: "700",
    fontFamily: "sans-serif",
    marginBottom: 4,
  },

  statValueBig: {
    fontSize: 17,
    fontWeight: "900",
    color: NAVY,
    fontFamily: "sans-serif",
    marginBottom: 2,
  },

  statSubtitle: {
    fontSize: 9,
    color: GRAY,
    fontFamily: "sans-serif",
  },

  withdrawCard: {
    backgroundColor: WHITE,
    borderRadius: radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: BORDER,
  },

  balanceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },

  balanceLabel: {
    fontSize: 11,
    color: MUTED,
    fontWeight: "700",
    fontFamily: "sans-serif",
  },

  balanceValue: {
    fontSize: 20,
    fontWeight: "900",
    color: NAVY,
    fontFamily: "sans-serif",
  },

  minWithdrawalRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },

  minText: {
    fontSize: 10,
    color: MUTED,
    fontFamily: "sans-serif",
  },

  withdrawForm: {
    flexDirection: "column",
    gap: 10,
    marginBottom: 16,
  },

  input: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: radius.md,
    padding: 12,
    color: NAVY,
    backgroundColor: WHITE,
    fontSize: 13,
    fontFamily: "sans-serif",
  },

  withdrawBtn: {
    backgroundColor: GREEN,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    paddingVertical: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },

  withdrawText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 13,
    fontFamily: "sans-serif",
  },

  withdrawHistoryHeader: {
    marginTop: 16,
  },

  wdRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },

  wdInfo: {
    flex: 1,
  },

  wdAmount: {
    fontSize: 13,
    fontWeight: "800",
    color: NAVY,
    fontFamily: "sans-serif",
  },

  wdDate: {
    fontSize: 10,
    color: MUTED,
    fontFamily: "sans-serif",
  },

  wdStatusWrap: {
    alignItems: "flex-end",
  },

  wdStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },

  wdStatusText: {
    fontSize: 10,
    fontWeight: "800",
    fontFamily: "sans-serif",
  },

  transactionFilters: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },

  searchWrap: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    height: 40,
  },

  searchInput: {
    flex: 1,
    fontSize: 12,
    color: NAVY,
    fontFamily: "sans-serif",
  },

  statusFilterWrap: {
    flex: 1,
  },

  filterLabel: {
    fontSize: 10,
    color: MUTED,
    fontWeight: "700",
    fontFamily: "sans-serif",
    marginBottom: 6,
  },

  statusFilterRow: {
    flexDirection: "row",
    gap: 6,
  },

  statusFilterChip: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: radius.sm,
  },

  statusFilterChipActive: {
    backgroundColor: LIGHT_BLUE,
    borderColor: BLUE,
  },

  statusFilterChipText: {
    fontSize: 10,
    color: MUTED,
    fontWeight: "700",
    fontFamily: "sans-serif",
  },

  statusFilterChipTextActive: {
    color: BLUE,
  },

  transactionRow: {
    backgroundColor: WHITE,
    padding: 12,
    borderRadius: radius.md,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: BORDER,
  },

  transactionInfo: {
    flex: 1,
    marginRight: 8,
  },

  transactionRefWrap: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },

  transactionRef: {
    fontSize: 13,
    fontWeight: "900",
    color: NAVY,
    fontFamily: "sans-serif",
  },

  transactionDate: {
    fontSize: 10,
    color: MUTED,
    fontFamily: "sans-serif",
  },

  transactionRoute: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },

  transactionPickup: {
    fontSize: 12,
    fontWeight: "800",
    color: NAVY,
    fontFamily: "sans-serif",
    flex: 1,
  },

  transactionArrow: {
    marginHorizontal: 4,
  },

  transactionDropoff: {
    fontSize: 12,
    fontWeight: "800",
    color: NAVY,
    fontFamily: "sans-serif",
    flex: 1,
  },

  transactionMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },

  paymentBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },

  paymentBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    fontFamily: "sans-serif",
  },

  paymentMethod: {
    fontSize: 10,
    color: MUTED,
    fontWeight: "600",
    fontFamily: "sans-serif",
  },

  transactionAmounts: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: LIGHT_GRAY,
  },

  amountColumn: {
    alignItems: "center",
  },

  amountLabel: {
    fontSize: 9,
    color: MUTED,
    fontWeight: "700",
    fontFamily: "sans-serif",
    marginBottom: 2,
  },

  amountValue: {
    fontSize: 12,
    fontWeight: "900",
    color: NAVY,
    fontFamily: "sans-serif",
  },

  amountValueDeducted: {
    fontSize: 12,
    fontWeight: "900",
    color: ORANGE,
    fontFamily: "sans-serif",
  },

  amountValueNet: {
    fontSize: 12,
    fontWeight: "900",
    color: GREEN,
    fontFamily: "sans-serif",
  },

  emptyState: {
    alignItems: "center",
    paddingVertical: 40,
  },

  emptyTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: NAVY,
    fontFamily: "sans-serif",
    marginTop: 10,
  },

  emptySubtitle: {
    fontSize: 11,
    color: MUTED,
    fontFamily: "sans-serif",
    textAlign: "center",
    marginTop: 4,
  },
});
