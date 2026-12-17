import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { easeLuxury } from '../../motion/presets.js';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { SolaraBotMascot } from './SolaraBotMascot.jsx';
import { postAiChat, streamAiChat } from '../../services/api/aiChatApi.js';
import { useBranches, useRoomsList } from '../../hooks/useCatalog.js';
import { buildConciergeCatalogDigest } from '../ai/conciergeCatalogDigest.js';
import { ConciergeMessageContent } from './ConciergeMessageContent.jsx';
import { useConciergePageBranch } from '../ai/useConciergePageBranch.js';
import { buildApiMessages } from '../ai/conciergeApiMessages.js';
import { buildOfflineConciergeReply } from '../ai/buildOfflineConciergeReply.js';
import {
  getAiChatHttpStatus,
  guestConciergeErrorMessage,
  isAiProxyUnavailableStatus,
  isConciergeConnectionFailure,
} from '../ai/conciergeHttpStatus.js';
import {
  readConciergeMessages,
  writeConciergeMessages,
  clearConciergeMessages,
} from '../ai/conciergeSessionStorage.js';
import { buildBranchShortcuts } from '../ai/conciergeSiteRoutes.js';
import { RotateCcw } from 'lucide-react';

async function revealReplyProgressively(streamMsgId, text, setMessages, reduced) {
  const reply = text.trim();
  if (!reply) return;

  if (reduced || reply.length < 48) {
    setMessages((prev) => prev.map((m) => (m.id === streamMsgId ? { ...m, text: reply } : m)));
    return;
  }

  let full = '';
  const tokens = reply.split(/(\s+)/);
  for (const token of tokens) {
    full += token;
    const snapshot = full;
    setMessages((prev) => prev.map((m) => (m.id === streamMsgId ? { ...m, text: snapshot } : m)));
    await new Promise((r) => setTimeout(r, 18));
  }
}

const ASSISTANT_NAME = 'Reaksa';

function createWelcomeMessage(t) {
  return {
    id: 1,
    sender: 'ai',
    text: t(
      'concierge.welcome',
      `Welcome to Solara Resort & Spa. I'm ${ASSISTANT_NAME}, your AI concierge. How may I help you plan a stay at Kampot, Kep, Siem Reap, or Koh Rong today?`,
    ),
  };
}

/** True when the floating dining order panel is on screen below the `md` breakpoint. */
function useMobileDiningCartBarVisible() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const mq = window.matchMedia('(max-width: 767px)');

    const sync = () => {
      if (!mq.matches) {
        setVisible(false);
        return;
      }
      const el = document.querySelector('[data-dining-order-summary]');
      if (!el) {
        setVisible(false);
        return;
      }
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') {
        setVisible(false);
        return;
      }
      const { width, height } = el.getBoundingClientRect();
      setVisible(width > 0 && height > 0);
    };

    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'aria-hidden'],
    });
    mq.addEventListener('change', sync);
    window.addEventListener('resize', sync, { passive: true });

    return () => {
      observer.disconnect();
      mq.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  return visible;
}

