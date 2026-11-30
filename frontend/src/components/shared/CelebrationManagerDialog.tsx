import { useEffect, useMemo, useState } from 'react';
import { Award, Eye, Loader2, Plus, Search, Trash2, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import type {
  CelebrationConfig,
  CelebrationPayload,
  EmployeeRecord,
  HonoredEmployeeEntry,
} from '@/types/iems';
import { CelebrationOverlayModal } from './Top5CelebrationOverlay';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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

interface CelebrationManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stages?: string[];
  onSaved?: (honoredIds: number[]) => void;
}

const DEFAULT_MSG =
  'نشكركم على تميزكم والتزامكم وجهودكم الملموسة، ونتمنى لكم دوام التألق والنجاح.';

export function CelebrationManagerDialog({
  open,
  onOpenChange,
  stages = [],
  onSaved,
}: CelebrationManagerDialogProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [enableForTop5, setEnableForTop5] = useState(true);
  const [defaultMessage, setDefaultMessage] = useState(DEFAULT_MSG);
  const [entries, setEntries] = useState<HonoredEmployeeEntry[]>([]);
  const [notifyNewHonorees, setNotifyNewHonorees] = useState(true);

  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [previewPayload, setPreviewPayload] = useState<CelebrationPayload | null>(null);
  const [previewBusyId, setPreviewBusyId] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    Promise.all([
      api<{ ok: boolean; config: CelebrationConfig }>('/api/admin/celebrations'),
      api<{ employees: EmployeeRecord[] }>('/api/admin/employee-group/current'),
    ])
      .then(([cfgRes, empRes]) => {
        if (!active) return;
        const cfg = cfgRes.config;
        setEnabled(cfg.enabled !== false);
        setEnableForTop5(cfg.enableForTop5 !== false);
        setDefaultMessage(cfg.defaultMessage || DEFAULT_MSG);
        setEntries(cfg.entries || []);
        setEmployees((empRes.employees || []).filter((e) => (e.role || 'employee') === 'employee'));
      })
      .catch((err) => {
        if (active) {
          toast.error(err instanceof ApiError ? err.message : 'تعذر تحميل إعدادات التكريم');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const selectedIdsSet = useMemo(() => new Set(entries.map((e) => Number(e.employeeId))), [entries]);

  const availableEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return employees
      .filter((e) => !selectedIdsSet.has(Number(e.id)))
      .filter((e) => {
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          String(e.id).includes(q) ||
          String(e.company || '').toLowerCase().includes(q) ||
          String(e.department || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [employees, selectedIdsSet, searchTerm]);

  const stageSuggestions = useMemo(() => {
    const base = ['تكريم التميز الخاص', 'أفضل أداء شهري', 'الانضباط والالتزام', ...stages];
    return [...new Set(base.filter((s) => s && s !== 'الحضور'))];
  }, [stages]);

  const addHonoree = (emp: EmployeeRecord) => {
    setEntries((prev) => [
      {
        employeeId: emp.id,
        name: emp.name,
        company: emp.company,
        shift: emp.shift,
        department: emp.department,
        customRank: null,
        stageLabel: emp.department || 'تكريم التميز الخاص',
        message: '',
      },
      ...prev,
    ]);
  };

  const updateEntry = (employeeId: number, patch: Partial<HonoredEmployeeEntry>) => {
    setEntries((prev) =>
      prev.map((e) => (e.employeeId === employeeId ? { ...e, ...patch } : e))
    );
  };

  const removeEntry = (employeeId: number) => {
    setEntries((prev) => prev.filter((e) => e.employeeId !== employeeId));
  };

  const handlePreviewEntry = async (entry: HonoredEmployeeEntry) => {
    setPreviewBusyId(entry.employeeId);
    try {
      const res = await api<CelebrationPayload>(`/api/admin/celebrations/preview/${entry.employeeId}`);
      const mergedRank = entry.customRank ?? res.customHonor?.customRank ?? null;
      const top5Best = res.top5Ranks?.length ? res.top5Ranks[0].rank : null;
      const candidates = [top5Best, mergedRank].filter((x): x is number => typeof x === 'number' && x > 0);
      setPreviewPayload({
        ...res,
        eligible: true,
        isAdminSelected: true,
        primaryRank: candidates.length ? Math.min(...candidates) : null,
        defaultThankYou: defaultMessage.trim() || DEFAULT_MSG,
        customHonor: {
          customRank: mergedRank,
          stageLabel: entry.stageLabel?.trim() || 'تكريم التميز الخاص',
          message: entry.message?.trim() || '',
        },
      });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'تعذر تحميل معاينة التهنئة');
    } finally {
      setPreviewBusyId(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api<{ ok: boolean; config: CelebrationConfig; message?: string }>(
        '/api/admin/celebrations',
        {
          method: 'PUT',
          body: JSON.stringify({
            enabled,
            enableForTop5,
            defaultMessage: defaultMessage.trim() || DEFAULT_MSG,
            notifyNewHonorees,
            entries: entries.map((e) => ({
              employeeId: e.employeeId,
              customRank: e.customRank,
              stageLabel: e.stageLabel.trim(),
              message: e.message.trim(),
            })),
          }),
        }
      );
      toast.success(res.message || 'تم حفظ قائمة المكرمين بنجاح');
      onSaved?.((res.config.entries || []).map((e) => e.employeeId));
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'تعذر حفظ إعدادات التهنئة');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent dir="rtl" className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="text-right border-b border-border pb-3">
            <DialogTitle className="flex items-center gap-2 text-lg font-extrabold">
              <Trophy className="h-5 w-5 text-amber-500" />
              <span>إدارة المكرمين وشاشة التهنئة عند تسجيل الدخول</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              تظهر شاشة تهنئة كاملة مع كأس ومرتبة ومرحلة الموظف فور تسجيل الدخول لأوائل الـ Top 5
              وللموظفين الذين تختارهم من هنا.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex items-center justify-center py-12 gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>جاري تحميل الإعدادات والموظفين...</span>
            </div>
          ) : (
            <div className="space-y-4">
              {/* General Toggles */}
              <div className="rounded-xl border border-border bg-secondary/30 p-3.5 space-y-2.5">
                <label className="flex items-center gap-2.5 text-xs font-bold cursor-pointer">
                  <Checkbox
                    checked={enabled}
                    onCheckedChange={(v: boolean | 'indeterminate') => setEnabled(v === true)}
                  />
                  <span>تفعيل شاشة التهنئة عند تسجيل دخول الموظفين</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
                  <Checkbox
                    checked={enableForTop5}
                    onCheckedChange={(v: boolean | 'indeterminate') => setEnableForTop5(v === true)}
                  />
                  <span>تهنئة أوائل المراحل (Top 5) تلقائياً مع عرض الكأس والمرتبة والمرحلة</span>
                </label>

                <div className="space-y-1 pt-1">
                  <Label className="text-xs font-bold">رسالة الشكر الافتراضية</Label>
                  <Textarea
                    rows={2}
                    value={defaultMessage}
                    onChange={(e) => setDefaultMessage(e.target.value)}
                    placeholder="رسالة الشكر التي تظهر للمكرمين..."
                    className="text-xs"
                  />
                </div>
              </div>

              {/* Add Employee Picker */}
              <div className="rounded-xl border border-border p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <Label className="text-xs font-extrabold">
                    إضافة موظفين مختارين للتكريم ({employees.length} موظف نشط)
                  </Label>
                  <div className="relative sm:w-64">
                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute right-2.5 top-2.5" />
                    <Input
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="بحث بالاسم أو الكود..."
                      className="h-8 pr-8 text-xs"
                    />
                  </div>
                </div>

                {availableEmployees.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground py-2 text-center">
                    لا توجد نتائج مطابقة للإضافة
                  </p>
                ) : (
                  <div className="max-h-40 overflow-y-auto divide-y divide-border rounded-lg border border-border">
                    {availableEmployees.map((emp) => (
                      <div
                        key={emp.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/40"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-foreground">{emp.name}</span>
                          <span className="text-[11px] text-muted-foreground mr-2 tabular-nums">
                            #{emp.id} · {emp.company || '—'} · شيفت {emp.shift || '—'}
                            {emp.department ? ` · ${emp.department}` : ''}
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => addHonoree(emp)}
                          className="h-7 px-2.5 text-[11px] shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>إضافة</span>
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Selected Honored Employees List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-extrabold flex items-center gap-1.5">
                    <Award className="h-4 w-4 text-amber-500" />
                    <span>الموظفون المختارون حالياً ({entries.length})</span>
                  </Label>
                  <label className="flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                    <Checkbox
                      checked={notifyNewHonorees}
                      onCheckedChange={(v: boolean | 'indeterminate') =>
                        setNotifyNewHonorees(v === true)
                      }
                    />
                    <span>إرسال إشعار فوري للمضافين حديثاً</span>
                  </label>
                </div>

                {entries.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                    لم تقم باختيار موظفين إضافيين بعد — سيتم تهنئة أوائل الـ Top 5 فقط عند تفعيل الخيار أعلاه.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {entries.map((entry) => (
                      <div
                        key={entry.employeeId}
                        className="rounded-xl border border-border bg-card p-3 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-extrabold text-foreground">
                              {entry.name || `موظف #${entry.employeeId}`}
                            </span>
                            <span className="text-[11px] text-muted-foreground mr-2 tabular-nums">
                              #{entry.employeeId}
                              {entry.company ? ` · ${entry.company}` : ''}
                              {entry.shift ? ` · شيفت ${entry.shift}` : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handlePreviewEntry(entry)}
                              disabled={previewBusyId === entry.employeeId}
                              className="h-7 px-2.5 text-[11px]"
                            >
                              {previewBusyId === entry.employeeId ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                              <span>معاينة</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => removeEntry(entry.employeeId)}
                              className="h-7 px-2 text-destructive hover:text-destructive"
                              aria-label="إزالة من المكرمين"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold">رقم المرتبة على الكأس</Label>
                            <NativeSelect
                              value={entry.customRank ? String(entry.customRank) : ''}
                              onChange={(e) =>
                                updateEntry(entry.employeeId, {
                                  customRank: e.target.value ? Number(e.target.value) : null,
                                })
                              }
                              className="h-8 text-xs"
                            >
                              <option value="">بدون رقم محدد (وسام ★)</option>
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                                <option key={n} value={n}>
                                  المرتبة #{n}
                                </option>
                              ))}
                            </NativeSelect>
                          </div>
                          <div className="space-y-1 sm:col-span-2">
                            <Label className="text-[11px] font-bold">المرحلة أو سبب التكريم</Label>
                            <Input
                              list="celebration-stage-suggestions"
                              value={entry.stageLabel}
                              onChange={(e) =>
                                updateEntry(entry.employeeId, { stageLabel: e.target.value })
                              }
                              placeholder="مثال: مرحلة التجهيز / الموظف المثالي"
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[11px] font-bold">
                            رسالة شكر مخصصة للموظف (اختياري)
                          </Label>
                          <Input
                            value={entry.message}
                            onChange={(e) =>
                              updateEntry(entry.employeeId, { message: e.target.value })
                            }
                            placeholder="اتركه فارغاً لاستخدام رسالة الشكر الافتراضية..."
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <datalist id="celebration-stage-suggestions">
                  {stageSuggestions.map((st) => (
                    <option key={st} value={st} />
                  ))}
                </datalist>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              إلغاء
            </Button>
            <Button type="button" onClick={handleSave} disabled={saving || loading}>
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>جاري الحفظ...</span>
                </>
              ) : (
                <>
                  <Trophy className="h-4 w-4" />
                  <span>حفظ قائمة المكرمين</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {previewPayload && (
        <CelebrationOverlayModal
          data={previewPayload}
          onClose={() => setPreviewPayload(null)}
          isPreview
        />
      )}
    </>
  );
}
