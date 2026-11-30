const express = require('express');
const webpush = require('web-push');
const db = require('../database/init');
const {
  requireAuth,
  requireSupervisor,
  isAdmin,
  isHrManager,
  getSupervisorShifts,
  getHrCompanies,
  normalizeCompanyToken,
  companyMatchesList,
} = require('../middleware/auth');

const router = express.Router();

const ALLOWED_BROADCAST_TYPES = new Set(['announcement', 'alert', 'reminder', 'achievement']);
const ALLOWED_NOTIFICATION_LINKS = new Set([
  '/home.html',
  '/requests.html',
  '/employee.html',
  '/employees-current.html',
  '/employees-left.html',
  '/admin-employees.html',
  '/reports.html',
  '/admin-import.html',
]);

// Express 4/5 safe async wrapper
['get', 'post', 'delete'].forEach((m) => {
  const orig = router[m].bind(router);
  router[m] = (path, ...handlers) =>
    orig(
      path,
      ...handlers.map((fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next))
    );
});

let vapidKeysPromise = null;

async function getVapidConfig() {
  const envPub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || '').trim() || 'mailto:admin@iems.local';

  if (envPub && envPriv) {
    webpush.setVapidDetails(subject, envPub, envPriv);
    return { publicKey: envPub, privateKey: envPriv, subject };
  }

  if (vapidKeysPromise) return vapidKeysPromise;

  vapidKeysPromise = (async () => {
    try {
      await db.ensureDatabase();
      const row = await db
        .prepare("SELECT value_json FROM system_settings WHERE key = 'web_push_vapid_keys'")
        .get();
      let saved = row?.value_json;
      if (typeof saved === 'string') {
        try {
          saved = JSON.parse(saved);
        } catch {
          saved = null;
        }
      }
      if (saved?.publicKey && saved?.privateKey) {
        webpush.setVapidDetails(subject, saved.publicKey, saved.privateKey);
        return { publicKey: saved.publicKey, privateKey: saved.privateKey, subject };
      }

      const generated = webpush.generateVAPIDKeys();
      const toSave = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        createdAt: new Date().toISOString(),
      };
      await db
        .prepare(
          `INSERT INTO system_settings (key, value_json, updated_by)
           VALUES (?, ?::jsonb, NULL)
           ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = CURRENT_TIMESTAMP`
        )
        .run('web_push_vapid_keys', JSON.stringify(toSave));
      webpush.setVapidDetails(subject, toSave.publicKey, toSave.privateKey);
      return { publicKey: toSave.publicKey, privateKey: toSave.privateKey, subject };
    } catch (err) {
      vapidKeysPromise = null;
      throw err;
    }
  })();

  return vapidKeysPromise;
}

