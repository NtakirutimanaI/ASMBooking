import React, { useCallback, useState, useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl, TextInput, Alert } from "../../ui/native";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "../../ui/icons";
import { PageHeader, SummaryBand } from "../../components/ui/Kit";
import { useLanguage } from "../../components/LanguageContext";
import { Colors, spacing, radius } from "../../theme/colors";
import { getMyEarnings, requestWithdrawal, getWithdrawals, getDriverMoney } from "../../services/api";
import { DriverWalletCard } from "../../components/DriverWalletCard";
import { methodLabel } from "../../constants/payments";
import { Pager, usePaged } from "../../components/Pager";
import { BrandLoader } from "../../components/BrandLoader";

const NAVY = "#003D50";
const GREEN = "#00566C";
const LIGHT_GREEN = "#E0F0F4";
const BACKGROUND = "#F5F6F7";
const MUTED = "#7A868C";
const BORDER = "#ECEEEF";
const WHITE = "#FFFFFF";
const RED = "#DC2626";
const ORANGE = "#C99A22";
const LIGHT_ORANGE = "#FEF3C7";
const BLUE = "#00708A";
const LIGHT_BLUE = "#E0F0F4";
const GRAY = "#94A3B8";
const LIGHT_GRAY = "#F1F5F9";

const DEFAULT_MIN_WITHDRAWAL = 1000; // the real minimum is set by DIRECT RIDE (sent with the earnings)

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

// Payment status of a trip, grouped for the Transaction History filter.
// "processing" (a mobile-money payment still being confirmed) counts as pending.
const paymentGroup = (status) => {
  const s = String(status || "pending").toLowerCase();
  if (s === "paid") return "paid";
  if (s === "failed") return "failed";
  return "pending";
};

const PAYMENT_STATUS = {
  paid: { label: "Paid", color: GREEN, bg: LIGHT_GREEN, icon: "check-circle-outline" },
  pending: { label: "Pending", color: ORANGE, bg: LIGHT_ORANGE, icon: "clock-outline" },
  processing: { label: "Processing", color: BLUE, bg: LIGHT_BLUE, icon: "progress-clock" },
  failed: { label: "Failed", color: RED, bg: "#FEE2E2", icon: "alert-circle-outline" },
};

const TX_FILTERS = [
  { key: "all", label: "All" },
  { key: "paid", label: "Paid" },
  { key: "pending", label: "Pending" },
  { key: "failed", label: "Failed" },
];

// Amounts come from the server (commission is set there); the local fallback only covers older responses.
const tripAmounts = (t) => {
  const fare = Number(t.fare || 0);
  const commission = t.commission != null ? Number(t.commission) : Math.round(fare * 0.2);
  const net = t.netEarnings != null ? Number(t.netEarnings) : fare - commission;
  return { fare, commission, net };
};

const methodIcon = (m) => (String(m || "cash") === "cash" ? "cash" : String(m) === "wallet" ? "wallet-outline" : "cellphone");


// One page of rows (at most 20) drawn inside the screen's ScrollView. A FlatList here would be a
// virtualized list nested in a ScrollView, which React Native warns about and can break scrolling.
function StaticList({ data = [], renderItem, keyExtractor, ListFooterComponent, contentContainerStyle }) {
  return (
    <View style={contentContainerStyle}>
      {data.map((item, index) => (
        <React.Fragment key={keyExtractor ? keyExtractor(item, index) : index}>{renderItem({ item, index })}</React.Fragment>
      ))}
      {ListFooterComponent || null}
    </View>
  );
}

