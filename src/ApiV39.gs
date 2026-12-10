/**
 * Weekly Planner A4 — v39 Remote JSON API Bridge
 * Existing Code.gs functions are preserved untouched.
 * Set Script Property "WP_API_TOKEN" in GAS Project Settings.
 */

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var req = JSON.parse(raw);
    var savedToken = PropertiesService.getScriptProperties().getProperty('WP_API_TOKEN');

    if (!savedToken) {
      return jsonOut_({ ok: false, error: 'GAS側のスクリプトプロパティに WP_API_TOKEN が未設定です' });
    }
    if (!req.token || String(req.token) !== String(savedToken)) {
      return jsonOut_({ ok: false, error: 'APIトークンが一致しません' });
    }

    var fn = String(req.fn || '');
    var args = Array.isArray(req.args) ? req.args : [];
    var data = null;

    if (fn === 'apiPing') {
      data = { ok: true, syncedAt: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Tokyo', 'HH:mm:ss') };
    } else if (fn === 'apiGetCalendars') {
      data = apiGetCalendars();
    } else if (fn === 'apiGetEvents') {
      data = apiGetEvents.apply(null, args);
    } else if (fn === 'apiSaveEvent') {
      data = apiSaveEvent.apply(null, args);
    } else if (fn === 'apiDeleteEvent') {
      data = apiDeleteEvent.apply(null, args);
    } else if (fn === 'apiLoadCloudConfig') {
      data = apiLoadCloudConfig();
    } else if (fn === 'apiSaveCloudConfig') {
      data = apiSaveCloudConfig.apply(null, args);
    } else if (fn === 'apiFetchWikiLineColor') {
      data = apiFetchWikiLineColor.apply(null, args);
    } else {
      return jsonOut_({ ok: false, error: '許可されていないAPI関数です: ' + fn });
    }

    return jsonOut_({ ok: true, data: data });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
