"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { getSupabaseBrowser } from '@/lib/supabase/client';
import { globalStyles } from '@/app/styles.global';
import { NavbarProps, NavItem, navbarStyles } from './navbar.style';

const defaultNavItems: NavItem[] = [
  { label: 'Agents', href: '#' },
  { label: 'Intel', href: '/intel' },
  { label: 'Special Ops', href: '/studio' },
  { label: 'Co-Ops', href: '/campaigns' },
  { label: 'Q Branch', href: '#' },
  { label: 'Leads', href: '/leads' },
  { label: 'Head Quarters', href: '/profile' },
  { label: 'Performance', href: '/analytics' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "A";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Navbar: React.FC<NavbarProps> = ({ initialItems = defaultNavItems }) => {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [profileName, setProfileName] = useState<string | null>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState<boolean>(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);

  // Session awareness: read user & listen for auth changes
  useEffect(() => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return;

    let active = true;

    const fetchProfile = async (userId: string) => {
      try {
        const { data } = await supabase
          .from("profiles")
          .select("full_name")
          .eq("id", userId)
          .single();
        if (active && data?.full_name) setProfileName(data.full_name);
      } catch {
        // graceful degradation
      }
    };

    // Timeout-protected initial user check to prevent hangs from Web Locks deadlock
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000));
    const userPromise = supabase.auth.getUser().then(({ data }) => data.user ?? null).catch(() => null);

    Promise.race([userPromise, timeoutPromise]).then((currentUser) => {
      if (!active) return;
      if (currentUser) {
        setUser(currentUser);
        void fetchProfile(currentUser.id);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        void fetchProfile(currentUser.id);
      } else {
        setProfileName(null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Close desktop dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    if (isUserMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isUserMenuOpen]);

  const toggleMenu = (): void => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    // Native modal drawer (modern-web-guidance: navigation-drawer): the
    // browser makes the page inert, handles Esc, and returns focus — no
    // body scroll-locking needed. isOpen only drives aria-expanded.
    if (drawer.open) drawer.close();
    else drawer.showModal();
  };
  const closeMenu = (): void => drawerRef.current?.close();

  // Keep isOpen in sync with the dialog's real state (Esc, backdrop tap,
  // and link clicks all route through close()).
  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    const sync = () => setIsOpen(drawer.open);
    drawer.addEventListener("toggle", sync);
    drawer.addEventListener("close", sync);
    return () => {
      drawer.removeEventListener("toggle", sync);
      drawer.removeEventListener("close", sync);
    };
  }, []);

  const handleSignOut = async () => {
    setIsUserMenuOpen(false);
    closeMenu();
    const supabase = getSupabaseBrowser();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setProfileName(null);
    router.push("/");
    router.refresh();
  };

  const displayName =
    profileName ||
    (typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : null) ||
    (typeof user?.user_metadata?.name === "string" ? user.user_metadata.name : null) ||
    (user?.email ? user.email.split("@")[0] : "Agent");

  const monogram = getInitials(displayName);

  return (
    <>
      <header className={navbarStyles.header}>
        <div className={navbarStyles.container}>
          
          {/* Logo */}
          <div className={navbarStyles.logo}>The Spy Agency</div>

          {/* Desktop Navigation */}
          <nav className={navbarStyles.desktopNav}>
            {initialItems.map((item) => (
              <a key={item.label} href={item.href} className={navbarStyles.navLink}>
                {item.label}
              </a>
            ))}
          </nav>

          {/* Desktop Auth State */}
          {user ? (
            <div className="relative hidden lg:block" ref={userMenuRef}>
              <button
                onClick={() => setIsUserMenuOpen((prev) => !prev)}
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900/80 hover:bg-slate-800/80 hover:border-slate-700 active:scale-95 transition-all duration-150"
                aria-expanded={isUserMenuOpen}
                aria-haspopup="true"
              >
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[10px] font-bold flex items-center justify-center font-jakarta">
                  {monogram}
                </div>
                <span className="text-xs font-semibold text-slate-200 max-w-[130px] truncate">
                  {displayName}
                </span>
                <svg
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isUserMenuOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {isUserMenuOpen && (
                <div className="absolute right-0 mt-2 w-52 rounded-xl bg-slate-950 border border-slate-800 shadow-2xl py-1 z-50 backdrop-blur-md">
                  <div className="px-3.5 py-2.5 border-b border-slate-900">
                    <p className="text-xs font-semibold text-white truncate font-jakarta">{displayName}</p>
                    {user.email && <p className="text-[10px] text-slate-400 truncate mt-0.5">{user.email}</p>}
                  </div>
                  <div className="py-1">
                    <a
                      href="/profile"
                      onClick={() => setIsUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2 text-xs text-slate-300 hover:text-white hover:bg-slate-900 transition-colors"
                    >
                      <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                      Head Quarters
                    </a>
                    <a
                      href="/studio#my-posts"
                      onClick={() => setIsUserMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2 text-xs text-slate-300 hover:text-white hover:bg-slate-900 transition-colors"
                    >
                      <svg className="w-3.5 h-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      My Posts
                    </a>
                  </div>
                  <div className="border-t border-slate-900 my-1" />
                  <button
                    onClick={handleSignOut}
                    className="w-full text-left flex items-center gap-2.5 px-3.5 py-2 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors font-medium"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                    Log Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <a href="/login" className={navbarStyles.desktopLoginBtn}>
              <svg className={`w-[18px] h-[18px] ${globalStyles.iconStroke2}`} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
              </svg>
              Login
            </a>
          )}

          {/* Mobile Hamburger Button */}
          <button
            onClick={toggleMenu}
            className={navbarStyles.hamburgerBtn}
            aria-label="Toggle Menu"
            aria-expanded={isOpen}
            aria-controls="mobile-nav-drawer"
          >
            <svg className={`w-6 h-6 ${globalStyles.iconStroke2}`} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
          </button>

        </div>
      </header>

      {/* Mobile Drawer — native modal <dialog>: top layer, page inert,
          Esc + backdrop-tap close, focus return. ::backdrop replaces the
          old hand-rolled dimmer div. */}
      <dialog
        id="mobile-nav-drawer"
        ref={drawerRef}
        aria-label="Menu"
        onClick={(e) => {
          // A click that lands on the dialog element itself is the
          // ::backdrop (Safari ignores closedby="any").
          if (e.target === drawerRef.current) closeMenu();
        }}
        className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-slate-950/80 backdrop:backdrop-blur-sm lg:hidden"
      >
        {/* Inner Content Panel */}
        <div className={`${navbarStyles.drawerContent} drawer-panel`}>
          <div>
            {/* Drawer Header */}
            <div className={navbarStyles.drawerHeader}>
              <div className={navbarStyles.logo}>The Spy Agency</div>
              <button onClick={closeMenu} className="p-1 text-gray-500 hover:text-gray-900 transition-colors focus:outline-none" aria-label="Close Menu">
                <svg className={`w-6 h-6 ${globalStyles.iconStroke2}`} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Drawer Links */}
            <nav className={navbarStyles.mobileNav}>
              {initialItems.map((item) => (
                <a key={item.label} href={item.href} onClick={closeMenu} className={navbarStyles.mobileNavLink}>
                  {item.label}
                </a>
              ))}
            </nav>
          </div>

          {/* Drawer Auth State */}
          <div className="pt-6 border-t border-slate-900">
            {user ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3 px-1">
                  <div className="w-9 h-9 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-xs font-bold flex items-center justify-center font-jakarta">
                    {monogram}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white truncate font-jakarta">{displayName}</p>
                    {user.email && <p className="text-[11px] text-slate-400 truncate">{user.email}</p>}
                  </div>
                </div>

                <div className="flex flex-col space-y-1">
                  <a
                    href="/profile"
                    onClick={closeMenu}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-900 transition-colors"
                  >
                    <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                    Head Quarters
                  </a>
                  <a
                    href="/studio#my-posts"
                    onClick={closeMenu}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-900 transition-colors"
                  >
                    <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    My Posts
                  </a>
                </div>

                <button
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 bg-rose-500/10 text-rose-400 border border-rose-500/20 rounded-lg py-2.5 text-xs font-bold hover:bg-rose-500/20 active:scale-95 transition-all"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                  </svg>
                  Log Out
                </button>
              </div>
            ) : (
              <a href="/login" className={navbarStyles.mobileLoginBtn}>
                <svg className={`w-4 h-4 ${globalStyles.iconStroke2}`} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
                Login 
              </a>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
};
