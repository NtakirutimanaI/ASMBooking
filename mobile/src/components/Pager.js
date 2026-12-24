import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "../ui/native";
import MaterialCommunityIcons from "../ui/icons";
import { Colors } from "../theme/colors";

export const PAGE_SIZES = [5, 10, 15, 20];

// usePaged(list, { size, resetKey }): one page of `list`. Back to page 1 when resetKey
// (filters, search, tabs) or the page size changes; never points past the last page.
export function usePaged(list, { size = 10, resetKey } = {}) {
  const items = Array.isArray(list) ? list : [];
  const [pageSize, setPageSize] = useState(size);
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [resetKey, pageSize]);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages);
  const rows = useMemo(() => items.slice((current - 1) * pageSize, current * pageSize), [items, current, pageSize]);
  return { rows, page: current, pages, pageSize, setPage, setPageSize, total: items.length };
}

// Pager: rows per page (5/10/15/20), "from–to / total" and previous / next. Hidden for an empty list.
export function Pager({ paged, style }) {
  if (!paged || !paged.total) return null;
  const { page, pages, pageSize, setPage, setPageSize, total } = paged;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const canPrev = page > 1;
  const canNext = page < pages;
  return (
    <View style={[styles.wrap, style]} testID="pager">
      <View style={styles.sizes}>
        <Text style={styles.label}>Rows</Text>
        {PAGE_SIZES.map((n) => (
          <TouchableOpacity
            key={n}
            testID={`pager-size-${n}`}
            onPress={() => setPageSize(n)}
            style={[styles.size, pageSize === n && styles.sizeOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: pageSize === n }}
            accessibilityLabel={`${n} rows per page`}
          >
            <Text style={[styles.sizeText, pageSize === n && styles.sizeTextOn]}>{n}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.nav}>
        <Text style={styles.count} testID="pager-count">{from}–{to} / {total}</Text>
        <TouchableOpacity testID="pager-prev" disabled={!canPrev} onPress={() => setPage(page - 1)} style={[styles.arrow, !canPrev && styles.off]} accessibilityRole="button" accessibilityLabel="Previous page">
          <MaterialCommunityIcons name="chevron-left" size={20} color={Colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity testID="pager-next" disabled={!canNext} onPress={() => setPage(page + 1)} style={[styles.arrow, !canNext && styles.off]} accessibilityRole="button" accessibilityLabel="Next page">
          <MaterialCommunityIcons name="chevron-right" size={20} color={Colors.primary} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 10 },
  sizes: { flexDirection: "row", alignItems: "center", gap: 4 },
  label: { fontSize: 11.5, color: Colors.textSecondary, marginRight: 2 },
  size: { minWidth: 30, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, alignItems: "center" },
  sizeOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  sizeText: { fontSize: 11.5, fontWeight: "700", color: Colors.textSecondary },
  sizeTextOn: { color: Colors.white },
  nav: { flexDirection: "row", alignItems: "center", gap: 6 },
  count: { fontSize: 11.5, color: Colors.textSecondary, fontWeight: "600" },
  arrow: { width: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, alignItems: "center", justifyContent: "center" },
  off: { opacity: 0.35 },
});
