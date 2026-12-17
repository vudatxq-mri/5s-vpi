/**
 * 5S VPI - BẢN V32b (17/12/2026) - nạp SAU app.js, app-v29.js, app-v30.js, app-v31.js
 *  1. Ảnh 5S nhẹ mà vẫn rõ: cạnh dài 1280px, định dạng WebP (JPEG nếu máy không hỗ trợ), kèm ảnh thu nhỏ cho danh sách
 *  2. Lịch sử chụp & chấm 5S: Hôm nay / Hôm qua / 7 ngày / Tháng này / Quý này / Năm nay
 *     (ngày trong 45 ngày gần nhất lấy trên máy; ngày cũ hơn tải từ máy chủ theo từng đợt 92 ngày)
 */
(function () {
  'use strict';
  if (typeof App5S === 'undefined') return;
  const P = App5S.prototype;

  const pad = (n) => String(n).padStart(2, '0');
  const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const fmtVN = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
  const WEEKDAY = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

  // =========================================================================
  // 1. NÉN ẢNH 5S
  // =========================================================================
  // 1280px đủ đọc rõ nhãn tủ, sàn, góc phòng khi phóng to; WebP nhẹ hơn JPEG ~30% ở cùng độ nét.
  // Ảnh đầy đủ thường 120–220 KB; ảnh thu nhỏ 360px ~15–25 KB dùng cho danh sách (tải nhanh, không giật).
  P.PHOTO_MAX_DIM = 1280;
  const THUMB_DIM = 320;
  const MAX_FULL_CHARS = 420 * 1024 * 4 / 3; // ~420 KB sau khi giải mã base64
  let webpOK = null;
  const supportsWebp = () => {
    if (webpOK === null) {
      try { const c = document.createElement('canvas'); c.width = c.height = 2; webpOK = c.toDataURL('image/webp').indexOf('data:image/webp') === 0; } catch (e) { webpOK = false; }
    }
    return webpOK;
  };
  const encode = (canvas, q) => supportsWebp() ? canvas.toDataURL('image/webp', q) : canvas.toDataURL('image/jpeg', Math.min(0.92, q + 0.06));

  P.encodePhoto = function (canvas) {
    let full = encode(canvas, 0.7);
    if (full.length > MAX_FULL_CHARS) full = encode(canvas, 0.58);   // ảnh nhiều chi tiết: giảm chất lượng một chút
    if (full.length > MAX_FULL_CHARS * 1.5) full = encode(canvas, 0.48);
    // Ảnh thu nhỏ cho danh sách / thẻ khu vực
    try {
      const r = Math.min(1, THUMB_DIM / Math.max(canvas.width, canvas.height));
      const t = document.createElement('canvas');
      t.width = Math.max(1, Math.round(canvas.width * r));
      t.height = Math.max(1, Math.round(canvas.height * r));
      const ctx = t.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, t.width, t.height);
      if (!this.photoThumbs) this.photoThumbs = new Map();
      this.photoThumbs.set(full, encode(t, 0.55));
      while (this.photoThumbs.size > 8) this.photoThumbs.delete(this.photoThumbs.keys().next().value);
    } catch (e) {}
    return full;
  };

  // =========================================================================
  // 2. LỊCH SỬ THEO KHOẢNG THỜI GIAN
  // =========================================================================
  const LOCAL_DAYS = 45;   // khớp RETENTION_DAYS mặc định của máy chủ
  const PRESETS = [['today', 'Hôm nay'], ['yesterday', 'Hôm qua'], ['7d', '7 ngày'], ['month', 'Tháng này'], ['quarter', 'Quý này'], ['year', 'Năm nay']];

  P.presetRange = function (p) {
    const t = this.getTodayDateString();
    const y = t.slice(0, 4), m = +t.slice(5, 7);
    if (p === 'yesterday') { const d = addDays(t, -1); return [d, d]; }
    if (p === '7d') return [addDays(t, -6), t];
    if (p === 'month') return [`${y}-${t.slice(5, 7)}-01`, t];
    if (p === 'quarter') { const qm = Math.floor((m - 1) / 3) * 3 + 1; return [`${y}-${pad(qm)}-01`, t]; }
    if (p === 'year') return [`${y}-01-01`, t];
    return [t, t];
  };

  P.getHistoryRange = function () {
    const today = this.getTodayDateString();
    const r = this.historyRange;
    // Sang ngày mới: các lựa chọn theo mốc (Hôm nay, 7 ngày, Tháng này...) tự tính lại; ngày chọn tay về Hôm nay
    if (!r || r.pickedOn !== today) {
      const preset = r && r.preset && r.preset !== 'custom' ? r.preset : 'today';
      const [from, to] = this.presetRange(preset);
      this.historyRange = { preset, from, to, pickedOn: today };
    }
    return this.historyRange;
  };
  P.getHistoryDate = function () { return this.getHistoryRange().to; };

  P.setHistoryPreset = function (p) {
    const [from, to] = this.presetRange(p);
    this.historyRange = { preset: p, from, to, pickedOn: this.getTodayDateString() };
    this.historySelectedDate = to;
    this.historyLimit = 30;
    this.render(true);
  };
  P.setHistoryDate = function (d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return;
    this.historyRange = { preset: d === this.getTodayDateString() ? 'today' : 'custom', from: d, to: d, pickedOn: this.getTodayDateString() };
    this.historySelectedDate = d;
    this.historyLimit = 30;
    this.render(true);
  };

  P.historyRangeLabel = function () {
    const r = this.getHistoryRange();
    return r.from === r.to ? `vào ngày <strong>${fmtVN(r.from)}</strong>` : `từ <strong>${fmtVN(r.from)}</strong> đến <strong>${fmtVN(r.to)}</strong>`;
  };
  P.historyDayTitle = function (iso, list) {
    const n = (list || []).filter(a => a.audit_date === iso).length;
    const wd = WEEKDAY[new Date(iso + 'T00:00:00Z').getUTCDay()];
    return `${wd}, ${fmtVN(iso)} – ${n} khu vực đã gửi ảnh`;
  };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  P.renderHistoryPresets = function () {
    const r = this.getHistoryRange();
    const btn = ([id, label]) => `<button onclick="app5s.setHistoryPreset('${id}')" class="px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition ${r.preset === id ? 'bg-emerald-600 text-white shadow-xs' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'}">${label}</button>`;
    return `
      <div class="flex flex-wrap gap-1.5">${PRESETS.map(btn).join('')}</div>
      ${r.from !== r.to ? `<div class="text-[11px] text-slate-500">Đang xem: <strong>${fmtVN(r.from)} – ${fmtVN(r.to)}</strong>${this.historyLoading ? ' • ⏳ đang tải ảnh các ngày cũ từ máy chủ...' : ''}${this.historyError ? ` • <span class="text-red-600">${esc(this.historyError)}</span>` : ''}</div>` : ''}`;
  };

  // Ảnh của các ngày cũ hơn phần dữ liệu đã tải về máy: lấy từ máy chủ (theo quyền xem ảnh của tài khoản)
  P.ensureHistoryServer = function (from, to) {
    const key = `${from}|${to}`;
    this.historyServer = this.historyServer || {};
    const c = this.historyServer[key];
    if (c && (c.loading || Date.now() - c.at < 5 * 60000)) return c.rows || null;
    if (!this.authToken) return null;
    this.historyServer[key] = { loading: true, rows: c ? c.rows : null, at: 0 };
    this.historyLoading = true;
    this.historyError = '';
    (async () => {
      const rows = [];
      try {
        for (let s = from; s <= to; s = addDays(s, 92)) {
          const e = addDays(s, 91) < to ? addDays(s, 91) : to;
          const res = await this.apiFetch(`report?mode=history&from=${s}&to=${e}`);
          (res && res.rows || []).forEach(x => rows.push(x));
        }
        this.historyServer[key] = { loading: false, rows, at: Date.now() };
      } catch (err) {
        this.historyServer[key] = { loading: false, rows: c ? c.rows : [], at: Date.now() - 4 * 60000 };
        this.historyError = 'Chưa tải được ảnh cũ: ' + ((err && err.message) || 'lỗi mạng');
      } finally {
        this.historyLoading = false;
        if (this.activeTab === 'history') this.render(true);
      }
    })();
    return c ? c.rows : null;
  };

  const serverRowToCard = (app, x, rooms) => {
    const rm = rooms.get(String(x.r)) || { department_id: null };
    const serverTime = (x.sa || '').slice(11, 16);
    return {
      id: `h-${x.r}-${x.d}`, audit_code: `5S-${String(x.d).replace(/-/g, '')}-${x.r}`,
      department_id: rm.department_id, room_id: x.r, audit_date: x.d,
      audit_time: serverTime || x.t || '—', shift: 'Ca trực',
      sender_name: x.b || 'Nhân sự trực', sender_role: 'Cán bộ ca trực',
      status: x.s || 'submitted', notes: x.n || '', after_photo: x.p || '', thumb: x.th || '',
      evaluator_name: x.ev || '', issue_detected: x.is || '', remedy_deadline: x.rd || '', evaluation_notes: x.en || '',
      submit_count: 1, sort_key: (x.sa || x.d) + (serverTime || x.t || ''),
      time_note: serverTime ? 'Giờ ghi nhận theo máy chủ' : '', from_server: true
    };
  };

  P.buildHistoryList = function () {
    const r = this.getHistoryRange();
    const today = this.getTodayDateString();
    const cutoff = addDays(today, -(LOCAL_DAYS - 1));
    let out = [];
    // Phần trong 45 ngày gần nhất: dữ liệu trên máy (cập nhật liên tục khi đồng bộ)
    const localFrom = r.from > cutoff ? r.from : cutoff;
    for (let d = r.to; d >= localFrom; d = addDays(d, -1)) out = out.concat(this.buildHistoryDay(d));
    // Phần cũ hơn: máy chủ
    if (r.from < cutoff) {
      const oldTo = r.to < cutoff ? r.to : addDays(cutoff, -1);
      const rows = this.ensureHistoryServer(r.from, oldTo);
      if (rows) {
        const rooms = new Map((this.data.rooms || []).map(x => [String(x.id), x]));
        const old = rows.map(x => serverRowToCard(this, x, rooms));
        old.sort((a, b) => b.audit_date.localeCompare(a.audit_date) || String(b.sort_key).localeCompare(String(a.sort_key)));
        out = out.concat(old);
      }
    }
    // Ngày mới trước, trong ngày ảnh mới trước
    out.sort((a, b) => b.audit_date.localeCompare(a.audit_date) || String(b.sort_key || '').localeCompare(String(a.sort_key || '')));
    return out;
  };

  // Ảnh ngày cũ (không còn trong dữ liệu trên máy) => mở ảnh phóng to thay vì hộp chấm
  const origReviewForDate = P.openReviewForDate;
  P.openReviewForDate = function (roomId, date) {
    const rs = ((this.data.schedules && this.data.schedules.rooms_schedule) || []).find(x => x && String(x.room_id) === String(roomId) && x.date === date);
    if (!rs || !this.hasShiftPhoto(rs.post_shift_5s)) {
      const all = Object.values(this.historyServer || {}).reduce((acc, c) => acc.concat((c && c.rows) || []), []);
      const x = all.find(y => String(y.r) === String(roomId) && y.d === date);
      if (x && x.p) {
        const room = (this.data.rooms || []).find(y => String(y.id) === String(roomId)) || { name: 'Khu vực 5S' };
        this.viewLargePhoto(x.p, `${room.name} – ${fmtVN(date)}`);
        return;
      }
    }
    return origReviewForDate.call(this, roomId, date);
  };
})();
