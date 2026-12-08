const CONFIG_FILENAME = 'weekly_planner_v26_cloud_config.json';
const META_START = '[WP_META]';
const META_END = '[/WP_META]';

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('Weekly Planner A4 — v33')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getTz_() {
  return Session.getScriptTimeZone() || 'Asia/Tokyo';
}

function fmtDate_(d, pat) {
  return Utilities.formatDate(d, getTz_(), pat);
}

function apiGetCalendars() {
  const cals = CalendarApp.getAllCalendars();
  const primaryId = CalendarApp.getDefaultCalendar().getId();
  return cals.map(c => ({
    id: c.getId(),
    name: c.getName(),
    color: c.getColor() || '#2563eb',
    isPrimary: c.getId() === primaryId,
    writable: c.isOwnedByMe() || c.getId() === primaryId
  }));
}

function parseDescriptionMeta_(desc) {
  const raw = String(desc || '');
  const sIdx = raw.indexOf(META_START);
  const eIdx = raw.indexOf(META_END);
  if (sIdx === -1 || eIdx === -1 || eIdx <= sIdx) {
    return { plain: raw.trim(), meta: null };
  }
  const jsonStr = raw.substring(sIdx + META_START.length, eIdx).trim();
  const plain = (raw.substring(0, sIdx) + raw.substring(eIdx + META_END.length)).trim();
  try {
    return { plain, meta: JSON.parse(jsonStr) };
  } catch (e) {
    return { plain: raw.trim(), meta: null };
  }
}

function buildDescriptionWithMeta_(ev) {
  const lines = [];
  if (ev.type === 'transit' && Array.isArray(ev.stations) && ev.stations.length) {
    const chain = ev.stations.map(s => s.name).join(' → ');
    lines.push('【経路】' + chain);
    const info = [];
    if (ev.duration) info.push('所要 ' + ev.duration + '分');
    if (ev.fare) info.push('運賃 ¥' + ev.fare);
    if (ev.distance) info.push(ev.distance);
    if (info.length) lines.push(info.join(' / '));
  }
  if (ev.teacher) lines.push('担当: ' + ev.teacher);
  if (ev.note) lines.push(ev.note);

  const meta = {
    v: 26,
    type: ev.type || 'normal',
    category: ev.category || 'lecture',
    teacher: ev.teacher || '',
    importance: ev.importance || '',
    styleOverride: ev.styleOverride || '',
    colorOverride: ev.colorOverride || '',
    fontAdj: ev.fontAdj || 0,
    heightAdj: ev.heightAdj || 0
  };
  if (ev.type === 'transit') {
    meta.duration = Number(ev.duration) || 0;
    meta.fare = Number(ev.fare) || 0;
    meta.distance = ev.distance || '';
    meta.stations = ev.stations || [];
    meta.legs = ev.legs || [];
  }

  const head = lines.join('\n').trim();
  return (head ? head + '\n\n' : '') + META_START + JSON.stringify(meta) + META_END;
}

