"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Building2,
  ChevronDown,
  Download,
  FolderTree,
  Flag,
  LayoutDashboard,
  MessageCircle,
  MessagesSquare,
  Music,
  Newspaper,
  Sparkles,
  Share2,
  Shield,
  ShieldCheck,
  Store,
  UserCog,
  UserRound,
  Users,
  Calendar,
  Landmark,
  Heart,
  Radio,
  ShoppingBag,
  ClipboardList,
  AppWindow,
  BadgeCheck,
  Briefcase,
  Wallet,
  Banknote,
  Coins,
  CreditCard,
  Receipt,
  Scale,
  Settings,
  Table2,
  Trophy,
  Smartphone,
  ScrollText,
  Dumbbell,
  Images,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
  SlidersHorizontal,
  CircleDollarSign,
  Crown,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { SpojexLogo } from "@/components/spojex-logo";
import { canReadRadioChat } from "@/lib/admin-permissions";
import { canManageLiveEvents } from "@/lib/live-events";
import { getSpojexClient } from "@/lib/spojex/client";
import { useAdminPermissions } from "@/lib/use-admin-permissions";
import { cn } from "@/lib/utils";

function navClass(active: boolean) {
  return active
    ? "bg-primary/10 text-primary font-medium"
    : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground";
}

function iconClass(active: boolean) {
  return active ? "text-primary" : "text-text-hint group-hover:text-muted-foreground";
}

type NavItem = {
  href: string;
  label: string;
  icon: typeof Users;
  visible: (can: (permission: string) => boolean) => boolean;
  /** Non-navigable placeholder (e.g. Shops). */
  comingSoon?: boolean;
};

type NavSection = {
  id: string;
  label: string;
  items: NavItem[];
};

const identityItems: NavItem[] = [
  {
    href: "/admin/people",
    label: "People",
    icon: Users,
    visible: (can) => can("users:read") || can("profiles:read"),
  },
  {
    href: "/admin/organizations",
    label: "Organizations",
    icon: Building2,
    visible: (can) => can("organizations:read"),
  },
  {
    href: "/admin/verifications",
    label: "Verification Center",
    icon: BadgeCheck,
    visible: (can) => can("users:read") || can("profiles:read") || can("users:verify"),
  },
  {
    href: "/admin/profile-config",
    label: "Profile Configuration",
    icon: SlidersHorizontal,
    visible: (can) => can("profile_catalog:read") || can("profile_catalog:write"),
  },
];

const marketplaceItems: NavItem[] = [
  {
    href: "/admin/marketplace",
    label: "Overview",
    icon: LayoutDashboard,
    visible: (can) =>
      can("services:read") ||
      can("requests:read") ||
      can("opportunities:read") ||
      can("miniapps:read") ||
      can("catalog:read"),
  },
  { href: "/admin/services", label: "Services", icon: ShoppingBag, visible: (can) => can("services:read") },
  { href: "/admin/requests", label: "Bookings", icon: ClipboardList, visible: (can) => can("requests:read") },
  {
    href: "/admin/opportunities",
    label: "Opportunities",
    icon: Briefcase,
    visible: (can) => can("opportunities:read"),
  },
  { href: "/admin/miniapps", label: "Mini Apps", icon: AppWindow, visible: (can) => can("miniapps:read") },
  {
    href: "/admin/marketplace/settings",
    label: "Settings",
    icon: FolderTree,
    visible: (can) => can("catalog:read") || can("services:write"),
  },
];

const smAny = (can: (p: string) => boolean) =>
  can("sports_market:read") || can("sports_market:sellers") || can("sports_market:write") || can("sports_market:finance");

