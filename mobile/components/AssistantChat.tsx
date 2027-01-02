import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, TextInput, View } from "react-native";
import { AppText } from "./ui/AppText";
import { LineIcon } from "./ui/LineIcon";
import { Mascot } from "./ui/Mascot";
import { ModalSheet } from "./ui/ModalSheet";
import {
  ChatMessage,
  ChatThread,
  chatHistoryKey,
  loadChatHistory,
  saveLocalChatHistory,
  syncChatHistoryToCloud,
} from "@/lib/chatHistory";
import { accountRevision } from "@/lib/accountScope";
import { useTheme } from "@/components/ThemeProvider";
import { useTranslation } from "@/lib/i18n";

function formatAssistantReply(reply: string) {
  const content = reply
    .replace(/^ {0,3}#{1,6}[ \t]+(.+)$/gm, "**$1**")
    .replace(/^([ \t]*)[-+*][ \t]+(?=\S)/gm, "$1• ");

  return content.split(/(\*{1,2}[^*\r\n]+\*{1,2})/g).map((part, index) => {
    const emphasis = /^(\*{1,2})([^*\r\n]+)\1$/.exec(part);
    if (!emphasis) return part;

    return (
      <AppText key={index} style={{ fontFamily: "Urbanist-Bold" }}>
        {emphasis[2]}
      </AppText>
    );
  });
}

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

type Props = { request: (path: string, body: unknown) => Promise<{ reply: string }> };

export function AssistantChat({ request }: Props) {
  const { t, localeTag } = useTranslation();
  const { colors } = useTheme();
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [history, setHistory] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const list = useRef<FlatList<ChatMessage>>(null);
  const followLatest = useRef(true);
  const scope = useRef({ key: chatHistoryKey(), revision: accountRevision() });
  const alive = useRef(true);
  const locked = useRef(false);
  const threadsRef = useRef<ChatThread[]>([]);
  threadsRef.current = threads;

  const current = threads.find((t) => t.id === active);
  const messages = current?.messages || [];

  useEffect(() => {
    alive.current = true;
    loadChatHistory(scope.current.key)
      .then((saved) => {
        if (!alive.current || scope.current.revision !== accountRevision()) return;
        setThreads(saved);
        setActive(saved[0]?.id || null);
        setReady(true);
        if (saved.some((t) => t.pendingSync)) {
          void runCloudSync();
        }
      })
      .catch(() => {
        if (alive.current) {
          setReady(true);
        }
      });
    return () => {
      alive.current = false;
    };
  }, []);

  async function runCloudSync() {
    if (scope.current.revision !== accountRevision()) return;
    try {
      const result = await syncChatHistoryToCloud(scope.current.key);
      if (!alive.current || scope.current.revision !== accountRevision()) return;
      if (result.synced) {
        setThreads((prev) => prev.map((t) => ({ ...t, pendingSync: undefined })));
      }
    } catch {
      // Silent background sync retry handled on next resume/send
    }
  }

  async function commitLocalThreads(next: ChatThread[], removedIds: string[] = []) {
    if (scope.current.revision !== accountRevision()) throw new Error(t("chat.errSessionChanged"));
    await saveLocalChatHistory(scope.current.key, next, removedIds);
    if (alive.current) {
      setThreads(next);
    }
  }

  async function send(retry = false) {
    if (locked.current || !ready || (!retry && !draft.trim())) return;
    locked.current = true;
    setBusy(true);
    setError("");

    const id = current?.id || makeId();
    const now = new Date().toISOString();
    const trimmedDraft = draft.trim();
    const nextMessages: ChatMessage[] = retry
      ? messages
      : [...messages, { id: makeId(), role: "user", content: trimmedDraft, time: now }];

    if (nextMessages.length === 0) {
      locked.current = false;
      setBusy(false);
      return;
    }

    const userThread: ChatThread = {
      id,
      title: current?.title || trimmedDraft.slice(0, 70) || t("chat.defaultTitle"),
      updatedAt: now,
      messages: nextMessages,
      pendingSync: true,
    };

    const withUserMessage = [userThread, ...threadsRef.current.filter((t) => t.id !== id)];

    try {
      await commitLocalThreads(withUserMessage);
      if (id !== active) followLatest.current = true;
      setActive(id);
      if (!retry) setDraft("");
    } catch (err) {
      if (alive.current) {
        setError(err instanceof Error ? err.message : t("chat.errSaveLocal"));
        setBusy(false);
      }
      locked.current = false;
      return;
    }

    try {
      const result = await request("chat", {
        messages: nextMessages.slice(-15).map(({ role, content }) => ({ role, content })),
      });
      if (!alive.current || scope.current.revision !== accountRevision()) return;

      const replyTime = new Date().toISOString();
      const updatedMessages: ChatMessage[] = [
        ...nextMessages,
        { id: makeId(), role: "assistant", content: result.reply, time: replyTime },
      ];
      const withReplyThread: ChatThread = {
        ...userThread,
        updatedAt: replyTime,
        messages: updatedMessages,
        pendingSync: true,
      };
      const nextWithReply = [
        withReplyThread,
        ...threadsRef.current.filter((t) => t.id !== id),
      ];

      await commitLocalThreads(nextWithReply);
      void runCloudSync();
    } catch (err) {
      if (alive.current) {
        setError(err instanceof Error ? err.message : t("chat.errSend"));
      }
      void runCloudSync();
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function handleDeleteThread(threadId: string) {
    const next = threadsRef.current.filter((t) => t.id !== threadId);
    try {
      await commitLocalThreads(next, [threadId]);
      if (active === threadId) setActive(null);
      void runCloudSync();
    } catch {
      if (alive.current) {
        setError(t("chat.errDelete"));
      }
    }
  }

  const actionStyle = {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 12,
    justifyContent: "center" as const,
    borderRadius: 12,
  };

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          paddingVertical: 8,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("chat.historyBtnA11y")}
            disabled={!ready || busy}
            onPress={() => setHistory(true)}
            style={actionStyle}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <LineIcon name="clock" size={18} color={colors.primary} />
              <AppText weight="semibold" style={{ color: colors.primary }}>
                {t("chat.historyBtn")}
              </AppText>
            </View>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("chat.newBtnA11y")}
          disabled={!ready || busy}
          onPress={() => {
            setActive(null);
            setDraft("");
            setError("");
          }}
          style={actionStyle}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <LineIcon name="plus" size={18} color={colors.primary} />
            <AppText weight="semibold" style={{ color: colors.primary }}>
              {t("chat.newBtn")}
            </AppText>
          </View>
        </Pressable>
      </View>

      <FlatList
        key={active ?? "new"}
        ref={list}
        data={messages}
        keyExtractor={(message) => message.id}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={({ nativeEvent: { contentSize, contentOffset, layoutMeasurement } }) => {
          followLatest.current =
            contentSize.height - contentOffset.y - layoutMeasurement.height < 80;
        }}
        onContentSizeChange={() => {
          if (messages.length && followLatest.current) list.current?.scrollToEnd({ animated: false });
        }}
        contentContainerStyle={{ paddingVertical: 16, gap: 18, flexGrow: 1 }}
        ListEmptyComponent={
          <View style={{ flex: 1, justifyContent: "center" }}>
            {!ready && !error && <ActivityIndicator color={colors.primary} />}
            {ready && !messages.length && (
              <View style={{ flex: 1, justifyContent: "center", padding: 16, gap: 14 }}>
                <Mascot
                  pose="wave"
                  size={96}
                  motion="empty"
                  bubbleText={t("tunas.bubble.assistant")}
                  bubbleAlign="left"
                  touchFeedback
                />
                <AppText weight="bold" style={{ fontSize: 26, color: colors.ink }}>
                  {t("chat.emptyTitle")}
                </AppText>
                <AppText style={{ color: colors.muted, lineHeight: 22 }}>
                  {t("chat.emptySubtitle")}
                </AppText>
                {[t("chat.prompt1"), t("chat.prompt2")].map(
                  (text) => (
                    <Pressable
                      key={text}
                      accessibilityRole="button"
                      onPress={() => setDraft(text)}
                      style={{
                        minHeight: 48,
                        justifyContent: "center",
                        padding: 14,
                        borderWidth: 1,
                        borderColor: colors.line2,
                        borderRadius: 16,
                      }}
                    >
                      <AppText style={{ color: colors.ink }}>{text}</AppText>
                    </Pressable>
                  )
                )}
              </View>
            )}
          </View>
        }
        renderItem={({ item: message }) => (
          <View
            style={{
              alignSelf: message.role === "user" ? "flex-end" : "flex-start",
              maxWidth: message.role === "user" ? "88%" : "100%",
              gap: 5,
            }}
          >
            <AppText style={{ fontSize: 12, color: colors.muted, marginHorizontal: 5 }}>
              {message.role === "user" ? t("chat.roleUser") : t("chat.roleAssistant")}
            </AppText>
            <View
              style={{
                backgroundColor: message.role === "user" ? colors.primary : colors.card,
                padding: 16,
                borderRadius: 20,
                borderBottomRightRadius: message.role === "user" ? 4 : 20,
                borderBottomLeftRadius: message.role === "assistant" ? 4 : 20,
              }}
            >
              <AppText
                selectable
                style={{
                  color: message.role === "user" ? colors.onPrimary : colors.ink,
                  lineHeight: 24,
                }}
              >
                {message.role === "assistant"
                  ? formatAssistantReply(message.content)
                  : message.content}
              </AppText>
            </View>
            <AppText style={{ fontSize: 12, color: colors.muted, marginHorizontal: 5 }}>
              {new Date(message.time).toLocaleTimeString(localeTag, {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </AppText>
          </View>
        )}
        ListFooterComponent={
          busy ? (
            <View
              accessibilityLiveRegion="polite"
              style={{ flexDirection: "row", gap: 10, alignItems: "center", padding: 12 }}
            >
              <ActivityIndicator size="small" color={colors.primary} />
              <AppText style={{ color: colors.muted }}>
                {t("chat.typing")}
              </AppText>
            </View>
          ) : undefined
        }
      />

      {!error && messages.at(-1)?.role === "user" && !busy && (
        <Pressable accessibilityRole="button" onPress={() => void send(true)} style={actionStyle}>
          <AppText style={{ color: colors.primary }}>{t("chat.continueReply")}</AppText>
        </Pressable>
      )}

      {!!error && (
        <View accessibilityRole="alert" style={{ padding: 10, gap: 6 }}>
          <AppText style={{ color: colors.bad }}>{error}</AppText>
          {messages.at(-1)?.role === "user" && !busy && (
            <Pressable
              accessibilityRole="button"
              onPress={() => void send(true)}
              style={actionStyle}
            >
              <AppText weight="bold" style={{ color: colors.primary }}>
                {t("chat.retrySend")}
              </AppText>
            </Pressable>
          )}
        </View>
      )}

      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: colors.line2,
          paddingTop: 12,
          paddingBottom: 8,
          gap: 8,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            backgroundColor: colors.card,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: colors.line2,
            padding: 6,
            gap: 6,
          }}
        >
          <TextInput
            accessibilityLabel={t("chat.inputA11y")}
            placeholder={t("chat.inputPlaceholder")}
            placeholderTextColor={colors.placeholder}
            keyboardAppearance={colors.keyboardAppearance}
            value={draft}
            onChangeText={setDraft}
            editable={ready && !busy}
            multiline
            maxLength={4000}
            style={{
              flex: 1,
              padding: 12,
              maxHeight: 120,
              minHeight: 44,
              fontSize: 16,
              fontFamily: "Urbanist-Medium",
              color: colors.ink,
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("chat.sendA11y")}
            accessibilityState={{ disabled: !ready || busy || !draft.trim() }}
            disabled={!ready || busy || !draft.trim()}
            onPress={() => void send()}
            style={{
              width: 48,
              height: 48,
              borderRadius: 22,
              backgroundColor: colors.primary,
              opacity: !draft.trim() || busy ? 0.45 : 1,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LineIcon name="arrowUpRight" size={23} color={colors.onPrimary} />
          </Pressable>
        </View>
        <AppText style={{ color: colors.muted, fontSize: 12, textAlign: "center" }}>
          {t("chat.privacyNote")}
        </AppText>
      </View>

      <ModalSheet
        visible={history}
        onClose={() => setHistory(false)}
        variant="dialog"
        showHandle={false}
        accessibilityLabel={t("chat.historyModalTitle")}
        contentClassName="w-full max-w-[520px] bg-card rounded-[24px] p-5"
        contentStyle={{ gap: 12 }}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <AppText weight="bold" style={{ fontSize: 22, color: colors.ink }}>
            {t("chat.historyModalTitle")}
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("chat.closeHistoryA11y")}
            onPress={() => setHistory(false)}
            style={actionStyle}
          >
            <LineIcon name="close" size={22} color={colors.ink} />
          </Pressable>
        </View>
        <FlatList
          data={threads}
          style={{ flexShrink: 1, minHeight: 0 }}
          keyExtractor={(thread) => thread.id}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <AppText style={{ color: colors.muted }}>{t("chat.historyEmpty")}</AppText>
          }
          renderItem={({ item: thread }) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
                gap: 8,
              }}
            >
              <Pressable
                accessibilityRole="button"
                style={{ flex: 1, minHeight: 48, paddingVertical: 14, gap: 4 }}
                onPress={() => {
                  setActive(thread.id);
                  setDraft("");
                  setError("");
                  setHistory(false);
                }}
              >
                <AppText weight="semibold" numberOfLines={2} style={{ color: colors.ink }}>
                  {thread.title}
                </AppText>
                <AppText style={{ fontSize: 12, color: colors.muted }}>
                  {new Date(thread.updatedAt).toLocaleDateString(localeTag)} · {t("chat.msgCount", { count: thread.messages.length })}
                </AppText>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("chat.deleteChatA11y", { title: thread.title })}
                onPress={() => void handleDeleteThread(thread.id)}
                style={actionStyle}
              >
                <LineIcon name="trash" size={20} color={colors.bad} />
              </Pressable>
            </View>
          )}
        />
      </ModalSheet>
    </View>
  );
}
