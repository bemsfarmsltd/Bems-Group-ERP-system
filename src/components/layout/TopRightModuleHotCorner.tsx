'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutGrid,
  Wallet,
  FolderKanban,
  Users,
  Settings2,
  Clapperboard,
  Lightbulb,
  ShieldCheck,
  Search,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';

interface HotCornerModule {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  matchPrefixes: string[];
  icon: React.ComponentType<{ className?: string }>;
  gradient: string;
}

const EXCLUDED_PATHS = ['/login', '/invite', '/pay', '/attendance/kiosk', '/attendance/face-enroll'];

export function TopRightModuleHotCorner() {
  const pathname = usePathname() || '/';
  const { currentUser } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insidePanelRef = useRef(false);

  const isExcluded = EXCLUDED_PATHS.some((prefix) => pathname.startsWith(prefix));
  const role = String(currentUser?.role || '').toUpperCase();
  const isStaff = role === 'STAFF';
  const isExecutive = role === 'GMD' || role === 'SUPER_ADMIN' || role === 'SYSTEM_ADMIN';

  const modules: HotCornerModule[] = useMemo(() => {
    const list: HotCornerModule[] = [
      {
        id: 'launchpad',
        label: 'All Systems',
        subtitle: 'Enterprise launchpad',
        href: '/',
        matchPrefixes: ['/'],
        icon: LayoutGrid,
        gradient: 'from-slate-700 to-slate-900',
      },
      {
        id: 'finance',
        label: isStaff ? 'Staff Portal' : 'Finance',
        subtitle: isStaff ? 'Requests & wallet' : 'Treasury & payroll',
        href: isStaff ? '/staff' : '/finance',
        matchPrefixes: isStaff ? ['/staff'] : ['/finance', '/wallet'],
        icon: Wallet,
        gradient: 'from-emerald-500 to-teal-600',
      },
      {
        id: 'projects',
        label: isStaff ? 'Staff Projects' : 'Projects',
        subtitle: 'Boards & goals',
        href: isStaff ? '/staff/projects' : '/projects',
        matchPrefixes: ['/projects', '/staff/projects'],
        icon: FolderKanban,
        gradient: 'from-orange-500 to-amber-600',
      },
      {
        id: 'hr',
        label: 'HR & People',
        subtitle: 'Attendance & leave',
        href: '/hr',
        matchPrefixes: ['/hr', '/attendance'],
        icon: Users,
        gradient: 'from-sky-500 to-blue-600',
      },
      {
        id: 'operations',
        label: 'Operations',
        subtitle: 'Inventory & SOPs',
        href: '/operations',
        matchPrefixes: ['/operations'],
        icon: Settings2,
        gradient: 'from-indigo-500 to-violet-600',
      },
      {
        id: 'media',
        label: 'Media',
        subtitle: 'Campaigns & studio',
        href: '/media',
        matchPrefixes: ['/media'],
        icon: Clapperboard,
        gradient: 'from-rose-500 to-pink-600',
      },
      {
        id: 'innovation',
        label: 'Innovation',
        subtitle: 'R&D & roadmaps',
        href: isStaff ? '/staff/innovation' : '/innovation',
        matchPrefixes: ['/innovation', '/staff/innovation'],
        icon: Lightbulb,
        gradient: 'from-amber-400 to-orange-500',
      },
    ];

    if (isExecutive) {
      list.push({
        id: 'control-center',
        label: 'Control Center',
        subtitle: 'Governance & roles',
        href: '/control-center',
        matchPrefixes: ['/control-center'],
        icon: ShieldCheck,
        gradient: 'from-slate-800 to-slate-950',
      });
    }

    return list;
  }, [isExecutive, isStaff]);

  const filteredModules = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return modules;
    return modules.filter(
      (m) => m.label.toLowerCase().includes(q) || m.subtitle.toLowerCase().includes(q)
    );
  }, [modules, query]);

  const clearTimers = () => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => {
    setOpen(false);
    insidePanelRef.current = false;
  }, [pathname]);

  useEffect(() => {
    if (isExcluded || typeof window === 'undefined') return;

    const handleMouseMove = (e: MouseEvent) => {
      const inTopRightCorner = e.clientX >= window.innerWidth - 28 && e.clientY <= 60;
      if (inTopRightCorner) {
        if (closeTimerRef.current) {
          clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
        if (!open && !openTimerRef.current) {
          openTimerRef.current = setTimeout(() => {
            setOpen(true);
            openTimerRef.current = null;
          }, 90);
        }
      } else if (!insidePanelRef.current) {
        if (openTimerRef.current) {
          clearTimeout(openTimerRef.current);
          openTimerRef.current = null;
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimers();
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExcluded, open]);

  if (isExcluded) return null;

  const scheduleClose = () => {
    insidePanelRef.current = false;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      if (!insidePanelRef.current) {
        setOpen(false);
      }
      closeTimerRef.current = null;
    }, 240);
  };

  return (
    <>
      {/* Subtle Top-Right Hot-Corner Visual Cue */}
      <div
        aria-hidden="true"
        onMouseEnter={() => {
          if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
          }
          setOpen(true);
        }}
        className="fixed top-0 right-0 z-[9990] h-12 w-12 pointer-events-auto flex items-start justify-end p-1.5 group"
      >
        <span
          className={`h-2 w-2 rounded-full transition-all duration-300 ${
            open
              ? 'bg-orange-600 scale-110 shadow-[0_0_8px_rgba(234,88,12,0.5)]'
              : 'bg-orange-500/35 group-hover:bg-orange-600 group-hover:scale-125'
          }`}
          title="Move cursor to top-right corner to switch modules (⌘⇧M)"
        />
      </div>

      {/* Fullscreen macOS Launchpad Frosted-Glass Overlay (Light Theme) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="BEMS Enterprise Launchpad"
        onClick={() => setOpen(false)}
        style={{
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`fixed inset-0 z-[9991] flex flex-col items-center justify-between px-6 py-10 bg-white/75 backdrop-blur-2xl transition-all duration-300 ${
          open ? 'opacity-100 scale-100 pointer-events-auto' : 'opacity-0 scale-105 pointer-events-none'
        }`}
      >
        {/* Top Search Pill (Launchpad style) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xs"
        >
          <div className="flex items-center gap-2 rounded-xl border border-slate-300/80 bg-white/80 px-3.5 py-2 shadow-sm focus-within:border-orange-500">
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search modules..."
              className="w-full bg-transparent text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Floating App Icons Grid */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-4xl grid grid-cols-3 sm:grid-cols-4 gap-x-6 gap-y-10 place-items-center my-auto"
        >
          {filteredModules.map((mod) => {
            const Icon = mod.icon;
            const isActive =
              mod.href === '/'
                ? pathname === '/'
                : mod.matchPrefixes.some((p) => p !== '/' && pathname.startsWith(p));
            return (
              <Link
                key={mod.id}
                href={mod.href}
                onClick={() => {
                  setOpen(false);
                  setQuery('');
                }}
                className="group flex flex-col items-center text-center gap-2.5 w-28 select-none"
              >
                <div className="relative">
                  <div
                    className={`h-20 w-20 rounded-[22px] bg-gradient-to-br ${mod.gradient} text-white flex items-center justify-center shadow-lg transition-all duration-200 group-hover:scale-110 group-hover:shadow-xl group-active:scale-95 ${
                      isActive ? 'ring-4 ring-orange-500/40 ring-offset-2 ring-offset-white/80' : ''
                    }`}
                  >
                    <Icon className="h-9 w-9" />
                  </div>
                  {isActive && (
                    <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-orange-600 px-2 py-0.5 text-[9px] font-extrabold text-white shadow">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-xs font-bold text-slate-900 leading-tight group-hover:text-orange-600 transition-colors">
                  {mod.label}
                </div>
              </Link>
            );
          })}
        </div>

        {/* Subtle Bottom Hint */}
        <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
          <span className="h-1.5 w-1.5 rounded-full bg-orange-600" />
          <span>Click anywhere or press Esc to close · ⌘⇧M</span>
        </div>
      </div>
    </>
  );
}
