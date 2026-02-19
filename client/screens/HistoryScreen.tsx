import React, { useState, useCallback } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  RefreshControl,
  Platform,
  Share,
  Pressable,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderHeight } from "@react-navigation/elements";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";

import { ThemedText } from "@/components/ThemedText";
import { ThemedView } from "@/components/ThemedView";
import { useTheme } from "@/hooks/useTheme";
import { Spacing, BorderRadius, Colors, Typography } from "@/constants/theme";
import { getHistory, clearHistory, formatTimestamp, ScanEntry } from "@/lib/storage";
import AsyncStorage from "@react-native-async-storage/async-storage";

const HISTORY_KEY = "@scanner_history";

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const tabBarHeight = useBottomTabBarHeight();
  const { theme, isDark } = useTheme();

  const [history, setHistory] = useState<ScanEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const data = await getHistory();
      setHistory(data);
    } catch (error) {
      console.error("Error loading history:", error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, [loadHistory])
  );

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadHistory();
  }, [loadHistory]);

  const handleClearAll = useCallback(async () => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    await clearHistory();
    setHistory([]);
  }, []);

  const handleCopy = useCallback(async (item: ScanEntry) => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    await Clipboard.setStringAsync(item.value);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2000);
  }, []);

  const handleShare = useCallback(async (item: ScanEntry) => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    try {
      const sourceLabel = item.type === "rfid" ? "RFID Tag" : "Barcode";
      await Share.share({
        message: `${sourceLabel}: ${item.value}\nScanned on: ${formatTimestamp(item.timestamp)}`,
      });
    } catch (error) {
      console.error("Error sharing:", error);
    }
  }, []);

  const handleDelete = useCallback(async (itemId: string) => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    try {
      const updatedHistory = history.filter((item) => item.id !== itemId);
      await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updatedHistory));
      setHistory(updatedHistory);
    } catch (error) {
      console.error("Error deleting item:", error);
    }
  }, [history]);

  const handleShareAll = useCallback(async () => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    if (history.length === 0) return;
    
    try {
      const historyText = history
        .map((item) => {
          const sourceLabel = item.type === "rfid" ? "RFID" : "Barcode";
          return `[${sourceLabel}] ${item.value} - ${formatTimestamp(item.timestamp)}`;
        })
        .join("\n");
      
      await Share.share({
        message: `Scan History (${history.length} items):\n\n${historyText}`,
      });
    } catch (error) {
      console.error("Error sharing:", error);
    }
  }, [history]);

  const getSourceBadgeStyle = (type: ScanEntry["type"]) => {
    if (type === "rfid") {
      return { backgroundColor: Colors.light.primary };
    }
    return { backgroundColor: Colors.light.success };
  };

  const getSourceLabel = (type: ScanEntry["type"]) => {
    if (type === "rfid") return "RFID";
    if (type === "barcode") return "BARCODE";
    return "MANUAL";
  };

  const renderHistoryItem = useCallback(
    ({ item }: { item: ScanEntry }) => {
      const isCopied = copiedId === item.id;
      
      return (
        <View
          style={[
            styles.historyItem,
            { backgroundColor: theme.backgroundDefault, borderColor: theme.border },
          ]}
        >
          <View style={styles.historyItemHeader}>
            <View style={[styles.sourceBadge, getSourceBadgeStyle(item.type)]}>
              <Feather
                name={item.type === "rfid" ? "radio" : "menu"}
                size={10}
                color="#FFFFFF"
              />
              <ThemedText style={styles.sourceBadgeText}>
                {getSourceLabel(item.type)}
              </ThemedText>
            </View>
            <ThemedText style={[styles.historyTimestamp, { color: theme.textSecondary }]}>
              {formatTimestamp(item.timestamp)}
            </ThemedText>
          </View>
          
          <ThemedText
            style={[
              styles.historyValue,
              { fontFamily: Typography.mono.fontFamily },
            ]}
            numberOfLines={2}
          >
            {item.value}
          </ThemedText>

          <View style={styles.actionRow}>
            <Pressable
              style={[
                styles.actionButton,
                { backgroundColor: isCopied ? Colors.light.success : theme.backgroundTertiary },
              ]}
              onPress={() => handleCopy(item)}
            >
              <Feather
                name={isCopied ? "check" : "copy"}
                size={14}
                color={isCopied ? "#FFFFFF" : theme.text}
              />
              <ThemedText
                style={[
                  styles.actionButtonText,
                  { color: isCopied ? "#FFFFFF" : theme.text },
                ]}
              >
                {isCopied ? "Copied" : "Copy"}
              </ThemedText>
            </Pressable>

            <Pressable
              style={[styles.actionButton, { backgroundColor: theme.backgroundTertiary }]}
              onPress={() => handleShare(item)}
            >
              <Feather name="share-2" size={14} color={theme.text} />
              <ThemedText style={[styles.actionButtonText, { color: theme.text }]}>
                Share
              </ThemedText>
            </Pressable>

            <Pressable
              style={[styles.actionButton, { backgroundColor: isDark ? "rgba(239, 83, 80, 0.2)" : "rgba(211, 47, 47, 0.1)" }]}
              onPress={() => handleDelete(item.id)}
            >
              <Feather name="trash-2" size={14} color={Colors.light.error} />
              <ThemedText style={[styles.actionButtonText, { color: Colors.light.error }]}>
                Delete
              </ThemedText>
            </Pressable>
          </View>
        </View>
      );
    },
    [theme, isDark, copiedId, handleCopy, handleShare, handleDelete]
  );

  const renderEmptyState = useCallback(
    () => (
      <View style={styles.emptyState}>
        <View style={[styles.emptyStateIcon, { backgroundColor: theme.backgroundDefault }]}>
          <Feather name="clock" size={48} color={theme.textSecondary} />
        </View>
        <ThemedText style={[styles.emptyStateTitle, { color: theme.text }]}>
          No scan history yet
        </ThemedText>
        <ThemedText style={[styles.emptyStateSubtitle, { color: theme.textSecondary }]}>
          Scanned barcodes and RFID tags will appear here
        </ThemedText>
      </View>
    ),
    [theme]
  );

  if (isLoading) {
    return (
      <ThemedView style={styles.container}>
        <View
          style={[
            styles.content,
            {
              paddingTop: headerHeight + Spacing.lg,
              paddingBottom: tabBarHeight + Spacing.lg,
              alignItems: "center",
              justifyContent: "center",
            },
          ]}
        >
          <ThemedText style={{ color: theme.textSecondary }}>Loading...</ThemedText>
        </View>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <View
        style={[
          styles.content,
          {
            paddingTop: headerHeight + Spacing.lg,
            paddingBottom: tabBarHeight + Spacing.lg,
          },
        ]}
      >
        {history.length > 0 ? (
          <>
            <View style={styles.statsRow}>
              <View style={[styles.statCard, { backgroundColor: theme.primary }]}>
                <ThemedText style={styles.statValue}>{history.length}</ThemedText>
                <ThemedText style={styles.statLabel}>TOTAL ENTRIES</ThemedText>
              </View>
              <View style={[styles.statCard, { backgroundColor: Colors.light.success }]}>
                <ThemedText style={styles.statValue}>
                  {history.filter((h) => h.type === "rfid").length}
                </ThemedText>
                <ThemedText style={styles.statLabel}>RFID TAGS</ThemedText>
              </View>
              <View style={[styles.statCard, { backgroundColor: isDark ? "#6366F1" : "#4F46E5" }]}>
                <ThemedText style={styles.statValue}>
                  {history.filter((h) => h.type !== "rfid").length}
                </ThemedText>
                <ThemedText style={styles.statLabel}>BARCODES</ThemedText>
              </View>
            </View>

            <View style={styles.headerRow}>
              <ThemedText type="h4">All Entries</ThemedText>
              <View style={styles.headerActions}>
                <Pressable
                  style={[styles.headerButton, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}
                  onPress={handleShareAll}
                >
                  <Feather name="share-2" size={14} color={theme.textSecondary} />
                </Pressable>
                <Pressable
                  style={[styles.headerButton, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}
                  onPress={handleClearAll}
                >
                  <Feather name="trash-2" size={14} color={Colors.light.error} />
                </Pressable>
              </View>
            </View>
          </>
        ) : null}

        <FlatList
          data={history}
          keyExtractor={(item) => item.id}
          renderItem={renderHistoryItem}
          contentContainerStyle={[
            styles.listContent,
            history.length === 0 && styles.emptyListContent,
          ]}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={renderEmptyState}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor={theme.primary}
            />
          }
          scrollIndicatorInsets={{ bottom: insets.bottom }}
        />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
  },
  statsRow: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginBottom: Spacing.xl,
  },
  statCard: {
    flex: 1,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
  },
  statValue: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "700",
  },
  statLabel: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "600",
    opacity: 0.9,
    marginTop: 2,
    textAlign: "center",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.lg,
  },
  headerActions: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  headerButton: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    paddingBottom: Spacing.lg,
  },
  emptyListContent: {
    flex: 1,
  },
  separator: {
    height: Spacing.md,
  },
  historyItem: {
    padding: Spacing.lg,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  historyItemHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.md,
  },
  historyTimestamp: {
    fontSize: 12,
  },
  sourceBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.xs,
  },
  sourceBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  historyValue: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: Spacing.lg,
  },
  actionRow: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.xs,
  },
  actionButtonText: {
    fontSize: 12,
    fontWeight: "600",
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing["2xl"],
  },
  emptyStateIcon: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.xl,
  },
  emptyStateTitle: {
    fontSize: 20,
    fontWeight: "600",
    textAlign: "center",
  },
  emptyStateSubtitle: {
    fontSize: 14,
    marginTop: Spacing.sm,
    textAlign: "center",
  },
});