const nativeAppItems: NavItem[] = [
  {
    href: "/admin/native-apps",
    label: "Overview",
    icon: LayoutDashboard,
    visible: (can) =>
      can("stadiums:read") ||
      can("gyms:read") ||
      can("events:read") ||
      can("donations:read") ||
      can("streams:read") ||
      can("awards:read") ||
      smAny(can) ||
      can("settings:read") ||
      canManageLiveEvents(can),
  },
  { href: "/admin/stadiums", label: "Stadiums", icon: Landmark, visible: (can) => can("stadiums:read") },
  { href: "/admin/gyms", label: "Gyms", icon: Dumbbell, visible: (can) => can("gyms:read") },
  { href: "/admin/events", label: "Events", icon: Calendar, visible: (can) => can("events:read") },
  { href: "/admin/donations", label: "Donations", icon: Heart, visible: (can) => can("donations:read") },
  {
    href: "/admin/awards",
    label: "Awards & Voting",
    icon: Trophy,
    visible: (can) => can("awards:read") || can("awards:write") || can("awards:results"),
  },
  {
    href: "/admin/streams",
    label: "Streams",
    icon: Radio,
    visible: (can) => can("streams:read") || canManageLiveEvents(can),
  },
  /** Single entry — sub-pages use in-page SmTabs. */
  { href: "/admin/sports-market", label: "Marketplace", icon: Store, visible: smAny },
  {
    href: "/admin/app-memberships",
    label: "App memberships",
    icon: Crown,
    visible: () => true,
  },
];

/** Wallet + coin + payment surfaces in one Finance group. */
const financeItems: NavItem[] = [
  {
    href: "/admin/finance",
    label: "Overview",
    icon: LayoutDashboard,
    visible: (can) =>
      can("finance:read") || can("wallets:read") || can("payments:read") || can("withdrawals:read"),
  },
  {
    href: "/admin/finance/transactions",
    label: "Transactions",
    icon: Receipt,
    visible: (can) => can("finance:read") || can("wallets:read") || can("payments:read"),
  },
  {
    href: "/admin/finance/wallets",
    label: "Wallets & Ledgers",
    icon: Wallet,
    visible: (can) => can("wallets:read") || can("requests:read") || can("finance:read"),
  },
  {
    href: "/admin/finance/payouts",
    label: "Payouts",
    icon: Banknote,
    visible: (can) =>
      can("withdrawals:read") || can("coins:read") || can("requests:read") || can("donations:read"),
  },
  {
    href: "/admin/finance/coins",
    label: "Coins & Gifts",
    icon: Coins,
    visible: (can) => can("coins:read") || can("donations:read"),
  },
  {
    href: "/admin/finance/reconciliation",
    label: "Reconciliation",
    icon: Scale,
    visible: (can) => can("finance:read") || can("wallets:read"),
  },
  {
    href: "/admin/finance/payment-settings",
    label: "Payment Settings",
    icon: CreditCard,
    visible: (can) => can("payments:read") || can("settings:read"),
  },
  {
    href: "/admin/expenses",
    label: "Expenses",
    icon: CircleDollarSign,
    visible: () => true,
  },
];

const contentItems: NavItem[] = [
  {
    href: "/admin/content",
    label: "Overview",
    icon: LayoutDashboard,
    visible: (can) =>
      can("news:read") ||
      can("sounds:read") ||
      can("banners:read") ||
      can("streams:read") ||
      can("reports:read") ||
      can("analytics:read"),
  },
  { href: "/admin/news", label: "Sport News", icon: Newspaper, visible: (can) => can("news:read") },
  {
    href: "/admin/football",
    label: "Football",
    icon: Trophy,
    visible: (can) => can("football:read") || can("football:write"),
  },
  {
    href: "/admin/people-discovery",
    label: "People Discovery",
    icon: Sparkles,
    visible: (can) => can("people_discovery:read") || can("people_discovery:write"),
  },
  {
    href: "/admin/betting",
    label: "Betting",
    icon: Scale,
    visible: (can) => can("betting:read") || can("betting:write"),
  },
  {
    href: "/admin/media-library",
    label: "Media Library",
    icon: Music,
    visible: (can) => can("sounds:read") || can("news:read"),
  },
  {
    href: "/admin/youtube-downloads",
    label: "YouTube Downloader",
    icon: Download,
    visible: (can) => can("youtube:download"),
  },
  {
    href: "/admin/banners",
    label: "Banners",
    icon: Images,
    visible: (can) =>
      can("banners:read") ||
      can("banners:write") ||
      can("services:read") ||
      can("services:write"),
  },
  { href: "/admin/radio-chat", label: "Radio Chat", icon: MessageCircle, visible: canReadRadioChat },
  {
    href: "/admin/feed-insights",
    label: "Feed Insights",
    icon: Sparkles,
    visible: (can) => can("news:read") || can("users:read"),
  },
];

