import { motion } from 'framer-motion';
import {
  ChevronsLeft,
  ChevronsRight,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { AppVersion } from '@/components/layout/app-version';
import { CommandPalette } from '@/components/layout/command-palette';
import { MockModeIndicator } from '@/components/layout/mock-mode-indicator';
import {
  resolveBreadcrumb,
  visibleNavSections,
  type NavItem,
} from '@/components/layout/nav-config';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { BrandLogo } from '@/components/ui/brand-logo';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/contexts/auth-context';
import { cn, initials } from '@/lib/utils';

const SIDEBAR_STORAGE_KEY = 'peoplevate:sidebar-collapsed';

function readCollapsedPreference(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function AppShell() {
  const { user, employee, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsedPreference);
  // Overlay state is tied to the route that opened it: a navigation event
  // closes the drawer and palette without an effect that cascades renders.
  const [mobileNavPath, setMobileNavPath] = useState<string | null>(null);
  const [palettePath, setPalettePath] = useState<string | null>(null);

  const mobileNavOpen = mobileNavPath === location.pathname;
  const paletteOpen = palettePath === location.pathname;

  const sections = visibleNavSections(hasPermission);
  const crumb = resolveBreadcrumb(location.pathname);
  const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.userAgent);

  // Remember the desktop preference across reloads.
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // Storage can be unavailable (private mode); the shell still works.
    }
  }, [collapsed]);

  // ⌘K / Ctrl+K opens the destination switcher from anywhere in the shell.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPalettePath((current) => (current === location.pathname ? null : location.pathname));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [location.pathname]);

  // The drawer is a small-screen affordance; close it if the viewport grows.
  useEffect(() => {
    if (!mobileNavOpen || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => {
      if (query.matches) setMobileNavPath(null);
    };
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, [mobileNavOpen]);

  const handleLogout = () => {
    // Fire-and-forget: navigate immediately, matching the previous behaviour.
    void logout();
    void navigate('/login');
  };

  if (!user) return null;

  const displayName = employee ? `${employee.firstName} ${employee.lastName}` : user.email;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="relative flex h-dvh overflow-hidden bg-background">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-ink-900 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink-50"
        >
          Skip to main content
        </a>

        {/* Desktop sidebar */}
        <aside
          id="app-sidebar"
          aria-label="Sidebar"
          className={cn(
            'hidden shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-300 ease-out lg:flex',
            collapsed ? 'w-[68px]' : 'w-[264px]',
          )}
        >
          <SidebarPanel
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((value) => !value)}
          />
        </aside>

        {/* Mobile navigation drawer */}
        <Dialog
          open={mobileNavOpen}
          onOpenChange={(open) => {
            if (!open) setMobileNavPath(null);
          }}
        >
          <DialogContent
            id="app-sidebar-mobile"
            className="top-0 left-0 h-dvh max-h-none w-[280px] max-w-[85vw] translate-x-0 translate-y-0 gap-0 rounded-none border-y-0 border-l-0 p-0 shadow-xl data-[state=open]:animate-fade-in sm:max-h-none sm:p-0"
          >
            <DialogTitle className="sr-only">Navigation menu</DialogTitle>
            <SidebarPanel collapsed={false} onNavigate={() => setMobileNavPath(null)} />
          </DialogContent>
        </Dialog>

        {/* Main column */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="shrink-0 border-b border-border bg-surface">
            <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-2 px-4 sm:px-6 lg:px-8 xl:max-w-[1440px] 2xl:max-w-[1720px] 2xl:px-12">
              <button
                type="button"
                onClick={() => setMobileNavPath(location.pathname)}
                aria-label="Open navigation"
                aria-expanded={mobileNavOpen}
                aria-controls="app-sidebar-mobile"
                className="-ml-1 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink-900 lg:hidden"
              >
                <Menu className="size-5" aria-hidden="true" />
              </button>

              <nav aria-label="Breadcrumb" className="min-w-0">
                <ol className="flex items-center gap-2 text-xs whitespace-nowrap">
                  {crumb.section && (
                    <li className="hidden shrink-0 text-ink-500 sm:block">{crumb.section}</li>
                  )}
                  {crumb.section && (
                    <li aria-hidden="true" className="hidden text-ink-300 sm:block">
                      /
                    </li>
                  )}
                  <li aria-current="page" className="truncate font-medium text-ink-800">
                    {crumb.label}
                  </li>
                </ol>
              </nav>

              <div className="ml-auto flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPalettePath(location.pathname)}
                  aria-label="Search"
                  aria-keyshortcuts="Meta+K Control+K"
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-background/70 px-2 text-xs font-medium text-ink-500 transition-colors hover:border-ink-300 hover:bg-surface hover:text-ink-700 sm:px-2.5"
                >
                  <Search className="size-4" aria-hidden="true" />
                  <span className="hidden md:inline">Search</span>
                  <kbd className="ml-1 hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-2xs text-ink-500 sm:inline">
                    {isMac ? '⌘K' : 'Ctrl K'}
                  </kbd>
                </button>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      tabIndex={0}
                      className="hidden h-8 items-center gap-1.5 rounded-full border border-border bg-background/70 px-2.5 text-xs font-medium text-ink-600 sm:inline-flex"
                    >
                      <ShieldCheck className="size-3.5 text-accent-600" aria-hidden="true" />
                      <span className="sr-only">Signed-in role:</span>
                      {user.role}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">
                    Your role controls which sections and actions are available.
                  </TooltipContent>
                </Tooltip>

                <Separator orientation="vertical" className="hidden h-6 sm:block" />

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      aria-label={`Account menu for ${displayName}`}
                      className="flex items-center gap-2.5 rounded-full py-1 pr-3 pl-1 transition-colors hover:bg-ink-100 focus-visible:ring-2 focus-visible:ring-accent-500 focus-visible:ring-offset-2 focus-visible:outline-hidden"
                    >
                      <Avatar className="size-8">
                        <AvatarFallback className="bg-ink-900 text-xs text-ink-50">
                          {initials(displayName)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="hidden text-left sm:block">
                        <div className="text-xs leading-tight font-medium text-foreground">
                          {displayName}
                        </div>
                        <div className="text-2xs leading-tight text-ink-500">{user.email}</div>
                      </div>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>
                      <div className="font-medium text-foreground">{displayName}</div>
                      <div className="mt-0.5 text-xs font-normal text-ink-500">{user.email}</div>
                      <div className="mt-1 text-2xs font-normal tracking-wider text-ink-500 uppercase">
                        {user.role}
                      </div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => navigate('/app/profile')}>
                      <UserRound className="size-4" />
                      My profile
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => navigate('/app/settings')}>
                      <Settings className="size-4" />
                      Account settings
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-danger-600 focus-visible:text-danger-700"
                      onClick={handleLogout}
                    >
                      <LogOut className="size-4" />
                      Sign out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </header>

          {/* Page content */}
          <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="mx-auto w-full max-w-7xl p-6 lg:p-8 xl:max-w-[1440px] 2xl:max-w-[1720px] 2xl:p-12"
            >
              <Outlet />
            </motion.div>
          </main>
        </div>

        <CommandPalette
          open={paletteOpen}
          onOpenChange={(open) => {
            if (!open) setPalettePath(null);
          }}
          sections={sections}
          onSelect={(to) => {
            setPalettePath(null);
            void navigate(to);
          }}
        />
      </div>
    </TooltipProvider>
  );
}