function validatePushEndpoint(raw) {
  const endpoint = String(raw || '').trim();
  if (!endpoint || endpoint.length > 2000) return null;
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeNotificationLink(rawLink, fallback = '/home.html') {
  const link = String(rawLink || '').trim();
  if (!link) return fallback;
  return ALLOWED_NOTIFICATION_LINKS.has(link) ? link : null;
}

async function resolveBroadcastRecipients(req, { targetType, company, shift, employeeId }) {
  const adminRole = isAdmin(req);
  const hrRole = isHrManager(req);
  const hrCompanies = getHrCompanies(req) || [];
  const supShifts = getSupervisorShifts(req) || [];
  const actorId = Number(req.user.id);
  const mode = String(targetType || 'employees').trim();

  if (hrRole && !hrCompanies.length) {
    return { error: 'لا توجد شركات مسندة إلى حسابك.', status: 403 };
  }
  if (!adminRole && !hrRole && !supShifts.length) {
    return { error: 'لا توجد شيفتات مسندة إلى حسابك.', status: 403 };
  }

  const allowedModes = adminRole
    ? ['all_active', 'employees', 'supervisors_admins', 'company', 'shift', 'employee']
    : ['employees', 'shift', 'employee'];
  if (!allowedModes.includes(mode)) {
    return { error: 'نطاق المستلمين المختار غير متاح لصلاحيتك.', status: 403 };
  }

  const activeUsers = await db
    .prepare(
      "SELECT id, name, role, company, shift, status FROM employees WHERE COALESCE(status, 'active') = 'active'"
    )
    .all();

  if (mode === 'employee') {
    const empId = Number(employeeId);
    if (!Number.isInteger(empId) || empId <= 0) {
      return { error: 'اختر موظفاً صحيحاً لإرسال الإشعار.', status: 400 };
    }
    const target = activeUsers.find((u) => Number(u.id) === empId);
    if (!target) {
      return { error: 'الموظف غير موجود أو غير نشط.', status: 404 };
    }
    if (hrRole) {
      if (target.role !== 'employee' || !companyMatchesList(target.company, hrCompanies)) {
        return { error: 'يمكنك إرسال الإشعار لموظفي الشركات المسندة إليك فقط.', status: 403 };
      }
    } else if (!adminRole) {
      const targetShift = String(target.shift || '').trim().toUpperCase();
      if (target.role !== 'employee' || !supShifts.includes(targetShift)) {
        return { error: 'يمكنك إرسال الإشعار لموظفي الشيفتات المسندة إليك فقط.', status: 403 };
      }
    }
    return { recipientIds: [Number(target.id)], mode };
  }

  let pool = activeUsers;

  if (mode === 'all_active') {
    return {
      recipientIds: pool.map((u) => Number(u.id)).filter((id) => id !== actorId),
      mode,
    };
  }

  if (mode === 'supervisors_admins') {
    return {
      recipientIds: pool
        .filter((u) => u.role !== 'employee' && Number(u.id) !== actorId)
        .map((u) => Number(u.id)),
      mode,
    };
  }

  // Remaining modes target employees only, strictly enforcing HR & Supervisor scopes
  pool = pool.filter((u) => u.role === 'employee');

  if (hrRole) {
    pool = pool.filter((u) => companyMatchesList(u.company, hrCompanies));
  } else if (!adminRole) {
    pool = pool.filter((u) => supShifts.includes(String(u.shift || '').trim().toUpperCase()));
  }

  if (mode === 'company') {
    const normComp = normalizeCompanyToken(company);
    if (!normComp) {
      return { error: 'اختر الشركة المستهدفة.', status: 400 };
    }
    pool = pool.filter((u) => normalizeCompanyToken(u.company) === normComp);
  } else if (mode === 'shift') {
    const normShift = String(shift || '').trim().toUpperCase();
    if (!normShift) {
      return { error: 'اختر الشيفت المستهدف.', status: 400 };
    }
    if (!adminRole && !hrRole && !supShifts.includes(normShift)) {
      return { error: 'الشيفت المختار خارج نطاق صلاحيتك.', status: 403 };
    }
    pool = pool.filter((u) => String(u.shift || '').trim().toUpperCase() === normShift);
  }

  return { recipientIds: pool.map((u) => Number(u.id)), mode };
}

async function sendPushToUsers(userIds, { type = 'general', title, body = '', link = '/home.html' }) {
  const ids = [...new Set((userIds || []).map(Number).filter(Number.isInteger))];
  if (!ids.length) return { sent: 0, failed: 0 };

  let vapid;
  try {
    vapid = await getVapidConfig();
  } catch (err) {
    console.warn('[IEMS Push] VAPID config unavailable:', err.message);
    return { sent: 0, failed: 0 };
  }
  if (!vapid?.publicKey || !vapid?.privateKey) return { sent: 0, failed: 0 };

  const subs = await db
    .prepare('SELECT id, user_id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ANY(?::int[])')
    .all(ids);
  if (!subs.length) return { sent: 0, failed: 0 };

  const unreadRows = await db
    .prepare(
      'SELECT user_id, COUNT(*)::int AS c FROM notifications WHERE user_id = ANY(?::int[]) AND is_read = FALSE GROUP BY user_id'
    )
    .all(ids);
  const unreadMap = new Map(unreadRows.map((r) => [Number(r.user_id), Number(r.c || 0)]));

  const staleEndpoints = [];
  let sent = 0;
  let failed = 0;

  await Promise.allSettled(
    subs.map(async (sub) => {
      const payload = JSON.stringify({
        type,
        title: String(title || 'إشعار جديد من IEMS'),
        body: String(body || ''),
        link: link || '/requests.html',
        unreadCount: Math.max(1, unreadMap.get(Number(sub.user_id)) || 1),
        tag: `iems-${type}-${Date.now()}`,
        timestamp: Date.now(),
      });
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          { TTL: 86400 }
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const status = err?.statusCode || err?.status;
        if (status === 404 || status === 410) {
          staleEndpoints.push(sub.endpoint);
        } else {
          console.warn('[IEMS Push] delivery failed:', status || err?.message);
        }
      }
    })
  );

  if (staleEndpoints.length) {
    try {
      await db
        .prepare('DELETE FROM push_subscriptions WHERE endpoint = ANY(?::text[])')
        .run(staleEndpoints);
    } catch {
      // ignore stale cleanup error
    }
  }

  return { sent, failed };
}

