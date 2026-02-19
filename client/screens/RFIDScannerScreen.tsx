import React, { useState, useCallback, useRef, useEffect } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  TextInput,
  Animated,
  Platform,
  ScrollView,
  Pressable,
  Modal,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderHeight } from "@react-navigation/elements";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Slider from "@react-native-community/slider";

import * as AuthSession from "expo-auth-session";
import * as SecureStore from "expo-secure-store";

import { ThemedText } from "@/components/ThemedText";
import { ThemedView } from "@/components/ThemedView";
import { useTheme } from "@/hooks/useTheme";
import { Spacing, BorderRadius, Colors, Typography } from "@/constants/theme";
import {
  addToHistory,
  formatTimestamp,
  generateId,
  getUniqueTags,
  addUniqueTag,
  removeUniqueTag,
  clearUniqueTags,
  UniqueTag,
} from "@/lib/storage";

// -------------------- ZOHO INVENTORY (PKCE SAFE) --------------------
// Client ID is OK in mobile apps. DO NOT embed client secret in app code.
const ZOHO_CLIENT_ID = "1000.9BPYV6QNIJ557Z9F5XD2E1KKL29HTD";

// Choose Zoho Accounts DC:
// US: https://accounts.zoho.com
// EU: https://accounts.zoho.eu
// IN: https://accounts.zoho.in
// AU: https://accounts.zoho.com.au
// If login fails, this is the first thing to change.
const ZOHO_ACCOUNTS_BASE = "https://accounts.zoho.eu";

const ZOHO_API_BASE = "https://inventory.zoho.com/api/v1";

// Scopes you need
const ZOHO_SCOPES = [
  "ZohoInventory.items.READ",
  "ZohoInventory.inventoryadjustments.CREATE",
  "ZohoInventory.items.UPDATE",
].join(" ");

const ZOHO_TOKEN_KEY = "zoho_tokens_v1";

type ZohoTokens = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number; // seconds
  token_type?: string;
  api_domain?: string;
  acquired_at: number; // ms epoch
};

async function saveZohoTokens(tokens: ZohoTokens) {
  await SecureStore.setItemAsync(ZOHO_TOKEN_KEY, JSON.stringify(tokens));
}

async function loadZohoTokens(): Promise<ZohoTokens | null> {
  const raw = await SecureStore.getItemAsync(ZOHO_TOKEN_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ZohoTokens;
  } catch {
    return null;
  }
}

async function clearZohoTokens() {
  await SecureStore.deleteItemAsync(ZOHO_TOKEN_KEY);
}

function isTokenExpired(tokens: ZohoTokens, skewSeconds = 60) {
  if (!tokens.expires_in) return false;
  const expiresAt = tokens.acquired_at + tokens.expires_in * 1000;
  return Date.now() > expiresAt - skewSeconds * 1000;
}

async function zohoRefreshAccessToken(refreshToken: string) {
  const url = `${ZOHO_ACCOUNTS_BASE}/oauth/v2/token`;
  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: ZOHO_CLIENT_ID,
    grant_type: "refresh_token",
  });

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const data = await res.json();

  if (!res.ok || data.error) {
    throw new Error(data.error_description || data.error || "Failed to refresh token");
  }

  const existing = await loadZohoTokens();
  const updated: ZohoTokens = {
    access_token: data.access_token,
    refresh_token: existing?.refresh_token,
    expires_in: data.expires_in,
    token_type: data.token_type,
    api_domain: data.api_domain,
    acquired_at: Date.now(),
  };

  await saveZohoTokens(updated);
  return updated;
}

async function getValidZohoAccessToken(): Promise<string | null> {
  const tokens = await loadZohoTokens();
  if (!tokens) return null;

  if (isTokenExpired(tokens)) {
    if (!tokens.refresh_token) return null;
    const refreshed = await zohoRefreshAccessToken(tokens.refresh_token);
    return refreshed.access_token;
  }

  return tokens.access_token;
}

