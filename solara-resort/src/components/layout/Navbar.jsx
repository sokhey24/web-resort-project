import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMotionPresets } from '../../motion/useMotionPresets.js';
import {
  Sun,
  Moon,
  Globe,
  User,
  Menu,
  X,
  Calendar,
  LogOut,
  Bell,
  ChevronDown,
  Phone,
  Mail,
  Clock,
  MessageCircle,
  ShoppingBag,
} from 'lucide-react';
import { SITE_CONTACT } from '../../constants/siteContact.js';
import { useApp } from '../../context/AppContext.jsx';
import { useDiningCart } from '../../pages/Dining/useDiningCart.js';
import {
  DINING_CART_OPEN_EVENT,
  DINING_CART_OPEN_FLAG,
  isDiningCartSurfacePath,
} from '../../pages/Dining/CardlistSummaryOrder.jsx';
import { Button } from '../ui/Button.jsx';
import { BrandLogo } from '../brand/BrandLogo.jsx';
import { SignOutConfirmDialog } from '../auth/SignOutConfirmDialog.jsx';
import { useWebsiteContent } from '../../hooks/useWebsiteContent.js';
import {
  resolveBrandWordmark,
  resolveContactDetails,
} from '../../util/marketingContent.js';
import {
  isDropdownGroupActive,
  isNavPathActive,
  resolveMainNavigation,
} from '../../util/navMenu.js';

const MOBILE_NAV_PANEL_ID = 'solara-mobile-nav-panel';
const SCROLL_THRESHOLD = 20;
/** Reads pre-hydrate --site-header-height from CSS (responsive fallback until measured). */
function readFallbackHeaderHeightPx() {
  if (typeof document === 'undefined') return 68;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--site-header-height');
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 68;
}

function openConciergeChat() {
  window.dispatchEvent(new CustomEvent('solara:open-concierge'));
}

function NavUnderline({ active }) {
  return (
    <span
      className={`absolute bottom-0 left-0 right-0 h-0.5 bg-gold rounded-full origin-center transition-all duration-200 ${
        active ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-75'
      }`}
      aria-hidden
    />
  );
}

function PrimaryNavLink({ to, active, headerBarSolid, children, onNavigate }) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      className={primaryNavLinkClass(active, headerBarSolid)}
      aria-current={active ? 'page' : undefined}
    >
      {children}
      <NavUnderline active={active} />
    </Link>
  );
}

function PrimaryNavExternal({ href, headerBarSolid, children, onNavigate }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onNavigate}
      className={primaryNavLinkClass(false, headerBarSolid)}
    >
      {children}
      <NavUnderline active={false} />
    </a>
  );
}

function mobileNavRowClass(active) {
  return `relative text-sm font-medium tracking-wide min-h-[44px] flex items-center px-3 rounded-[var(--radius-button)] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 ${
    active
      ? 'text-gold font-semibold bg-gold/10 border border-gold/25'
      : 'text-text border border-transparent hover:bg-surface-hover hover:text-gold'
  }`;
}

function primaryNavLinkClass(active, headerBarSolid) {
  const inactive = headerBarSolid
    ? 'text-text/90 hover:text-gold'
    : 'text-white/95 hover:text-gold-light';
  return `relative whitespace-nowrap text-sm font-medium tracking-wide transition-colors duration-200 py-2 px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 rounded-sm ${
    active ? 'text-gold font-semibold' : inactive
  }`;
}