// Create notifications for a list of users and dispatch PWA Web Push alerts.
// Never throws: a failed notification must not break the action that triggered it.
async function notifyUsers(userIds, { type, title, body = null, link = null }) {
  try {
    const ids = [...new Set((userIds || []).map(Number).filter(Number.isInteger))];
    if (!ids.length) return 0;
    await db.query(
      `INSERT INTO notifications (user_id, type, title, body, link)
       SELECT uid, $2, $3, $4, $5 FROM unnest($1::int[]) AS uid`,
      [ids, type, title, body, link]
    );
    // Dispatch background Web Push alerts asynchronously without delaying the API response
    sendPushToUsers(ids, { type, title, body, link }).catch((err) => {
      console.warn('[IEMS Push] background dispatch warning:', err?.message);
    });
    return ids.length;
  } catch (e) {
    console.error('notifyUsers failed:', e);
    return 0;
  }
}

router.get('/', requireAuth, async (req, res) => {
  const uid = Number(req.user.id);
  const items = await db
    .prepare(
      `SELECT id, type, title, body, link, is_read, created_at
       FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 30`
    )
    .all(uid);
  const row = await db
    .prepare('SELECT COUNT(*)::int AS c FROM notifications WHERE user_id = ? AND is_read = FALSE')
    .get(uid);
  res.json({ items, unread: row ? row.c : 0 });
});

router.post('/broadcast/preview', requireAuth, requireSupervisor, async (req, res) => {
  const resolved = await resolveBroadcastRecipients(req, req.body || {});
  if (resolved.error) {
    return res.status(resolved.status || 400).json({ error: resolved.error });
  }
  res.json({ ok: true, count: resolved.recipientIds.length });
});

