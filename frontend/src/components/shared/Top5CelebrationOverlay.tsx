import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Sparkles, Star, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import type { CelebrationPayload } from '@/types/iems';
import { Button } from '@/components/ui/button';

const ARABIC_ORDINALS: Record<number, string> = {
  1: 'المركز الأول',
  2: 'المركز الثاني',
  3: 'المركز الثالث',
  4: 'المركز الرابع',
  5: 'المركز الخامس',
  6: 'المركز السادس',
  7: 'المركز السابع',
  8: 'المركز الثامن',
  9: 'المركز التاسع',
  10: 'المركز العاشر',
};

function formatArabicRank(rank?: number | null): string {
  if (!rank || !Number.isFinite(rank)) return 'تكريم وتقدير خاص';
  return ARABIC_ORDINALS[rank] || `المركز #${rank}`;
}

const CONFETTI_SPANS = [
  { left: '6%', color: '#FBBF24', delay: '0s', dur: '6.5s', size: 'w-2 h-3' },
  { left: '14%', color: '#38BDF8', delay: '-1.5s', dur: '7.2s', size: 'w-2.5 h-2.5' },
  { left: '22%', color: '#F59E0B', delay: '-3.1s', dur: '6.0s', size: 'w-2 h-3' },
  { left: '31%', color: '#34D399', delay: '-0.8s', dur: '7.8s', size: 'w-2.5 h-2' },
  { left: '41%', color: '#FDE68A', delay: '-4.2s', dur: '6.8s', size: 'w-2 h-2.5' },
  { left: '54%', color: '#60A5FA', delay: '-2.0s', dur: '7.1s', size: 'w-2.5 h-3' },
  { left: '64%', color: '#FBBF24', delay: '-5.0s', dur: '6.3s', size: 'w-2 h-2.5' },
  { left: '74%', color: '#34D399', delay: '-1.2s', dur: '7.5s', size: 'w-2.5 h-2' },
  { left: '84%', color: '#F59E0B', delay: '-3.7s', dur: '6.6s', size: 'w-2 h-3' },
  { left: '92%', color: '#FDE68A', delay: '-2.6s', dur: '7.0s', size: 'w-2.5 h-2.5' },
];

function TrophyIllustration({
  rank,
  rankSubtitle,
}: {
  rank?: number | null;
  rankSubtitle: string;
}) {
  const displayValue = rank && rank > 0 ? `#${rank}` : '★';
  return (
    <div className="relative mx-auto flex flex-col items-center select-none">
      <div
        className="pointer-events-none absolute -top-4 h-36 w-36 rounded-full bg-amber-400/20 blur-2xl"
        aria-hidden="true"
      />
      <svg
        viewBox="0 0 220 210"
        className="relative h-40 w-40 sm:h-44 sm:w-44 drop-shadow-[0_14px_28px_rgba(245,158,11,0.28)]"
        role="img"
        aria-label={`كأس التميز ${rankSubtitle}`}
      >
        <defs>
          <linearGradient id="iemsGoldBody" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="32%" stopColor="#FBBF24" />
            <stop offset="70%" stopColor="#D97706" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
          <linearGradient id="iemsGoldRim" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#B45309" />
            <stop offset="50%" stopColor="#FEF9C3" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
          <linearGradient id="iemsPedestal" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#090D16" />
          </linearGradient>
        </defs>

        {/* Left & Right Laurel Accents */}
        <path
          d="M36 112 C22 88, 25 56, 44 38 C36 60, 38 86, 48 106 Z"
          fill="#FBBF24"
          opacity="0.32"
        />
        <path
          d="M184 112 C198 88, 195 56, 176 38 C184 60, 182 86, 172 106 Z"
          fill="#FBBF24"
          opacity="0.32"
        />

        {/* Trophy Handles */}
        <path
          d="M58 46 C30 46, 26 86, 56 96 L64 96"
          fill="none"
          stroke="url(#iemsGoldBody)"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <path
          d="M162 46 C190 46, 194 86, 164 96 L156 96"
          fill="none"
          stroke="url(#iemsGoldBody)"
          strokeWidth="9"
          strokeLinecap="round"
        />

        {/* Main Chalice Cup */}
        <path
          d="M54 34 L166 34 L156 96 C152 124, 132 140, 110 140 C88 140, 68 124, 64 96 Z"
          fill="url(#iemsGoldBody)"
          stroke="#FDE68A"
          strokeWidth="1.5"
        />
        {/* Cup Top Rim */}
        <rect x="49" y="27" width="122" height="11" rx="5.5" fill="url(#iemsGoldRim)" />

        {/* Subtle Inner Highlight */}
        <path
          d="M66 44 L78 44 L73 94 C71 106, 75 117, 81 124 C71 115, 65 103, 64 90 Z"
          fill="#FEF9C3"
          opacity="0.38"
        />

        {/* Central Rank Medallion on the Trophy */}
        <circle
          cx="110"
          cy="83"
          r="27"
          fill="#0F172A"
          stroke="#FDE68A"
          strokeWidth="2.5"
        />
        <circle
          cx="110"
          cy="83"
          r="22"
          fill="none"
          stroke="#F59E0B"
          strokeWidth="1"
          opacity="0.7"
        />
        <text
          x="110"
          y="91"
          textAnchor="middle"
          fill="#FEF08A"
          fontSize={displayValue.length > 2 ? '20' : '24'}
          fontWeight="900"
          fontFamily="Cairo, ui-sans-serif, system-ui, sans-serif"
        >
          {displayValue}
        </text>

        {/* Stem & Collar */}
        <rect x="102" y="140" width="16" height="22" fill="url(#iemsGoldBody)" />
        <ellipse cx="110" cy="142" rx="16" ry="4" fill="#FEF08A" />
        <ellipse cx="110" cy="162" rx="22" ry="5" fill="url(#iemsGoldBody)" />

        {/* Pedestal */}
        <path
          d="M72 166 L148 166 L158 192 L62 192 Z"
          fill="url(#iemsPedestal)"
          stroke="#FBBF24"
          strokeWidth="1.2"
        />
        <rect x="54" y="192" width="112" height="8" rx="3" fill="url(#iemsGoldRim)" />
        <text
          x="110"
          y="183"
          textAnchor="middle"
          fill="#FDE68A"
          fontSize="10.5"
          fontWeight="800"
          fontFamily="Cairo, ui-sans-serif, system-ui, sans-serif"
        >
          {rankSubtitle}
        </text>
      </svg>
    </div>
  );
}