async function zohoRequest<T>(
  path: string,
  {
    orgId,
    accessToken,
    method = "GET",
    body,
    params,
  }: {
    orgId: string;
    accessToken: string;
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: any;
    params?: Record<string, string | number | undefined>;
  }
): Promise<T> {
  const url = new URL(`${ZOHO_API_BASE}${path}`);
  url.searchParams.set("organization_id", orgId);

  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined) url.searchParams.set(k, String(v));
    });
  }

  const res = await fetch(url.toString(), {
    method,
    headers: {
      Authorization: `Zoho-oauthtoken ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));

  if (res.status === 401 || res.status === 403) {
    throw new Error("AUTH_ERROR: Token invalid/expired or missing scope.");
  }

  // Zoho Inventory returns { code: 0 } on success
  if (typeof (data as any)?.code === "number" && (data as any).code !== 0) {
    throw new Error((data as any).message || "Zoho API error");
  }

  return data as T;
}
// -------------------------------------------------------------------

interface LogEntry {
  id: string;
  epc: string;
  timestamp: number;
  status: "success" | "duplicate";
  readCount: number;
}

interface ZohoItem {
  id: string;
  name: string;
  sku: string;
  stockOnHand: number;
  epc?: string;
  unit?: string;
}

export default function RFIDScannerScreen() {
  useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const tabBarHeight = useBottomTabBarHeight();
  const { theme, isDark } = useTheme();

  // --- State ---
  const [isScanning, setIsScanning] = useState(false);
  const [outputLog, setOutputLog] = useState<LogEntry[]>([]);
  const [totalRead, setTotalRead] = useState(0);
  const [readsPerSecond, setReadsPerSecond] = useState(0);

  // Default Signal Strength set to 1%
  const [signalStrength, setSignalStrength] = useState(1);

  const [inputValue, setInputValue] = useState("");

  const [uniqueTags, setUniqueTags] = useState<UniqueTag[]>([]);
  const [showTagsModal, setShowTagsModal] = useState(false);

  // --- ZOHO STATE ---
  const [zohoConnected, setZohoConnected] = useState(false);
  const [zohoOrgId, setZohoOrgId] = useState("");
  const [zohoItems, setZohoItems] = useState<ZohoItem[]>([]);
  const [isLoadingZoho, setIsLoadingZoho] = useState(false);
  const [showZohoModal, setShowZohoModal] = useState(false);
  const [selectedZohoItem, setSelectedZohoItem] = useState<ZohoItem | null>(null);
  const [stockAdjustment, setStockAdjustment] = useState("");
  const [adjustmentType, setAdjustmentType] = useState<"add" | "remove">("remove");

  // Track push mode
  const [isPushingScans, setIsPushingScans] = useState(false);

  const inputRef = useRef<TextInput>(null);
  const scanButtonScale = useRef(new Animated.Value(1)).current;
  const readCountRef = useRef(0);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Sage (Coming Soon) progress
  const sageProgress = 25; // %

  // Load initial tags
  const loadUniqueTags = useCallback(async () => {
    const tags = await getUniqueTags();
    setUniqueTags(tags);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadUniqueTags();
    }, [loadUniqueTags])
  );

  // Auto-restore Zoho login
  useEffect(() => {
    (async () => {
      const token = await getValidZohoAccessToken();
      setZohoConnected(!!token);
    })();
  }, []);

  // Focus lock
  useEffect(() => {
    let focusInterval: NodeJS.Timeout;
    if (isScanning) {
      focusInterval = setInterval(() => {
        if (!inputRef.current?.isFocused()) {
          inputRef.current?.focus();
        }
      }, 2000);
    }
    return () => clearInterval(focusInterval);
  }, [isScanning]);

  // Reads per second calculator
  useEffect(() => {
    if (isScanning) {
      readCountRef.current = 0;
      intervalRef.current = setInterval(() => {
        setReadsPerSecond(readCountRef.current);
        readCountRef.current = 0;
      }, 1000);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setReadsPerSecond(0);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isScanning]);

  const handleScanToggle = useCallback(() => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }

    Animated.sequence([
      Animated.timing(scanButtonScale, {
        toValue: 0.95,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(scanButtonScale, {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }),
    ]).start();

    setIsScanning((prev) => {
      const newState = !prev;
      if (newState) {
        setTimeout(() => inputRef.current?.focus(), 100);
      } else {
        inputRef.current?.blur();
      }
      return newState;
    });
  }, [scanButtonScale]);

  // --- 32-CHAR SLICER INPUT HANDLER ---
  const handleInputChange = (text: string) => {
    const cleanText = text.replace(/\s/g, "").toUpperCase();

    if (cleanText.length >= 32) {
      const epc = cleanText.substring(0, 32);
      processEpcTag(epc);
      const remainder = cleanText.substring(32);
      setInputValue(remainder);
    } else {
      setInputValue(cleanText);
    }
  };

  // --- PROCESS LOGIC ---
  const processEpcTag = useCallback(async (rawEpc: string) => {
    const epc = rawEpc.trim().toUpperCase().replace(/\s+/g, "");
    if (!epc) return;

    readCountRef.current += 1;
    setTotalRead((prev) => prev + 1);

    const newTag: UniqueTag = {
      id: generateId(),
      epc: epc,
      firstScanned: Date.now(),
      lastScanned: Date.now(),
      scanCount: 1,
    };

    setUniqueTags((prev) => [newTag, ...prev]);

    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    const logEntry: LogEntry = {
      id: generateId(),
      epc,
      timestamp: Date.now(),
      status: "success",
      readCount: 1,
    };
    setOutputLog((prev) => [logEntry, ...prev].slice(0, 50));

    addUniqueTag(epc).then(() => {
      addToHistory({
        value: epc,
        type: "rfid",
        timestamp: Date.now(),
      });
    });
  }, []);

  const handleInputSubmit = useCallback(() => {
    if (inputValue.trim() && isScanning) {
      processEpcTag(inputValue);
    }
  }, [inputValue, isScanning, processEpcTag]);

  const handleClearAll = useCallback(async () => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setOutputLog([]);
    setTotalRead(0);
  }, []);

  const handleClearUniqueTags = useCallback(async () => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    await clearUniqueTags();
    setUniqueTags([]);
  }, []);

  const handleDeleteTag = useCallback(async (tagId: string) => {
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setUniqueTags((prev) => prev.filter((t) => t.id !== tagId));
    await removeUniqueTag(tagId);
  }, []);

  // -------------------- ZOHO HANDLERS (PKCE) --------------------
  const handleZohoConnect = useCallback(async () => {
    if (!zohoOrgId.trim()) {
      Alert.alert("Organization Required", "Please enter Organization ID.");
      return;
    }

    setIsLoadingZoho(true);

    try {
      const redirectUri = AuthSession.makeRedirectUri({ useProxy: true });

      const authUrl =
        `${ZOHO_ACCOUNTS_BASE}/oauth/v2/auth?` +
        new URLSearchParams({
          scope: ZOHO_SCOPES,
          client_id: ZOHO_CLIENT_ID,
          response_type: "code",
          access_type: "offline",
          prompt: "consent",
          redirect_uri: redirectUri,
        }).toString();

      const request = new AuthSession.AuthRequest({
        clientId: ZOHO_CLIENT_ID,
        redirectUri,
        scopes: ZOHO_SCOPES.split(" "),
        responseType: AuthSession.ResponseType.Code,
        usePKCE: true,
      });

      await request.makeAuthUrlAsync();

      const result = await request.promptAsync({ url: authUrl, useProxy: true });

      if (result.type !== "success" || !result.params?.code) {
        throw new Error("Login cancelled or failed.");
      }

      const tokenRes = await fetch(`${ZOHO_ACCOUNTS_BASE}/oauth/v2/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: ZOHO_CLIENT_ID,
          code: result.params.code,
          redirect_uri: redirectUri,
          code_verifier: request.codeVerifier || "",
        }).toString(),
      });

      const tokenData = await tokenRes.json();

      if (!tokenRes.ok || tokenData.error) {
        throw new Error(tokenData.error_description || tokenData.error || "Token exchange failed");
      }

      const tokens: ZohoTokens = {
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token,
        expires_in: tokenData.expires_in,
        token_type: tokenData.token_type,
        api_domain: tokenData.api_domain,
        acquired_at: Date.now(),
      };

      await saveZohoTokens(tokens);

      // Validate by pulling items
      const data = await zohoRequest<{ code: number; items: any[] }>("/items", {
        orgId: zohoOrgId.trim(),
        accessToken: tokens.access_token,
      });

      setZohoConnected(true);
      setZohoItems(
        data.items.map((item: any) => ({
          id: item.item_id,
          name: item.name,
          sku: item.sku,
          stockOnHand: item.stock_on_hand,
          unit: item.unit,
        }))
      );

      Alert.alert("Connected", "Zoho Inventory linked successfully.");
    } catch (e: any) {
      console.error(e);
      Alert.alert("Connection Failed", e.message || "Could not connect.");
      setZohoConnected(false);
      setZohoItems([]);
    } finally {
      setIsLoadingZoho(false);
    }
  }, [zohoOrgId]);

  const handleZohoDisconnect = useCallback(() => {
    setZohoConnected(false);
    setZohoItems([]);
    clearZohoTokens();
  }, []);

  const handlePullFromZoho = useCallback(async () => {
    if (!zohoConnected) return;

    setIsLoadingZoho(true);
    try {
      const token = await getValidZohoAccessToken();
      if (!token) throw new Error("Not authenticated. Please connect again.");

      const data = await zohoRequest<{ code: number; items: any[] }>("/items", {
        orgId: zohoOrgId.trim(),
        accessToken: token,
      });

      setZohoItems(
        data.items.map((item: any) => ({
          id: item.item_id,
          name: item.name,
          sku: item.sku,
          stockOnHand: item.stock_on_hand,
          unit: item.unit,
        }))
      );

      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      Alert.alert("Refreshed", "Inventory updated from Zoho.");
    } catch (e: any) {
      Alert.alert("Sync Error", e.message || "Failed to refresh.");
    } finally {
      setIsLoadingZoho(false);
    }
  }, [zohoConnected, zohoOrgId]);

  const handlePushToZoho = useCallback(async () => {
    if (!zohoConnected || uniqueTags.length === 0) return;
    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    Alert.alert(
      "Assign Tags to Item",
      `Please tap an item in the Inventory list below to adjust its stock by ${uniqueTags.length} units.`,
      [{ text: "OK", onPress: () => setIsPushingScans(true) }]
    );
  }, [zohoConnected, uniqueTags.length]);

  const handleStockAdjustment = useCallback(async () => {
    if (!selectedZohoItem || !stockAdjustment.trim()) return;

    const qty = parseInt(stockAdjustment, 10);
    if (!Number.isFinite(qty) || qty <= 0) {
      Alert.alert("Invalid Amount", "Please enter a valid positive number.");
      return;
    }

    setIsLoadingZoho(true);

    const quantityAdjusted = adjustmentType === "add" ? qty : -qty;

    try {
      const token = await getValidZohoAccessToken();
      if (!token) throw new Error("Not authenticated. Please connect again.");

      await zohoRequest("/inventoryadjustments", {
        orgId: zohoOrgId.trim(),
        accessToken: token,
        method: "POST",
        body: {
          date: new Date().toISOString().split("T")[0],
          reason: "RFID App Adjustment",
          adjustment_type: "quantity",
          line_items: [
            {
              item_id: selectedZohoItem.id,
              quantity_adjusted: quantityAdjusted,
            },
          ],
        },
      });

      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }

      Alert.alert(
        "Stock Updated",
        `Successfully ${adjustmentType === "add" ? "added" : "removed"} ${qty} units via Zoho.`
      );

      setSelectedZohoItem(null);
      setStockAdjustment("");
      setShowZohoModal(false);
      setIsPushingScans(false);

      handlePullFromZoho();
    } catch (e: any) {
      Alert.alert("Zoho Error", e.message || "Failed to update stock.");
    } finally {
      setIsLoadingZoho(false);
    }
  }, [selectedZohoItem, stockAdjustment, adjustmentType, zohoOrgId, handlePullFromZoho, uniqueTags.length]);
  // ----------------------------------------------------------------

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
          style={[styles.logEpc, { fontFamily: Typography.mono.fontFamily }]}
          numberOfLines={2}
        >
          {item.epc}
        </ThemedText>
      </View>
    ),
    [theme, isDark]
  );

  const getSignalLabel = () => {
    if (signalStrength < 30) return "Low";
    if (signalStrength < 70) return "Medium";
    return "High";
  };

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
        {/* STATS ROW */}
        <View style={styles.statsRow}>
          <View style={[styles.statCard, { backgroundColor: theme.primary }]}>
            <ThemedText style={styles.statValue}>{totalRead}</ThemedText>
            <ThemedText style={styles.statLabel}>TOTAL READS</ThemedText>
          </View>
          <View style={[styles.statCard, { backgroundColor: Colors.light.success }]}>
            <ThemedText style={styles.statValue}>{uniqueTags.length}</ThemedText>
            <ThemedText style={styles.statLabel}>SCANNED LIST</ThemedText>
          </View>
          <View style={[styles.statCard, { backgroundColor: isDark ? "#6366F1" : "#4F46E5" }]}>
            <ThemedText style={styles.statValue}>{readsPerSecond}</ThemedText>
            <ThemedText style={styles.statLabel}>READS/SEC</ThemedText>
          </View>
        </View>

        <View
          style={[
            styles.controlsCard,
            { backgroundColor: theme.backgroundDefault, borderColor: theme.border },
          ]}
        >
          {/* Signal Strength */}
          <View style={styles.signalRow}>
            <View style={styles.signalHeader}>
              <View style={styles.controlLabel}>
                <Feather name="wifi" size={18} color={theme.text} />
                <ThemedText style={styles.controlLabelText}>Signal Strength</ThemedText>
              </View>
              <ThemedText style={[styles.signalValue, { color: theme.primary }]}>
                {signalStrength}% ({getSignalLabel()})
              </ThemedText>
            </View>
            <Slider
              style={styles.slider}
              minimumValue={1}
              maximumValue={100}
              value={signalStrength}
              onValueChange={setSignalStrength}
              minimumTrackTintColor={theme.primary}
              maximumTrackTintColor={theme.backgroundTertiary}
              thumbTintColor={theme.primary}
              step={1}
            />
          </View>
        </View>

        <Animated.View style={{ transform: [{ scale: scanButtonScale }] }}>
          <Pressable
            style={[
              styles.scanButton,
              { backgroundColor: isScanning ? Colors.light.error : theme.primary },
            ]}
            onPress={handleScanToggle}
            testID="button-scan-toggle"
          >
            <Feather name={isScanning ? "stop-circle" : "radio"} size={28} color="#FFFFFF" />
            <ThemedText style={styles.scanButtonText}>
              {isScanning ? "STOP SCANNING" : "START SCAN"}
            </ThemedText>
          </Pressable>
        </Animated.View>

        {/* INPUT (Hidden) */}
        <TextInput
          ref={inputRef}
          style={styles.hiddenInput}
          value={inputValue}
          onChangeText={handleInputChange}
          onSubmitEditing={handleInputSubmit}
          autoCapitalize="characters"
          autoCorrect={false}
          blurOnSubmit={false}
          returnKeyType="done"
          autoFocus={isScanning}
        />

        {/* SCANNED TAGS LIST */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText type="h4">Scanned Tags ({uniqueTags.length})</ThemedText>
            <View style={styles.sectionActions}>
              <Pressable
                style={[styles.viewAllButton, { backgroundColor: theme.primary }]}
                onPress={() => setShowTagsModal(true)}
              >
                <Feather name="eye" size={14} color="#FFFFFF" />
                <ThemedText style={styles.viewAllButtonText}>View All</ThemedText>
              </Pressable>
            </View>
          </View>

          {uniqueTags.length > 0 ? (
            <View style={styles.tagsPreview}>
              {uniqueTags.slice(0, 5).map((tag, index) => (
                <View
                  key={tag.id}
                  style={[
                    styles.scanCard,
                    { backgroundColor: theme.backgroundDefault, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.cardHeader}>
                    <View style={styles.indexCircle}>
                      <ThemedText style={styles.indexText}>
                        {uniqueTags.length - index}
                      </ThemedText>
                    </View>

                    <Pressable style={styles.cardDeleteBtn} onPress={() => handleDeleteTag(tag.id)}>
                      <Feather name="x" size={14} color={Colors.light.error} />
                    </Pressable>
                  </View>

                  <ThemedText style={styles.cardEpc}>{tag.epc}</ThemedText>

                  <View style={styles.cardFooter}>
                    <Feather name="clock" size={12} color={theme.textSecondary} />
                    <ThemedText style={[styles.cardTime, { color: theme.textSecondary }]}>
                      Time: {formatTimestamp(tag.firstScanned)}
                    </ThemedText>
                  </View>
                </View>
              ))}

              {uniqueTags.length > 5 ? (
                <Pressable
                  style={[styles.moreTagsButton, { backgroundColor: theme.backgroundTertiary }]}
                  onPress={() => setShowTagsModal(true)}
                >
                  <ThemedText style={[styles.moreTagsText, { color: theme.text }]}>
                    View {uniqueTags.length - 5} more items
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View
              style={[
                styles.emptyState,
                { backgroundColor: theme.backgroundDefault, borderColor: theme.border },
              ]}
            >
              <Feather name="tag" size={40} color={theme.textSecondary} />
              <ThemedText style={[styles.emptyStateText, { color: theme.textSecondary }]}>
                Ready to scan
              </ThemedText>
              <ThemedText style={[styles.emptyStateSubtext, { color: theme.textSecondary }]}>
                Each 32-char scan creates a new card
              </ThemedText>
            </View>
          )}
        </View>

        {/* OUTPUT LOG */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText type="h4">Output Log</ThemedText>
            <Pressable
              style={[
                styles.clearButton,
                { backgroundColor: theme.backgroundDefault, borderColor: theme.border },
              ]}
              onPress={handleClearAll}
            >
              <Feather name="trash-2" size={14} color={theme.textSecondary} />
              <ThemedText style={[styles.clearButtonText, { color: theme.textSecondary }]}>
                Clear Log
              </ThemedText>
            </Pressable>
          </View>

          <View style={[styles.logContainer, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}>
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
                <Feather name="activity" size={32} color={theme.textSecondary} />
                <ThemedText style={[styles.logEmptyText, { color: theme.textSecondary }]}>
                  Scan activity will appear here
                </ThemedText>
              </View>
            )}
          </View>
        </View>

        {/* ZOHO INVENTORY DIRECT (BOTTOM) */}
        <View style={[styles.zohoCard, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}>
          <View style={styles.zohoHeader}>
            <View style={styles.zohoTitleRow}>
              <Feather name="package" size={18} color="#4A90D9" />
              <ThemedText type="h4">Zoho Inventory (OAuth)</ThemedText>
            </View>
            {zohoConnected ? (
              <View style={[styles.connectedBadge, { backgroundColor: Colors.light.success }]}>
                <Feather name="check" size={12} color="#FFFFFF" />
                <ThemedText style={styles.connectedBadgeText}>Connected</ThemedText>
              </View>
            ) : null}
          </View>

          {zohoConnected ? (
            <>
              {isPushingScans && (
                <View
                  style={[
                    styles.instructionBanner,
                    { backgroundColor: theme.primary + "20", borderColor: theme.primary },
                  ]}
                >
                  <Feather name="arrow-down" size={16} color={theme.primary} />
                  <ThemedText style={[styles.instructionText, { color: theme.primary }]}>
                    Select an item below to apply {uniqueTags.length} tags
                  </ThemedText>
                </View>
              )}

              <View style={styles.zohoActions}>
                <Pressable
                  style={[styles.zohoActionButton, { backgroundColor: "#4A90D9" }]}
                  onPress={handlePullFromZoho}
                  disabled={isLoadingZoho}
                >
                  <Feather name="download" size={16} color="#FFFFFF" />
                  <ThemedText style={styles.zohoActionButtonText}>Pull</ThemedText>
                </Pressable>

                <Pressable
                  style={[
                    styles.zohoActionButton,
                    {
                      backgroundColor:
                        uniqueTags.length > 0 ? theme.primary : theme.backgroundTertiary,
                    },
                  ]}
                  onPress={handlePushToZoho}
                  disabled={isLoadingZoho || uniqueTags.length === 0}
                >
                  <Feather
                    name="upload"
                    size={16}
                    color={uniqueTags.length > 0 ? "#FFFFFF" : theme.textSecondary}
                  />
                  <ThemedText
                    style={[
                      styles.zohoActionButtonText,
                      { color: uniqueTags.length > 0 ? "#FFFFFF" : theme.textSecondary },
                    ]}
                  >
                    Adjust Stock ({uniqueTags.length})
                  </ThemedText>
                </Pressable>

                <Pressable
                  style={[styles.zohoActionButton, { backgroundColor: Colors.light.error }]}
                  onPress={handleZohoDisconnect}
                >
                  <Feather name="log-out" size={16} color="#FFFFFF" />
                </Pressable>
              </View>

              {isLoadingZoho ? (
                <View style={styles.zohoLoadingContainer}>
                  <ActivityIndicator size="small" color="#4A90D9" />
                  <ThemedText style={[styles.zohoLoadingText, { color: theme.textSecondary }]}>
                    Communicating with Zoho...
                  </ThemedText>
                </View>
              ) : (
                <View style={styles.zohoItemsList}>
                  <ThemedText style={[styles.zohoItemsTitle, { color: theme.textSecondary }]}>
                    Inventory Items ({zohoItems.length})
                  </ThemedText>
                  {zohoItems.map((item) => (
                    <Pressable
                      key={item.id}
                      style={[
                        styles.zohoItem,
                        {
                          borderColor: isPushingScans ? theme.primary : theme.border,
                          backgroundColor: isPushingScans ? theme.primary + "10" : "transparent",
                        },
                      ]}
                      onPress={() => {
                        setSelectedZohoItem(item);
                        if (isPushingScans) {
                          setStockAdjustment(uniqueTags.length.toString());
                          setAdjustmentType("remove");
                        } else {
                          setStockAdjustment("");
                        }
                        setShowZohoModal(true);
                      }}
                    >
                      <View style={styles.zohoItemInfo}>
                        <ThemedText style={styles.zohoItemName}>{item.name}</ThemedText>
                        <ThemedText style={[styles.zohoItemSku, { color: theme.textSecondary }]}>
                          {item.sku}
                        </ThemedText>
                      </View>
                      <View style={styles.zohoItemStock}>
                        <ThemedText
                          style={[
                            styles.zohoItemStockValue,
                            {
                              color: item.stockOnHand > 0 ? Colors.light.success : Colors.light.error,
                            },
                          ]}
                        >
                          {item.stockOnHand}
                        </ThemedText>
                        <ThemedText style={[styles.zohoItemStockLabel, { color: theme.textSecondary }]}>
                          {item.unit || "units"}
                        </ThemedText>
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          ) : (
            <View style={styles.zohoConnectForm}>
              <ThemedText style={{ fontSize: 13, color: theme.textSecondary, marginBottom: 8 }}>
                Enter your Organization ID, then connect using Zoho login.
              </ThemedText>

              <TextInput
                style={[
                  styles.zohoInput,
                  { backgroundColor: theme.backgroundRoot, borderColor: theme.border, color: theme.text },
                ]}
                value={zohoOrgId}
                onChangeText={setZohoOrgId}
                placeholder="Organization ID"
                placeholderTextColor={theme.textSecondary}
              />

              <Pressable
                style={[styles.zohoConnectButton, { backgroundColor: "#4A90D9" }]}
                onPress={handleZohoConnect}
                disabled={isLoadingZoho}
              >
                {isLoadingZoho ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Feather name="link" size={18} color="#FFFFFF" />
                    <ThemedText style={styles.zohoConnectButtonText}>Connect</ThemedText>
                  </>
                )}
              </Pressable>
            </View>
          )}
        </View>

        {/* SAGE T3T (COMING SOON) */}
        <View style={[styles.sageCard, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}>
          <View style={styles.sageHeader}>
            <View style={styles.sageTitleRow}>
              <Feather name="database" size={18} color={theme.primary} />
              <ThemedText type="h4">Sage T3T</ThemedText>
            </View>
            <View
              style={[
                styles.comingSoonPill,
                { backgroundColor: theme.primary + "20", borderColor: theme.primary },
              ]}
            >
              <ThemedText style={[styles.comingSoonText, { color: theme.primary }]}>
                Coming Soon
              </ThemedText>
            </View>
          </View>

          <ThemedText style={[styles.sageSubtext, { color: theme.textSecondary }]}>
            Integration module is in progress. Track the rollout below.
          </ThemedText>

          <View style={[styles.progressTrack, { backgroundColor: theme.backgroundTertiary }]}>
            <View style={[styles.progressFill, { width: `${sageProgress}%`, backgroundColor: theme.primary }]} />
          </View>
        </View>
      </ScrollView>

      {/* Tags Modal */}
      <Modal
        visible={showTagsModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowTagsModal(false)}
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.backgroundRoot }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <ThemedText type="h3">Scanned Tags ({uniqueTags.length})</ThemedText>
            <View style={styles.modalHeaderActions}>
              {uniqueTags.length > 0 ? (
                <Pressable
                  style={[
                    styles.modalClearButton,
                    {
                      backgroundColor: isDark ? "rgba(239, 83, 80, 0.2)" : "rgba(211, 47, 47, 0.1)",
                    },
                  ]}
                  onPress={handleClearUniqueTags}
                >
                  <Feather name="trash-2" size={16} color={Colors.light.error} />
                  <ThemedText style={[styles.modalClearButtonText, { color: Colors.light.error }]}>
                    Clear All
                  </ThemedText>
                </Pressable>
              ) : null}
              <Pressable
                style={[styles.modalCloseButton, { backgroundColor: theme.backgroundTertiary }]}
                onPress={() => setShowTagsModal(false)}
              >
                <Feather name="x" size={20} color={theme.text} />
              </Pressable>
            </View>
          </View>

          <FlatList
            data={uniqueTags}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.modalContent}
            renderItem={({ item, index }) => (
              <View style={[styles.scanCard, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}>
                <View style={styles.cardHeader}>
                  <View style={styles.indexCircle}>
                    <ThemedText style={styles.indexText}>{uniqueTags.length - index}</ThemedText>
                  </View>
                  <Pressable style={styles.cardDeleteBtn} onPress={() => handleDeleteTag(item.id)}>
                    <Feather name="trash-2" size={14} color={Colors.light.error} />
                  </Pressable>
                </View>
                <ThemedText style={styles.cardEpc} selectable>
                  {item.epc}
                </ThemedText>
                <View style={styles.cardFooter}>
                  <Feather name="clock" size={12} color={theme.textSecondary} />
                  <ThemedText style={[styles.cardTime, { color: theme.textSecondary }]}>
                    Time: {formatTimestamp(item.lastScanned)}
                  </ThemedText>
                </View>
              </View>
            )}
            ItemSeparatorComponent={() => <View style={styles.modalSeparator} />}
            ListEmptyComponent={
              <View style={styles.modalEmptyState}>
                <Feather name="tag" size={48} color={theme.textSecondary} />
                <ThemedText style={[styles.modalEmptyText, { color: theme.text }]}>No tags scanned</ThemedText>
                <ThemedText style={[styles.modalEmptySubtext, { color: theme.textSecondary }]}>
                  Every scan will appear as a new item
                </ThemedText>
              </View>
            }
          />
        </View>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        visible={showZohoModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowZohoModal(false)}
      >
        <View style={[styles.modalContainer, { backgroundColor: theme.backgroundRoot }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <ThemedText type="h3">Adjust Stock</ThemedText>
            <Pressable
              style={[styles.modalCloseButton, { backgroundColor: theme.backgroundTertiary }]}
              onPress={() => {
                setShowZohoModal(false);
                setSelectedZohoItem(null);
                setStockAdjustment("");
                setIsPushingScans(false);
              }}
            >
              <Feather name="x" size={20} color={theme.text} />
            </Pressable>
          </View>

          {selectedZohoItem ? (
            <View style={styles.stockAdjustmentContent}>
              {isPushingScans && (
                <View style={[styles.modalBanner, { backgroundColor: theme.primary + "20" }]}>
                  <ThemedText style={{ color: theme.primary, fontWeight: "600" }}>
                    Applying {uniqueTags.length} scanned tags to this item
                  </ThemedText>
                </View>
              )}

              <View style={[styles.selectedItemCard, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}>
                <ThemedText style={styles.selectedItemName}>{selectedZohoItem.name}</ThemedText>
                <ThemedText style={[styles.selectedItemSku, { color: theme.textSecondary }]}>
                  {selectedZohoItem.sku}
                </ThemedText>
                <View style={styles.currentStockRow}>
                  <ThemedText style={[styles.currentStockLabel, { color: theme.textSecondary }]}>
                    Current Stock:
                  </ThemedText>
                  <ThemedText style={[styles.currentStockValue, { color: theme.primary }]}>
                    {selectedZohoItem.stockOnHand}
                  </ThemedText>
                </View>
              </View>

              <View style={styles.adjustmentTypeRow}>
                <Pressable
                  style={[
                    styles.adjustmentTypeButton,
                    { backgroundColor: adjustmentType === "add" ? Colors.light.success : theme.backgroundTertiary },
                  ]}
                  onPress={() => setAdjustmentType("add")}
                >
                  <Feather name="plus" size={18} color={adjustmentType === "add" ? "#FFFFFF" : theme.text} />
                  <ThemedText style={[styles.adjustmentTypeText, { color: adjustmentType === "add" ? "#FFFFFF" : theme.text }]}>
                    Add Stock
                  </ThemedText>
                </Pressable>

                <Pressable
                  style={[
                    styles.adjustmentTypeButton,
                    { backgroundColor: adjustmentType === "remove" ? Colors.light.error : theme.backgroundTertiary },
                  ]}
                  onPress={() => setAdjustmentType("remove")}
                >
                  <Feather name="minus" size={18} color={adjustmentType === "remove" ? "#FFFFFF" : theme.text} />
                  <ThemedText style={[styles.adjustmentTypeText, { color: adjustmentType === "remove" ? "#FFFFFF" : theme.text }]}>
                    Remove Stock
                  </ThemedText>
                </Pressable>
              </View>

              <TextInput
                style={[
                  styles.stockInput,
                  { backgroundColor: theme.backgroundDefault, borderColor: theme.border, color: theme.text },
                ]}
                value={stockAdjustment}
                onChangeText={setStockAdjustment}
                placeholder="Enter quantity"
                placeholderTextColor={theme.textSecondary}
                keyboardType="numeric"
              />

              <Pressable
                style={[
                  styles.applyAdjustmentButton,
                  { backgroundColor: stockAdjustment.trim() ? theme.primary : theme.backgroundTertiary },
                ]}
                onPress={handleStockAdjustment}
                disabled={!stockAdjustment.trim()}
              >
                {isLoadingZoho ? (
                  <ActivityIndicator color={stockAdjustment.trim() ? "#FFFFFF" : theme.textSecondary} />
                ) : (
                  <>
                    <Feather name="check" size={20} color={stockAdjustment.trim() ? "#FFFFFF" : theme.textSecondary} />
                    <ThemedText
                      style={[
                        styles.applyAdjustmentText,
                        { color: stockAdjustment.trim() ? "#FFFFFF" : theme.textSecondary },
                      ]}
                    >
                      Apply Adjustment
                    </ThemedText>
                  </>
                )}
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollView: { flex: 1 },
  content: { paddingHorizontal: Spacing.lg },

  tagsPreview: { gap: Spacing.md },
  scanCard: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: Spacing.lg,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.sm,
  },
  indexCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#F97316",
    alignItems: "center",
    justifyContent: "center",
  },
  indexText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 14 },
  cardDeleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(239, 83, 80, 0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardEpc: {
    fontSize: 16,
    fontWeight: "600",
    fontFamily: Typography.mono.fontFamily,
    letterSpacing: 0.5,
    marginBottom: Spacing.md,
    marginTop: Spacing.xs,
  },
  cardFooter: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
  cardTime: { fontSize: 12 },

  zohoCard: {
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    marginBottom: Spacing.lg,
    overflow: "hidden",
    padding: Spacing.lg,
  },
  zohoHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.lg,
  },
  zohoTitleRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  connectedBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.xs,
    gap: 4,
  },
  connectedBadgeText: { color: "#FFFFFF", fontSize: 11, fontWeight: "600" },

  zohoConnectForm: { gap: Spacing.md },
  zohoInput: {
    height: 48,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.lg,
    fontSize: 15,
  },
  zohoConnectButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.sm,
    gap: Spacing.sm,
  },
  zohoConnectButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },

  zohoActions: { flexDirection: "row", gap: Spacing.sm, marginBottom: Spacing.lg },
  zohoActionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.sm,
    gap: Spacing.xs,
  },
  zohoActionButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },

  zohoLoadingContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.xl,
    gap: Spacing.md,
  },
  zohoLoadingText: { fontSize: 14 },

  zohoItemsList: { gap: Spacing.sm },
  zohoItemsTitle: { fontSize: 12, fontWeight: "600", marginBottom: Spacing.sm },
  zohoItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
  },
  zohoItemInfo: { flex: 1 },
  zohoItemName: { fontSize: 14, fontWeight: "600" },
  zohoItemSku: { fontSize: 12, marginTop: 2 },
  zohoItemStock: { alignItems: "flex-end" },
  zohoItemStockValue: { fontSize: 18, fontWeight: "700" },
  zohoItemStockLabel: { fontSize: 10 },

  statsRow: { flexDirection: "row", gap: Spacing.sm, marginBottom: Spacing.lg },
  statCard: {
    flex: 1,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
  },
  statValue: { color: "#FFFFFF", fontSize: 20, fontWeight: "700" },
  statLabel: { color: "#FFFFFF", fontSize: 9, fontWeight: "600", opacity: 0.9, marginTop: 2 },

  controlsCard: {
    padding: Spacing.lg,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    marginBottom: Spacing.lg,
  },
  controlLabel: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  controlLabelText: { fontSize: 15, fontWeight: "500" },

  signalRow: { gap: Spacing.sm },
  signalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  signalValue: { fontSize: 14, fontWeight: "600" },
  slider: { width: "100%", height: 40 },

  scanButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.xl,
    paddingHorizontal: (Spacing as any)["2xl"],
    borderRadius: BorderRadius.md,
    gap: Spacing.md,
    marginBottom: Spacing.xl,
    elevation: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  scanButtonText: { color: "#FFFFFF", fontSize: 20, fontWeight: "700" },

  hiddenInput: { position: "absolute", opacity: 0, height: 0, width: 0 },

  section: { marginBottom: Spacing.xl },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.md,
  },
  sectionActions: { flexDirection: "row", gap: Spacing.sm },

  viewAllButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.xs,
    gap: Spacing.xs,
  },
  viewAllButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },

  moreTagsButton: {
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
  },
  moreTagsText: { fontSize: 14, fontWeight: "600" },

  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: (Spacing as any)["4xl"],
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  emptyStateText: { marginTop: Spacing.lg, fontSize: 16, fontWeight: "500" },
  emptyStateSubtext: { marginTop: Spacing.xs, fontSize: 13, textAlign: "center" },

  clearButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  clearButtonText: { fontSize: 12, fontWeight: "500" },

  logContainer: {
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    padding: Spacing.md,
    minHeight: 200,
  },
  logSeparator: { height: Spacing.sm },
  logItem: { padding: Spacing.md, borderRadius: BorderRadius.xs, borderLeftWidth: 3 },
  logItemHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.xs,
  },
  logItemStatus: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
  logStatusText: { fontSize: 10, fontWeight: "700" },
  logEpc: { fontSize: 13, fontWeight: "500" },
  logTimestamp: { fontSize: 10 },
  logEmptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: (Spacing as any)["3xl"] },
  logEmptyText: { fontSize: 14, marginTop: Spacing.md },

  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl,
    borderBottomWidth: 1,
  },
  modalHeaderActions: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  modalClearButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.xs,
    gap: Spacing.xs,
  },
  modalClearButtonText: { fontSize: 13, fontWeight: "600" },
  modalCloseButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  modalContent: { padding: Spacing.lg },

  modalSeparator: { height: Spacing.md },
  modalEmptyState: { alignItems: "center", justifyContent: "center", paddingVertical: (Spacing as any)["4xl"] },
  modalEmptyText: { fontSize: 18, fontWeight: "600", marginTop: Spacing.lg },
  modalEmptySubtext: { fontSize: 14, marginTop: Spacing.sm },

  stockAdjustmentContent: { padding: Spacing.lg, gap: Spacing.lg },
  selectedItemCard: { padding: Spacing.lg, borderRadius: BorderRadius.md, borderWidth: 1 },
  selectedItemName: { fontSize: 18, fontWeight: "700" },
  selectedItemSku: { fontSize: 14, marginTop: Spacing.xs },
  currentStockRow: { flexDirection: "row", alignItems: "center", marginTop: Spacing.lg, gap: Spacing.sm },
  currentStockLabel: { fontSize: 14 },
  currentStockValue: { fontSize: 24, fontWeight: "700" },

  adjustmentTypeRow: { flexDirection: "row", gap: Spacing.md },
  adjustmentTypeButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.sm,
    gap: Spacing.sm,
  },
  adjustmentTypeText: { fontSize: 14, fontWeight: "600" },

  stockInput: {
    height: 56,
    borderWidth: 2,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.lg,
    fontSize: 20,
    textAlign: "center",
  },
  applyAdjustmentButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.sm,
    gap: Spacing.sm,
  },
  applyAdjustmentText: { fontSize: 16, fontWeight: "600" },

  instructionBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.md,
    borderRadius: BorderRadius.sm,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
    borderWidth: 1,
  },
  instructionText: { fontSize: 13, fontWeight: "600" },
  modalBanner: { padding: Spacing.md, borderRadius: BorderRadius.sm, alignItems: "center" },

  sageCard: {
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    marginBottom: Spacing.lg,
    padding: Spacing.lg,
    overflow: "hidden",
  },
  sageHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: Spacing.sm },
  sageTitleRow: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  comingSoonPill: { paddingVertical: 4, paddingHorizontal: Spacing.sm, borderRadius: BorderRadius.xs, borderWidth: 1 },
  comingSoonText: { fontSize: 11, fontWeight: "700" },
  sageSubtext: { fontSize: 13, marginBottom: Spacing.md },
  progressTrack: { height: 10, borderRadius: 999, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 999 },
});
