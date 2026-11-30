import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Clock,
  Loader2,
  Megaphone,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

export type BroadcastType = 'announcement' | 'alert' | 'reminder' | 'achievement';
export type BroadcastTargetType =
  | 'all_active'
  | 'employees'
  | 'supervisors_admins'
  | 'company'
  | 'shift'
  | 'employee';

export interface BroadcastPrefill {
  type?: BroadcastType;
  title?: string;
  body?: string;
  link?: string;
}

interface EmployeeOption {
  id: number;
  name: string;
  company?: string | null;
  shift?: string | null;
}

const BROADCAST_TYPES: {
  value: BroadcastType;
  label: string;
  icon: typeof Megaphone;
  activeClass: string;
}[] = [
  {
    value: 'announcement',
    label: 'إعلان إداري',
    icon: Megaphone,
    activeClass: 'border-primary bg-primary/10 text-primary',
  },
  {
    value: 'reminder',
    label: 'تذكير موعد',
    icon: Clock,
    activeClass: 'border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-400',
  },
  {
    value: 'alert',
    label: 'تنبيه هام',
    icon: AlertTriangle,
    activeClass: 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  },
  {
    value: 'achievement',
    label: 'شكر وتقدير',
    icon: Sparkles,
    activeClass: 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  },
];

const QUICK_TEMPLATES: {
  label: string;
  type: BroadcastType;
  title: string;
  body: string;
  link: string;
}[] = [
  {
    label: 'إغلاق دورة الشهر',
    type: 'reminder',
    title: 'تذكير: مراجعة سجلات الدورة الشهرية',
    body: 'يرجى مراجعة أيام الحضور والإجازات الخاصة بكم والتأكد من استيفاء أي طلبات قبل إغلاق الدورة.',
    link: '/home.html',
  },
  {
    label: 'تنويه الطلبات والاستحقاقات',
    type: 'announcement',
    title: 'تنويه بخصوص الطلبات والاستحقاقات',
    body: 'يمكنكم متابعة حالة الطلبات المقدمة والخدمات المالية والإدارية مباشرة عبر بوابة الطلبات.',
    link: '/requests.html',
  },
  {
    label: 'تنبيه الانضباط والحضور',
    type: 'alert',
    title: 'تنبيه هام بخصوص الالتزام بالحضور',
    body: 'نرجو الالتزام التام بمواعيد الشيفت وتقديم أي أعذار أو إجازات مسبقاً عبر النظام.',
    link: '/home.html',
  },
  {
    label: 'رسالة تقدير للفريق',
    type: 'achievement',
    title: 'شكر وتقدير لجهودكم المتميزة',
    body: 'تتقدم الإدارة بخالص الشكر لجميع الزملاء على الالتزام والأداء المتميز خلال الفترة الحالية.',
    link: '/home.html',
  },
];