const networkItems: NavItem[] = [
  { href: "/admin/network", label: "Connections", icon: Share2, visible: (can) => can("network:read") },
  { href: "/admin/reports", label: "Reports", icon: Flag, visible: (can) => can("reports:read") },
  { href: "/admin/messages", label: "Messages", icon: MessagesSquare, visible: (can) => can("messages:read") },
  { href: "/admin/notifications", label: "Notifications", icon: Bell, visible: (can) => can("notifications:read") },
  {
    href: "/admin/marketing-tracker",
    label: "Marketing Tracker",
    icon: Table2,
    visible: (can) => can("marketing_tracker:read"),
  },
];

const systemItems: NavItem[] = [
  {
    href: "/admin/settings",
    label: "Global settings",
    icon: Settings,
    visible: (can) => can("settings:read"),
  },
  {
    href: "/admin/app-updates",
    label: "App Updates",
    icon: Smartphone,
    visible: (can) => can("settings:read"),
  },
  {
    href: "/admin/activity-logs",
    label: "Activity Logs",
    icon: ScrollText,
    visible: (can) => can("logs:read"),
  },
  { href: "/admin/admins", label: "Admins", icon: UserCog, visible: (can) => can("admins:read") },
  { href: "/admin/roles", label: "Roles", icon: Shield, visible: (can) => can("roles:read") },
];

const NAV_SECTIONS: NavSection[] = [
  { id: "identity", label: "Identity", items: identityItems },
  { id: "marketplace", label: "Service marketplace", items: marketplaceItems },
  { id: "native-apps", label: "Native apps", items: nativeAppItems },
  { id: "finance", label: "Finance", items: financeItems },
  { id: "content", label: "Content", items: contentItems },
  { id: "network", label: "Network", items: networkItems },
  { id: "admin", label: "Administration", items: systemItems },
];

const SIDEBAR_OPEN_KEY = "spojex-admin-sidebar-open";
const SIDEBAR_COLLAPSED_KEY = "spojex-admin-sidebar-collapsed";
const SIDEBAR_WIDTH_EXPANDED = "16rem";
const SIDEBAR_WIDTH_COLLAPSED = "4rem";
const FREQUENT_NAV_KEY = "spojex-admin-frequent-nav";
const FREQUENT_NAV_LIMIT = 5;

type FrequentNavEntry = {
  href: string;
  count: number;
  lastAt: number;
};

function loadFrequentNav(): FrequentNavEntry[] {
  try {
    const raw = localStorage.getItem(FREQUENT_NAV_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as FrequentNavEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.href === "string" &&
          typeof item.count === "number" &&
          typeof item.lastAt === "number",
      )
      .map((item) => ({
        href: item.href,
        count: Math.max(0, item.count),
        lastAt: item.lastAt,
      }));
  } catch {
    return [];
  }
}

function saveFrequentNav(entries: FrequentNavEntry[]) {
  try {
    localStorage.setItem(FREQUENT_NAV_KEY, JSON.stringify(entries));
  } catch {
    /* ignore quota */
  }
}

function rankFrequentNav(entries: FrequentNavEntry[]) {
  return [...entries].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return b.lastAt - a.lastAt;
  });
}