interface SidebarPanelProps {
  collapsed: boolean;
  /** Omitted in the mobile drawer, where collapsing has no meaning. */
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}

function SidebarPanel({ collapsed, onToggleCollapse, onNavigate }: SidebarPanelProps) {
  const { hasPermission } = useAuth();
  const sections = visibleNavSections(hasPermission);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Brand */}
      <div
        className={cn(
          'flex h-16 shrink-0 items-center gap-2.5 border-b border-border px-4',
          collapsed && 'justify-center px-0',
        )}
      >
        <BrandLogo />
        {!collapsed && (
          <div className="min-w-0 overflow-hidden">
            <div className="font-display text-[15px] leading-none font-semibold tracking-tight text-foreground">
              Peoplevate
            </div>
            <div className="mt-1 truncate text-3xs tracking-[0.14em] text-ink-500 uppercase">
              Auditable HR
            </div>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav aria-label="Primary" className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-5">
          {sections.map((section, index) => (
            <li key={section.key}>
              {collapsed
                ? index > 0 && <div aria-hidden="true" className="mx-2 mb-3 h-px bg-border" />
                : section.title && (
                    <div className="mb-1.5 flex items-center gap-2 px-3">
                      <span className="text-2xs font-semibold tracking-[0.12em] text-ink-500 uppercase">
                        {section.title}
                      </span>
                      <span aria-hidden="true" className="h-px flex-1 bg-border" />
                    </div>
                  )}
              <ul className="space-y-0.5">
                {section.items.map((item) => (
                  <li key={item.to}>
                    <SidebarLink item={item} collapsed={collapsed} onNavigate={onNavigate} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </nav>

      <MockModeIndicator collapsed={collapsed} />

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border p-3">
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            aria-controls="app-sidebar"
            className={cn(
              'flex h-9 max-w-full min-w-0 grow basis-auto items-center gap-2.5 rounded-lg px-3 text-xs font-medium text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900',
              collapsed && 'shrink-0 justify-center px-0',
            )}
          >
            {collapsed ? (
              <ChevronsRight className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronsLeft className="size-4 shrink-0" aria-hidden="true" />
            )}
            {!collapsed && <span className="truncate">Collapse sidebar</span>}
          </button>
        )}
        {!collapsed && (
          <div className="ml-auto flex shrink-0 items-center">
            <AppVersion collapsed={collapsed} />
          </div>
        )}
      </div>
    </div>
  );
}

function SidebarLink({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  onNavigate?: (() => void) | undefined;
}) {
  const Icon = item.icon;
  const link = (
    <NavLink
      to={item.to}
      end={item.end || item.to === '/app'}
      onClick={onNavigate}
      aria-label={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium transition-colors duration-150',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-ink-900 text-ink-50 shadow-sm'
            : 'text-ink-600 hover:bg-ink-100/80 hover:text-ink-900',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            className={cn(
              'size-4 shrink-0 transition-colors',
              isActive ? 'text-accent-300' : 'text-ink-400 group-hover:text-ink-600',
            )}
            aria-hidden="true"
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
          {!collapsed && isActive && (
            <span aria-hidden="true" className="ml-auto size-1.5 rounded-full bg-accent-400" />
          )}
        </>
      )}
    </NavLink>
  );

  if (!collapsed) return link;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        {item.label}
      </TooltipContent>
    </Tooltip>
  );
}
