import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  FlatList,
  Alert,
} from 'react-native';

const GREEN = '#159447';
const DARK = '#17352A';
const LIGHT_GREEN = '#EAF7EF';
const MUTED = '#718078';

export const adminModules = {
  liveMap: {
    title: 'Live Map & Tracking',
    subtitle: 'Monitor drivers and active rides',
    stats: [
      { label: 'Online Drivers', value: '128' },
      { label: 'Active Trips', value: '46' },
      { label: 'Available', value: '82' },
    ],
    records: [
      { id: 'DR001', name: 'Jean Claude', detail: 'Toyota Prius • RAB 123A', status: 'On Trip' },
      { id: 'DR002', name: 'Patrick', detail: 'Hyundai Accent • RAC 456B', status: 'Available' },
      { id: 'DR003', name: 'Eric', detail: 'Toyota Corolla • RAD 789C', status: 'On Trip' },
    ],
  },

  passengers: {
    title: 'Passenger Management',
    subtitle: 'Manage registered customers',
    stats: [
      { label: 'Total Passengers', value: '2,450' },
      { label: 'Active', value: '2,180' },
      { label: 'Suspended', value: '12' },
    ],
    records: [
      { id: 'P001', name: 'Alice Uwase', detail: 'alice@email.com • 078XXXXXX', status: 'Active' },
      { id: 'P002', name: 'David Mugisha', detail: 'david@email.com • 072XXXXXX', status: 'Active' },
      { id: 'P003', name: 'Peter N.', detail: 'peter@email.com • 073XXXXXX', status: 'Suspended' },
    ],
  },

  drivers: {
    title: 'Drivers & Vehicles',
    subtitle: 'Manage drivers, vehicles and verification',
    stats: [
      { label: 'Total Drivers', value: '350' },
      { label: 'Verified', value: '310' },
      { label: 'Pending', value: '18' },
    ],
    records: [
      { id: 'D001', name: 'Jean Claude', detail: 'Toyota Prius • RAB 123A', status: 'Verified' },
      { id: 'D002', name: 'Patrick', detail: 'Hyundai Accent • RAC 456B', status: 'Pending' },
      { id: 'D003', name: 'Eric', detail: 'Toyota Corolla • RAD 789C', status: 'Verified' },
    ],
  },

  bookings: {
    title: 'Bookings & Trips',
    subtitle: 'Review and manage ride requests',
    stats: [
      { label: 'Total Rides', value: '1,280' },
      { label: 'Ongoing', value: '46' },
      { label: 'Completed', value: '1,190' },
    ],
    records: [
      { id: 'R001', name: 'Ride #DR1024', detail: 'Kigali Heights → Kimironko', status: 'Ongoing' },
      { id: 'R002', name: 'Ride #DR1023', detail: 'Kigali City → Remera', status: 'Completed' },
      { id: 'R003', name: 'Ride #DR1022', detail: 'Kacyiru → Nyarutarama', status: 'Cancelled' },
    ],
  },

  finance: {
    title: 'Payments & Finance',
    subtitle: 'Monitor transactions and platform revenue',
    stats: [
      { label: 'Revenue', value: 'RWF 8.5M' },
      { label: 'Transactions', value: '1,240' },
      { label: 'Pending', value: 'RWF 320K' },
    ],
    records: [
      { id: 'TX001', name: 'Payment #TX001', detail: 'Ride payment • RWF 5,000', status: 'Successful' },
      { id: 'TX002', name: 'Payment #TX002', detail: 'Driver payout • RWF 12,000', status: 'Pending' },
      { id: 'TX003', name: 'Payment #TX003', detail: 'Ride payment • RWF 3,500', status: 'Failed' },
    ],
  },

  promotions: {
    title: 'Pricing & Promotions',
    subtitle: 'Manage fares, commissions and offers',
    stats: [
      { label: 'Active Offers', value: '8' },
      { label: 'Commission', value: '15%' },
      { label: 'Promo Uses', value: '420' },
    ],
    records: [
      { id: 'PR001', name: 'WELCOME20', detail: '20% discount • New passengers', status: 'Active' },
      { id: 'PR002', name: 'WEEKEND10', detail: '10% discount • Weekend rides', status: 'Active' },
      { id: 'PR003', name: 'OLDPROMO', detail: 'Expired promotion', status: 'Expired' },
    ],
  },

  support: {
    title: 'Customer Support',
    subtitle: 'Manage complaints and support requests',
    stats: [
      { label: 'Open Tickets', value: '24' },
      { label: 'In Progress', value: '12' },
      { label: 'Resolved', value: '180' },
    ],
    records: [
      { id: 'S001', name: 'Late driver arrival', detail: 'Passenger: Alice • Today', status: 'Open' },
      { id: 'S002', name: 'Payment issue', detail: 'Passenger: David • Today', status: 'In Progress' },
      { id: 'S003', name: 'Lost item', detail: 'Passenger: Eric • Yesterday', status: 'Resolved' },
    ],
  },

  notifications: {
    title: 'Notifications',
    subtitle: 'Send announcements and system messages',
    stats: [
      { label: 'Sent', value: '1,240' },
      { label: 'Scheduled', value: '5' },
      { label: 'Drafts', value: '3' },
    ],
    records: [
      { id: 'N001', name: 'Service announcement', detail: 'Sent to all passengers', status: 'Sent' },
      { id: 'N002', name: 'Driver update', detail: 'Scheduled for tomorrow', status: 'Scheduled' },
      { id: 'N003', name: 'Weekend promotion', detail: 'Draft notification', status: 'Draft' },
    ],
  },

  reports: {
    title: 'Reports & Analytics',
    subtitle: 'Review platform performance',
    stats: [
      { label: 'Total Rides', value: '12,480' },
      { label: 'Revenue', value: 'RWF 45M' },
      { label: 'Completion', value: '94%' },
    ],
    records: [
      { id: 'RP001', name: 'Daily Ride Report', detail: 'Ride activity and completion', status: 'Available' },
      { id: 'RP002', name: 'Monthly Revenue', detail: 'Payments and commissions', status: 'Available' },
      { id: 'RP003', name: 'Driver Performance', detail: 'Ratings and trip activity', status: 'Available' },
    ],
  },

  security: {
    title: 'Security & Permissions',
    subtitle: 'Manage access and administrative roles',
    stats: [
      { label: 'Admin Users', value: '8' },
      { label: 'Roles', value: '5' },
      { label: 'Alerts', value: '2' },
    ],
    records: [
      { id: 'A001', name: 'System Administrator', detail: 'Full platform access', status: 'Active' },
      { id: 'A002', name: 'Finance Manager', detail: 'Payments and financial reports', status: 'Active' },
      { id: 'A003', name: 'Support Agent', detail: 'Customer support access', status: 'Active' },
    ],
  },

  settings: {
    title: 'System Settings',
    subtitle: 'Configure your DIRECT RIDE platform',
    stats: [
      { label: 'System', value: 'Online' },
      { label: 'Services', value: '12' },
      { label: 'Alerts', value: '0' },
    ],
    records: [
      { id: 'ST001', name: 'General Settings', detail: 'Platform name and configuration', status: 'Manage' },
      { id: 'ST002', name: 'Payment Settings', detail: 'Payment methods and gateways', status: 'Manage' },
      { id: 'ST003', name: 'Ride Settings', detail: 'Ride rules and preferences', status: 'Manage' },
    ],
  },
};