function apiGetEvents(startIso, endIso, calendarIds) {
  const startDt = new Date(startIso + 'T00:00:00');
  const endDt = new Date(endIso + 'T23:59:59');
  const allCals = CalendarApp.getAllCalendars();
  const targetSet = (Array.isArray(calendarIds) && calendarIds.length) ? new Set(calendarIds) : null;
  const results = [];

  allCals.forEach(cal => {
    const cid = cal.getId();
    if (targetSet && !targetSet.has(cid)) return;
    let evs = [];
    try {
      evs = cal.getEvents(startDt, endDt);
    } catch (e) {
      return;
    }
    const calColor = cal.getColor() || '#2563eb';
    const calName = cal.getName();

    evs.forEach(ge => {
      const isAllDay = ge.isAllDayEvent();
      const sDate = ge.getStartTime();
      const eDate = ge.getEndTime();
      const dateStr = fmtDate_(sDate, 'yyyy-MM-dd');
      const startTime = isAllDay ? '00:00' : fmtDate_(sDate, 'HH:mm');
      let endTime = isAllDay ? '23:59' : fmtDate_(eDate, 'HH:mm');

      if (!isAllDay) {
        const endDateStr = fmtDate_(eDate, 'yyyy-MM-dd');
        if (endDateStr !== dateStr) {
          const eh = Number(fmtDate_(eDate, 'HH'));
          const em = fmtDate_(eDate, 'mm');
          endTime = eh <= 5 ? String(eh + 24).padStart(2, '0') + ':' + em : '23:59';
        }
      }

      const { plain, meta } = parseDescriptionMeta_(ge.getDescription());
      const cleanNote = plain
        .split('\n')
        .filter(l => !l.startsWith('【経路】') && !l.startsWith('担当: ') && !/^所要 \d+分/.test(l))
        .join('\n').trim();

      const item = {
        id: 'gcal_' + cid + '__' + ge.getId() + '_' + dateStr + '_' + startTime,
        gcalId: ge.getId(),
        calendarId: cid,
        calendarName: calName,
        calendarColor: calColor,
        isAllDay: isAllDay,
        type: (meta && meta.type) || 'normal',
        title: ge.getTitle() || '(無題)',
        date: dateStr,
        startTime: startTime,
        endTime: endTime,
        location: ge.getLocation() || '',
        note: cleanNote,
        category: (meta && meta.category) || 'gcal',
        teacher: (meta && meta.teacher) || '',
        importance: (meta && meta.importance) || '',
        styleOverride: (meta && meta.styleOverride) || '',
        colorOverride: (meta && meta.colorOverride) || '',
        fontAdj: (meta && meta.fontAdj) || 0,
        heightAdj: (meta && meta.heightAdj) || 0
      };

      if (meta && meta.type === 'transit') {
        item.duration = meta.duration || 0;
        item.fare = meta.fare || 0;
        item.distance = meta.distance || '';
        item.stations = meta.stations || [];
        item.legs = meta.legs || [];
      }
      results.push(item);
    });
  });

  return { ok: true, events: results, syncedAt: fmtDate_(new Date(), 'HH:mm:ss') };
}

function parseLocalDateTime_(dateStr, timeStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '09:00').split(':').map(Number);
  return new Date(y, m - 1, d + Math.floor(hh / 24), hh % 24, mm, 0);
}

function apiSaveEvent(ev) {
  const targetCalId = ev.calendarId || CalendarApp.getDefaultCalendar().getId();
  const cal = CalendarApp.getCalendarById(targetCalId) || CalendarApp.getDefaultCalendar();
  const desc = buildDescriptionWithMeta_(ev);
  const startDt = parseLocalDateTime_(ev.date, ev.startTime);
  let endDt = parseLocalDateTime_(ev.date, ev.endTime);
  if (endDt.getTime() <= startDt.getTime()) {
    endDt = new Date(startDt.getTime() + 30 * 60000);
  }

  if (ev.gcalId && ev.prevCalendarId && ev.prevCalendarId !== cal.getId()) {
    try {
      const oldCal = CalendarApp.getCalendarById(ev.prevCalendarId);
      const oldEv = oldCal && oldCal.getEventById(ev.gcalId);
      if (oldEv) oldEv.deleteEvent();
    } catch (e) {}
    ev.gcalId = null;
  }

  let ge = null;
  if (ev.gcalId) {
    try { ge = cal.getEventById(ev.gcalId); } catch (e) { ge = null; }
  }

  if (ge) {
    ge.setTitle(ev.title || '(無題)');
    if (ev.isAllDay) ge.setAllDayDate(startDt);
    else ge.setTime(startDt, endDt);
    ge.setLocation(ev.location || '');
    ge.setDescription(desc);
  } else {
    ge = ev.isAllDay
      ? cal.createAllDayEvent(ev.title || '(無題)', startDt, { location: ev.location || '', description: desc })
      : cal.createEvent(ev.title || '(無題)', startDt, endDt, { location: ev.location || '', description: desc });
  }

  return {
    ok: true,
    gcalId: ge.getId(),
    calendarId: cal.getId(),
    calendarName: cal.getName(),
    calendarColor: cal.getColor() || '#2563eb',
    syncedAt: fmtDate_(new Date(), 'HH:mm:ss')
  };
}