function itemIsActive(pathname: string, href: string) {
  // One Marketplace nav item covers overview + sellers/listings/orders/…
  if (href === "/admin/sports-market") {
    return pathname === href || pathname.startsWith(`${href}/`);
  }
  if (href === "/admin/streams") {
    return (
      pathname === "/admin/streams" ||
      pathname.startsWith("/admin/streams/") ||
      pathname === "/admin/live-events" ||
      pathname.startsWith("/admin/live-events/")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function sectionHasActive(pathname: string, items: NavItem[]) {
  return items.some((item) => !item.comingSoon && itemIsActive(pathname, item.href));
}

function LogoMark() {
  return <SpojexLogo size={32} className="h-8 w-8" priority />;
}

function NavTooltip({ label }: { label: string }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-[calc(100%+0.5rem)] top-1/2 z-[60] -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-text-primary opacity-0 shadow-[0_1px_3px_rgba(0,0,0,0.12)] transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
    >
      {label}
    </span>
  );
}

function NavLink({
  href,
  label,
  icon: Icon,
  collapsed = false,
}: {
  href: string;
  label: string;
  icon: typeof Users;
  collapsed?: boolean;
}) {
  const pathname = usePathname();
  const active = itemIsActive(pathname, href);
  if (collapsed) {
    return (
      <Link
        href={href}
        aria-label={label}
        title={label}
        className={cn(
          "group relative mx-auto flex h-10 w-10 items-center justify-center rounded-lg transition-colors",
          navClass(active),
        )}
      >
        <Icon className={cn("h-4 w-4 shrink-0", iconClass(active))} />
        <NavTooltip label={label} />
      </Link>
    );
  }
  return (
    <Link
      href={href}
      className={cn(
        "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] transition-colors",
        navClass(active),
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0", iconClass(active))} />
      <span>{label}</span>
    </Link>
  );
}

function ComingSoonNavItem({
  label,
  icon: Icon,
  collapsed = false,
}: {
  label: string;
  icon: typeof Users;
  collapsed?: boolean;
}) {
  if (collapsed) {
    return (
      <span
        className="group relative mx-auto flex h-10 w-10 cursor-not-allowed items-center justify-center rounded-lg text-muted-foreground/70"
        title={`${label} · Coming soon`}
        aria-disabled="true"
      >
        <Icon className="h-4 w-4 shrink-0 text-text-hint" />
        <NavTooltip label={`${label} · Soon`} />
      </span>
    );
  }
  return (
    <span
      className="group flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] text-muted-foreground/70"
      title="Coming soon"
      aria-disabled="true"
    >
      <Icon className="h-4 w-4 shrink-0 text-text-hint" />
      <span className="flex-1">{label}</span>
      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-text-hint">
        Soon
      </span>
    </span>
  );
}

function resolveNavItem(
  href: string,
  can: (permission: string) => boolean,
): { href: string; label: string; icon: typeof Users } | null {
  if (href === "/admin/dashboard") {
    return { href, label: "Analytics", icon: LayoutDashboard };
  }
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      if (item.comingSoon || item.href !== href) continue;
      if (!item.visible(can)) return null;
      return { href: item.href, label: item.label, icon: item.icon };
    }
  }
  return null;
}

function matchTrackedHref(pathname: string): string | null {
  if (pathname === "/admin/dashboard" || pathname === "/admin") {
    return "/admin/dashboard";
  }
  const candidates: string[] = [];
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      if (item.comingSoon) continue;
      candidates.push(item.href);
    }
  }
  candidates.sort((a, b) => b.length - a.length);
  for (const href of candidates) {
    if (itemIsActive(pathname, href)) return href;
  }
  return null;
}

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const defaults: Record<string, boolean> = {};
    for (const section of NAV_SECTIONS) {
      defaults[section.id] =
        section.id === "identity" || section.id === "marketplace" || section.id === "native-apps";
    }
    return defaults;
  });
  const [hydrated, setHydrated] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [navQuery, setNavQuery] = useState("");
  const [searchFlyoutOpen, setSearchFlyoutOpen] = useState(false);
  const [frequentNav, setFrequentNav] = useState<FrequentNavEntry[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { can } = useAdminPermissions();

  const signOut = async () => {
    await getSpojexClient().auth.signOut();
    router.replace("/login");
  };

  const visibleSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => item.visible(can)),
  })).filter((section) => section.items.length > 0);

  const frequentItems = rankFrequentNav(frequentNav)
    .map((entry) => resolveNavItem(entry.href, can))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .slice(0, FREQUENT_NAV_LIMIT);

  const normalizedQuery = navQuery.trim().toLowerCase();
  const searching = normalizedQuery.length > 0;
  const showDashboard = !searching || "analytics".includes(normalizedQuery) || "dashboard".includes(normalizedQuery);
  const filteredSections = visibleSections
    .map((section) => {
      if (!searching) return section;
      if (section.label.toLowerCase().includes(normalizedQuery)) return section;
      return {
        ...section,
        items: section.items.filter((item) => item.label.toLowerCase().includes(normalizedQuery)),
      };
    })
    .filter((section) => section.items.length > 0);
  const hasNavMatches = showDashboard || filteredSections.length > 0;
  const flatSearchItems = searching
    ? [
        ...(showDashboard
          ? [{ href: "/admin/dashboard", label: "Analytics", icon: LayoutDashboard as typeof Users }]
          : []),
        ...filteredSections.flatMap((section) =>
          section.items
            .filter((item) => !item.comingSoon)
            .map((item) => ({ href: item.href, label: item.label, icon: item.icon })),
        ),
      ]
    : [];

  const applySidebarWidth = (nextCollapsed: boolean) => {
    document.documentElement.style.setProperty(
      "--admin-sidebar-width",
      nextCollapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH_EXPANDED,
    );
  };

  useEffect(() => {
    let stored: Record<string, boolean> = {};
    try {
      const raw = localStorage.getItem(SIDEBAR_OPEN_KEY);
      if (raw) stored = JSON.parse(raw) as Record<string, boolean>;
    } catch {
      stored = {};
    }

    let storedCollapsed = false;
    try {
      storedCollapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
    } catch {
      storedCollapsed = false;
    }

    setOpenSections((prev) => {
      const next = { ...prev };
      for (const section of NAV_SECTIONS) {
        if (section.id in stored) next[section.id] = stored[section.id];
        if (sectionHasActive(window.location.pathname, section.items)) next[section.id] = true;
      }
      return next;
    });
    setCollapsed(storedCollapsed);
    applySidebarWidth(storedCollapsed);
    setFrequentNav(loadFrequentNav());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    applySidebarWidth(collapsed);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore quota */
    }
    if (!collapsed) setSearchFlyoutOpen(false);
  }, [collapsed, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    setOpenSections((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const section of NAV_SECTIONS) {
        if (sectionHasActive(pathname, section.items) && !next[section.id]) {
          next[section.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pathname, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const href = matchTrackedHref(pathname);
    if (!href) return;
    setFrequentNav((prev) => {
      const now = Date.now();
      const existing = prev.find((item) => item.href === href);
      const next = existing
        ? prev.map((item) =>
            item.href === href
              ? { ...item, count: item.count + 1, lastAt: now }
              : item,
          )
        : [...prev, { href, count: 1, lastAt: now }];
      saveFrequentNav(next);
      return next;
    });
  }, [pathname, hydrated]);

  useEffect(() => {
    setMobileOpen(false);
    setSearchFlyoutOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (!searchFlyoutOpen) return;
    const id = window.setTimeout(() => searchInputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [searchFlyoutOpen]);

  const toggleSection = (id: string) => {
    setOpenSections((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(SIDEBAR_OPEN_KEY, JSON.stringify(next));
      } catch {
        /* ignore quota */
      }
      return next;
    });
  };

  const removeFrequent = (href: string) => {
    setFrequentNav((prev) => {
      const next = prev.filter((item) => item.href !== href);
      saveFrequentNav(next);
      return next;
    });
  };

  const toggleCollapsed = () => {
    setCollapsed((prev) => !prev);
    setNavQuery("");
    setSearchFlyoutOpen(false);
  };

  function renderSidebarContent(options: { collapsed: boolean; showCollapseToggle: boolean }) {
    const isCollapsed = options.collapsed;

    return (
      <>
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-sidebar-border",
            isCollapsed ? "justify-center px-2" : "gap-3 px-5",
          )}
        >
          <LogoMark />
          {!isCollapsed ? (
            <span className="font-heading text-[15px] font-semibold tracking-normal">SpoJex Admin</span>
          ) : null}
        </div>

        <div className={cn("relative shrink-0", isCollapsed ? "px-2 pt-3" : "px-3 pt-3")}>
          {isCollapsed ? (
            <div className="relative flex justify-center">
              <button
                type="button"
                onClick={() => setSearchFlyoutOpen((prev) => !prev)}
                aria-label="Search pages"
                aria-expanded={searchFlyoutOpen}
                className={cn(
                  "group relative grid h-10 w-10 place-items-center rounded-lg border border-sidebar-border text-text-hint transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground",
                  searchFlyoutOpen && "border-primary/40 bg-primary/10 text-primary",
                )}
              >
                <Search className="h-4 w-4" />
                {!searchFlyoutOpen ? <NavTooltip label="Search pages" /> : null}
              </button>
              {searchFlyoutOpen ? (
                <div className="absolute left-[calc(100%+0.5rem)] top-0 z-[70] w-72 rounded-xl border border-border bg-card p-3 shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-hint" />
                    <input
                      ref={searchInputRef}
                      value={navQuery}
                      onChange={(event) => setNavQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          setNavQuery("");
                          setSearchFlyoutOpen(false);
                        }
                      }}
                      placeholder="Search pages…"
                      aria-label="Search sidebar items"
                      className="h-10 w-full rounded-lg border border-border bg-background py-2 pl-9 pr-8 text-sm text-text-primary placeholder:text-text-hint focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                    />
                    {navQuery ? (
                      <button
                        type="button"
                        onClick={() => setNavQuery("")}
                        aria-label="Clear search"
                        className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-text-hint hover:bg-muted hover:text-text-primary"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <div className="mt-2 max-h-72 overflow-y-auto">
                    {!searching ? (
                      <p className="px-1 py-3 text-xs text-text-hint">Type to find a page</p>
                    ) : !hasNavMatches ? (
                      <p className="px-1 py-3 text-xs text-text-hint">No matching pages</p>
                    ) : (
                      <ul className="space-y-0.5">
                        {flatSearchItems.map((item) => {
                          const Icon = item.icon;
                          const active = itemIsActive(pathname, item.href);
                          return (
                            <li key={item.href}>
                              <Link
                                href={item.href}
                                onClick={() => {
                                  setSearchFlyoutOpen(false);
                                  setNavQuery("");
                                }}
                                className={cn(
                                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                                  active
                                    ? "bg-primary/10 font-medium text-primary"
                                    : "text-text-primary hover:bg-muted",
                                )}
                              >
                                <Icon className="h-4 w-4 shrink-0 text-text-hint" />
                                <span className="truncate">{item.label}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-hint" />
              <input
                value={navQuery}
                onChange={(event) => setNavQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setNavQuery("");
                    event.currentTarget.blur();
                  }
                }}
                placeholder="Search"
                aria-label="Search sidebar items"
                className="h-9 w-full rounded-lg border border-sidebar-border bg-sidebar-accent/60 py-2 pl-9 pr-8 text-sm text-sidebar-foreground placeholder:text-text-hint focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              {navQuery ? (
                <button
                  type="button"
                  onClick={() => setNavQuery("")}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-text-hint hover:bg-sidebar-accent hover:text-sidebar-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          )}
        </div>

        <div className={cn("flex-1 overflow-y-auto py-4", isCollapsed ? "px-2" : "px-3")}>
          {!searching && frequentItems.length > 0 ? (
            <div className={cn("mb-3", isCollapsed && "mb-2")}>
              {!isCollapsed ? (
                <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-text-hint">
                  Frequently used
                </p>
              ) : null}
              <ul className={cn(isCollapsed ? "flex flex-col items-center gap-1" : "flex flex-wrap gap-1.5")}>
                {frequentItems.map((item) => {
                  const Icon = item.icon;
                  const active = itemIsActive(pathname, item.href);
                  if (isCollapsed) {
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-label={item.label}
                          title={item.label}
                          className={cn(
                            "group relative flex h-10 w-10 items-center justify-center rounded-lg transition-colors",
                            navClass(active),
                          )}
                        >
                          <Icon className={cn("h-4 w-4 shrink-0", iconClass(active))} />
                          <NavTooltip label={item.label} />
                        </Link>
                      </li>
                    );
                  }
                  return (
                    <li key={item.href}>
                      <span
                        className={cn(
                          "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-1 text-xs transition-colors",
                          active
                            ? "border-primary/30 bg-primary/10 text-primary"
                            : "border-sidebar-border bg-sidebar-accent/60 text-muted-foreground hover:text-sidebar-foreground",
                        )}
                      >
                        <Link
                          href={item.href}
                          className="inline-flex min-w-0 items-center gap-1"
                          title={item.label}
                        >
                          <Icon className="h-3 w-3 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeFrequent(item.href)}
                          aria-label={`Remove ${item.label} from frequently used`}
                          className="grid h-4 w-4 shrink-0 place-items-center rounded-full hover:bg-black/10 hover:text-sidebar-foreground dark:hover:bg-white/10"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <nav>
            {isCollapsed ? (
              <ul className="flex flex-col items-center gap-1">
                <li>
                  <NavLink
                    href="/admin/dashboard"
                    label="Analytics"
                    icon={LayoutDashboard}
                    collapsed
                  />
                </li>
                {visibleSections.map((section) => (
                  <li key={section.id} className="flex w-full flex-col items-center gap-1 pt-2">
                    <span
                      className="mb-0.5 h-px w-6 bg-sidebar-border"
                      title={section.label}
                      aria-hidden
                    />
                    {section.items.map((item) =>
                      item.comingSoon ? (
                        <ComingSoonNavItem
                          key={item.href}
                          label={item.label}
                          icon={item.icon}
                          collapsed
                        />
                      ) : (
                        <NavLink
                          key={item.href}
                          href={item.href}
                          label={item.label}
                          icon={item.icon}
                          collapsed
                        />
                      ),
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <>
                <ul className="space-y-0.5">
                  {showDashboard ? (
                    <li>
                      <NavLink href="/admin/dashboard" label="Analytics" icon={LayoutDashboard} />
                    </li>
                  ) : null}

                  {filteredSections.map((section) => {
                    const open = searching || (openSections[section.id] ?? false);
                    const activeInSection = sectionHasActive(pathname, section.items);
                    return (
                      <li key={section.id} className="pt-4">
                        <button
                          type="button"
                          onClick={() => {
                            if (!searching) toggleSection(section.id);
                          }}
                          aria-expanded={open}
                          className={cn(
                            "mb-1 flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left transition-colors hover:bg-sidebar-accent",
                            activeInSection ? "text-sidebar-foreground" : "text-text-hint",
                          )}
                        >
                          <span className="text-[11px] font-semibold uppercase tracking-wider">
                            {section.label}
                          </span>
                          <ChevronDown
                            className={cn(
                              "h-3.5 w-3.5 shrink-0 transition-transform",
                              open ? "rotate-0" : "-rotate-90",
                            )}
                          />
                        </button>
                        {open ? (
                          <ul className="space-y-0.5">
                            {section.items.map((item) => (
                              <li key={item.href}>
                                {item.comingSoon ? (
                                  <ComingSoonNavItem label={item.label} icon={item.icon} />
                                ) : (
                                  <NavLink href={item.href} label={item.label} icon={item.icon} />
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                {searching && !hasNavMatches ? (
                  <p className="px-3 py-6 text-center text-sm text-text-hint">No matching pages</p>
                ) : null}
              </>
            )}
          </nav>
        </div>

        <div
          className={cn(
            "mt-auto shrink-0 border-t border-sidebar-border py-2",
            isCollapsed ? "px-2" : "px-3",
          )}
        >
          {options.showCollapseToggle ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={cn(
                "group mb-1 flex w-full items-center rounded-lg text-[15px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground",
                isCollapsed ? "relative mx-auto h-10 w-10 justify-center" : "gap-3 px-3 py-2",
              )}
            >
              {isCollapsed ? (
                <>
                  <PanelLeftOpen className="h-4 w-4 shrink-0 text-text-hint group-hover:text-muted-foreground" />
                  <NavTooltip label="Expand sidebar" />
                </>
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4 shrink-0 text-text-hint group-hover:text-muted-foreground" />
                  <span>Collapse</span>
                </>
              )}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Sign out"
            className={cn(
              "group flex w-full items-center rounded-lg text-[15px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground",
              isCollapsed ? "relative mx-auto h-10 w-10 justify-center" : "gap-3 px-3 py-2",
            )}
          >
            <LogOut className="h-4 w-4 shrink-0 text-text-hint group-hover:text-muted-foreground" />
            {isCollapsed ? <NavTooltip label="Sign out" /> : <span>Sign out</span>}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="fixed left-[max(1rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] z-50 grid h-11 w-11 place-items-center rounded-lg border border-border bg-card shadow-sm lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5 text-text-primary" />
      </button>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      ) : null}

      {searchFlyoutOpen && collapsed ? (
        <button
          type="button"
          aria-label="Close search"
          className="fixed inset-0 z-[55] hidden bg-transparent lg:block"
          onClick={() => {
            setSearchFlyoutOpen(false);
            setNavQuery("");
          }}
        />
      ) : null}

      <aside
        className={cn(
          "fixed left-0 top-0 z-50 flex h-[100dvh] w-72 max-w-[min(18rem,85vw)] flex-col border-r border-sidebar-border bg-sidebar pt-[env(safe-area-inset-top)] text-sidebar-foreground transition-transform duration-300 ease-in-out lg:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="absolute right-3 top-4 grid h-8 w-8 place-items-center rounded-lg text-text-secondary hover:bg-sidebar-accent"
          aria-label="Close menu"
        >
          <X className="h-4 w-4" />
        </button>
        {renderSidebarContent({ collapsed: false, showCollapseToggle: false })}
      </aside>

      <aside
        className={cn(
          "admin-shell fixed left-0 top-0 z-40 hidden h-screen flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-out lg:flex",
          collapsed ? "w-16" : "w-64",
        )}
      >
        {renderSidebarContent({ collapsed, showCollapseToggle: true })}
      </aside>
    </>
  );
}