const getStatusColor = (status = '') => {
  const value = status.toLowerCase();

  if (
    ['active', 'verified', 'successful', 'completed', 'resolved',
      'available', 'online', 'sent'].includes(value)
  ) return { bg: '#E5F7EC', text: '#138744' };

  if (
    ['pending', 'ongoing', 'on trip', 'in progress', 'scheduled',
      'open', 'draft'].includes(value)
  ) return { bg: '#FFF4DD', text: '#A96A00' };

  if (['failed', 'cancelled', 'suspended', 'expired'].includes(value)) {
    return { bg: '#FDECEC', text: '#C43D3D' };
  }

  return { bg: '#EEF1EF', text: '#53635A' };
};

export default function AdminModuleScreen({ route, navigation, moduleKey: moduleKeyProp }) {
  const moduleKey = moduleKeyProp || route?.params?.moduleKey || 'passengers';
  const module = adminModules[moduleKey] || adminModules.passengers;

  const [search, setSearch] = useState('');

  const filteredRecords = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return module.records;

    return module.records.filter(item =>
      `${item.id} ${item.name} ${item.detail} ${item.status}`
        .toLowerCase()
        .includes(query)
    );
  }, [search, module]);

  const openRecord = (item) => {
    Alert.alert(
      item.name,
      `${item.detail}\nStatus: ${item.status}`,
      [
        { text: 'Close', style: 'cancel' },
        {
          text: 'View Details',
          onPress: () => {
            console.log('Selected record:', item.id);
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation?.goBack?.()}
        >
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>

        <View style={styles.headerText}>
          <Text style={styles.brand}>DIRECT RIDE</Text>
          <Text style={styles.headerSubtitle}>ADMINISTRATION</Text>
        </View>

        <View style={styles.avatar}>
          <Text style={styles.avatarText}>AD</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Text style={styles.pageTitle}>{module.title}</Text>
        <Text style={styles.pageSubtitle}>{module.subtitle}</Text>

        <View style={styles.statsGrid}>
          {module.stats.map((stat, index) => (
            <View style={styles.statCard} key={index}>
              <Text style={styles.statValue}>{stat.value}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Manage Records</Text>
          <Text style={styles.recordCount}>
            {filteredRecords.length} records
          </Text>
        </View>

        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search records..."
            placeholderTextColor="#91A098"
            value={search}
            onChangeText={setSearch}
          />
        </View>

        <TouchableOpacity
          style={styles.addButton}
          onPress={() =>
            Alert.alert('New Record', 'Connect this button to your create form.')
          }
        >
          <Text style={styles.addButtonText}>＋ Add New</Text>
        </TouchableOpacity>

        {filteredRecords.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No records found</Text>
            <Text style={styles.emptyText}>
              Try another search term.
            </Text>
          </View>
        ) : (
          filteredRecords.map(item => {
            const statusStyle = getStatusColor(item.status);

            return (
              <TouchableOpacity
                key={item.id}
                style={styles.recordCard}
                activeOpacity={0.75}
                onPress={() => openRecord(item)}
              >
                <View style={styles.recordTop}>
                  <View style={styles.recordIcon}>
                    <Text style={styles.recordIconText}>
                      {item.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>

                  <View style={styles.recordInfo}>
                    <Text style={styles.recordName}>{item.name}</Text>
                    <Text style={styles.recordDetail}>{item.detail}</Text>
                    <Text style={styles.recordId}>{item.id}</Text>
                  </View>

                  <View
                    style={[
                      styles.statusBadge,
                      { backgroundColor: statusStyle.bg },
                    ]}
                  >
                    <Text style={{ color: statusStyle.text, fontSize: 10, fontWeight: '700' }}>
                      {item.status}
                    </Text>
                  </View>
                </View>

                <View style={styles.recordFooter}>
                  <Text style={styles.viewDetails}>View Details</Text>
                  <Text style={styles.arrow}>›</Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}

        <Text style={styles.footerText}>
          DIRECT RIDE • Admin Management
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#F5F8F6',
  },
  header: {
    height: 68,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#E9EFEB',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: LIGHT_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: {
    color: GREEN,
    fontSize: 30,
    lineHeight: 34,
  },
  headerText: {
    flex: 1,
    marginLeft: 12,
  },
  brand: {
    fontSize: 16,
    fontWeight: '900',
    color: DARK,
    letterSpacing: 0.5,
  },
  headerSubtitle: {
    fontSize: 9,
    color: MUTED,
    letterSpacing: 1.5,
    marginTop: 2,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 20,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  content: {
    padding: 18,
    paddingBottom: 35,
  },
  pageTitle: {
    fontSize: 23,
    fontWeight: '800',
    color: DARK,
    marginTop: 8,
  },
  pageSubtitle: {
    fontSize: 13,
    color: MUTED,
    marginTop: 5,
    marginBottom: 20,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 27,
  },
  statCard: {
    flex: 1,
    minWidth: '28%',
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E9F0EB',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
    color: GREEN,
  },
  statLabel: {
    color: MUTED,
    fontSize: 10,
    marginTop: 7,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    color: DARK,
    fontSize: 16,
    fontWeight: '800',
  },
  recordCount: {
    color: MUTED,
    fontSize: 11,
  },
  searchBox: {
    height: 48,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5ECE7',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    marginBottom: 12,
  },
  searchIcon: {
    color: GREEN,
    fontSize: 23,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    color: DARK,
    fontSize: 13,
  },
  addButton: {
    alignSelf: 'flex-end',
    backgroundColor: GREEN,
    paddingHorizontal: 17,
    paddingVertical: 11,
    borderRadius: 10,
    marginBottom: 14,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  recordCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 15,
    padding: 14,
    marginBottom: 11,
    borderWidth: 1,
    borderColor: '#E9EFEB',
  },
  recordTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  recordIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: LIGHT_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordIconText: {
    color: GREEN,
    fontWeight: '900',
    fontSize: 17,
  },
  recordInfo: {
    flex: 1,
    marginLeft: 11,
  },
  recordName: {
    color: DARK,
    fontSize: 13,
    fontWeight: '800',
  },
  recordDetail: {
    color: MUTED,
    fontSize: 10,
    marginTop: 4,
  },
  recordId: {
    color: '#9AA69F',
    fontSize: 9,
    marginTop: 4,
  },
  statusBadge: {
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 6,
    marginLeft: 5,
  },
  recordFooter: {
    borderTopWidth: 1,
    borderTopColor: '#F0F3F1',
    marginTop: 13,
    paddingTop: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  viewDetails: {
    color: GREEN,
    fontWeight: '700',
    fontSize: 11,
  },
  arrow: {
    color: GREEN,
    fontSize: 18,
    lineHeight: 18,
  },
  emptyState: {
    backgroundColor: '#FFFFFF',
    padding: 25,
    borderRadius: 15,
    alignItems: 'center',
  },
  emptyTitle: {
    color: DARK,
    fontWeight: '800',
    fontSize: 15,
  },
  emptyText: {
    color: MUTED,
    fontSize: 12,
    marginTop: 6,
  },
  footerText: {
    textAlign: 'center',
    color: '#A0AAA4',
    fontSize: 10,
    marginTop: 25,
  },
});
