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

      {/* Blurred Background Modal Overlay (macOS Launchpad style) */}
      <div
        onClick={() => setOpen(false)}
        className={`fixed inset-0 z-[9991] flex items-center justify-center p-4 sm:p-6 bg-slate-900/30 backdrop-blur-md transition-all duration-300 ${
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="BEMS Enterprise Suite Module Switcher"
          onClick={(e) => e.stopPropagation()}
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
          className={`w-full max-w-3xl rounded-3xl border border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-2xl overflow-hidden origin-top-right transition-all duration-300 ${
            open ? 'scale-100 translate-y-0 opacity-100' : 'scale-90 -translate-y-4 opacity-0'
          }`}
        >
          <div className="px-6 py-4 border-b border-slate-200/80 bg-slate-50/80 flex items-center justify-between gap-3">
            <div>
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-orange-600">
                Quick Module Switcher
              </div>
              <div className="text-base font-extrabold text-slate-900">BEMS Enterprise Suite</div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close module switcher"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[70vh] overflow-y-auto">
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
                  className={`group flex flex-col justify-between gap-3 rounded-2xl p-4 border transition-all ${
                    isActive
                      ? 'bg-orange-50/90 border-orange-300 text-slate-900 shadow-sm'
                      : 'bg-white border-slate-200/80 hover:border-orange-200 hover:bg-slate-50/80 hover:-translate-y-0.5 hover:shadow-md text-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                        isActive
                          ? 'bg-orange-600 border-orange-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-600 group-hover:border-orange-200 group-hover:bg-orange-50 group-hover:text-orange-600'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    {isActive ? (
                      <span className="rounded-full bg-orange-600 px-2 py-0.5 text-[9.5px] font-extrabold text-white">
                        Active
                      </span>
                    ) : (
                      <ArrowUpRight className="h-4 w-4 text-slate-300 group-hover:text-orange-600 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 truncate">{mod.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{mod.subtitle}</div>
                  </div>
                </Link>
              );
            })}
          </div>

          <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Top-right hot corner · Click outside or press Esc to close</span>
            <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-600">
              ⌘⇧M
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
