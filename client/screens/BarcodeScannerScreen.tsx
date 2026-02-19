import React, { useState, useCallback, useRef } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  TextInput,
  Animated,
  Platform,
  ScrollView,
  Pressable,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderHeight } from "@react-navigation/elements";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import { ThemedText } from "@/components/ThemedText";
import { ThemedView } from "@/components/ThemedView";
import { useTheme } from "@/hooks/useTheme";
import { Spacing, BorderRadius, Colors, Typography } from "@/constants/theme";
import { addToHistory, formatTimestamp, generateId } from "@/lib/storage";

interface LogEntry {
  id: string;
  barcode: string;
  timestamp: number;
}

export default function BarcodeScannerScreen() {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const tabBarHeight = useBottomTabBarHeight();
  const { theme, isDark } = useTheme();

  const [barcodeInput, setBarcodeInput] = useState("");
  const [outputLog, setOutputLog] = useState<LogEntry[]>([]);

  const inputRef = useRef<TextInput>(null);
  const submitButtonScale = useRef(new Animated.Value(1)).current;

  const handleSubmit = useCallback(async () => {
    const barcode = barcodeInput.trim();
    if (!barcode) return;

    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }

    Animated.sequence([
      Animated.timing(submitButtonScale, {
        toValue: 0.95,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(submitButtonScale, {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }),
    ]).start();

    const logEntry: LogEntry = {
      id: generateId(),
      barcode,
      timestamp: Date.now(),
    };

    setOutputLog((prev) => [logEntry, ...prev]);
    await addToHistory({
      value: barcode,
      type: "manual",
      timestamp: Date.now(),
    });

    setBarcodeInput("");
    
    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, [barcodeInput, submitButtonScale]);

  const handleClearLog = useCallback(() => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setOutputLog([]);
  }, []);

  const renderLogItem = useCallback(
    ({ item }: { item: LogEntry }) => (
      <View
        style={[
          styles.logItem,
          {
            backgroundColor: isDark ? "rgba(0, 200, 83, 0.15)" : "rgba(0, 200, 83, 0.08)",
            borderLeftColor: Colors.light.success,
          },
        ]}
      >
        <View style={styles.logItemHeader}>
          <View style={styles.logItemStatus}>
            <Feather name="check-circle" size={14} color={Colors.light.success} />
            <ThemedText style={[styles.logStatusText, { color: Colors.light.success }]}>
              SCANNED
            </ThemedText>
          </View>
          <ThemedText style={[styles.logTimestamp, { color: theme.textSecondary }]}>
            {formatTimestamp(item.timestamp)}
          </ThemedText>
        </View>
        <ThemedText
          style={[styles.logBarcode, { fontFamily: Typography.mono.fontFamily }]}
          numberOfLines={2}
        >
          {item.barcode}
        </ThemedText>
      </View>
    ),
    [theme, isDark]
  );

  return (
    <ThemedView style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: headerHeight + Spacing.lg,
            paddingBottom: tabBarHeight + Spacing.xl,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.inputCard, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}>
          <View style={styles.inputHeader}>
            <Feather name="edit-3" size={20} color={theme.primary} />
            <ThemedText type="h4">Enter Barcode</ThemedText>
          </View>
          
          <TextInput
            ref={inputRef}
            style={[
              styles.barcodeInput,
              {
                backgroundColor: theme.backgroundRoot,
                borderColor: barcodeInput ? theme.primary : theme.border,
                color: theme.text,
                fontFamily: Typography.mono.fontFamily,
              },
            ]}
            value={barcodeInput}
            onChangeText={setBarcodeInput}
            onSubmitEditing={handleSubmit}
            placeholder="Type or scan barcode..."
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="done"
            testID="input-barcode"
          />

          <Animated.View style={{ transform: [{ scale: submitButtonScale }] }}>
            <Pressable
              style={[
                styles.submitButton,
                {
                  backgroundColor: barcodeInput.trim()
                    ? theme.primary
                    : theme.backgroundTertiary,
                },
              ]}
              onPress={barcodeInput.trim() ? handleSubmit : undefined}
              disabled={!barcodeInput.trim()}
              testID="button-add-barcode"
            >
              <Feather
                name="plus-circle"
                size={22}
                color={barcodeInput.trim() ? "#FFFFFF" : theme.textSecondary}
              />
              <ThemedText
                style={[
                  styles.submitButtonText,
                  {
                    color: barcodeInput.trim() ? "#FFFFFF" : theme.textSecondary,
                  },
                ]}
              >
                ADD BARCODE
              </ThemedText>
            </Pressable>
          </Animated.View>
        </View>

        <View style={styles.statsRow}>
          <View style={[styles.statCard, { backgroundColor: theme.primary }]}>
            <ThemedText style={styles.statValue}>{outputLog.length}</ThemedText>
            <ThemedText style={styles.statLabel}>TOTAL SCANS</ThemedText>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText type="h4">Output Log</ThemedText>
            <Pressable
              style={[styles.clearButton, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}
              onPress={handleClearLog}
            >
              <Feather name="trash-2" size={14} color={theme.textSecondary} />
              <ThemedText style={[styles.clearButtonText, { color: theme.textSecondary }]}>
                Clear Log
              </ThemedText>
            </Pressable>
          </View>

          <View
            style={[
              styles.logContainer,
              { backgroundColor: theme.backgroundDefault, borderColor: theme.border },
            ]}
          >
            {outputLog.length > 0 ? (
              <FlatList
                data={outputLog.slice(0, 50)}
                keyExtractor={(item) => item.id}
                renderItem={renderLogItem}
                scrollEnabled={false}
                ItemSeparatorComponent={() => <View style={styles.logSeparator} />}
              />
            ) : (
              <View style={styles.logEmptyState}>
                <Feather name="inbox" size={48} color={theme.textSecondary} />
                <ThemedText style={[styles.logEmptyText, { color: theme.text }]}>
                  No barcodes scanned
                </ThemedText>
                <ThemedText style={[styles.logEmptySubtext, { color: theme.textSecondary }]}>
                  Type a barcode above and tap Add
                </ThemedText>
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.lg,
  },
  inputCard: {
    padding: Spacing.xl,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginBottom: Spacing.lg,
  },
  inputHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  barcodeInput: {
    height: 56,
    borderWidth: 2,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.lg,
    fontSize: 18,
    marginBottom: Spacing.lg,
  },
  submitButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing["2xl"],
    borderRadius: BorderRadius.sm,
    gap: Spacing.md,
    elevation: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: "700",
  },
  statsRow: {
    marginBottom: Spacing.xl,
  },
  statCard: {
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.xl,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
  },
  statValue: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "700",
  },
  statLabel: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
    opacity: 0.9,
    marginTop: 4,
  },
  section: {
    flex: 1,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.md,
  },
  clearButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  clearButtonText: {
    fontSize: 12,
    fontWeight: "500",
  },
  logContainer: {
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    padding: Spacing.md,
    minHeight: 300,
  },
  logSeparator: {
    height: Spacing.sm,
  },
  logItem: {
    padding: Spacing.md,
    borderRadius: BorderRadius.xs,
    borderLeftWidth: 3,
  },
  logItemHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.xs,
  },
  logItemStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  logStatusText: {
    fontSize: 10,
    fontWeight: "700",
  },
  logBarcode: {
    fontSize: 14,
    fontWeight: "500",
  },
  logTimestamp: {
    fontSize: 10,
  },
  logEmptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing["4xl"],
  },
  logEmptyText: {
    fontSize: 18,
    fontWeight: "600",
    marginTop: Spacing.lg,
  },
  logEmptySubtext: {
    fontSize: 14,
    marginTop: Spacing.sm,
  },
});
