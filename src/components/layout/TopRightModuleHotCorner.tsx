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
  X,
  ArrowUpRight,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';

interface HotCornerModule {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  matchPrefixes: string[];
  icon: React.ComponentType<{ className?: string }>;
}

const EXCLUDED_PATHS = ['/login', '/invite', '/pay', '/attendance/kiosk', '/attendance/face-enroll'];

export function TopRightModuleHotCorner() {
  const pathname = usePathname() || '/';
  const { currentUser } = useApp();
  const [open, setOpen] = useState(false);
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
        subtitle: 'Enterprise modules launchpad',
        href: '/',
        matchPrefixes: ['/'],
        icon: LayoutGrid,
      },
      {
        id: 'finance',
        label: isStaff ? 'Staff Portal' : 'Finance & Treasury',
        subtitle: isStaff ? 'Requests, wallet & payslips' : 'Approvals, payroll & Monnify',
        href: isStaff ? '/staff' : '/finance',
        matchPrefixes: isStaff ? ['/staff'] : ['/finance', '/wallet'],
        icon: Wallet,
      },
      {
        id: 'projects',
        label: isStaff ? 'Staff Projects' : 'Projects & Work',
        subtitle: 'Boards, timelines & staff goals',
        href: isStaff ? '/staff/projects' : '/projects',
        matchPrefixes: ['/projects', '/staff/projects'],
        icon: FolderKanban,
      },
      {
        id: 'hr',
        label: 'Human Resources',
        subtitle: 'Staff, attendance & leave',
        href: '/hr',
        matchPrefixes: ['/hr', '/attendance'],
        icon: Users,
      },
      {
        id: 'operations',
        label: 'Operations',
        subtitle: 'Procurement, inventory & SOPs',
        href: '/operations',
        matchPrefixes: ['/operations'],
        icon: Settings2,
      },
      {
        id: 'media',
        label: 'Media & Content',
        subtitle: 'Campaigns & studio assets',
        href: '/media',
        matchPrefixes: ['/media'],
        icon: Clapperboard,
      },
      {
        id: 'innovation',
        label: 'Product & Innovation',
        subtitle: 'Ideas, R&D & roadmaps',
        href: isStaff ? '/staff/innovation' : '/innovation',
        matchPrefixes: ['/innovation', '/staff/innovation'],
        icon: Lightbulb,
      },
    ];

    if (isExecutive) {
      list.push({
        id: 'control-center',
        label: 'Control Center',
        subtitle: 'Governance, roles & security',
        href: '/control-center',
        matchPrefixes: ['/control-center'],
        icon: ShieldCheck,
      });
    }

    return list;
  }, [isExecutive, isStaff]);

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

      {/* Click-outside backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-[9991] bg-slate-900/10 backdrop-blur-[1px] transition-opacity duration-200"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Apple-style Slide-Out Module Dock */}
      <aside
        onMouseEnter={() => {
          insidePanelRef.current = true;
          if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
          }
        }}
        onMouseLeave={scheduleClose}
        style={{
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`fixed top-3 right-3 z-[9992] w-[320px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-24px)] rounded-2xl border border-slate-200 bg-white/95 backdrop-blur-md shadow-2xl flex flex-col overflow-hidden transition-all duration-300 ${
          open
            ? 'translate-x-0 opacity-100 scale-100 pointer-events-auto'
            : 'translate-x-[112%] opacity-0 scale-95 pointer-events-none'
        }`}
      >
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
              Quick Module Switcher
            </div>
            <div className="text-sm font-extrabold text-slate-900">BEMS Enterprise Suite</div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close module switcher"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-2.5 space-y-1.5">
          {modules.map((mod) => {
            const Icon = mod.icon;
            const isActive =
              mod.href === '/'
                ? pathname === '/'
                : mod.matchPrefixes.some((p) => p !== '/' && pathname.startsWith(p));
            return (
              <Link
                key={mod.id}
                href={mod.href}
                onClick={() => setOpen(false)}
                className={`group flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 border transition-all ${
                  isActive
                    ? 'bg-orange-50/90 border-orange-200 text-slate-900 shadow-xs'
                    : 'bg-white border-transparent hover:border-slate-200 hover:bg-slate-50 text-slate-800'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      isActive
                        ? 'bg-orange-600 border-orange-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600 group-hover:border-orange-200 group-hover:text-orange-600'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate flex items-center gap-1.5">
                      <span>{mod.label}</span>
                      {isActive && (
                        <span className="rounded-full bg-orange-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{mod.subtitle}</div>
                  </div>
                </div>
                <ArrowUpRight
                  className={`h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                    isActive ? 'text-orange-600' : 'text-slate-300 group-hover:text-slate-500'
                  }`}
                />
              </Link>
            );
          })}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between text-[10px] font-semibold text-slate-500">
          <span>Top-right hot corner</span>
          <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600">
            ⌘⇧M
          </span>
        </div>
      </aside>
    </>
  );
}
