import { showAlert } from "@/hooks/alertStore";
import { shortName } from "@/utils/format";
import { groupByLetter } from "@/utils/alphabet";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Alert,
  Modal,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/Avatar";
import { AmountText } from "@/components/AmountText";
import { useApp } from "@/context/AppContext";
import { useTheme } from "@/hooks/useTheme";

export default function MembersScreen() {
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const {
    getGroupById, getMemberById, currentUser,
    members, sendGroupInvite, getGroupPendingInvites,
    getGroupBalances, leaveGroupMember,
  } = useApp();
  const topPad = insets.top;
  const isInviteMode = mode === "invite";
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [sheetMemberId, setSheetMemberId] = useState<string | null>(null);
  const groupForAdmin = getGroupById(String(id));
  const amAdmin = !!groupForAdmin && (groupForAdmin.adminIds ?? []).includes(currentUser.id);
  function removeFromGroup(memberId: string, name: string) {
    if (!groupForAdmin) return;
    const debts = getGroupBalances(groupForAdmin.id).filter(d => d.fromId === memberId || d.toId === memberId);
    if (debts.length > 0) {
      showAlert(
        "Settle up first",
        `${shortName(name)} still has an open balance in this group. They can be removed once it's settled.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Go to Balances", onPress: () => router.navigate({ pathname: "/group/[id]", params: { id: groupForAdmin.id, tab: "balances", tabAt: String(Date.now()) } }) },
        ],
      );
      return;
    }
    showAlert(`Remove ${shortName(name)}?`, "They'll no longer see this group. Past expenses stay.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => leaveGroupMember(groupForAdmin.id, memberId) },
    ]);
  }

  const group = getGroupById(id ?? "");
  if (!group) return null;
  const activeGroupId = group.id;

  const pendingInvites: { id: string; invitedEmail: string; invitedName?: string }[] =
    (group as any).pendingInvites ?? [];

  const memberCount = group.memberIds.length;
  const groupPendingInvites = getGroupPendingInvites(group.id);
  const pendingEmails = new Set(groupPendingInvites.map(invite => invite.invitedEmail.toLowerCase()));
  const memberEmails = new Set(
    group.memberIds
      .map(mid => getMemberById(mid)?.email?.toLowerCase())
      .filter((e): e is string => !!e),
  );
  const myEmail = currentUser.email?.toLowerCase();
  const seenEmails = new Set<string>();
  const availableFriends = members
    // Prefer the copy linked to a real account when the same email appears twice.
    .slice()
    .sort((a, b) => Number(!!(b as { userId?: string }).userId) - Number(!!(a as { userId?: string }).userId))
    .filter(member => {
      const email = member.email?.toLowerCase();
      if (!email || member.isCurrentUser || member.id === currentUser.id || member.isPending) return false;
      if (group.memberIds.includes(member.id) || memberEmails.has(email) || email === myEmail) return false;
      if (seenEmails.has(email)) return false;
      seenEmails.add(email);
      return true;
    });

  function toggleFriend(memberId: string) {
    if (isSending) return;
    setSelectedIds(prev =>
      prev.includes(memberId)
        ? prev.filter(id => id !== memberId)
        : [...prev, memberId],
    );
  }

  function handleInviteSelected() {
    if (isSending || selectedIds.length === 0) return;
    setIsSending(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    availableFriends
      .filter(friend => selectedIds.includes(friend.id) && friend.email)
      .forEach(friend => sendGroupInvite(activeGroupId, friend.email!, friend.name));
    router.back();
  }

  if (isInviteMode) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { paddingTop: topPad + 8, borderBottomColor: colors.border }]}>
          <Pressable
            style={({ pressed }) => [styles.backBtn, { opacity: pressed ? 0.6 : 1 }]}
            onPress={() => router.back()}
            hitSlop={8}
           accessibilityRole="button" accessibilityLabel="Back">
            <Feather name="arrow-left" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Invite members</Text>
            <View style={[styles.countBadge, { backgroundColor: colors.primaryLight }]}>
              <Text style={[styles.countBadgeText, { color: colors.primary }]}>{selectedIds.length}</Text>
            </View>
          </View>
          <View style={styles.backBtn} />
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.inviteList, { paddingBottom: 120 }]}
        >
          <View style={[styles.inviteIntro, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.inviteIntroIcon, { backgroundColor: colors.primaryLight }]}>
              <Feather name="users" size={20} color={colors.primary} />
            </View>
            <View style={styles.inviteIntroCopy}>
              <Text style={[styles.inviteIntroTitle, { color: colors.text }]}>Invite from your friends</Text>
              <Text style={[styles.inviteIntroText, { color: colors.textSecondary }]}>
                Select accepted friends to add to {group.name}.
              </Text>
            </View>
          </View>

          {availableFriends.length > 0 ? (
            <View style={[styles.inviteFriendList, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {availableFriends.map((friend, index) => {
                const isSelected = selectedIds.includes(friend.id);
                const isAlreadyInvited = Boolean(friend.email && pendingEmails.has(friend.email.toLowerCase()));
                return (
                  <Pressable
                    key={friend.id}
                    style={({ pressed }) => [
                      styles.inviteFriendRow,
                      index < availableFriends.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
                      { opacity: pressed && !isAlreadyInvited ? 0.78 : isAlreadyInvited ? 0.55 : 1 },
                    ]}
                    onPress={() => toggleFriend(friend.id)}
                    disabled={isAlreadyInvited}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected, disabled: isAlreadyInvited }}
                  >
                    <Avatar name={friend.name} color={friend.avatarColor} size={44} imageUri={friend.photo} />
                    <View style={styles.inviteFriendInfo}>
                      <Text style={[styles.inviteFriendName, { color: colors.text }]}>{friend.name}</Text>
                      <Text style={[styles.inviteFriendEmail, { color: colors.textSecondary }]}>
                        {isAlreadyInvited ? "Invitation pending" : friend.email}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.inviteCheckbox,
                        {
                          backgroundColor: isSelected ? colors.primary : colors.background,
                          borderColor: isSelected ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      {isSelected && <Feather name="check" size={15} color="#fff" />}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View style={[styles.inviteEmpty, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.inviteEmptyIcon, { backgroundColor: colors.primaryLight }]}>
                <Feather name="user-plus" size={22} color={colors.primary} />
              </View>
              <Text style={[styles.inviteEmptyTitle, { color: colors.text }]}>No friends to invite</Text>
              <Text style={[styles.inviteEmptyText, { color: colors.textSecondary }]}>
                Add accepted friends first, then you can invite them to this group.
              </Text>
            </View>
          )}
        </ScrollView>

        <View style={[styles.actionBar, { borderTopColor: colors.border, backgroundColor: colors.surface, paddingBottom: Platform.OS === "web" ? 20 : insets.bottom + 12 }]}>
          <Pressable
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: selectedIds.length > 0 ? colors.primary : colors.border,
                opacity: pressed || isSending ? 0.75 : 1,
              },
            ]}
            onPress={handleInviteSelected}
            disabled={selectedIds.length === 0 || isSending}
          >
            <Feather name="user-plus" size={16} color="#fff" />
            <Text style={styles.actionBtnText}>
              {isSending ? "Inviting..." : selectedIds.length > 0 ? `Invite ${selectedIds.length} ${selectedIds.length === 1 ? "friend" : "friends"}` : "Select friends"}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 8, borderBottomColor: colors.border }]}>
        <Pressable
          style={({ pressed }) => [styles.backBtn, { opacity: pressed ? 0.6 : 1 }]}
          onPress={() => router.back()}
          hitSlop={8}
         accessibilityRole="button" accessibilityLabel="Back">
          <Feather name="arrow-left" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Members</Text>
          <View style={[styles.countBadge, { backgroundColor: colors.primaryLight }]}>
            <Text style={[styles.countBadgeText, { color: colors.primary }]}>{memberCount}</Text>
          </View>
        </View>
        <View style={styles.backBtn} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        {/* Members */}
        {groupByLetter(
          group.memberIds
            .map(mid => getMemberById(mid))
            .filter((m): m is NonNullable<ReturnType<typeof getMemberById>> => !!m),
          m => m.name,
        ).map(letterGroup => (
          <View key={letterGroup.letter}>
            <Text style={[styles.letterHeading, { color: isDark ? colors.text : "#000000" }]}>{letterGroup.letter}</Text>
        {letterGroup.items.map(m => {
          const mid = m.id;
          const isMe = m.isCurrentUser;

          return (
            <Pressable disabled={isMe}
              key={mid}
              style={({ pressed }) => [
                styles.friendRow,
                {
                  backgroundColor: colors.cardBg,
                  borderColor: colors.border,
                  shadowColor: colors.shadow,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSheetMemberId(mid);
              }}
            >
              <Avatar name={m.name} color={m.avatarColor} size={40} imageUri={m.photo} />
              <View style={styles.friendRowBody}>
                <Text style={[styles.friendRowName, { color: colors.text }]} numberOfLines={1}>
                  {m.name}{isMe ? " (You)" : ""}
                </Text>
                {m.email ? (
                  <Text style={[styles.friendRowMeta, { color: colors.textSecondary }]} numberOfLines={1}>{m.email}</Text>
                ) : null}
              </View>
              {!isMe && <Feather name="chevron-right" size={14} color={colors.textTertiary} />}
            </Pressable>
          );
        })}
          </View>
        ))}

        {/* Pending invites */}
        {pendingInvites.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
              Pending ({pendingInvites.length})
            </Text>
            {pendingInvites.map((inv, idx) => (
              <View
                key={inv.id}
                style={[
                  styles.memberRow,
                  { backgroundColor: colors.cardBg, borderColor: colors.border },
                ]}
              >
                <View style={[styles.pendingAvatar, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <Feather name="clock" size={18} color={colors.textTertiary} />
                </View>
                <View style={styles.memberInfo}>
                  <Text style={[styles.memberName, { color: colors.text }]}>
                    {inv.invitedName ?? inv.invitedEmail.split("@")[0]}
                  </Text>
                  <Text style={[styles.memberBalance, { color: colors.textTertiary }]}>
                    {inv.invitedEmail} · Pending
                  </Text>
                </View>
                <View style={[styles.pendingBadge, { backgroundColor: colors.warningLight ?? "#FFF8E1" }]}>
                  <Text style={[styles.pendingBadgeText, { color: colors.warning ?? "#F59E0B" }]}>Invited</Text>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      {/* Member sheet: what they owe, and removal */}
      {(() => {
        const sm = sheetMemberId ? getMemberById(sheetMemberId) : null;
        if (!sm) return null;
        const debts = getGroupBalances(group.id);
        const owes = debts.filter(d => d.fromId === sm.id).reduce((sum, d) => sum + d.amount, 0);
        const owed = debts.filter(d => d.toId === sm.id).reduce((sum, d) => sum + d.amount, 0);
        const hasDebts = owes > 0.004 || owed > 0.004;
        const first = shortName(sm.name);
        return (
          <Modal visible transparent animationType="slide" onRequestClose={() => setSheetMemberId(null)}>
            <View style={{ flex: 1, justifyContent: "flex-end" }}>
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheetMemberId(null)} accessibilityLabel="Close" />
              <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: insets.bottom + 18, gap: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <Avatar name={sm.name} color={sm.avatarColor} size={44} imageUri={sm.photo} />
                  <Text style={{ flex: 1, fontSize: 17, fontFamily: "Inter_600SemiBold", color: colors.text }}>{sm.name}</Text>
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 14, color: colors.textSecondary }}>Owes in this group</Text>
                  <AmountText amount={owes} currency={group.currency} style={{ fontSize: 15, fontFamily: "Inter_600SemiBold", color: owes > 0.004 ? colors.negative : colors.text }} />
                </View>
                {owed > 0.004 ? (
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ fontSize: 14, color: colors.textSecondary }}>Is owed</Text>
                    <AmountText amount={owed} currency={group.currency} style={{ fontSize: 15, fontFamily: "Inter_600SemiBold", color: colors.positive }} />
                  </View>
                ) : null}
                {!sm.isCurrentUser ? (
                  <>
                    <Pressable
                      disabled={hasDebts}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: hasDebts }}
                      onPress={() => {
                        setSheetMemberId(null);
                        showAlert(`Remove ${first}?`, "They'll no longer see this group. Past expenses stay.", [
                          { text: "Cancel", style: "cancel" },
                          { text: "Remove", style: "destructive", onPress: () => leaveGroupMember(group.id, sm.id) },
                        ]);
                      }}
                      style={{
                        borderRadius: 12, paddingVertical: 12, alignItems: "center", borderWidth: 1,
                        borderColor: hasDebts ? colors.border : colors.danger,
                        borderStyle: hasDebts ? "dashed" : "solid",
                      }}
                    >
                      <Text style={{ fontSize: 15, fontFamily: "Inter_600SemiBold", color: hasDebts ? colors.textTertiary : colors.danger }}>
                        Remove from group
                      </Text>
                    </Pressable>
                    {hasDebts ? (
                      <Text style={{ fontSize: 12, color: colors.textTertiary }}>
                        You can't remove {first} until their debts are settled up.
                      </Text>
                    ) : null}
                  </>
                ) : null}
              </View>
            </View>
          </Modal>
        );
      })()}

      {/* Bottom action bar */}
      <View style={[styles.actionBar, { borderTopColor: colors.border, backgroundColor: colors.surface, paddingBottom: Platform.OS === "web" ? 20 : insets.bottom + 12 }]}>
        <Pressable
          style={({ pressed }) => [styles.actionBtn, { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 }]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push({ pathname: "/group/members", params: { id: group.id, mode: "invite" } });
          }}
          accessibilityRole="button"
          accessibilityLabel="Invite people to this group"
        >
          <Feather name="user-plus" size={20} color="#fff" />
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.actionBtn, { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 }]}
          onPress={() => router.push({ pathname: "/group/qr/[id]", params: { id: group.id } })}
          accessibilityRole="button"
          accessibilityLabel="Invite link and QR code"
        >
          <Feather name="link" size={20} color="#fff" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerCenter: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerTitle: { fontSize: 17, fontFamily: "Inter_600SemiBold" },
  countBadge: {
    paddingHorizontal: 8, paddingVertical: 2,
    borderRadius: 10, minWidth: 24, alignItems: "center",
  },
  countBadgeText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  list: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 20 },
  // Same as the friends list.
  letterHeading: { fontSize: 13, fontFamily: "Inter_700Bold", marginTop: 8, marginBottom: 2, marginLeft: 4 },
  friendRow: {
    flexDirection: "row", alignItems: "center",
    marginVertical: 3,
    paddingHorizontal: 16, paddingVertical: 13, gap: 12, position: "relative",
    borderRadius: 18, borderWidth: 1,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06, shadowRadius: 8, elevation: 2,
  },
  friendRowBody: { flex: 1, minWidth: 0, gap: 2 },
  friendRowName: { fontSize: 15, fontFamily: "Inter_500Medium" },
  friendRowMeta: { fontSize: 12, fontFamily: "Inter_400Regular" },
  inviteList: { padding: 16, gap: 14 },
  inviteIntro: {
    flexDirection: "row", alignItems: "center", gap: 12,
    padding: 14, borderRadius: 16, borderWidth: 1,
  },
  inviteIntroIcon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  inviteIntroCopy: { flex: 1, gap: 3 },
  inviteIntroTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  inviteIntroText: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 },
  inviteFriendList: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  inviteFriendRow: {
    flexDirection: "row", alignItems: "center", gap: 12,
    paddingHorizontal: 14, paddingVertical: 12,
  },
  inviteFriendInfo: { flex: 1, gap: 2 },
  inviteFriendName: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  inviteFriendEmail: { fontSize: 12, fontFamily: "Inter_400Regular" },
  inviteCheckbox: {
    width: 24, height: 24, borderRadius: 8, borderWidth: 1.5,
    alignItems: "center", justifyContent: "center",
  },
  inviteEmpty: {
    alignItems: "center", paddingHorizontal: 28, paddingVertical: 42,
    borderRadius: 16, borderWidth: 1,
  },
  inviteEmptyIcon: { width: 52, height: 52, borderRadius: 18, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  inviteEmptyTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold", marginBottom: 5 },
  inviteEmptyText: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18, textAlign: "center" },
  sectionLabel: {
    fontSize: 12, fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase", letterSpacing: 0.5,
    paddingHorizontal: 4, paddingTop: 20, paddingBottom: 8,
  },
  // Same card shape and side gaps as expense rows in the group.
  memberRow: {
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
    shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2,
  },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 15, fontFamily: "Inter_500Medium" },
  youTag: { fontSize: 14, fontFamily: "Inter_400Regular" },
  memberBalance: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 2 },
  pendingAvatar: {
    width: 44, height: 44, borderRadius: 22,
    borderWidth: 1.5, alignItems: "center", justifyContent: "center",
  },
  pendingBadge: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
  },
  pendingBadgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  actionBar: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
  },
  actionBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