export function CelebrationOverlayModal({
  data,
  onClose,
  isPreview = false,
}: {
  data: CelebrationPayload;
  onClose: () => void;
  isPreview?: boolean;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const employeeName = data.employee?.name || 'زميلنا العزيز';
  const top5Ranks = data.top5Ranks || [];
  const customHonor = data.customHonor || null;
  const primaryRank = data.primaryRank ?? top5Ranks[0]?.rank ?? customHonor?.customRank ?? null;
  const rankSubtitle = formatArabicRank(primaryRank);

  const personalMessage =
    customHonor?.message?.trim() ||
    data.defaultThankYou?.trim() ||
    'نشكركم على تميزكم وجهودكم الملموسة، ونتمنى لكم دوام التألق والنجاح.';

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="iems-celebration-heading"
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 sm:p-6 bg-slate-950/90 backdrop-blur-md overflow-y-auto"
    >
      {/* Subtle falling confetti respecting prefers-reduced-motion */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {CONFETTI_SPANS.map((c, idx) => (
          <span
            key={idx}
            className={`iems-confetti-piece rounded-xs ${c.size}`}
            style={{
              left: c.left,
              backgroundColor: c.color,
              animationDelay: c.delay,
              animationDuration: c.dur,
            }}
          />
        ))}
      </div>

      {/* Central Ceremonial Card */}
      <div className="iems-trophy-card relative w-full max-w-xl rounded-2xl border border-amber-400/35 bg-gradient-to-b from-slate-900 via-[#0B1324] to-slate-950 text-white shadow-2xl p-6 sm:p-8 text-center my-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق شاشة التهنئة"
          className="absolute left-4 top-4 rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="text-[11px] font-bold tracking-wide text-amber-300/90 flex items-center justify-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          <span>
            {isPreview ? 'معاينة شاشة التكريم والتهنئة · IEMS' : 'تكريم وتقدير التميز · IEMS'}
          </span>
        </div>

        <div className="mt-2">
          <TrophyIllustration rank={primaryRank} rankSubtitle={rankSubtitle} />
        </div>

        <h1
          id="iems-celebration-heading"
          className="mt-2 text-2xl sm:text-3xl font-black tracking-tight text-white text-balance"
        >
          ألف مبروك، {employeeName}
        </h1>

        <p className="mt-1.5 text-xs sm:text-sm font-semibold text-amber-200/95">
          {data.isTop5 && data.isAdminSelected
            ? 'ضمن قائمة الأوائل Top 5 والمكرمين من الإدارة'
            : data.isTop5
              ? 'تهنئة بتحقيقك أحد المراكز الخمسة الأولى (Top 5)'
              : 'تقدير خاص من الإدارة على تميزك وعطائك'}
        </p>

        {/* Stages & Rank Breakdown */}
        <div className="mt-5 space-y-2.5 text-right">
          {top5Ranks.length > 0 && (
            <div className="rounded-xl border border-amber-400/25 bg-white/[0.04] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Award className="h-4 w-4 shrink-0" />
                  <span>الترتيب والمراحل المحققة</span>
                </span>
                {data.cycleRange?.from && data.cycleRange?.to && (
                  <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                    {data.cycleRange.from} → {data.cycleRange.to}
                  </span>
                )}
              </div>

              <div className="divide-y divide-white/10">
                {top5Ranks.map((item) => (
                  <div
                    key={`${item.stage}-${item.rank}`}
                    className="flex items-center justify-between gap-3 py-2 first:pt-0.5 last:pb-0.5 text-xs sm:text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">مرحلة: {item.stage}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      {item.achieved > 0 && (
                        <span className="text-[11px] text-slate-300">
                          الإنجاز: {item.achieved.toLocaleString('en-US')}
                        </span>
                      )}
                      <span className="font-black text-amber-300">
                        {formatArabicRank(item.rank)} (#{item.rank})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {customHonor && (
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <Star className="h-4 w-4 text-amber-300 shrink-0 fill-amber-300/30" />
                <div className="min-w-0">
                  <div className="font-extrabold text-amber-100 truncate">
                    {customHonor.stageLabel || 'تكريم التميز الخاص'}
                  </div>
                  <div className="text-[11px] text-amber-200/80">تكريم مختار من إدارة النظام</div>
                </div>
              </div>
              {customHonor.customRank ? (
                <span className="font-black text-amber-300 shrink-0 tabular-nums">
                  {formatArabicRank(customHonor.customRank)} (#{customHonor.customRank})
                </span>
              ) : (
                <span className="font-bold text-amber-200 shrink-0">وسام التقدير</span>
              )}
            </div>
          )}

          {/* Appreciation & Thank-You Card */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-center">
            <p className="text-xs sm:text-sm leading-relaxed text-slate-100">{personalMessage}</p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-center">
          <Button
            type="button"
            onClick={onClose}
            className="h-11 px-7 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>شكراً لكم · المتابعة إلى النظام</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

function readLocalAckKey(userId: number): string | null {
  try {
    return localStorage.getItem(`iems_celebration_ack_${userId}`);
  } catch {
    return null;
  }
}

export function Top5CelebrationOverlay() {
  const { user, token, authLoading, isEmployee, loginEpoch } = useAuth();
  const [celebration, setCelebration] = useState<CelebrationPayload | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (authLoading || !user || !token || !isEmployee) {
      setCelebration(null);
      return;
    }

    let cancelled = false;
    setDismissed(false);
    api<CelebrationPayload>('/api/employee/me/celebration')
      .then((res) => {
        if (cancelled) return;
        if (res?.eligible) {
          const ackKey = readLocalAckKey(user.id);
          if (ackKey && res.celebrationKey && ackKey === res.celebrationKey) {
            setCelebration(null);
            // Backfill server ack in case an earlier dismiss request did not finish before reload
            void api('/api/employee/me/celebration/ack', {
              method: 'POST',
              body: JSON.stringify({ celebrationKey: res.celebrationKey }),
              keepalive: true,
            }).catch(() => {});
            return;
          }
          setCelebration(res);
        } else {
          setCelebration(null);
        }
      })
      .catch(() => {
        if (!cancelled) setCelebration(null);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, token, isEmployee, loginEpoch]);

  const handleDismiss = () => {
    const keyToAck = celebration?.celebrationKey;
    setDismissed(true);
    setCelebration(null);
    if (user?.id && keyToAck) {
      try {
        localStorage.setItem(`iems_celebration_ack_${user.id}`, keyToAck);
        sessionStorage.removeItem(`iems_celebration_seen_${user.id}`);
      } catch {
        // ignore storage errors
      }
      void api('/api/employee/me/celebration/ack', {
        method: 'POST',
        body: JSON.stringify({ celebrationKey: keyToAck }),
        keepalive: true,
      }).catch(() => {});
    }
  };

  if (!celebration || !celebration.eligible || dismissed) return null;

  return <CelebrationOverlayModal data={celebration} onClose={handleDismiss} />;
}