export function BroadcastNotificationDialog({
  open,
  onOpenChange,
  prefill,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefill?: BroadcastPrefill | null;
  onSent?: () => void;
}) {
  const { user, isAdminUp, isHrManager, publicConfig } = useAuth();

  const [type, setType] = useState<BroadcastType>('announcement');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('/home.html');
  const [targetType, setTargetType] = useState<BroadcastTargetType>('employees');
  const [company, setCompany] = useState('');
  const [shift, setShift] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [empSearch, setEmpSearch] = useState('');

  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const availableCompanies = useMemo(() => {
    const list = publicConfig?.departmentsAndLists?.companies || ['SMART BUSINESS', 'BRAVOS'];
    return list;
  }, [publicConfig?.departmentsAndLists?.companies]);

  const availableShifts = useMemo(() => {
    if (!isAdminUp && !isHrManager) {
      const sup = user?.supervisorShifts || user?.supervisor_shifts || [];
      if (sup.length) return sup;
      if (user?.shift) return [user.shift];
    }
    return publicConfig?.departmentsAndLists?.shifts || ['A', 'B', 'C', 'D', 'Other'];
  }, [isAdminUp, isHrManager, publicConfig?.departmentsAndLists?.shifts, user]);

  useEffect(() => {
    if (!open) return;
    setType(prefill?.type || 'announcement');
    setTitle(prefill?.title || '');
    setBody(prefill?.body || '');
    setLink(prefill?.link || '/home.html');
    setTargetType(isAdminUp ? 'all_active' : 'employees');
    setCompany(availableCompanies[0] || 'SMART BUSINESS');
    setShift(availableShifts[0] || 'A');
    setEmployeeId('');
    setEmpSearch('');

    api<{ employees: EmployeeOption[] }>('/api/admin/employee-group/current')
      .then((res) => setEmployees(res.employees || []))
      .catch(() => setEmployees([]));
  }, [open, prefill, isAdminUp, availableCompanies, availableShifts]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employees.slice(0, 80);
    return employees
      .filter(
        (e) =>
          String(e.name || '')
            .toLowerCase()
            .includes(q) || String(e.id).includes(q)
      )
      .slice(0, 80);
  }, [employees, empSearch]);

  useEffect(() => {
    if (!open) return;
    if (targetType === 'employee' && !employeeId) {
      setPreviewCount(0);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    api<{ ok: boolean; count: number }>('/api/notifications/broadcast/preview', {
      method: 'POST',
      body: JSON.stringify({
        targetType,
        company: targetType === 'company' ? company : undefined,
        shift: targetType === 'shift' ? shift : undefined,
        employeeId: targetType === 'employee' ? Number(employeeId) : undefined,
      }),
    })
      .then((res) => {
        if (!cancelled) setPreviewCount(Number(res.count || 0));
      })
      .catch(() => {
        if (!cancelled) setPreviewCount(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, targetType, company, shift, employeeId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      toast.error('اكتب عنواناً واضحاً للإشعار (حرفان على الأقل).');
      return;
    }
    if (targetType === 'employee' && !employeeId) {
      toast.error('اختر الموظف المراد إرسال الإشعار إليه.');
      return;
    }
    setSending(true);
    try {
      const res = await api<{ ok: boolean; recipientsCount: number; message?: string }>(
        '/api/notifications/broadcast',
        {
          method: 'POST',
          body: JSON.stringify({
            type,
            title: cleanTitle,
            body: body.trim(),
            link,
            targetType,
            company: targetType === 'company' ? company : undefined,
            shift: targetType === 'shift' ? shift : undefined,
            employeeId: targetType === 'employee' ? Number(employeeId) : undefined,
          }),
        }
      );
      toast.success(res.message || `تم إرسال الإشعار إلى ${res.recipientsCount} مستخدم.`);
      window.dispatchEvent(new Event('iems:refresh-badges'));
      onSent?.();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'تعذر إرسال الإشعار');
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-primary" />
            <span>إرسال إشعار وتنبيه فوري (داخل التطبيق و PWA)</span>
          </DialogTitle>
          <DialogDescription>
            يصل الإشعار مباشرة إلى جرس النظام وإلى أجهزة الموظفين المفعّلة لإشعارات التطبيق.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          {/* Quick Templates */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-muted-foreground block">
              قوالب جاهزة سريعة:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    setType(tpl.type);
                    setTitle(tpl.title);
                    setBody(tpl.body);
                    setLink(tpl.link);
                  }}
                  className="rounded-lg border border-border bg-secondary/40 px-2.5 py-1 text-[11px] font-semibold text-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary transition-colors cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Notification Type */}
          <div className="space-y-1.5">
            <Label className="text-xs font-bold">تصنيف الإشعار</Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BROADCAST_TYPES.map((item) => {
                const Icon = item.icon;
                const active = type === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setType(item.value)}
                    className={cn(
                      'flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold transition-colors cursor-pointer',
                      active
                        ? item.activeClass
                        : 'border-border bg-card text-muted-foreground hover:bg-secondary/50'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Audience Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="broadcast-audience" className="text-xs font-bold">
                المستلمون
              </Label>
              <NativeSelect
                id="broadcast-audience"
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as BroadcastTargetType)}
                className="h-9 text-xs"
              >
                {isAdminUp && <option value="all_active">جميع المستخدمين النشطين</option>}
                <option value="employees">
                  {isHrManager
                    ? 'جميع موظفي شركاتي المسندة'
                    : isAdminUp
                      ? 'جميع الموظفين النشطين'
                      : 'جميع موظفي الشيفتات المسندة لي'}
                </option>
                {isAdminUp && <option value="company">موظفو شركة محددة</option>}
                <option value="shift">موظفو شيفت محدد</option>
                {isAdminUp && <option value="supervisors_admins">المشرفون والإدارة فقط</option>}
                <option value="employee">موظف محدد</option>
              </NativeSelect>
            </div>

            {targetType === 'company' && isAdminUp && (
              <div className="space-y-1.5">
                <Label htmlFor="broadcast-company" className="text-xs font-bold">
                  الشركة
                </Label>
                <NativeSelect
                  id="broadcast-company"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="h-9 text-xs"
                >
                  {availableCompanies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}

            {targetType === 'shift' && (
              <div className="space-y-1.5">
                <Label htmlFor="broadcast-shift" className="text-xs font-bold">
                  الشيفت
                </Label>
                <NativeSelect
                  id="broadcast-shift"
                  value={shift}
                  onChange={(e) => setShift(e.target.value)}
                  className="h-9 text-xs"
                >
                  {availableShifts.map((s) => (
                    <option key={s} value={s}>
                      Shift {s}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="broadcast-link" className="text-xs font-bold">
                الصفحة عند فتح الإشعار
              </Label>
              <NativeSelect
                id="broadcast-link"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                className="h-9 text-xs"
              >
                <option value="/home.html">الرئيسية ومتابعة الأداء</option>
                <option value="/requests.html">الطلبات والخدمات</option>
                {targetType === 'supervisors_admins' && (
                  <>
                    <option value="/employees-current.html">قائمة الموظفين الحاليين</option>
                    <option value="/employees-left.html">قائمة المغادرين</option>
                    <option value="/reports.html">التقارير</option>
                  </>
                )}
              </NativeSelect>
            </div>
          </div>

          {targetType === 'employee' && (
            <div className="space-y-2 rounded-lg border border-border bg-secondary/25 p-3">
              <Input
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="ابحث بالاسم أو ID الموظف..."
                className="h-8 text-xs"
              />
              <NativeSelect
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="h-9 text-xs"
              >
                <option value="">-- اختر الموظف --</option>
                {filteredEmployees.map((emp) => (
                  <option key={emp.id} value={String(emp.id)}>
                    {emp.name} (#{emp.id}
                    {emp.shift ? ` · ${emp.shift}` : ''})
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

          {/* Title & Body */}
          <div className="space-y-1.5">
            <Label htmlFor="broadcast-title" className="text-xs font-bold">
              عنوان الإشعار
            </Label>
            <Input
              id="broadcast-title"
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: تنبيه بخصوص مواعيد مراجعة الحضور"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="broadcast-body" className="text-xs font-bold">
              تفاصيل الرسالة
            </Label>
            <Textarea
              id="broadcast-body"
              value={body}
              maxLength={600}
              rows={3}
              onChange={(e) => setBody(e.target.value)}
              placeholder="اكتب نص التنبيه أو التعميم الإداري (اختياري)..."
              className="text-xs resize-none"
            />
          </div>

          {/* Recipient preview strip */}
          <div className="flex items-center justify-between rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
              <Users className="h-3.5 w-3.5 text-primary" />
              <span>عدد المستلمين المتوقع:</span>
            </span>
            <span className="font-extrabold text-primary tabular-nums">
              {previewLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin inline" />
              ) : previewCount !== null ? (
                `${previewCount} مستخدم`
              ) : (
                '—'
              )}
            </span>
          </div>

          <DialogFooter className="gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={sending}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              disabled={sending || previewCount === 0}
              className="font-bold"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{sending ? 'جارٍ الإرسال...' : 'إرسال الإشعار الآن'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