export const GeminiAssistantWidget = () => {
  const { language, t } = useApp();
  const diningCartBarOnMobile = useMobileDiningCartBarVisible();
  const reduced = useReducedMotion();
  const { pathname } = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [launcherHover, setLauncherHover] = useState(false);
  const [messages, setMessages] = useState(() => readConciergeMessages() ?? []);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const messagesEndRef = useRef(null);
  const streamAbortRef = useRef(null);
  const activeSendRef = useRef(0);
  const persistTimerRef = useRef(null);

  const { branches } = useBranches({ per_page: 50 }, { enabled: isOpen });
  const { rooms } = useRoomsList({ per_page: 50 }, { enabled: isOpen });
  const pageBranch = useConciergePageBranch(branches);

  const catalogContext = useMemo(
    () => buildConciergeCatalogDigest(branches, rooms, language),
    [branches, rooms, language],
  );

  const branchShortcuts = useMemo(
    () => buildBranchShortcuts(branches, language),
    [branches, language],
  );

  const headerSubtitle = t('concierge.headerSubtitle', 'Luxury AI Concierge · Instant replies');

  const suggestedQuestions = useMemo(
    () => [
      t('concierge.suggestion1', 'Romantic room recommendations?'),
      t('concierge.suggestion2', 'What are the check-in hours?'),
      t('concierge.suggestion3', 'Popular Khmer dishes & dining?'),
      t('concierge.suggestion4', 'How can I contact the front desk?'),
    ],
    [t],
  );

  const pendingAiReply = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m.sender === 'ai' || m.role === 'assistant' || m.role === 'model') {
        return m;
      }
    }
    return null;
  }, [messages]);

  const streamingText = pendingAiReply?.text ?? '';
  const showThinking =
    isTyping ||
    (isStreaming &&
      pendingAiReply != null &&
      pendingAiReply.id !== 1 &&
      !String(streamingText).trim());

  const isLoading = isTyping || isStreaming;

  const inputPlaceholder = t('concierge.inputPlaceholder', 'Ask Reaksa about villas, dining...');

  const closeAndNavigate = useCallback(() => {
    setIsOpen(false);
  }, []);

  useEffect(() => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
    }
    if (isStreaming) {
      return undefined;
    }
    persistTimerRef.current = setTimeout(() => {
      writeConciergeMessages(messages);
    }, 200);
    return () => {
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
      }
    };
  }, [messages, isStreaming]);

  useEffect(() => {
    return () => {
      activeSendRef.current += 1;
      streamAbortRef.current?.abort();
    };
  }, [pathname]);

  useEffect(() => {
    return () => {
      activeSendRef.current += 1;
      streamAbortRef.current?.abort();
    };
  }, []);

  const handleClearChat = useCallback(() => {
    if (!window.confirm(t('concierge.clearConfirm', 'Clear chat history and start a new conversation?'))) {
      return;
    }
    streamAbortRef.current?.abort();
    activeSendRef.current += 1;
    const welcome = createWelcomeMessage(t);
    setMessages([welcome]);
    clearConciergeMessages();
    writeConciergeMessages([welcome]);
    setIsStreaming(false);
    setIsTyping(false);
    setInput('');
  }, [t]);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 1) {
        const welcome = createWelcomeMessage(t);
        if (prev[0].text === welcome.text) {
          return prev;
        }
        return [welcome];
      }
      return prev;
    });
  }, [language, t]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen]);

  useEffect(() => {
    const openFromNavbar = () => setIsOpen(true);
    window.addEventListener('solara:open-concierge', openFromNavbar);
    return () => window.removeEventListener('solara:open-concierge', openFromNavbar);
  }, []);

  useEffect(() => {
    setMessages((prev) => (prev.length === 0 ? [createWelcomeMessage(t)] : prev));
  }, [t]);

  const handleSend = async (textToSend) => {
    const query = (textToSend || input).trim();
    if (!query || isTyping || isStreaming) return;

    const userMsg = { id: Date.now(), sender: 'user', text: query };
    const streamMsgId = Date.now() + 1;
    const priorMessages = messages;
    const apiMessages = buildApiMessages(priorMessages, query);

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    const emptyReplyFallback = t(
      'concierge.emptyReplyFallback',
      'I would be delighted to assist you with booking a stay at Solara Resort & Spa. Please browse our Locations tab or contact our front desk.',
    );

    const chatPayload = {
      messages: apiMessages,
      branchId: pageBranch.branchId ?? null,
      branchName: pageBranch.branchName ?? null,
      language,
      catalogContext,
    };

    const sendId = activeSendRef.current + 1;
    activeSendRef.current = sendId;
    streamAbortRef.current?.abort();
    const abortController = new AbortController();
    streamAbortRef.current = abortController;

    const isStaleSend = () => activeSendRef.current !== sendId;

    const applyJsonReplyToStreamBubble = async (replyText) => {
      const finalText = replyText || emptyReplyFallback;
      if (!reduced && finalText.length >= 48) {
        setMessages((prev) => prev.map((m) => (m.id === streamMsgId ? { ...m, text: '' } : m)));
        await revealReplyProgressively(streamMsgId, finalText, setMessages, reduced);
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === streamMsgId ? { ...m, text: finalText } : m)),
        );
      }
    };

    const isBrowserOffline = () =>
      typeof navigator !== 'undefined' && navigator.onLine === false;

    const applyConnectionErrorCard = () => {
      if (isStaleSend()) return;
      const errorText = t(
        'concierge.serverUnreachable',
        'Concierge service is momentarily unreachable. Please tap retry or speak with our front desk directly.',
      );
      setMessages((prev) => {
        const streamBubble = prev.find((m) => m.id === streamMsgId);
        const patch = {
          text: errorText,
          system: true,
          connectionError: true,
          retryQuery: query,
        };
        if (streamBubble) {
          return prev.map((m) => (m.id === streamMsgId ? { ...m, ...patch } : m));
        }
        return [...prev, { id: streamMsgId, sender: 'ai', ...patch }];
      });
    };

    const applyOfflineFallbackReply = async () => {
      if (isStaleSend()) return;
      setIsTyping(true);
      await new Promise((r) => setTimeout(r, 600));
      if (isStaleSend()) return;
      const reply = buildOfflineConciergeReply(query, language);
      setMessages((prev) => {
        const streamBubble = prev.find((m) => m.id === streamMsgId);
        if (streamBubble) {
          return prev.map((m) => (m.id === streamMsgId ? { ...m, text: reply, system: true } : m));
        }
        return [...prev, { id: Date.now() + 1, sender: 'ai', text: reply, system: true }];
      });
    };

    const handleProxyUnavailable = async () => {
      if (isBrowserOffline()) {
        await applyOfflineFallbackReply();
      } else {
        applyConnectionErrorCard();
      }
    };

    let jsonAttempted = false;

    const tryJsonFallback = async () => {
      if (jsonAttempted || isStaleSend() || abortController.signal.aborted) {
        return false;
      }
      jsonAttempted = true;

      try {
        const { reply } = await postAiChat({ ...chatPayload, signal: abortController.signal });
        if (abortController.signal.aborted || isStaleSend()) {
          return false;
        }
        await applyJsonReplyToStreamBubble(reply);
        return true;
      } catch (postErr) {
        if (postErr?.name === 'AbortError' || abortController.signal.aborted || isStaleSend()) {
          setMessages((prev) => prev.filter((m) => m.id !== streamMsgId));
          return false;
        }
        const status = getAiChatHttpStatus(postErr);
        if (!isAiProxyUnavailableStatus(status)) {
          setIsStreaming(false);
          setMessages((prev) => prev.filter((m) => m.id !== streamMsgId));
          throw postErr;
        }
        setMessages((prev) => prev.filter((m) => m.id !== streamMsgId));
        return false;
      }
    };

    try {
      let proxySucceeded = false;

      setMessages((prev) => [...prev, { id: streamMsgId, sender: 'ai', text: '' }]);
      setIsTyping(false);
      setIsStreaming(true);

      try {
        const { text: streamedText, streamError } = await streamAiChat(
          chatPayload,
          (snapshot) => {
            if (isStaleSend()) return;
            setMessages((prev) =>
              prev.map((m) => (m.id === streamMsgId ? { ...m, text: snapshot } : m)),
            );
          },
          { signal: abortController.signal },
        );
        if (abortController.signal.aborted || isStaleSend()) {
          setMessages((prev) => prev.filter((m) => m.id !== streamMsgId));
          return;
        }

        if (streamedText.trim()) {
          proxySucceeded = true;
        } else if (streamError || !streamedText.trim()) {
          proxySucceeded = await tryJsonFallback();
        }
      } catch (streamErr) {
        if (streamErr?.name === 'AbortError' || abortController.signal.aborted || isStaleSend()) {
          setMessages((prev) => prev.filter((m) => m.id !== streamMsgId));
          return;
        }
        const status = getAiChatHttpStatus(streamErr);
        if (!isAiProxyUnavailableStatus(status)) {
          setIsStreaming(false);
          setMessages((prev) => prev.filter((m) => m.id !== streamMsgId));
          throw streamErr;
        }
        proxySucceeded = await tryJsonFallback();
      }

      if (!proxySucceeded) {
        await handleProxyUnavailable();
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        return;
      }
      console.error('Gemini Concierge error:', err);

      if (isConciergeConnectionFailure(err)) {
        await handleProxyUnavailable();
        return;
      }

      const status = getAiChatHttpStatus(err);
      const errorText = guestConciergeErrorMessage(language, status);

      setMessages((prev) => {
        const hasStreamBubble = prev.some((m) => m.id === streamMsgId && m.sender === 'ai');
        if (hasStreamBubble) {
          return prev.map((m) =>
            m.id === streamMsgId ? { ...m, text: errorText, system: true } : m,
          );
        }
        return [...prev, { id: Date.now() + 1, sender: 'ai', text: errorText, system: true }];
      });
    } finally {
      if (activeSendRef.current === sendId) {
        setIsTyping(false);
        setIsStreaming(false);
      }
    }
  };

  return (
    <>
      {/* Floating launcher trigger */}
      <div
        className={`fixed right-6 z-50 pb-[env(safe-area-inset-bottom)] ${
          diningCartBarOnMobile ? 'bottom-24' : 'bottom-6'
        } sm:bottom-6`}
      >
        <AnimatePresence>
          {launcherHover && !isOpen && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 8, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.95 }}
              transition={{ duration: 0.2, ease: easeLuxury }}
              className="pointer-events-none absolute bottom-[calc(100%+0.65rem)] right-0 w-72 max-w-[min(18rem,calc(100vw-2.5rem))] p-4 rounded-2xl shadow-2xl backdrop-blur-md select-none text-left bg-white/95 border border-stone-200 text-stone-800 dark:bg-stone-900/95 dark:border-amber-500/30 dark:text-stone-200"
            >
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" aria-hidden />
                <span className="text-xs font-serif font-bold tracking-wide text-amber-800 dark:text-amber-300">
                  {t('concierge.hoverBadge', 'Reaksa • AI Concierge')}
                </span>
              </div>
              <p className="text-xs leading-relaxed font-sans text-stone-700 dark:text-stone-300">
                {t('concierge.hoverIntro', "I'm Reaksa, your personal 24/7 AI Concierge. Ask me about villa availability, dining menus, or resort amenities.")}
              </p>
              <div
                className="absolute -bottom-2 right-6 w-0 h-0 border-x-8 border-x-transparent border-t-8 border-t-white dark:border-t-stone-900"
                aria-hidden
              />
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          onMouseEnter={() => setLauncherHover(true)}
          onMouseLeave={() => setLauncherHover(false)}
          onFocus={() => setLauncherHover(true)}
          onBlur={() => setLauncherHover(false)}
          whileHover={reduced ? undefined : { scale: 1.06 }}
          whileTap={reduced ? undefined : { scale: 0.94 }}
          className="relative flex h-[4.25rem] w-[4.25rem] sm:h-[4.5rem] sm:w-[4.5rem] cursor-pointer items-center justify-center overflow-visible rounded-full bg-gradient-to-br from-slate-800 via-slate-900 to-navy-950 text-slate-100 border-2 border-cyan-400/40 shadow-[0_8px_32px_rgba(0,0,0,0.5),0_0_28px_rgba(34,211,238,0.18)] hover:border-cyan-300/55 hover:shadow-[0_10px_36px_rgba(34,211,238,0.28)] transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          aria-label={`Open ${ASSISTANT_NAME} — Solara AI assistant`}
          aria-expanded={isOpen}
          title={t('concierge.hoverIntro', "I'm Reaksa, your personal 24/7 AI Concierge. Ask me about villa availability, dining menus, or resort amenities.")}
        >
          <span className="pointer-events-none absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-slate-950 bg-emerald-400" />
          </span>

          <span className="relative flex h-full w-full items-center justify-center rounded-full bg-gradient-to-b from-white/10 to-transparent ring-1 ring-white/15">
            {isOpen ? (
              <svg className="h-6 w-6 text-cyan-200" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <SolaraBotMascot active={launcherHover} className="scale-[0.92] sm:scale-100" />
            )}
          </span>
        </motion.button>
      </div>

      {/* Floating Chat Modal */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: reduced ? 0 : 30, scale: reduced ? 1 : 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduced ? 0 : 30, scale: reduced ? 1 : 0.95 }}
            transition={{ duration: 0.25, ease: easeLuxury }}
            className={`fixed right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] sm:w-[410px] h-[80dvh] max-h-[680px] rounded-2xl shadow-2xl overflow-hidden flex flex-col transition-colors duration-200 bg-stone-50 border border-stone-200 text-stone-900 dark:bg-stone-950 dark:border-stone-800 dark:text-stone-100 ${
              diningCartBarOnMobile ? 'bottom-[8.25rem]' : 'bottom-[5.25rem]'
            } sm:bottom-[5.5rem]`}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b transition-colors bg-white/90 border-stone-200 text-stone-900 dark:bg-stone-900/90 dark:border-stone-800 dark:text-stone-100">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-stone-100 border border-stone-200 dark:bg-stone-950/80 dark:border-amber-500/30 flex items-center justify-center overflow-hidden shadow-inner shrink-0">
                  <SolaraBotMascot className="scale-[0.65]" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-serif text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {ASSISTANT_NAME}
                  </h3>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300/90 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden />
                    <span className="truncate">{headerSubtitle}</span>
                  </p>
                  {pageBranch.branchName && (
                    <p className="text-[10px] text-stone-500 dark:text-stone-400 mt-0.5 truncate max-w-[12rem]">
                      {t('concierge.browsing', 'Browsing')}: {pageBranch.branchName}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleClearChat}
                  disabled={messages.length <= 1 || isLoading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full transition-all duration-200 backdrop-blur-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm max-sm:px-2.5 min-h-[44px] sm:min-h-0 sm:py-1 bg-stone-100 text-stone-700 hover:text-amber-800 border border-stone-200 hover:border-amber-400/50 dark:bg-stone-800/80 dark:text-stone-300 dark:hover:text-amber-300 dark:border-stone-700/60 dark:hover:border-amber-500/40"
                  title={t('concierge.clearHistoryTitle', 'Clear chat history')}
                  aria-label={t('concierge.clearChatAria', 'Clear chat')}
                >
                  <RotateCcw className="w-3 h-3 text-amber-600 dark:text-amber-400/80 shrink-0" aria-hidden />
                  <span className="whitespace-nowrap max-sm:hidden">
                    {t('concierge.clearChat', 'Clear chat')}
                  </span>
                  <span className="whitespace-nowrap sm:hidden">
                    {t('concierge.clearChatShort', 'Clear')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-100 dark:text-stone-400 dark:hover:text-stone-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                  aria-label={`Close ${ASSISTANT_NAME} chat`}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Quick Branches Navigator Bar */}
            <div className="px-3 py-2 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px] transition-colors bg-stone-100/80 border-stone-200 dark:bg-stone-900/60 dark:border-stone-800/50">
              <span className="text-stone-500 dark:text-stone-400 shrink-0 text-[10px] uppercase tracking-wider font-semibold">
                {t('concierge.branchesLabel', 'Branches:')}
              </span>
              {branchShortcuts.map((branch, index) => (
                <Link
                  key={branch.to}
                  to={branch.to}
                  onClick={closeAndNavigate}
                  className={`px-2 py-0.5 rounded shrink-0 transition-colors border ${
                    index === 0
                      ? 'bg-amber-50 text-amber-900 border-amber-300/60 hover:bg-amber-100 dark:bg-stone-800 dark:hover:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/25'
                      : 'bg-white text-stone-600 border-stone-200 hover:text-stone-900 hover:bg-stone-50 dark:bg-stone-800 dark:hover:bg-white/10 dark:text-stone-400 dark:hover:text-stone-200 dark:border-stone-700'
                  }`}
                >
                  {branch.label}
                </Link>
              ))}
            </div>

            {/* Chat Body */}
            <div className="flex-1 p-4 overflow-y-auto space-y-3.5 text-xs bg-stone-50 dark:bg-stone-950">
              {messages.map((m) => {
                const isUser = m.sender === 'user' || m.role === 'user';
                const isAssistant =
                  m.sender === 'ai' || m.role === 'assistant' || m.role === 'model';

                if (isAssistant && showThinking && pendingAiReply?.id === m.id) {
                  return null;
                }

                return (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: reduced ? 0 : 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, ease: easeLuxury }}
                    className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {isUser ? (
                      <div className="ml-auto flex max-w-[85%] justify-end">
                        <div className="rounded-2xl rounded-tr-sm px-4 py-2.5 text-sm font-medium shadow-md bg-gradient-to-r from-amber-500 to-amber-600 text-stone-950 leading-relaxed">
                          {m.text}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2.5 max-w-[88%]">
                        <SolaraBotMascot size="sm" isThinking={false} className="mt-0.5" />
                        {m.connectionError ? (
                          <div
                            role="alert"
                            className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-amber-300/70 bg-gradient-to-br from-amber-50/95 via-white to-stone-50 px-4 py-3.5 shadow-md dark:border-amber-500/35 dark:from-amber-950/50 dark:via-stone-900/90 dark:to-stone-950"
                          >
                            <p className="text-sm font-medium leading-relaxed text-stone-800 dark:text-stone-100">
                              {m.text ||
                                t(
                                  'concierge.serverUnreachable',
                                  'Concierge service is momentarily unreachable. Please tap retry or speak with our front desk directly.',
                                )}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                const retryText = m.retryQuery;
                                setMessages((prev) => prev.filter((msg) => msg.id !== m.id));
                                if (retryText) {
                                  handleSend(retryText);
                                }
                              }}
                              disabled={isTyping || isStreaming}
                              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-amber-400/60 bg-amber-500 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-stone-950 shadow-sm transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45 dark:border-amber-500/50"
                            >
                              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden />
                              {t('concierge.retry', 'Retry')}
                            </button>
                          </div>
                        ) : (
                          <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm transition-colors text-sm leading-relaxed bg-white border border-stone-200 text-stone-800 dark:bg-stone-900/90 dark:border-stone-800 dark:text-stone-200">
                            <ConciergeMessageContent
                              content={m.text}
                              branches={branches}
                              onNavigate={closeAndNavigate}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                );
              })}

              {showThinking && (
                <motion.div
                  initial={{ opacity: 0, y: reduced ? 0 : 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: easeLuxury }}
                  className="flex items-start gap-2.5 max-w-[85%] animate-fadeIn"
                >
                  <SolaraBotMascot size="sm" isThinking className="mt-0.5" />
                  <div className="rounded-2xl rounded-tl-sm px-4 py-3 shadow-md backdrop-blur-md transition-colors bg-white border border-amber-400/40 text-amber-900 dark:bg-stone-900/80 dark:border-amber-500/25 dark:text-amber-300">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-serif font-medium tracking-wide">
                        {t('concierge.thinking', 'Reaksa is thinking...')}
                      </span>
                      <div className="flex items-center gap-1" aria-hidden>
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce [animation-delay:-0.3s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce [animation-delay:-0.15s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce" />
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Suggested prompts */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none px-4 pt-2 border-t transition-colors border-stone-200 bg-stone-100/60 dark:border-stone-800/60 dark:bg-stone-950/40">
              {suggestedQuestions.map((chip, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSend(chip)}
                  disabled={isTyping || isStreaming}
                  className="px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all shadow-sm disabled:opacity-40 shrink-0 bg-white hover:bg-amber-50 text-stone-700 border border-stone-200 hover:border-amber-400 dark:bg-stone-900 dark:hover:bg-stone-800 dark:text-stone-300 dark:border-stone-800 dark:hover:border-amber-500/40"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-3 border-t transition-colors bg-white border-stone-200 dark:bg-stone-900/90 dark:border-stone-800"
            >
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl transition-colors bg-stone-100 border border-stone-200 focus-within:border-amber-500 dark:bg-stone-800 dark:border-stone-800 dark:focus-within:border-amber-500/60">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={inputPlaceholder}
                className="flex-1 min-w-0 bg-transparent text-base sm:text-sm focus:outline-none text-stone-900 placeholder-stone-400 dark:text-stone-100 dark:placeholder-stone-500"
              />
              <button
                type="submit"
                disabled={!input.trim() || isTyping || isStreaming}
                className="p-2.5 shrink-0 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-stone-950 font-bold transition-all shadow-md hover:shadow-amber-500/30"
                aria-label="Send message"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                </svg>
              </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