export function DriverEarningsScreen({ navigation }) {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [withdrawals, setWithdrawals] = useState([]);
  const [walletData, setWalletData] = useState(null);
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
      const [earn, wd, wallet] = await Promise.all([
        getMyEarnings(),
        getWithdrawals().catch(() => null),
        getDriverMoney().catch(() => null),
      ]);
      setWalletData(wallet?.data || null);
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

  const MIN_WITHDRAWAL = Number(data?.minWithdrawal ?? walletData?.split?.minWithdrawal ?? DEFAULT_MIN_WITHDRAWAL);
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

  // Trips that match the search box (before the payment-status filter), so each chip can show its count.
  const searchedTransactions = useMemo(() => {
    const list = Array.isArray(data?.recent) ? data.recent : [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((t) =>
      [t.bookingReference, t.pickup?.address, t.dropoff?.address, methodLabel(t.paymentMethod || "cash")]
        .some((v) => String(v || "").toLowerCase().includes(q)));
  }, [data, search]);

  const txCounts = useMemo(() => {
    const c = { all: searchedTransactions.length, paid: 0, pending: 0, failed: 0 };
    searchedTransactions.forEach((t) => { c[paymentGroup(t.paymentStatus)] += 1; });
    return c;
  }, [searchedTransactions]);

  const filteredTransactions = useMemo(
    () => (statusFilter === "all" ? searchedTransactions : searchedTransactions.filter((t) => paymentGroup(t.paymentStatus) === statusFilter)),
    [searchedTransactions, statusFilter],
  );

  const filteredNet = useMemo(() => filteredTransactions.reduce((s, t) => s + tripAmounts(t).net, 0), [filteredTransactions]);

  const periodLabel = useMemo(() => {
    switch (period) {
      case "week": return "This Week";
      case "month": return "This Month";
      case "today":
      default: return "Today";
    }
  }, [period]);

  const netEarnings = data?.driverNetEarnings ?? 0;

  const pagedWithdrawals = usePaged(withdrawals, { size: 5 });
  const pagedTrips = usePaged(filteredTransactions, { resetKey: `${search}|${statusFilter}|${period}` });
  return (
    <View style={styles.container}>
      <PageHeader title={t("Earnings")} menu />
      {data ? (
        <SummaryBand items={[
          { value: Math.round(Number(data.today?.earnings || 0)).toLocaleString(), label: t("Today RWF") },
          { value: Math.round(Number(data.week?.earnings || 0)).toLocaleString(), label: t("This week") },
          { value: Math.round(Number(data.month?.earnings || 0)).toLocaleString(), label: t("This month") },
          { value: Math.round(Number(data.driverNetEarnings || 0)).toLocaleString(), label: t("Net RWF") },
        ]} />
      ) : null}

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
<BrandLoader />
        ) : data ? (
          <>
            {/* WALLET AND DEBT */}
            <View style={styles.section}>
              <DriverWalletCard data={walletData} onChanged={load} />
            </View>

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
                  <Text style={styles.statSubtitle}>{walletData?.split ? `${100 - walletData.split.driverPercent}% ${t("platform share")}` : t("Platform share")}</Text>
                </View>

                <View style={styles.statCardLarge}>
                  <View style={styles.statIconWrapPurple}>
                    <MaterialCommunityIcons name="cash-check" size={20} color="#003D50" />
                  </View>
                  <Text style={styles.statLabel}>Net Earnings</Text>
                  <Text style={styles.statValueBig}>{formatMoney(netEarnings)}</Text>
                  <Text style={styles.statSubtitle}>{t("Your share")}</Text>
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
                  <Text style={styles.balanceLabel}>{t("Wallet balance")}</Text>
                  <Text style={styles.balanceValue}>{formatMoney(walletData?.walletBalance ?? 0)}</Text>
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
                  <StaticList
                    data={pagedWithdrawals.rows}
                    ListFooterComponent={<Pager paged={pagedWithdrawals} />}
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
            <View style={styles.section} testID="tx-history">
              <View style={styles.sectionHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>Transaction History</Text>
                  <Text style={styles.sectionSubtitle}>Completed trips and earnings breakdown</Text>
                </View>
              </View>

              <View style={styles.txSearchWrap}>
                <MaterialCommunityIcons name="magnify" size={18} color={MUTED} />
                <TextInput
                  style={styles.txSearchInput}
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Search reference or place"
                  placeholderTextColor={GRAY}
                  autoCorrect={false}
                  testID="tx-search"
                />
                {search ? (
                  <TouchableOpacity onPress={() => setSearch("")} accessibilityLabel="Clear search" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <MaterialCommunityIcons name="close-circle" size={18} color={GRAY} />
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.txChipRow}>
                {TX_FILTERS.map((f) => {
                  const active = statusFilter === f.key;
                  return (
                    <TouchableOpacity
                      key={f.key}
                      style={[styles.txChip, active && styles.txChipActive]}
                      onPress={() => setStatusFilter(f.key)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      testID={`tx-filter-${f.key}`}
                    >
                      <Text style={[styles.txChipText, active && styles.txChipTextActive]}>{f.label}</Text>
                      <View style={[styles.txChipCount, active && styles.txChipCountActive]}>
                        <Text style={[styles.txChipCountText, active && styles.txChipCountTextActive]}>{txCounts[f.key]}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {filteredTransactions.length > 0 ? (
                <View style={styles.txSummary} testID="tx-summary">
                  <Text style={styles.txSummaryText}>
                    {filteredTransactions.length === 1 ? "1 trip" : `${filteredTransactions.length} trips`}
                  </Text>
                  <Text style={styles.txSummaryNet}>{`Net ${formatMoney(filteredNet)}`}</Text>
                </View>
              ) : null}

              {filteredTransactions.length === 0 ? (
                <View style={styles.emptyState}>
                  <MaterialCommunityIcons name="receipt-text-outline" size={40} color={GRAY} />
                  <Text style={styles.emptyTitle}>No transactions found</Text>
                  <Text style={styles.emptySubtitle}>
                    {search || statusFilter !== "all"
                      ? "Try adjusting your search or filter."
                      : "Your completed trips will appear here."}
                  </Text>
                </View>
              ) : (
                <StaticList
                  data={pagedTrips.rows}
                  ListFooterComponent={<Pager paged={pagedTrips} />}
                  keyExtractor={(item) => String(item.id || item._id)}
                  contentContainerStyle={{ paddingBottom: 20 }}
                  renderItem={({ item }) => {
                    const pay = PAYMENT_STATUS[String(item.paymentStatus || "pending").toLowerCase()] || PAYMENT_STATUS.pending;
                    const { fare, commission, net } = tripAmounts(item);
                    const when = item.rideEndTime || item.createdAt;
                    return (
                      <View style={styles.txCard} testID="tx-row">
                        <View style={styles.txTopRow}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.txRef} numberOfLines={1}>#{item.bookingReference}</Text>
                            <Text style={styles.txDate}>{formatDate(when)} · {formatTime(when)}</Text>
                          </View>
                          <View style={[styles.txBadge, { backgroundColor: pay.bg }]}>
                            <MaterialCommunityIcons name={pay.icon} size={12} color={pay.color} />
                            <Text style={[styles.txBadgeText, { color: pay.color }]}>{pay.label}</Text>
                          </View>
                        </View>

                        <View style={styles.txRoute}>
                          <View style={styles.txRouteRail}>
                            <View style={[styles.txDot, { backgroundColor: GREEN }]} />
                            <View style={styles.txRailLine} />
                            <View style={[styles.txDot, { backgroundColor: RED }]} />
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.txPlace} numberOfLines={2}>{item.pickup?.address || "Pickup location"}</Text>
                            <Text style={[styles.txPlace, { marginTop: 8 }]} numberOfLines={2}>{item.dropoff?.address || "Destination"}</Text>
                          </View>
                        </View>

                        <View style={styles.txMethod}>
                          <MaterialCommunityIcons name={methodIcon(item.paymentMethod)} size={14} color={MUTED} />
                          <Text style={styles.txMethodText}>{methodLabel(item.paymentMethod || "cash")}</Text>
                        </View>

                        <View style={styles.txAmounts}>
                          <View style={styles.txAmountCol}>
                            <Text style={styles.amountLabel}>Gross fare</Text>
                            <Text style={styles.amountValue} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(fare)}</Text>
                          </View>
                          <View style={[styles.txAmountCol, styles.txAmountMid]}>
                            <Text style={styles.amountLabel}>Commission</Text>
                            <Text style={styles.amountValueDeducted} numberOfLines={1} adjustsFontSizeToFit>-{formatMoney(commission)}</Text>
                          </View>
                          <View style={[styles.txAmountCol, { alignItems: "flex-end" }]}>
                            <Text style={styles.amountLabel}>Net to you</Text>
                            <Text style={styles.amountValueNet} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(net)}</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: BACKGROUND,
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
    backgroundColor: "#E0F0F4",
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

  txSearchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 44,
  },

  txSearchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    color: NAVY,
    fontFamily: "sans-serif",
    paddingVertical: 0,
  },

  txChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingVertical: 12,
  },

  txChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingLeft: 10,
    paddingRight: 5,
    height: 32,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
  },

  txChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },

  txChipText: {
    fontSize: 11.5,
    color: NAVY,
    fontWeight: "700",
    fontFamily: "sans-serif",
  },

  txChipTextActive: {
    color: WHITE,
  },

  txChipCount: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: LIGHT_GRAY,
    alignItems: "center",
    justifyContent: "center",
  },

  txChipCountActive: {
    backgroundColor: "rgba(255,255,255,0.22)",
  },

  txChipCountText: {
    fontSize: 11,
    fontWeight: "800",
    color: MUTED,
    fontFamily: "sans-serif",
  },

  txChipCountTextActive: {
    color: WHITE,
  },

  txSummary: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    paddingHorizontal: 2,
  },

  txSummaryText: {
    fontSize: 12,
    color: MUTED,
    fontWeight: "700",
    fontFamily: "sans-serif",
  },

  txSummaryNet: {
    fontSize: 12,
    color: GREEN,
    fontWeight: "800",
    fontFamily: "sans-serif",
  },

  txCard: {
    backgroundColor: WHITE,
    padding: 14,
    borderRadius: radius.md,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: BORDER,
  },

  txTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },

  txRef: {
    fontSize: 14,
    fontWeight: "900",
    color: NAVY,
    fontFamily: "sans-serif",
  },

  txDate: {
    fontSize: 11,
    color: MUTED,
    fontFamily: "sans-serif",
    marginTop: 2,
  },

  txBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },

  txBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    fontFamily: "sans-serif",
  },

  txRoute: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    padding: 10,
    backgroundColor: LIGHT_GRAY,
    borderRadius: radius.sm,
  },

  txRouteRail: {
    alignItems: "center",
    paddingTop: 5,
    paddingBottom: 5,
  },

  txDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },

  txRailLine: {
    flex: 1,
    width: 2,
    minHeight: 14,
    backgroundColor: BORDER,
    marginVertical: 3,
  },

  txPlace: {
    fontSize: 12.5,
    fontWeight: "700",
    color: NAVY,
    fontFamily: "sans-serif",
    lineHeight: 17,
  },

  txMethod: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
  },

  txMethodText: {
    fontSize: 12,
    color: MUTED,
    fontWeight: "600",
    fontFamily: "sans-serif",
  },

  txAmounts: {
    flexDirection: "row",
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: LIGHT_GRAY,
  },

  txAmountCol: {
    flex: 1,
    minWidth: 0,
  },

  txAmountMid: {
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