function NavDropdown({ label, items, groupActive, isItemActive, headerBarSolid }) {
  const location = useLocation();
  const navigate = useNavigate();
  const containerRef = useRef(null);
  const closeTimerRef = useRef(null);
  const [open, setOpen] = useState(false);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => setOpen(false), 280);
  }, [clearCloseTimer]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('click', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

  const openMenu = () => {
    clearCloseTimer();
    setOpen(true);
  };

  const toggleMenu = () => {
    clearCloseTimer();
    setOpen((prev) => !prev);
  };

  const goToItem = (item) => (e) => {
    e.preventDefault();
    clearCloseTimer();
    setOpen(false);
    if (item.isExternal) {
      window.open(item.path, '_blank', 'noopener,noreferrer');
      return;
    }
    navigate(item.path);
  };

  return (
    <div
      ref={containerRef}
      className="relative"
      onPointerEnter={openMenu}
      onPointerLeave={scheduleClose}
    >
      <button
        type="button"
        className={`inline-flex items-center gap-1 ${primaryNavLinkClass(groupActive, headerBarSolid)}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={toggleMenu}
        onFocus={openMenu}
        onBlur={(e) => {
          if (!containerRef.current?.contains(e.relatedTarget)) {
            scheduleClose();
          }
        }}
      >
        <span>{label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
            open ? 'rotate-180' : ''
          } ${groupActive ? 'text-gold' : ''}`}
          aria-hidden
        />
        <span
          className={`absolute bottom-0 left-0 right-0 h-0.5 bg-gold rounded-full origin-center transition-all duration-200 ${
            groupActive ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-75'
          }`}
          aria-hidden
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="absolute left-1/2 -translate-x-1/2 top-full z-[60] min-w-[280px]"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onPointerEnter={clearCloseTimer}
            onPointerLeave={scheduleClose}
          >
            {/* Invisible bridge so pointer does not leave the hover zone between trigger and panel */}
            <div className="h-2.5" aria-hidden />
            <div
              className="w-80 min-w-[300px] rounded-2xl p-3 bg-[#0f1419]/95 dark:bg-slate-900/95 border border-amber-500/25 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-md"
              role="menu"
            >
              <ul className="flex flex-col gap-0.5">
                {items.map((item) => {
                  const active = isItemActive(item.path);
                  const Icon = item.icon;
                  const rowClass = `group flex items-start gap-3.5 rounded-xl p-3 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                    active
                      ? 'bg-amber-500/15 text-amber-400'
                      : 'text-slate-100 hover:bg-white/5'
                  }`;
                  const inner = (
                    <>
                      <span className="p-2 rounded-lg bg-white/5 text-amber-400 shrink-0 group-hover:scale-110 transition-transform motion-reduce:transform-none">
                        <Icon className="w-4 h-4" aria-hidden />
                      </span>
                      <span className="min-w-0 text-left">
                        <span className="block text-sm font-semibold tracking-wide text-white group-hover:text-amber-300">
                          {item.label}
                        </span>
                        <span className="block text-xs text-slate-300 mt-0.5 line-clamp-1 group-hover:text-slate-200">
                          {item.sub}
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <li key={item.id || item.path} role="none">
                      {item.isExternal ? (
                        <a
                          href={item.path}
                          role="menuitem"
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={goToItem(item)}
                          className={rowClass}
                        >
                          {inner}
                        </a>
                      ) : (
                        <Link
                          to={item.path}
                          role="menuitem"
                          onClick={goToItem(item)}
                          className={rowClass}
                          aria-current={active ? 'page' : undefined}
                        >
                          {inner}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MobileNavAccordion({
  label,
  items,
  groupActive,
  isItemActive,
  onLinkClick,
  t,
  sectionId,
}) {
  const location = useLocation();
  const [expanded, setExpanded] = useState(false);
  const panelId = `${sectionId}-panel`;

  useEffect(() => {
    setExpanded(false);
  }, [location.pathname]);

  return (
    <div className="rounded-[var(--radius-button)] border border-border/80 bg-surface/40 overflow-hidden">
      <button
        type="button"
        id={`${sectionId}-trigger`}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded((prev) => !prev)}
        aria-label={
          expanded
            ? t('nav.collapseSection', 'Collapse section')
            : t('nav.expandSection', 'Expand section')
        }
        className={`w-full flex items-center justify-between gap-3 min-h-[48px] px-3 text-sm font-medium tracking-wide transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 ${
          groupActive ? 'text-gold font-semibold bg-gold/10' : 'text-text hover:bg-surface-hover'
        }`}
      >
        <span>{label}</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
            expanded ? 'rotate-180' : ''
          }`}
          aria-hidden
        />
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            id={panelId}
            role="region"
            aria-labelledby={`${sectionId}-trigger`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="overflow-hidden border-t border-border/60"
          >
            <ul className="flex flex-col gap-1 p-2 pb-3">
              {items.map((item) => {
                const active = isItemActive(item.path);
                const Icon = item.icon;
                const rowClass = `group flex items-start gap-3 min-h-[44px] rounded-xl px-3 py-2.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 ${
                  active
                    ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                    : 'text-text border border-transparent hover:bg-surface-hover hover:text-gold'
                }`;
                const inner = (
                  <>
                    <Icon className="w-4 h-4 text-gold shrink-0 mt-0.5" aria-hidden />
                    <span className="min-w-0 text-left normal-case tracking-normal">
                      <span className="block text-sm font-medium">{item.label}</span>
                      <span className="block text-[11px] text-muted mt-0.5">{item.sub}</span>
                    </span>
                  </>
                );
                return (
                  <li key={item.id || item.path}>
                    {item.isExternal ? (
                      <a
                        href={item.path}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={onLinkClick}
                        className={rowClass}
                      >
                        {inner}
                      </a>
                    ) : (
                      <Link
                        to={item.path}
                        onClick={onLinkClick}
                        className={rowClass}
                        aria-current={active ? 'page' : undefined}
                      >
                        {inner}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function navSegmentTrackClass(isScrolled) {
  return isScrolled
    ? 'inline-flex items-center rounded-[var(--radius-button)] bg-surface/95 p-0.5 border border-border shadow-sm backdrop-blur-sm'
    : 'inline-flex items-center rounded-[var(--radius-button)] bg-black/40 p-0.5 border border-white/15 backdrop-blur-sm';
}

function navSegmentButtonClass(active, isScrolled, variant = 'lang') {
  const sizeClass =
    variant === 'langWide' ? 'h-8 min-h-8 w-[5.75rem] max-w-[5.75rem]' : 'h-8 min-h-8 w-[4.75rem] max-w-[4.75rem]';

  const base = `inline-flex items-center justify-center shrink-0 ${sizeClass} rounded-md text-xs font-medium box-border border border-solid transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 shadow-none`;

  if (active) {
    return `${base} bg-gold text-slate-950 border-gold/40`;
  }

  return isScrolled
    ? `${base} border-transparent text-text-secondary hover:text-text hover:bg-surface-hover/80`
    : `${base} border-transparent text-slate-300 hover:text-white hover:bg-white/10`;
}

/** Hero overlay = light text; scrolled solid bar = theme semantic tokens. */
function navBarForegroundMuted(isScrolled) {
  return isScrolled ? 'text-text-secondary hover:text-gold' : 'text-slate-200 hover:text-gold';
}

function navBarForeground(isScrolled) {
  return isScrolled ? 'text-text' : 'text-slate-200';
}

function NavAuthActionsPlaceholder({ t }) {
  return (
    <div
      className="flex items-center gap-1.5 sm:gap-2 shrink-0"
      role="status"
      aria-live="polite"
      aria-label={t('auth.sessionLoading', 'Verifying guest session...')}
    >
      <span
        className="hidden sm:block h-[34px] w-[4.5rem] rounded-[var(--radius-button)] border border-border/40 bg-surface/20 animate-pulse"
        aria-hidden
      />
      <span
        className="h-[40px] sm:h-[34px] w-[5.5rem] sm:w-[6.25rem] rounded-[var(--radius-button)] bg-gold/20 border border-gold/25 animate-pulse"
        aria-hidden
      />
    </div>
  );
}

function useMeasuredHeaderHeight(headerRef, remeasureDeps = []) {
  const [height, setHeight] = useState(readFallbackHeaderHeightPx);
  const appliedHeightRef = useRef(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return undefined;

    let frame = 0;

    const applyHeight = (px) => {
      const next = px > 0 ? px : readFallbackHeaderHeightPx();
      const prevApplied = appliedHeightRef.current;
      const changed =
        prevApplied == null || Math.abs(next - prevApplied) >= 2;
      if (changed) {
        appliedHeightRef.current = next;
        document.documentElement.style.setProperty('--site-header-height', `${next}px`);
      }
      setHeight((prev) => (prev === next ? prev : next));
    };

    const measure = () => {
      const measured = Math.round(el.getBoundingClientRect().height);
      applyHeight(measured);
    };

    const scheduleMeasure = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    scheduleMeasure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', scheduleMeasure);
      return () => {
        if (frame) cancelAnimationFrame(frame);
        window.removeEventListener('resize', scheduleMeasure);
      };
    }

    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(el);
    window.addEventListener('resize', scheduleMeasure);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-measure when nav content reflows (e.g. language)
  }, [headerRef, ...remeasureDeps]);

  return height;
}

export const Navbar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    theme,
    toggleTheme,
    language,
    setLanguage,
    t,
    user,
    authStatus,
    logout,
    unreadCount,
  } = useApp();
  const { grouped: groupedContent, loading: websiteContentLoading } =
    useWebsiteContent('navigation');
  const brandWordmark = useMemo(
    () => resolveBrandWordmark(groupedContent, { t, language }),
    [groupedContent, t, language]
  );
  const contactDetails = useMemo(
    () => resolveContactDetails(groupedContent, { t, language, siteContact: SITE_CONTACT }),
    [groupedContent, t, language]
  );
  const { totalCount: diningCartCount } = useDiningCart();

  const headerRef = useRef(null);
  const userMenuRef = useRef(null);
  const mobileMenuTriggerRef = useRef(null);
  const mobileNavFirstLinkRef = useRef(null);
  const mobileNavScrollRef = useRef(null);

  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const { reduced, scaleIn, fade, transition, duration } = useMotionPresets();

  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isWideNav, setIsWideNav] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );

  const mainNavItems = useMemo(
    () =>
      resolveMainNavigation(groupedContent, {
        t,
        language,
        loading: websiteContentLoading,
      }),
    [groupedContent, t, language, websiteContentLoading]
  );

  const headerHeight = useMeasuredHeaderHeight(headerRef, [
    language,
    mainNavItems.length,
    websiteContentLoading,
  ]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsWideNav(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const requestSignOut = () => {
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
    setSignOutConfirmOpen(true);
  };

  const handleSignOutConfirm = async () => {
    setSigningOut(true);
    await logout();
    setSigningOut(false);
    setSignOutConfirmOpen(false);
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
    navigate('/', { replace: true });
  };

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > SCROLL_THRESHOLD);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return undefined;

    const handlePointerDown = (e) => {
      if (signOutConfirmOpen) return;
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [userMenuOpen, signOutConfirmOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    mobileNavScrollRef.current?.scrollTo(0, 0);
    const id = requestAnimationFrame(() => {
      mobileNavFirstLinkRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [mobileMenuOpen]);

  const closeMobileMenu = useCallback(() => {
    setMobileMenuOpen(false);
    requestAnimationFrame(() => {
      mobileMenuTriggerRef.current?.focus();
    });
  }, []);

  const openDiningCart = useCallback(() => {
    setMobileMenuOpen(false);
    setUserMenuOpen(false);

    if (isDiningCartSurfacePath(location.pathname)) {
      window.dispatchEvent(new CustomEvent(DINING_CART_OPEN_EVENT));
      return;
    }

    sessionStorage.setItem(DINING_CART_OPEN_FLAG, '1');
    navigate('/dining');
  }, [location.pathname, navigate]);

  const chooseLanguage = useCallback(
    (lang) => {
      if (lang === language) return;
      setLanguage(lang);
    },
    [language, setLanguage]
  );

  const pathname = location.pathname;
  const isDropdownActive = useCallback((path) => isNavPathActive(path, pathname), [pathname]);

  const themeToggleLabel =
    theme === 'dark'
      ? t('nav.switchToLightMode', 'Switch to light mode')
      : t('nav.switchToDarkMode', 'Switch to dark mode');

  const menuTopPx = headerHeight > 0 ? headerHeight : readFallbackHeaderHeightPx();
  const headerBarSolid = isScrolled || mobileMenuOpen;

  const logoTitleClass = headerBarSolid
    ? 'text-xl font-bold font-serif tracking-[0.2em] text-text'
    : 'text-xl font-bold font-serif tracking-[0.2em] text-white';

  const logoTaglineClass = headerBarSolid
    ? 'text-[9px] uppercase tracking-[0.25em] text-gold -mt-1 font-sans'
    : 'text-[9px] uppercase tracking-[0.25em] text-gold-light -mt-1 font-sans';

  const iconBtnClass = `p-2 rounded-[var(--radius-button)] transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 ${navBarForegroundMuted(headerBarSolid)}`;

  const mobileMenuMaxHeight = `calc(100dvh - ${menuTopPx}px)`;

  const resortDisplayName = brandWordmark.displayName;
  const topBarMuted = headerBarSolid ? 'text-text-secondary' : 'text-slate-300';
  const topBarLink = headerBarSolid
    ? 'text-text-secondary hover:text-gold'
    : 'text-slate-200 hover:text-gold-light';
  const topBarBorder = headerBarSolid ? 'border-border/60' : 'border-white/10';
  const topBarBg = headerBarSolid ? 'bg-bg-secondary/80' : 'bg-black/35';

  return (
    <header
      ref={headerRef}
      className={`fixed top-0 left-0 right-0 z-50 overflow-visible transition-[background-color,box-shadow,border-color] duration-300 ${
        headerBarSolid
          ? 'bg-bg/95 backdrop-blur-xl border-b border-border shadow-sm'
          : 'bg-gradient-to-b from-black/30 via-black/10 to-transparent backdrop-blur-[2px]'
      }`}
    >
      <div
        className={`hidden sm:block ${topBarBg} border-b ${topBarBorder} backdrop-blur-md transition-colors duration-300`}
        aria-label={t('nav.utilityBar', 'Resort contact and concierge')}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3 py-1.5 min-h-[34px] text-[10px] sm:text-[11px]">
            <p
              className={`hidden lg:block font-medium tracking-wide truncate shrink min-w-0 ${headerBarSolid ? 'text-text' : 'text-white'}`}
              title={resortDisplayName}
            >
              {resortDisplayName}
            </p>
            <div className="flex flex-1 lg:flex-none items-center justify-start lg:justify-center gap-x-3 sm:gap-x-4 overflow-x-auto no-scrollbar min-w-0">
              <span className={`lg:hidden font-medium shrink-0 ${headerBarSolid ? 'text-text' : 'text-white'}`}>
                {brandWordmark.name}
              </span>
              <a
                href={contactDetails.phoneHref || SITE_CONTACT.phoneHref}
                className={`inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors ${topBarLink}`}
              >
                <Phone className="w-3 h-3 text-gold shrink-0" aria-hidden />
                <span>{contactDetails.phonePrimary || SITE_CONTACT.phone}</span>
              </a>
              <a
                href={SITE_CONTACT.emailHref}
                className={`hidden sm:inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors max-w-[11rem] sm:max-w-none truncate ${topBarLink}`}
              >
                <Mail className="w-3 h-3 text-gold shrink-0" aria-hidden />
                <span className="truncate">{SITE_CONTACT.email}</span>
              </a>
              <span className={`hidden md:inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap ${topBarMuted}`}>
                <Clock className="w-3 h-3 text-gold shrink-0" aria-hidden />
                {t('nav.conciergeHours', '24/7 Concierge')}
              </span>
            </div>
            <button
              type="button"
              onClick={openConciergeChat}
              className={`inline-flex items-center gap-1.5 shrink-0 font-semibold uppercase tracking-wider transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 rounded-sm px-1 ${
                headerBarSolid ? 'text-gold hover:text-gold-light' : 'text-gold-light hover:text-white'
              }`}
              aria-label={t('nav.openConciergeChat', 'Open AI concierge chat')}
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden />
              <span className="hidden sm:inline">{t('nav.liveChat', 'Live Chat')}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 sm:py-3 lg:py-4">
        <div className="flex flex-nowrap items-center justify-between gap-2 sm:gap-3 lg:gap-4 min-w-0 min-h-[48px] sm:min-h-[52px] lg:min-h-[56px]">
          <div className="min-w-0 flex-1 sm:flex-initial sm:max-w-[min(100%,11rem)] lg:max-w-none">
            <BrandLogo
              to="/"
              showWordmark
              name={brandWordmark.name}
              tagline={brandWordmark.tagline}
              imageAlt={brandWordmark.displayName}
              homeAriaLabel={brandWordmark.homeAriaLabel}
              imgClassName="h-9 w-auto max-w-[40px] sm:h-10 sm:max-w-[52px] object-contain object-left shrink-0"
              linkClassName="w-full"
              className="w-full min-w-0 max-w-full"
              titleClassName={`${logoTitleClass} block truncate text-[15px] leading-tight sm:text-lg lg:text-xl max-sm:tracking-[0.12em] sm:tracking-[0.2em]`}
              taglineClassName={`${logoTaglineClass} hidden md:block`}
            />
          </div>

          <nav
            className="hidden lg:flex flex-1 flex-nowrap items-center justify-center gap-4 xl:gap-6 min-w-0 min-h-[44px] mx-2"
            aria-label={t('nav.primaryNavigation', 'Primary navigation')}
          >
            {mainNavItems.map((item) => {
              const dropdownItems = item.dropdownItems || [];
              if (item.isDropdown) {
                return (
                  <NavDropdown
                    key={item.id}
                    label={item.label}
                    items={dropdownItems}
                    groupActive={isDropdownGroupActive(dropdownItems, pathname)}
                    isItemActive={isDropdownActive}
                    headerBarSolid={headerBarSolid}
                  />
                );
              }
              if (item.isExternal) {
                return (
                  <PrimaryNavExternal key={item.id} href={item.path} headerBarSolid={headerBarSolid}>
                    {item.label}
                  </PrimaryNavExternal>
                );
              }
              const active = isNavPathActive(item.path, pathname);
              return (
                <PrimaryNavLink key={item.id} to={item.path} active={active} headerBarSolid={headerBarSolid}>
                  {item.label}
                </PrimaryNavLink>
              );
            })}
          </nav>

          <div className="hidden sm:flex flex-nowrap items-center gap-1 sm:gap-1.5 md:gap-2 lg:gap-2.5 shrink-0 min-w-0">
            <div
              role="group"
              aria-label={t('nav.translate', 'Language')}
              className={`notranslate ${navSegmentTrackClass(headerBarSolid)} hidden lg:inline-flex gap-1 pl-1.5 pr-0.5`}
            >
              <Globe className="w-3.5 h-3.5 text-gold shrink-0 self-center ml-0.5" aria-hidden />
              <button
                type="button"
                onClick={() => chooseLanguage('km')}
                className={`${navSegmentButtonClass(language === 'km', headerBarSolid, 'lang')} gap-1`}
                aria-pressed={language === 'km'}
                title={t('nav.languageKhTitle', 'Khmer language')}
              >
                <span>ខ្មែរ</span>
              </button>
              <button
                type="button"
                onClick={() => chooseLanguage('en')}
                className={`${navSegmentButtonClass(language === 'en', headerBarSolid, 'lang')} gap-1`}
                aria-pressed={language === 'en'}
                title={t('nav.languageEnTitle', 'English language')}
              >
                <span>{t('nav.languageEnShort', 'EN')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className={`hidden lg:inline-flex hover:bg-surface/50 ${iconBtnClass}`}
              title={themeToggleLabel}
              aria-label={themeToggleLabel}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-gold shrink-0" aria-hidden />
              ) : (
                <Moon className={`w-4 h-4 shrink-0 ${headerBarSolid ? 'text-text' : 'text-slate-200'}`} aria-hidden />
              )}
            </button>

            {diningCartCount > 0 && (
              <button
                type="button"
                onClick={openDiningCart}
                className={`relative inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-[var(--radius-button)] hover:bg-surface/50 ${iconBtnClass}`}
                title={t('nav.diningCart', 'View dining order')}
                aria-label={`${t('nav.diningCart', 'View dining order')} (${diningCartCount})`}
              >
                <ShoppingBag className="w-4 h-4 text-gold shrink-0" aria-hidden />
                <span
                  className="absolute -top-0.5 -right-0.5 min-w-[1.125rem] h-[1.125rem] px-1 rounded-full bg-gold text-slate-950 text-[10px] font-bold flex items-center justify-center tabular-nums leading-none border border-slate-950/10"
                  aria-hidden
                >
                  {diningCartCount > 99 ? '99+' : diningCartCount}
                </span>
              </button>
            )}

            {authStatus === 'loading' ? (
              <NavAuthActionsPlaceholder t={t} />
            ) : user ? (
              <div className="relative" ref={userMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setUserMenuOpen((open) => !open);
                    window.dispatchEvent(new CustomEvent('solara:dining-cart-blur'));
                  }}
                  className="flex items-center gap-2 p-1.5 rounded-[var(--radius-button)] hover:bg-surface/60 transition-colors duration-200 cursor-pointer border border-transparent hover:border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                  aria-expanded={userMenuOpen}
                  aria-haspopup="true"
                  aria-label={t('nav.userAccountMenu', 'User account menu')}
                >
                  {user?.avatar ? (
                    <img
                      src={user.avatar}
                      alt=""
                      className="w-7 h-7 rounded-full object-cover border border-gold/40"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-full bg-gold/15 border border-gold/40 flex items-center justify-center text-gold shrink-0">
                      <User className="w-3.5 h-3.5" aria-hidden />
                    </span>
                  )}
                  <span
                    className={`hidden md:inline text-xs font-medium max-w-[100px] lg:max-w-[110px] truncate ${navBarForeground(headerBarSolid)}`}
                  >
                    {user.name}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-muted transition-transform duration-200 ${userMenuOpen ? 'rotate-180' : ''}`}
                    aria-hidden
                  />
                </button>

                <AnimatePresence>
                  {userMenuOpen && (
                    <motion.div
                      className={`w-56 max-w-[min(20rem,calc(100vw-2rem))] bg-surface/95 backdrop-blur-md border border-border rounded-[var(--radius-modal)] shadow-2xl p-2 z-[110] text-text ${
                        isWideNav ? 'absolute right-0 mt-2' : 'fixed left-4 right-4'
                      }`}
                      style={isWideNav ? undefined : { top: menuTopPx + 8 }}
                      {...scaleIn()}
                      transition={transition(duration.button)}
                    >
                      <div className="px-3 py-2 border-b border-border/80 mb-1">
                        <p className="text-xs font-semibold text-text truncate">{user.name}</p>
                        <p className="text-[11px] text-muted truncate">{user.email}</p>
                        {user.memberTier && (
                          <div className="mt-1.5 inline-block text-[10px] font-semibold text-gold bg-gold/15 px-2 py-0.5 rounded border border-gold/30">
                            {user.memberTier}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-0.5">
                        <Link
                          to="/account"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-[var(--radius-button)] text-xs text-text hover:bg-surface-hover hover:text-gold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                        >
                          <User className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                          <span>{t('nav.account', 'Account Dashboard')}</span>
                        </Link>

                        <Link
                          to="/account/bookings"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-[var(--radius-button)] text-xs text-text hover:bg-surface-hover hover:text-gold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                        >
                          <Calendar className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                          <span>{t('nav.bookings', 'My Bookings')}</span>
                        </Link>

                        <Link
                          to="/account/notifications"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-[var(--radius-button)] text-xs text-text hover:bg-surface-hover hover:text-gold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                        >
                          <div className="flex items-center gap-2.5">
                            <Bell className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
                            <span>{t('nav.notifications', 'Notifications')}</span>
                          </div>
                          {unreadCount > 0 && (
                            <span
                              className="min-w-[1rem] h-4 px-1 rounded-full bg-gold text-slate-950 font-bold text-[10px] flex items-center justify-center"
                              aria-label={`${unreadCount} unread`}
                            >
                              {unreadCount}
                            </span>
                          )}
                        </Link>
                      </div>

                      <button
                        type="button"
                        onClick={requestSignOut}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-[var(--radius-button)] text-xs text-rose-400 hover:bg-surface-hover transition-colors text-left border-t border-border/60 mt-1 pt-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden />
                        <span>{t('nav.signOut', 'Sign Out')}</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/login')}
                  className="hidden sm:inline-flex text-xs py-1.5 px-2.5 lg:px-3 shrink-0"
                >
                  {t('nav.signIn', 'Sign In')}
                </Button>
                <Button
                  variant="gold"
                  size="sm"
                  onClick={() => navigate('/booking')}
                  className="text-xs py-1.5 px-2 sm:px-3 shrink-0 min-h-[40px] sm:min-h-[34px]"
                >
                  <span className="sm:hidden">{t('nav.bookShort', 'Book')}</span>
                  <span className="hidden sm:inline">{t('nav.bookStay', 'Book Stay')}</span>
                </Button>
              </div>
            )}
          </div>

          <button
            ref={mobileMenuTriggerRef}
            type="button"
            onClick={() => {
              setUserMenuOpen(false);
              setMobileMenuOpen((open) => !open);
            }}
            className={`lg:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] shrink-0 hover:bg-surface/50 ${iconBtnClass}`}
            aria-expanded={mobileMenuOpen}
            aria-controls={MOBILE_NAV_PANEL_ID}
            aria-label={
              mobileMenuOpen
                ? t('nav.closeMenu', 'Close navigation menu')
                : t('nav.openMenu', 'Open navigation menu')
            }
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {mobileMenuOpen && (
              <>
                <motion.div
                  className="lg:hidden fixed inset-x-0 bg-black/45 backdrop-blur-[2px] z-[100]"
                  style={{ top: menuTopPx, bottom: 0 }}
                  {...fade()}
                  transition={transition(duration.button)}
                  onClick={closeMobileMenu}
                  aria-hidden
                />
                <motion.div
                  id={MOBILE_NAV_PANEL_ID}
                  role="dialog"
                  aria-modal="true"
                  aria-label={t('nav.menu', 'Menu ')}
                  className="lg:hidden fixed inset-x-0 z-[105] flex flex-col bg-bg border-b border-border shadow-2xl overflow-hidden"
                  style={{ top: menuTopPx, maxHeight: mobileMenuMaxHeight }}
                  initial={{ opacity: 0, y: reduced ? 0 : -16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: reduced ? 0 : -12 }}
                  transition={transition(duration.button)}
                >
                  <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-bg px-4 py-3">
                    <p className="text-sm font-semibold tracking-wide text-text">
                      {t('nav.menu', 'Menu')}
                    </p>
                    <button
                      type="button"
                      onClick={closeMobileMenu}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-button)] text-text-secondary hover:bg-surface-hover hover:text-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                      aria-label={t('nav.closeMenu', 'Close  menu')}
                    >
                      <X className="w-5 h-5" aria-hidden />
                    </button>
                  </div>

                  <div
                    ref={mobileNavScrollRef}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y"
                  >
                    <nav
                      className="px-4 sm:px-6 pt-4 pb-2 flex flex-col gap-2"
                      aria-label={t('nav.primaryNavigation', 'Primary navigation')}
                    >
                      {mainNavItems.map((item, index) => {
                        if (item.isDropdown) {
                          return (
                            <MobileNavAccordion
                              key={item.id}
                              sectionId={`mobile-nav-${item.id}`}
                              label={item.label}
                              items={item.dropdownItems || []}
                              groupActive={isDropdownGroupActive(
                                item.dropdownItems || [],
                                pathname
                              )}
                              isItemActive={isDropdownActive}
                              onLinkClick={closeMobileMenu}
                              t={t}
                            />
                          );
                        }

                        const active = isNavPathActive(item.path, pathname);
                        const className = mobileNavRowClass(active);

                        if (item.isExternal) {
                          return (
                            <a
                              key={item.id}
                              ref={index === 0 ? mobileNavFirstLinkRef : undefined}
                              href={item.path}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={closeMobileMenu}
                              className={className}
                            >
                              {item.label}
                            </a>
                          );
                        }

                        return (
                          <Link
                            key={item.id}
                            ref={index === 0 ? mobileNavFirstLinkRef : undefined}
                            to={item.path}
                            onClick={closeMobileMenu}
                            className={className}
                            aria-current={active ? 'page' : undefined}
                          >
                            {item.label}
                          </Link>
                        );
                      })}
                    </nav>

                    <div className="border-t border-border px-4 sm:px-6 py-5 flex flex-col gap-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-muted font-medium mb-2 px-1">
                          {t('nav.authenticationSection', 'Account')}
                        </p>
                        {authStatus === 'loading' ? (
                          <div
                            className="grid grid-cols-2 gap-2"
                            role="status"
                            aria-label={t('auth.sessionLoading', 'Verifying guest session...')}
                          >
                            <span className="min-h-[44px] rounded-[var(--radius-button)] border border-border/40 bg-surface/20 animate-pulse" aria-hidden />
                            <span className="min-h-[44px] rounded-[var(--radius-button)] bg-gold/20 border border-gold/25 animate-pulse" aria-hidden />
                          </div>
                        ) : !user ? (
                          <div className="grid grid-cols-2 gap-2">
                            <Button
                              variant="outline"
                              size="md"
                              className="min-h-[44px]"
                              onClick={() => {
                                closeMobileMenu();
                                navigate('/login');
                              }}
                            >
                              {t('nav.signIn', 'Sign In')}
                            </Button>
                            <Button
                              variant="gold"
                              size="md"
                              className="min-h-[44px]"
                              onClick={() => {
                                closeMobileMenu();
                                navigate('/booking');
                              }}
                            >
                              {t('nav.bookStay', 'Book Stay')}
                            </Button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <Button
                              variant="secondary"
                              size="md"
                              className="w-full justify-start min-h-[44px]"
                              onClick={() => {
                                closeMobileMenu();
                                navigate('/account');
                              }}
                              leftIcon={<User className="w-4 h-4 text-gold" />}
                            >
                              {t('nav.account', 'Account Dashboard')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="w-full justify-start min-h-[44px] gap-2"
                              onClick={() => {
                                closeMobileMenu();
                                navigate('/account/bookings');
                              }}
                            >
                              <Calendar className="w-4 h-4 text-gold shrink-0" aria-hidden />
                              {t('nav.bookings', 'My Bookings')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="w-full text-rose-400 min-h-[44px]"
                              onClick={requestSignOut}
                            >
                              {t('nav.signOut', 'Sign Out')}
                            </Button>
                          </div>
                        )}
                      </div>

                      <div className="sm:hidden">
                        <p className="text-[11px] uppercase tracking-wider text-muted font-medium mb-2 px-1">
                          {t('nav.diningSection', 'Dining')}
                        </p>
                        <div className="flex flex-col gap-2 px-1">
                          <button
                            type="button"
                            onClick={openDiningCart}
                            className="relative inline-flex items-center justify-between gap-3 min-h-[44px] px-3 rounded-[var(--radius-button)] text-xs text-text border border-border bg-surface hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 w-full"
                          >
                            <span className="inline-flex items-center gap-2.5">
                              <ShoppingBag className="w-4 h-4 text-gold shrink-0" aria-hidden />
                              {t('nav.diningCart', 'View dining order')}
                            </span>
                            {diningCartCount > 0 && (
                              <span className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-gold text-slate-950 text-[10px] font-bold flex items-center justify-center tabular-nums">
                                {diningCartCount > 99 ? '99+' : diningCartCount}
                              </span>
                            )}
                          </button>
                          <Link
                            to="/dining"
                            onClick={closeMobileMenu}
                            className="inline-flex items-center gap-2.5 min-h-[44px] px-3 rounded-[var(--radius-button)] text-xs text-text border border-border/60 hover:bg-surface-hover hover:text-gold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                          >
                            {t('nav.exploreDining', 'Explore dining')}
                          </Link>
                        </div>
                      </div>

                      <div className="sm:hidden">
                        <p className="text-[11px] uppercase tracking-wider text-muted font-medium mb-2 px-1">
                          {t('nav.utilityBar', 'Resort contact and concierge')}
                        </p>
                        <div className="flex flex-col gap-1 px-1">
                          <a
                            href={contactDetails.phoneHref || SITE_CONTACT.phoneHref}
                            className="inline-flex items-center gap-2.5 min-h-[44px] px-3 rounded-[var(--radius-button)] text-xs text-text hover:bg-surface-hover hover:text-gold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                          >
                            <Phone className="w-4 h-4 text-gold shrink-0" aria-hidden />
                            <span>{contactDetails.phonePrimary || SITE_CONTACT.phone}</span>
                          </a>
                          <a
                            href={SITE_CONTACT.emailHref}
                            className="inline-flex items-center gap-2.5 min-h-[44px] px-3 rounded-[var(--radius-button)] text-xs text-text hover:bg-surface-hover hover:text-gold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                          >
                            <Mail className="w-4 h-4 text-gold shrink-0" aria-hidden />
                            <span className="truncate">{SITE_CONTACT.email}</span>
                          </a>
                          <span className="inline-flex items-center gap-2.5 min-h-[44px] px-3 text-xs text-muted">
                            <Clock className="w-4 h-4 text-gold shrink-0" aria-hidden />
                            {t('nav.conciergeHours', '24/7 Concierge')}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              closeMobileMenu();
                              openConciergeChat();
                            }}
                            className="inline-flex items-center gap-2.5 min-h-[44px] px-3 rounded-[var(--radius-button)] text-xs font-semibold text-gold hover:bg-surface-hover transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 w-full"
                          >
                            <MessageCircle className="w-4 h-4 shrink-0" aria-hidden />
                            {t('nav.liveChat', 'Live Chat')}
                          </button>
                        </div>
                      </div>

                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-muted font-medium mb-2 px-1">
                          {t('nav.preferencesSection', 'Preferences')}
                        </p>
                        <div className="flex flex-col gap-3 px-1">
                          <div className="flex flex-col gap-2">
                            <span className="text-[11px] text-muted inline-flex items-center gap-1.5">
                              <Globe className="w-3.5 h-3.5 text-gold" aria-hidden />
                              {t('nav.translate', 'Language')}
                            </span>
                            <div
                              role="group"
                              aria-label={t('nav.translate', 'Language')}
                              className="notranslate inline-flex self-start rounded-[var(--radius-button)] bg-surface p-0.5 border border-border gap-0.5"
                            >
                              <button
                                type="button"
                                onClick={() => chooseLanguage('km')}
                                className={`${navSegmentButtonClass(language === 'km', true, 'lang')} gap-1`}
                                aria-pressed={language === 'km'}
                              >
                                ខ្មែរ
                              </button>
                              <button
                                type="button"
                                onClick={() => chooseLanguage('en')}
                                className={`${navSegmentButtonClass(language === 'en', true, 'langWide')} gap-1`}
                                aria-pressed={language === 'en'}
                              >
                                {t('nav.languageEnLong', 'English')}
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={toggleTheme}
                            className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-[var(--radius-button)] text-xs text-text border border-border bg-surface hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
                            aria-label={themeToggleLabel}
                          >
                            {theme === 'dark' ? (
                              <Sun className="w-4 h-4 text-gold" aria-hidden />
                            ) : (
                              <Moon className="w-4 h-4 text-gold" aria-hidden />
                            )}
                            <span>{themeToggleLabel}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>,
          document.body
        )}

      <SignOutConfirmDialog
        isOpen={signOutConfirmOpen}
        onClose={() => !signingOut && setSignOutConfirmOpen(false)}
        onConfirm={handleSignOutConfirm}
        confirming={signingOut}
      />
    </header>
  );
};
