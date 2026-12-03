// 1분마다 실행: 지금 시각(서울)이 기도 시간인 사람에게 푸시 알림을 보냅니다.
const functions = require('@google-cloud/functions-framework');
const admin = require('firebase-admin');
admin.initializeApp();
const db = admin.firestore();

function seoulNow() {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const p = Object.fromEntries(f.formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}

const DEAD = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument'
]);

functions.http('prayerPush', async (req, res) => {
  if (!process.env.PUSH_KEY || req.get('x-push-key') !== process.env.PUSH_KEY) {
    res.status(403).send('forbidden');
    return;
  }
  const { date, hm } = seoulNow();
  const snap = await db.collection('prayer_users').where('times', 'array-contains', hm).get();
  let users = 0, sent = 0, removed = 0;
  for (const doc of snap.docs) {
    const d = doc.data();
    const prayers = (d.prayers || []).filter(p => p && !p.done && typeof p.due === 'string' && p.due >= date);
    if (!prayers.length) continue;
    const devs = await doc.ref.collection('devices').where('enabled', '==', true).get();
    const items = devs.docs.filter(x => x.get('token'));
    if (!items.length) continue;
    users++;
    const lines = prayers.slice(0, 6).map(p => `${p.who} — ${p.topic}`);
    if (prayers.length > 6) lines.push(`외 ${prayers.length - 6}개`);
    const r = await admin.messaging().sendEachForMulticast({
      tokens: items.map(x => x.get('token')),
      data: {
        title: `${hm} 기도할 시간이에요 · ${prayers.length}개`,
        body: lines.join('\n'),
        tag: `prayer-${date}-${hm}`,
        url: './?app=1&pray=1'
      },
      webpush: { headers: { Urgency: 'high', TTL: '3600' } }
    });
    sent += r.successCount;
    r.responses.forEach((x, i) => {
      if (!x.success && x.error && DEAD.has(x.error.code)) { items[i].ref.delete().catch(() => {}); removed++; }
    });
  }
  res.json({ date, hm, users, sent, removed });
});