function apiDeleteEvent(calendarId, gcalId) {
  if (!gcalId) return { ok: true };
  const cal = CalendarApp.getCalendarById(calendarId) || CalendarApp.getDefaultCalendar();
  const ge = cal.getEventById(gcalId);
  if (ge) ge.deleteEvent();
  return { ok: true, syncedAt: fmtDate_(new Date(), 'HH:mm:ss') };
}

function getConfigFile_(createIfMissing) {
  const props = PropertiesService.getUserProperties();
  const cachedId = props.getProperty('WP_CONFIG_FILE_ID');
  if (cachedId) {
    try {
      const f = DriveApp.getFileById(cachedId);
      if (!f.isTrashed()) return f;
    } catch (e) {}
  }
  const iter = DriveApp.getFilesByName(CONFIG_FILENAME);
  if (iter.hasNext()) {
    const f = iter.next();
    props.setProperty('WP_CONFIG_FILE_ID', f.getId());
    return f;
  }
  if (!createIfMissing) return null;
  const created = DriveApp.createFile(CONFIG_FILENAME, '{}', MimeType.PLAIN_TEXT);
  props.setProperty('WP_CONFIG_FILE_ID', created.getId());
  return created;
}

function apiLoadCloudConfig() {
  const file = getConfigFile_(false);
  if (!file) return { ok: true, config: null, message: 'クラウド設定ファイル未作成' };
  const text = file.getBlob().getDataAsString('UTF-8');
  try {
    return {
      ok: true,
      config: JSON.parse(text),
      updatedAt: fmtDate_(file.getLastUpdated(), 'yyyy/MM/dd HH:mm'),
      fileName: file.getName()
    };
  } catch (e) {
    return { ok: false, error: '設定JSONの解析に失敗しました' };
  }
}

function apiSaveCloudConfig(configObj) {
  const file = getConfigFile_(true);
  const json = JSON.stringify(configObj);
  file.setContent(json);
  return { ok: true, updatedAt: fmtDate_(new Date(), 'HH:mm:ss'), bytes: json.length };
}

function apiFetchWikiLineColor(query) {
  try {
    const searchUrl = 'https://ja.wikipedia.org/w/api.php?action=query&list=search&srsearch=' +
      encodeURIComponent(query) + '&format=json&srlimit=1';
    const sRes = JSON.parse(UrlFetchApp.fetch(searchUrl, { muteHttpExceptions: true }).getContentText());
    const title = sRes && sRes.query && sRes.query.search && sRes.query.search[0] && sRes.query.search[0].title;
    if (!title) return { ok: false, error: '該当記事なし' };

    const wtUrl = 'https://ja.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&titles=' +
      encodeURIComponent(title) + '&format=json';
    const wRes = JSON.parse(UrlFetchApp.fetch(wtUrl, { muteHttpExceptions: true }).getContentText());
    const pages = wRes && wRes.query && wRes.query.pages || {};
    const page = pages[Object.keys(pages)[0]];
    const content = page && page.revisions && page.revisions[0] && page.revisions[0].slots && page.revisions[0].slots.main['*'] || '';

    const m = content.match(/(?:ラインカラー|シンボルカラー|color|色)\s*[=：:]\s*[^#\n]{0,20}(#[0-9A-Fa-f]{6})/i) ||
              content.match(/#([0-9A-Fa-f]{6})/);
    if (m) {
      const hex = m[1].startsWith('#') ? m[1] : '#' + m[1];
      return { ok: true, color: hex, title: title };
    }
    return { ok: false, error: 'カラーコード未検出' };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