router.post('/broadcast', requireAuth, requireSupervisor, async (req, res) => {
  const { type, title, body, link, targetType, company, shift, employeeId } = req.body || {};

  const cleanType = ALLOWED_BROADCAST_TYPES.has(String(type || '').trim())
    ? String(type).trim()
    : 'announcement';
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim();
  const cleanBody = String(body || '').trim();
  const safeLink = sanitizeNotificationLink(link, '/home.html');

  if (cleanTitle.length < 2 || cleanTitle.length > 120) {
    return res.status(400).json({ error: 'عنوان الإشعار يجب أن يكون بين حرفين و120 حرفاً.' });
  }
  if (cleanBody.length > 600) {
    return res.status(400).json({ error: 'نص الإشعار يجب ألا يتجاوز 600 حرف.' });
  }
  if (!safeLink) {
    return res.status(400).json({ error: 'الرابط المحدد داخل الإشعار غير مسموح به.' });
  }

  const resolved = await resolveBroadcastRecipients(req, { targetType, company, shift, employeeId });
  if (resolved.error) {
    return res.status(resolved.status || 400).json({ error: resolved.error });
  }
  if (!resolved.recipientIds.length) {
    return res.status(400).json({ error: 'لا يوجد مستخدمون نشطون مطابقون للنطاق المختار.' });
  }

  const bodyText = cleanBody ? `${cleanBody} — (${req.user.name})` : `مرسل من: ${req.user.name}`;
  const count = await notifyUsers(resolved.recipientIds, {
    type: cleanType,
    title: cleanTitle,
    body: bodyText,
    link: safeLink,
  });

  try {
    await db
      .prepare(
        `INSERT INTO audit_logs
         (actor_id, actor_name, action, entity_type, entity_id, details_json, ip)
         VALUES (?, ?, ?, ?, ?, ?::jsonb, ?)`
      )
      .run(
        Number(req.user.id) || null,
        req.user.name || null,
        'broadcast_notification',
        'notification',
        resolved.mode,
        JSON.stringify({
          type: cleanType,
          title: cleanTitle,
          targetType: resolved.mode,
          company: company || null,
          shift: shift || null,
          employeeId: employeeId || null,
          recipientsCount: count,
        }),
        req.ip || null
      );
  } catch (err) {
    console.warn('Broadcast audit log warning:', err?.message);
  }

  res.json({
    ok: true,
    recipientsCount: count,
    message: `تم إرسال الإشعار بنجاح إلى ${count} مستخدم.`,
  });
});

router.get('/push/config', requireAuth, async (req, res) => {
  const uid = Number(req.user.id);
  const vapid = await getVapidConfig();
  const endpoint = String(req.query.endpoint || '').trim();
  let subscribed = false;
  if (endpoint) {
    const existing = await db
      .prepare('SELECT id FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')
      .get(uid, endpoint);
    subscribed = Boolean(existing);
  } else {
    const rows = await db
      .prepare('SELECT id FROM push_subscriptions WHERE user_id = ?')
      .all(uid);
    subscribed = rows.length > 0;
  }
  res.json({
    supported: Boolean(vapid?.publicKey),
    publicKey: vapid?.publicKey || null,
    subscribed,
  });
});

router.post('/push/subscribe', requireAuth, async (req, res) => {
  const uid = Number(req.user.id);
  const { subscription } = req.body || {};
  const sub = subscription && typeof subscription === 'object' ? subscription : req.body || {};
  const endpoint = validatePushEndpoint(sub.endpoint);
  const p256dh = String(sub.keys?.p256dh || '').trim();
  const auth = String(sub.keys?.auth || '').trim();
  if (!endpoint || !p256dh || !auth) {
    return res.status(400).json({ error: 'بيانات الاشتراك في الإشعارات غير صالحة.' });
  }
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 300) || null;
  await db
    .prepare(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         user_agent = EXCLUDED.user_agent,
         updated_at = CURRENT_TIMESTAMP`
    )
    .run(uid, endpoint, p256dh, auth, userAgent);
  res.json({ ok: true });
});

router.post('/push/unsubscribe', requireAuth, async (req, res) => {
  const uid = Number(req.user.id);
  const endpoint = validatePushEndpoint(req.body?.endpoint);
  if (endpoint) {
    await db
      .prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')
      .run(uid, endpoint);
  }
  res.json({ ok: true });
});

router.post('/push/test', requireAuth, async (req, res) => {
  const uid = Number(req.user.id);
  const result = await sendPushToUsers([uid], {
    type: 'test',
    title: 'تم تفعيل إشعارات IEMS بنجاح',
    body: 'ستصلك إشعارات الطلبات والحضور والتنبيهات فورياً حتى عند إغلاق التطبيق.',
    link: '/home.html',
  });
  res.json({ ok: true, ...result });
});

router.post('/read-all', requireAuth, async (req, res) => {
  await db
    .prepare('UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE')
    .run(Number(req.user.id));
  res.json({ ok: true });
});

router.post('/:id/read', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'إشعار غير صالح.' });
  await db
    .prepare('UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?')
    .run(id, Number(req.user.id));
  res.json({ ok: true });
});

module.exports = router;
module.exports.notifyUsers = notifyUsers;
module.exports.sendPushToUsers = sendPushToUsers;
