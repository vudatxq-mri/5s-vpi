/**
 * 5S VPI - BẢN V31 (12/12/2026) - nạp SAU app.js, app-v29.js, app-v30.js
 *  1. Giờ chuẩn theo máy chủ (không phụ thuộc đồng hồ điện thoại); Lịch sử chụp & chấm 5S theo từng ngày
 *  2. Bỏ ca đêm; khung giờ làm việc cho 2 khối (chuyên môn / hành chính) × 2 ca (sáng / chiều)
 *  3. Kiểm tra & đánh giá 5S khoa/phòng: khu vực đạt / chưa đạt, thời hạn + yêu cầu khắc phục tùy chỉnh,
 *     thông báo tới trưởng khoa, điều dưỡng trưởng, cá nhân vi phạm; người nhận xác nhận đã khắc phục
 */
(function () {
  'use strict';
  if (typeof App5S === 'undefined') return;
  const P = App5S.prototype;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const jsq = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const normCode = (c) => String(c || '').trim().toUpperCase();
  const pad = (n) => String(n).padStart(2, '0');
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  // =========================================================================
  // 1. GIỜ CHUẨN THEO MÁY CHỦ
  // =========================================================================
  // Mỗi phản hồi /api có tiêu đề Date (giờ máy chủ) => tính độ lệch đồng hồ của máy này
  let clockOffset = 0;
  try { clockOffset = parseInt(lsGet('vpi_5s_clock_offset', '0'), 10) || 0; } catch (e) {}
  const origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const t0 = Date.now();
    return origFetch(input, init).then(res => {
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const h = res.headers && res.headers.get('Date');
        if (h && /\/api\//.test(url)) {
          const server = Date.parse(h);
          if (!isNaN(server)) {
            const mid = t0 + (Date.now() - t0) / 2;
            const off = server - mid;
            // Date chỉ chính xác tới giây: bỏ qua sai số < 2 giây
            if (Math.abs(off - clockOffset) > 2000) { clockOffset = Math.round(off); lsSet('vpi_5s_clock_offset', String(clockOffset)); }
          }
        }
      } catch (e) {}
      return res;
    });
  };

  // Giờ Việt Nam chuẩn (đối tượng Date có các trường giờ/ngày theo GMT+7, dùng getHours/getDate như bình thường)
  P.nowServer = function () {
    const ms = Date.now() + clockOffset;
    const vn = new Date(ms + 7 * 3600000);
    return new Date(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate(), vn.getUTCHours(), vn.getUTCMinutes(), vn.getUTCSeconds());
  };
  P.clockSkewMinutes = function () { return Math.round(clockOffset / 60000); };
  P.getTodayDateString = function () {
    const d = this.nowServer();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  P.nowServerHHMM = function () { const d = this.nowServer(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

  // =========================================================================
  // 2. KHUNG GIỜ LÀM VIỆC: 2 KHỐI × 2 CA (BỎ CA ĐÊM)
  // =========================================================================
  const BLOCKS = {
    clinical: { name: 'Khối chuyên môn', icon: '🩺', desc: 'Khoa lâm sàng, cận lâm sàng', morning: ['07:00', '11:30'], afternoon: ['13:30', '17:00'] },
    admin: { name: 'Khối hành chính', icon: '🏢', desc: 'Phòng chức năng, HĐQT, Ban giám đốc', morning: ['07:30', '11:30'], afternoon: ['13:30', '17:00'] }
  };
  P.getShiftConfig = function () {
    const sc = this.data.shift_config || {};
    const blocks = {};
    Object.keys(BLOCKS).forEach(k => {
      const src = (sc.blocks && sc.blocks[k]) || {};
      const legacy = k === 'clinical' ? sc : {};
      blocks[k] = {
        name: BLOCKS[k].name,
        morning: { name: 'Ca sáng', start: (src.morning && src.morning.start) || (legacy.morning && legacy.morning.start) || BLOCKS[k].morning[0], end: (src.morning && src.morning.end) || (legacy.morning && legacy.morning.end) || BLOCKS[k].morning[1] },
        afternoon: { name: 'Ca chiều', start: (src.afternoon && src.afternoon.start) || (legacy.afternoon && legacy.afternoon.start) || BLOCKS[k].afternoon[0], end: (src.afternoon && src.afternoon.end) || (legacy.afternoon && legacy.afternoon.end) || BLOCKS[k].afternoon[1] }
      };
    });
    // morning / afternoon cấp ngoài: giữ tương thích các màn hình cũ (= khối chuyên môn)
    return { blocks, morning: blocks.clinical.morning, afternoon: blocks.clinical.afternoon };
  };
  P.blockOfDept = function (deptId) {
    const d = (this.data.departments || []).find(x => String(x.id) === String(deptId));
    return d && (d.category === 'functional' || d.category === 'board') ? 'admin' : 'clinical';
  };
  const toMin = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  P.activeShiftOf = function (blockKey) {
    const b = this.getShiftConfig().blocks[blockKey];
    const n = this.nowServer();
    const cur = n.getHours() * 60 + n.getMinutes();
    if (cur >= toMin(b.morning.start) && cur < toMin(b.morning.end)) return 'morning';
    if (cur >= toMin(b.afternoon.start) && cur < toMin(b.afternoon.end)) return 'afternoon';
    if (cur >= toMin(b.morning.end) && cur < toMin(b.afternoon.start)) return 'break';
    return 'off';
  };
  P.currentShiftLabel = function (deptId) {
    const k = this.blockOfDept(deptId);
    const b = this.getShiftConfig().blocks[k];
    const n = this.nowServer();
    const cur = n.getHours() * 60 + n.getMinutes();
    const sh = cur < toMin(b.afternoon.start) ? b.morning : b.afternoon;
    return `${sh.name} (${sh.start} - ${sh.end}) – ${b.name}`;
  };
  P.getCurrentShiftHoursDisplay = function () {
    const c = this.getShiftConfig().blocks;
    return `Chuyên môn ${c.clinical.morning.start}–${c.clinical.afternoon.end} • Hành chính ${c.admin.morning.start}–${c.admin.afternoon.end}`;
  };

  P.renderShiftBlocksHtml = function () {
    const c = this.getShiftConfig().blocks;
    const card = (key) => {
      const b = c[key];
      const act = this.activeShiftOf(key);
      // Tên lớp viết đầy đủ (bản iOS / Android biên dịch Tailwind trước, không nhận lớp ghép động)
      const C = {
        amber: { on: 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 ring-2 ring-amber-400/50', pill: 'bg-amber-600', txt: 'text-amber-700 dark:text-amber-300' },
        cyan: { on: 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-300 dark:border-cyan-700 ring-2 ring-cyan-400/50', pill: 'bg-cyan-600', txt: 'text-cyan-700 dark:text-cyan-300' }
      };
      const cell = (sk, icon, label, color) => `
        <div class="p-2 rounded-xl border ${act === sk ? C[color].on : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'}">
          <div class="flex items-center justify-between text-[10.5px] font-black text-slate-800 dark:text-slate-100"><span>${icon} ${label}</span>${act === sk ? `<span class="px-1.5 rounded-full text-[8px] font-bold ${C[color].pill} text-white">Đang diễn ra</span>` : ''}</div>
          <div class="text-sm font-black font-mono ${C[color].txt}">${b[sk].start} – ${b[sk].end}</div>
        </div>`;
      return `
        <div class="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-black text-slate-900 dark:text-white">${BLOCKS[key].icon} ${b.name}</span>
            <span class="text-[9px] text-slate-400">${act === 'break' ? 'Nghỉ trưa' : act === 'off' ? 'Ngoài giờ' : ''}</span>
          </div>
          <div class="text-[9.5px] text-slate-500">${BLOCKS[key].desc}</div>
          <div class="grid grid-cols-2 gap-1.5">${cell('morning', '☀️', 'Ca sáng', 'amber')}${cell('afternoon', '🌤️', 'Ca chiều', 'cyan')}</div>
        </div>`;
    };
    return `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${card('clinical')}${card('admin')}</div>`;
  };

  P.openCustomizeShiftHoursModal = function () {
    if (!(this.isDepartmentManager && this.isDepartmentManager())) { this.showToast('🔒 Chỉ lãnh đạo / Admin được chỉnh khung giờ ca.'); return; }
    const c = this.getShiftConfig().blocks;
    const inp = (id, v) => `<input type="time" id="${id}" value="${v}" class="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2 font-mono font-bold text-slate-900 dark:text-white">`;
    const block = (k) => `
      <div class="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
        <div class="font-black text-slate-900 dark:text-white">${BLOCKS[k].icon} ${BLOCKS[k].name} <span class="font-normal text-[10px] text-slate-500">(${BLOCKS[k].desc})</span></div>
        <div class="grid grid-cols-2 gap-2">
          <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">☀️ Ca sáng – bắt đầu</span>${inp(`sh-${k}-m-s`, c[k].morning.start)}</label>
          <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">Ca sáng – kết thúc</span>${inp(`sh-${k}-m-e`, c[k].morning.end)}</label>
          <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">🌤️ Ca chiều – bắt đầu</span>${inp(`sh-${k}-a-s`, c[k].afternoon.start)}</label>
          <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">Ca chiều – kết thúc</span>${inp(`sh-${k}-a-e`, c[k].afternoon.end)}</label>
        </div>
      </div>`;
    this.showModal(`
      <div class="p-5 space-y-3 max-h-[85vh] overflow-y-auto no-scrollbar text-xs">
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2.5">
          <div>
            <h3 class="text-sm font-black text-slate-900 dark:text-white">ĐIỀU CHỈNH KHUNG GIỜ CA LÀM VIỆC</h3>
            <p class="text-[11px] text-amber-600 font-bold">2 khối × 2 ca (sáng / chiều) – áp dụng toàn viện</p>
          </div>
          <button onclick="app5s.closeModal()" class="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        ${block('clinical')}${block('admin')}
        <button onclick="app5s.saveCustomShiftHours()" class="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3 rounded-2xl">LƯU KHUNG GIỜ</button>
      </div>`);
  };

  P.saveCustomShiftHours = function () {
    const v = (id, d) => ((document.getElementById(id) || {}).value || d);
    const blocks = {};
    for (const k of Object.keys(BLOCKS)) {
      const m = { start: v(`sh-${k}-m-s`, BLOCKS[k].morning[0]), end: v(`sh-${k}-m-e`, BLOCKS[k].morning[1]) };
      const a = { start: v(`sh-${k}-a-s`, BLOCKS[k].afternoon[0]), end: v(`sh-${k}-a-e`, BLOCKS[k].afternoon[1]) };
      if (!(toMin(m.start) < toMin(m.end) && toMin(m.end) <= toMin(a.start) && toMin(a.start) < toMin(a.end))) {
        this.showToast(`⚠️ ${BLOCKS[k].name}: giờ chưa hợp lệ (sáng bắt đầu < sáng kết thúc ≤ chiều bắt đầu < chiều kết thúc).`);
        return;
      }
      blocks[k] = { name: BLOCKS[k].name, morning: Object.assign({ name: 'Ca sáng' }, m), afternoon: Object.assign({ name: 'Ca chiều' }, a) };
    }
    this.data.shift_config = { blocks, morning: blocks.clinical.morning, afternoon: blocks.clinical.afternoon };
    this.saveData();
    this.closeModal();
    this.render();
    this.showToast('✅ Đã lưu khung giờ ca sáng / chiều cho khối chuyên môn và khối hành chính.');
  };

  // =========================================================================
  // 3. LỊCH SỬ CHỤP & CHẤM 5S THEO TỪNG NGÀY
  // =========================================================================
  P.getHistoryDate = function () {
    const today = this.getTodayDateString();
    // Chọn ngày khác chỉ giữ trong ngày hôm đó; sang ngày mới => tự về hôm nay để nhận ảnh mới
    if (!this.historySelectedDate || this.historyPickedOn !== today) {
      this.historySelectedDate = today;
      this.historyPickedOn = today;
    }
    return this.historySelectedDate;
  };

  P.openReviewForDate = function (roomId, date) {
    this.reviewDate = date && date !== this.getTodayDateString() ? date : null;
    this.openReviewShiftPhotoModal(roomId);
  };
  const origClose = P.closeModal;
  P.closeModal = function () { this.reviewDate = null; return origClose.apply(this, arguments); };

  const minutesOf = (s) => { const m = /(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; };

  // Mỗi khu vực 1 thẻ cho ngày đang xem: trạng thái lấy từ lịch khu vực (nguồn chính), bổ sung từ các phiếu đã gửi
  P.buildHistoryDay = function (date) {
    const rooms = new Map((this.data.rooms || []).map(r => [String(r.id), r]));
    const audits = (this.data.audits || []).filter(a => a && a.audit_date === date);
    const auditsByRoom = new Map();
    audits.forEach(a => { const k = String(a.room_id); if (!auditsByRoom.has(k)) auditsByRoom.set(k, []); auditsByRoom.get(k).push(a); });
    const out = [];
    const seen = new Set();
    ((this.data.schedules && this.data.schedules.rooms_schedule) || []).forEach(rs => {
      if (!rs || rs.date !== date || !this.hasShiftPhoto(rs.post_shift_5s)) return;
      const p = rs.post_shift_5s;
      const k = String(rs.room_id);
      if (seen.has(k)) return;
      seen.add(k);
      const list = (auditsByRoom.get(k) || []).slice().sort((x, y) => String(y.server_at || y.created_at || '').localeCompare(String(x.server_at || x.created_at || '')));
      const last = list.find(a => String(a.id) === String(p.audit_id)) || list[0] || {};
      const rm = rooms.get(k) || { name: 'Khu vực', department_id: rs.department_id };
      const serverTime = (p.server_at || last.server_at || '').slice(11, 16);
      const deviceTime = p.submitted_at || last.device_date && last.device_date.slice(11, 16) || '';
      const diff = serverTime && deviceTime && minutesOf(serverTime) != null && minutesOf(deviceTime) != null ? Math.abs(minutesOf(serverTime) - minutesOf(deviceTime)) : 0;
      out.push({
        id: last.id || ('rs-' + k), audit_code: last.audit_code || ('5S-CA-' + date.replace(/-/g, '') + '-' + k),
        department_id: rm.department_id, room_id: rs.room_id, audit_date: date,
        audit_time: serverTime || deviceTime || '—',
        shift: last.shift || 'Ca trực',
        sender_name: p.submitted_by || last.sender_name || 'Nhân sự trực', sender_role: last.sender_role || 'Cán bộ ca trực',
        status: p.status || last.status || 'submitted',
        notes: p.notes || last.notes || '',
        after_photo: p.photo || last.after_photo || '',
        thumb: p.thumb || '',
        photo_hidden: !!(p.photo_hidden || last.photo_hidden),
        evaluator_name: p.evaluated_by || last.evaluator_name || '',
        issue_detected: p.issue || last.issue_detected || '',
        remedy_deadline: p.remedy_deadline || last.remedy_deadline || '',
        evaluation_notes: p.evaluation_notes || last.evaluation_notes || '',
        submit_count: Math.max(1, list.length),
        sort_key: (p.server_at || last.server_at || '') + (serverTime || deviceTime),
        time_note: serverTime ? (diff > 5 ? `⚠️ Giờ máy chủ ${serverTime}; điện thoại ghi ${deviceTime} (lệch ${diff} phút)` : 'Giờ ghi nhận theo máy chủ') : '',
        time_warn: diff > 5
      });
    });
    // Phiếu của ngày đó không có trong lịch khu vực (dữ liệu cũ)
    audits.forEach(a => {
      if (seen.has(String(a.room_id))) return;
      seen.add(String(a.room_id));
      out.push(Object.assign({}, a, {
        audit_time: (a.server_at || '').slice(11, 16) || a.audit_time,
        submit_count: (auditsByRoom.get(String(a.room_id)) || []).length,
        sort_key: (a.server_at || a.created_at || '') + (a.audit_time || ''),
        time_note: a.server_at ? 'Giờ ghi nhận theo máy chủ' : ''
      }));
    });
    // Phạm vi xem: tài khoản thường chỉ thấy khoa mình (ảnh khoa khác máy chủ đã ẩn)
    out.sort((x, y) => String(y.sort_key).localeCompare(String(x.sort_key)));
    return out;
  };

  // Cảnh báo đồng hồ điện thoại lệch nhiều so với giờ chuẩn
  const origUI = P.updateUserInterface;
  P.updateUserInterface = function () {
    const r = origUI.apply(this, arguments);
    try {
      const skew = this.clockSkewMinutes();
      let bar = document.getElementById('vpi-clock-skew');
      if (Math.abs(skew) >= 5 && this.getCurrentUser()) {
        if (!bar) {
          bar = document.createElement('div');
          bar.id = 'vpi-clock-skew';
          bar.className = 'mx-3 mt-2 p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200';
          const host = document.getElementById('app-container');
          if (host && host.parentNode) host.parentNode.insertBefore(bar, host);
        }
        bar.textContent = `⏰ Đồng hồ trên máy này đang lệch ${Math.abs(skew)} phút so với giờ chuẩn. App dùng giờ máy chủ để ghi nhận ảnh 5S; nên chỉnh lại giờ điện thoại về tự động.`;
      } else if (bar) bar.remove();
      // Số trên chuông: cộng thông báo 5S chưa xác nhận của tôi
      const n = this.myOpen5SNotices ? this.myOpen5SNotices().length : 0;
      const el = document.getElementById('notif-count');
      if (el && n) {
        const base = parseInt(el.classList.contains('hidden') ? '0' : el.textContent, 10) || 0;
        el.textContent = String(base + n);
        el.classList.remove('hidden');
      }
    } catch (e) {}
    return r;
  };

  // =========================================================================
  // 4. KIỂM TRA & ĐÁNH GIÁ 5S KHOA / PHÒNG
  // =========================================================================
  const AREA_RES = {
    pass: { label: 'Đạt', cls: 'bg-emerald-600 text-white border-emerald-600' },
    fail: { label: 'Chưa đạt', cls: 'bg-red-600 text-white border-red-600' },
    missing: { label: 'Chưa thực hiện', cls: 'bg-slate-600 text-white border-slate-600' },
    off: { label: 'Không làm việc', cls: 'bg-slate-200 text-slate-600 border-slate-300' }
  };
  const isLeaderTitle = (t) => /trưởng|phó|giám đốc|phụ trách/i.test(String(t || ''));
  const isNurseHead = (t) => /(điều dưỡng|đd|ktv|kỹ thuật viên|hộ sinh)[^,;]*trưởng/i.test(String(t || ''));

  // Người phụ trách một khu vực trong ngày: người nộp ảnh (nếu bị nhắc lỗi), nhân sự được phân công, người được giao khu vực
  P.areaResponsible = function (room, rs) {
    const out = new Map();
    const add = (code, name, why) => { const k = normCode(code); if (!k || out.has(k)) return; const s = (this.data.staff || []).find(x => normCode(x.code) === k); out.set(k, { code: s ? s.code : code, name: (s && s.name) || name || code, role: why }); };
    const p = rs && rs.post_shift_5s;
    if (p && p.status === 'rejected' && p.submitted_by_code) add(p.submitted_by_code, p.submitted_by, 'Người nộp ảnh');
    ((rs && rs.staff_assigned) || []).forEach(s => s && s.code && add(s.code, s.name, 'Phụ trách ca'));
    (this.data.staff || []).forEach(s => {
      if (!s || String(s.department_id) !== String(room.department_id)) return;
      const sc = s.area_scope;
      const byScope = sc && Array.isArray(sc.rooms) && sc.rooms.some(id => String(id) === String(room.id));
      const byName = Array.isArray(s.assigned_rooms) && s.assigned_rooms.some(n => String(n).trim() === String(room.name).trim());
      if ((byScope || byName) && !(s.role === 'manager' || s.role_level === 'manager')) add(s.code, s.name, 'Phụ trách khu vực');
    });
    return Array.from(out.values());
  };

  P.deptEvalState = function (deptId, date) {
    const rooms = (this.data.rooms || []).filter(r => String(r.department_id) === String(deptId)).sort((a, b) => (a.order || 0) - (b.order || 0));
    const prev = (this.data.department_evaluations || []).find(e => String(e.dept_id) === String(deptId) && e.date === date);
    const prevAreas = new Map(((prev && prev.areas) || []).map(a => [String(a.room_id), a]));
    const rsMap = new Map();
    ((this.data.schedules && this.data.schedules.rooms_schedule) || []).forEach(rs => { if (rs && rs.date === date) rsMap.set(String(rs.room_id), rs); });
    const areas = rooms.map(r => {
      const rs = rsMap.get(String(r.id)) || null;
      const p = rs && rs.post_shift_5s;
      let photo = 'missing';
      if (rs && rs.is_working === false) photo = 'off';
      else if (p && this.isShiftDone(rs)) photo = p.status === 'approved' ? 'approved' : p.status === 'rejected' ? 'rejected' : 'submitted';
      const def = photo === 'off' ? 'off' : photo === 'missing' ? 'missing' : photo === 'rejected' ? 'fail' : 'pass';
      const pa = prevAreas.get(String(r.id));
      return { room: r, rs, photo, result: pa ? pa.result : def, note: pa ? (pa.note || '') : (p && p.issue) || '' };
    });
    return { rooms, areas, prev };
  };

  P.deptRecipients = function (deptId, areas) {
    const staff = (this.data.staff || []).filter(s => s && String(s.department_id) === String(deptId));
    const out = new Map();
    const add = (s, role, why) => { const k = normCode(s.code); if (!k) return; if (!out.has(k)) out.set(k, { code: s.code, name: s.name, role, why }); };
    staff.forEach(s => {
      const t = s.role_title || s.title || '';
      if (isNurseHead(t)) add(s, 'nurse', t);
      else if ((s.role === 'manager' || s.role_level === 'manager') && isLeaderTitle(t)) add(s, 'head', t);
      else if (s.role === 'manager' || s.role_level === 'manager') add(s, 'head', t || 'Lãnh đạo khoa/phòng');
    });
    areas.filter(a => a.result === 'fail' || a.result === 'missing').forEach(a => {
      this.areaResponsible(a.room, a.rs).forEach(p => {
        const k = normCode(p.code);
        if (!out.has(k)) out.set(k, { code: p.code, name: p.name, role: 'violator', why: `${p.role}: ${a.room.name}` });
        else if (out.get(k).role === 'violator') out.get(k).why += `, ${a.room.name}`;
      });
    });
    return Array.from(out.values());
  };

  P.openDeptEvaluationModal = function (deptId, targetDate = null) {
    const date = targetDate || this.getTodayDateString();
    const dept = (this.data.departments || []).find(d => String(d.id) === String(deptId));
    if (!dept) return;
    const st = this.deptEvalState(deptId, date);
    this.deptEvalDraft = { deptId, date, areas: st.areas.map(a => ({ room_id: a.room.id, result: a.result, note: a.note })) };
    this.renderDeptEvalModal();
  };

  P.renderDeptEvalModal = function () {
    const dr = this.deptEvalDraft;
    if (!dr) return;
    const dept = (this.data.departments || []).find(d => String(d.id) === String(dr.deptId)) || { name: '' };
    const st = this.deptEvalState(dr.deptId, dr.date);
    const draftBy = new Map(dr.areas.map(a => [String(a.room_id), a]));
    st.areas.forEach(a => { const d = draftBy.get(String(a.room.id)); if (d) { a.result = d.result; a.note = d.note; } });
    const cnt = (r) => st.areas.filter(a => a.result === r).length;
    const autoFail = cnt('fail') + cnt('missing') > 0;
    const recipients = this.deptRecipients(dr.deptId, st.areas);
    if (!dr.recipientsTouched) dr.selected = new Set(recipients.map(r => normCode(r.code)));
    const prev = st.prev;
    const photoTag = { approved: '✓ Ảnh đã duyệt ĐẠT', rejected: '✕ Ảnh bị nhắc lỗi', submitted: '… Ảnh chờ duyệt', missing: '○ Chưa nộp ảnh', off: '— Nghỉ' };
    const roleTxt = { head: 'Lãnh đạo khoa/phòng', nurse: 'ĐD / KTV / HS trưởng', violator: 'Cá nhân vi phạm' };
    const quick = ['Trước 11h30 hôm nay', 'Trước 17h00 hôm nay', 'Giao ban 07h30 sáng mai', 'Trong vòng 24 giờ', 'Trong vòng 3 ngày'];
    this.showModal(`
      <div class="p-5 space-y-3 max-h-[88vh] overflow-y-auto no-scrollbar text-xs">
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2.5">
          <div>
            <h3 class="text-sm font-black text-slate-900 dark:text-white">KIỂM TRA & ĐÁNH GIÁ 5S KHOA/PHÒNG</h3>
            <p class="text-[11px] text-indigo-600 font-bold">${esc(dept.name)} • Ngày ${esc(dr.date)}${prev ? ` • đã đánh giá lúc ${esc(prev.evaluated_at || '')}` : ''}</p>
          </div>
          <button onclick="app5s.closeModal()" class="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="grid grid-cols-4 gap-1.5 text-center">
          <div class="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800"><div class="text-base font-black text-emerald-700 dark:text-emerald-300">${cnt('pass')}</div><div class="text-[10px] font-bold">Đạt</div></div>
          <div class="p-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800"><div class="text-base font-black text-red-700 dark:text-red-300">${cnt('fail')}</div><div class="text-[10px] font-bold">Chưa đạt</div></div>
          <div class="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700"><div class="text-base font-black">${cnt('missing')}</div><div class="text-[10px] font-bold">Chưa thực hiện</div></div>
          <div class="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700"><div class="text-base font-black text-slate-500">${cnt('off')}</div><div class="text-[10px] font-bold">Nghỉ</div></div>
        </div>
        <div>
          <div class="font-bold text-slate-700 dark:text-slate-300 mb-1">Kết quả từng khu vực (bấm để đổi):</div>
          <div class="space-y-1.5">
            ${st.areas.map(a => `
              <div class="p-2 rounded-xl border ${a.result === 'pass' ? 'border-emerald-200 dark:border-emerald-900' : a.result === 'off' ? 'border-slate-200 dark:border-slate-700' : 'border-red-200 dark:border-red-900'} bg-white dark:bg-slate-800 space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0"><div class="font-bold text-slate-900 dark:text-white truncate">${esc(a.room.name)}</div><div class="text-[10px] text-slate-500">${photoTag[a.photo]}</div></div>
                  <div class="flex gap-1 shrink-0">
                    ${['pass', 'fail', 'missing'].map(r => `<button onclick="app5s.setDeptAreaResult(${a.room.id}, '${r}')" class="px-2 py-1 rounded-lg border text-[10px] font-bold ${a.result === r ? AREA_RES[r].cls : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}">${AREA_RES[r].label}</button>`).join('')}
                  </div>
                </div>
                ${a.result === 'fail' || a.result === 'missing' ? `<input type="text" value="${esc(a.note)}" maxlength="300" oninput="app5s.setDeptAreaNote(${a.room.id}, this.value)" placeholder="Lỗi / tồn tại tại khu vực này..." class="w-full bg-red-50/60 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg p-1.5 text-[11px] text-slate-900 dark:text-white">` : ''}
              </div>`).join('') || '<div class="text-slate-400">Khoa/phòng chưa có khu vực 5S.</div>'}
          </div>
        </div>
        <div class="p-2.5 rounded-xl ${autoFail ? 'bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-200' : 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'} font-black">
          Kết luận khoa/phòng: ${autoFail ? `KHÔNG ĐẠT – ${cnt('fail') + cnt('missing')} khu vực cần khắc phục` : 'ĐẠT CHUẨN 5S'}
        </div>
        ${autoFail ? `
          <div class="space-y-2 p-3 rounded-2xl bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900">
            <div class="font-bold text-red-900 dark:text-red-200">Yêu cầu & thời hạn khắc phục</div>
            <div class="flex flex-wrap gap-1">${quick.map(q => `<button type="button" onclick="document.getElementById('dept-deadline-text').value='${q}'" class="px-2 py-0.5 rounded-full border border-red-200 bg-white dark:bg-slate-800 text-[10px] text-red-700 dark:text-red-300">${q}</button>`).join('')}</div>
            <div class="grid grid-cols-2 gap-2">
              <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">Thời hạn (ghi rõ):</span><input id="dept-deadline-text" type="text" maxlength="120" value="${esc((prev && prev.remedy_deadline) || 'Trước 17h00 hôm nay')}" class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5 font-bold"></label>
              <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">Hạn chót (ngày giờ):</span><input id="dept-deadline-at" type="datetime-local" value="${esc((prev && prev.remedy_due) || '')}" class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5"></label>
            </div>
            <label class="block"><span class="block text-[10px] text-slate-500 mb-0.5">Nội dung yêu cầu trưởng khoa khắc phục (tùy chỉnh):</span>
              <textarea id="dept-remedy-request" rows="3" maxlength="1000" class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-2 text-slate-900 dark:text-white" placeholder="VD: Sắp xếp lại tủ vật tư, dán nhãn định danh; chụp ảnh sau khắc phục gửi lại trên App...">${esc((prev && prev.remedy_request) || '')}</textarea></label>
          </div>` : ''}
        <label class="block"><span class="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nhận xét & chỉ đạo của Ban chỉ đạo 5S:</span>
          <textarea id="dept-notes-input" rows="2" maxlength="1000" class="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2 text-slate-900 dark:text-white">${esc(prev ? (prev.notes || '') : (autoFail ? '' : 'Toàn khoa thực hiện tốt quy trình 5S, đề nghị tiếp tục duy trì thường xuyên.'))}</textarea></label>
        <div>
          <div class="font-bold text-slate-700 dark:text-slate-300 mb-1">Gửi thông báo tới (${dr.selected.size} người):</div>
          <div class="space-y-1">
            ${recipients.map(r => `
              <label class="flex items-start gap-2 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                <input type="checkbox" ${dr.selected.has(normCode(r.code)) ? 'checked' : ''} onchange="app5s.toggleDeptRecipient('${jsq(r.code)}', this.checked)" class="mt-0.5 w-4 h-4">
                <span><strong class="text-slate-900 dark:text-white">${esc(r.name)}</strong> <span class="text-[10px] font-mono text-slate-500">${esc(r.code)}</span><br><span class="text-[10px] ${r.role === 'violator' ? 'text-red-600 dark:text-red-400' : 'text-indigo-600 dark:text-indigo-300'} font-bold">${roleTxt[r.role]}</span> <span class="text-[10px] text-slate-500">${esc(r.why || '')}</span></span>
              </label>`).join('') || '<div class="text-[11px] text-amber-700 dark:text-amber-300">Chưa tìm thấy tài khoản trưởng khoa / ĐD trưởng / người phụ trách của khoa này. Kiểm tra vai trò "Lãnh đạo" và phân công khu vực ở tab Nhân sự.</div>'}
          </div>
        </div>
        ${prev && prev.acks && Object.keys(prev.acks).length ? `
          <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1">
            <div class="font-bold">Phản hồi của khoa:</div>
            ${Object.entries(prev.acks).map(([c, a]) => `<div class="text-[11px]">${a.status === 'fixed' ? '✅ Đã khắc phục' : '👁️ Đã nhận'} – <strong>${esc(a.name || c)}</strong> (${esc(a.at || '')})${a.note ? ': ' + esc(a.note) : ''}</div>`).join('')}
          </div>` : ''}
        <button onclick="app5s.submitDeptEvaluation('${jsq(dr.deptId)}', '${jsq(dr.date)}')" class="w-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-black py-3 rounded-2xl">LƯU ĐÁNH GIÁ & GỬI THÔNG BÁO</button>
      </div>`);
  };

  const keepTyped = (app) => {
    // giữ nội dung đang gõ khi vẽ lại hộp thoại
    const ids = ['dept-deadline-text', 'dept-deadline-at', 'dept-remedy-request', 'dept-notes-input'];
    const vals = {};
    ids.forEach(id => { const el = document.getElementById(id); if (el) vals[id] = el.value; });
    app.renderDeptEvalModal();
    ids.forEach(id => { const el = document.getElementById(id); if (el && vals[id] !== undefined) el.value = vals[id]; });
  };
  P.setDeptAreaResult = function (roomId, result) {
    const a = this.deptEvalDraft && this.deptEvalDraft.areas.find(x => String(x.room_id) === String(roomId));
    if (!a) return;
    a.result = result;
    keepTyped(this);
  };
  P.setDeptAreaNote = function (roomId, note) {
    const a = this.deptEvalDraft && this.deptEvalDraft.areas.find(x => String(x.room_id) === String(roomId));
    if (a) a.note = note;
  };
  P.toggleDeptRecipient = function (code, on) {
    const dr = this.deptEvalDraft;
    if (!dr) return;
    dr.recipientsTouched = true;
    if (on) dr.selected.add(normCode(code)); else dr.selected.delete(normCode(code));
  };

  P.submitDeptEvaluation = function (deptId, date) {
    if (!this.canReview5S()) { alert('🔒 Tài khoản của bạn không có quyền DUYỆT / đánh giá 5S.'); return; }
    const dr = this.deptEvalDraft;
    const dept = (this.data.departments || []).find(d => String(d.id) === String(deptId));
    if (!dr || !dept) return;
    const st = this.deptEvalState(deptId, date);
    const draftBy = new Map(dr.areas.map(a => [String(a.room_id), a]));
    st.areas.forEach(a => { const d = draftBy.get(String(a.room.id)); if (d) { a.result = d.result; a.note = d.note; } });
    const bad = st.areas.filter(a => a.result === 'fail' || a.result === 'missing');
    const result = bad.length ? 'fail' : 'pass';
    const val = (id) => ((document.getElementById(id) || {}).value || '').trim();
    const deadline = val('dept-deadline-text');
    const due = val('dept-deadline-at');
    const request = val('dept-remedy-request');
    if (result === 'fail' && !deadline && !due) { this.showToast('⚠️ Vui lòng ghi thời hạn khắc phục.'); return; }
    const all = this.deptRecipients(deptId, st.areas);
    const recipients = all.filter(r => dr.selected.has(normCode(r.code))).map(r => ({ code: r.code, name: r.name, role: r.role }));
    const user = this.getCurrentUser() || {};
    const evals = this.data.department_evaluations || (this.data.department_evaluations = []);
    const idx = evals.findIndex(e => String(e.dept_id) === String(deptId) && e.date === date);
    const old = idx >= 0 ? evals[idx] : null;
    const n = this.nowServer();
    const rec = {
      id: old ? old.id : Date.now(), dept_id: deptId, dept_name: dept.name, date,
      evaluator_name: user.name || '', evaluator_code: user.code || '', evaluator_role: user.title || user.role_title || 'Ban chỉ đạo 5S',
      result, grade: result === 'pass' ? 'ĐẠT CHUẨN 5S' : 'KHÔNG ĐẠT (CẦN KHẮC PHỤC)',
      areas: st.areas.map(a => ({ room_id: a.room.id, room_name: a.room.name, result: a.result, note: a.result === 'pass' || a.result === 'off' ? '' : (a.note || '') })),
      issues: bad.map(a => `${a.room.name}: ${a.note || AREA_RES[a.result].label}`),
      remedy_deadline: result === 'fail' ? deadline : '', remedy_due: result === 'fail' ? due : '', remedy_request: result === 'fail' ? request : '',
      notes: val('dept-notes-input'),
      recipients, notice_id: `${deptId}|${date}|${Date.now()}`,
      acks: old && old.acks ? old.acks : {},
      evaluated_at: `${date} ${pad(n.getHours())}:${pad(n.getMinutes())}`
    };
    if (idx >= 0) evals[idx] = rec; else evals.unshift(rec);
    this.saveData();
    if (this.authToken) this.flushOutbox();
    this.deptEvalDraft = null;
    this.closeModal();
    this.render();
    this.showToast(`✅ Đã lưu đánh giá ${dept.name}: ${rec.grade}. Đã gửi thông báo tới ${recipients.length} người.`);
  };

  // ---- Thông báo 5S tới người nhận (trưởng khoa, ĐD trưởng, cá nhân vi phạm, người nộp ảnh bị nhắc lỗi) ----
  P.my5SNotices = function () {
    const me = normCode((this.getCurrentUser() || {}).code);
    if (!me) return [];
    const out = [];
    (this.data.department_evaluations || []).forEach(e => {
      if (!e || !Array.isArray(e.recipients) || !e.recipients.some(r => normCode(r.code) === me)) return;
      const ack = (e.acks || {})[me];
      out.push({ kind: 'dept', key: `dept|${e.notice_id || e.id}`, ev: e, ack, title: `${e.result === 'pass' ? '🟢' : '🔴'} Đánh giá 5S ${e.dept_name} ngày ${e.date}: ${e.grade}`, at: e.evaluated_at || e.date });
    });
    ((this.data.schedules && this.data.schedules.rooms_schedule) || []).forEach(rs => {
      const p = rs && rs.post_shift_5s;
      if (!p || p.status !== 'rejected' || normCode(p.submitted_by_code) !== me) return;
      const room = (this.data.rooms || []).find(r => String(r.id) === String(rs.room_id)) || { name: 'Khu vực' };
      out.push({ kind: 'photo', key: `photo|${rs.room_id}|${rs.date}|${p.evaluated_at || ''}`, rs, room, title: `🔴 Ảnh 5S ${room.name} ngày ${rs.date} bị nhắc lỗi`, at: p.evaluated_at || rs.date });
    });
    return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  };
  const readSet = () => { try { return new Set(JSON.parse(lsGet('vpi_5s_notice5s_read', '[]') || '[]')); } catch (e) { return new Set(); } };
  P.myOpen5SNotices = function () {
    const seen = readSet();
    return this.my5SNotices().filter(n => (n.kind === 'dept' ? !(n.ack && n.ack.status === 'fixed') && !(n.ev.result === 'pass' && seen.has(n.key)) : !seen.has(n.key)));
  };

  P.check5SNotices = function () {
    if (!this.getCurrentUser()) return;
    const KEY = 'vpi_5s_notice5s_notified';
    const first = lsGet(KEY, null) === null;
    let seen; try { seen = new Set(JSON.parse(lsGet(KEY, '[]'))); } catch (e) { seen = new Set(); }
    const list = this.my5SNotices();
    const fresh = list.filter(n => !seen.has(n.key));
    list.forEach(n => seen.add(n.key));
    lsSet(KEY, JSON.stringify(Array.from(seen).slice(-300)));
    if (first || !fresh.length) return;
    const n = fresh[0];
    const title = fresh.length === 1 ? n.title : `🔔 Bạn có ${fresh.length} thông báo 5S mới`;
    this.showToast(title + ' – bấm chuông để xem.');
    try { this.playNotificationChime(); } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) {}
    if (this.showSystemNotification) {
      const body = n.kind === 'dept' ? (n.ev.result === 'fail' ? `Hạn khắc phục: ${n.ev.remedy_deadline || n.ev.remedy_due || ''}. ${n.ev.remedy_request || ''}` : (n.ev.notes || '')) : `Lỗi: ${(n.rs.post_shift_5s.issue || '')}`;
      this.showSystemNotification(title, String(body).slice(0, 160));
    }
  };

  P.open5SNoticesModal = function () {
    const list = this.my5SNotices();
    const read = readSet();
    list.forEach(n => read.add(n.key));
    lsSet('vpi_5s_notice5s_read', JSON.stringify(Array.from(read).slice(-300)));
    const now = this.nowServer();
    const nowIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    this.showModal(`
      <div class="p-5 space-y-3 max-h-[85vh] overflow-y-auto no-scrollbar text-xs">
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2.5">
          <div><h3 class="text-sm font-black text-slate-900 dark:text-white">THÔNG BÁO 5S CỦA TÔI</h3><p class="text-[11px] text-slate-500">Kết quả đánh giá khoa, yêu cầu khắc phục, ảnh bị nhắc lỗi</p></div>
          <button onclick="app5s.closeModal()" class="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        ${list.length ? list.map(n => {
          if (n.kind === 'photo') {
            const p = n.rs.post_shift_5s;
            return `<div class="p-3 rounded-2xl border border-red-200 dark:border-red-900 bg-red-50/60 dark:bg-red-950/30 space-y-1">
              <div class="font-black text-red-800 dark:text-red-200">${esc(n.title)}</div>
              <div>Lỗi: <strong>${esc(p.issue || 'Chưa ghi rõ')}</strong></div>
              <div>Hạn khắc phục: <strong>${esc(p.remedy_deadline || '—')}</strong> • Người chấm: ${esc(p.evaluated_by || '')}</div>
              <div class="text-[10.5px] text-slate-600 dark:text-slate-300">Khắc phục xong, chụp ảnh mới và gửi lại tại tab Khu vực 5S.</div>
            </div>`;
          }
          const e = n.ev;
          const overdue = e.result === 'fail' && e.remedy_due && e.remedy_due < nowIso && !(n.ack && n.ack.status === 'fixed');
          const myRole = (e.recipients.find(r => normCode(r.code) === normCode((this.getCurrentUser() || {}).code)) || {}).role;
          return `<div class="p-3 rounded-2xl border ${e.result === 'pass' ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30' : 'border-red-200 dark:border-red-900 bg-red-50/60 dark:bg-red-950/30'} space-y-1.5">
            <div class="font-black ${e.result === 'pass' ? 'text-emerald-800 dark:text-emerald-200' : 'text-red-800 dark:text-red-200'}">${esc(n.title)}</div>
            <div class="text-[10.5px] text-slate-500">Người đánh giá: ${esc(e.evaluator_name)} • ${esc(e.evaluated_at || '')}${myRole === 'violator' ? ' • <strong class="text-red-600">Bạn là người phụ trách khu vực chưa đạt</strong>' : ''}</div>
            ${(e.areas || []).filter(a => a.result === 'fail' || a.result === 'missing').map(a => `<div>• <strong>${esc(a.room_name)}</strong>: ${a.result === 'missing' ? 'Chưa thực hiện' : 'Chưa đạt'}${a.note ? ' – ' + esc(a.note) : ''}</div>`).join('')}
            ${e.result === 'fail' ? `<div class="p-2 rounded-lg bg-white/70 dark:bg-slate-900/60">⏳ Thời hạn: <strong>${esc(e.remedy_deadline || '')}</strong>${e.remedy_due ? ` (hạn chót ${esc(e.remedy_due.replace('T', ' '))})` : ''}${overdue ? ' <strong class="text-red-600">– QUÁ HẠN</strong>' : ''}${e.remedy_request ? `<br>Yêu cầu: ${esc(e.remedy_request)}` : ''}</div>` : ''}
            ${e.notes ? `<div class="italic">“${esc(e.notes)}”</div>` : ''}
            ${e.result === 'fail' ? (n.ack && n.ack.status === 'fixed'
              ? `<div class="text-emerald-700 dark:text-emerald-300 font-bold">✅ Bạn đã báo khắc phục lúc ${esc(n.ack.at || '')}</div>`
              : `<div class="flex gap-1.5"><input id="ack-${esc(n.key)}" type="text" maxlength="500" placeholder="Ghi chú khắc phục (không bắt buộc)" class="flex-1 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5">
                 <button onclick="app5s.ack5SNotice('${jsq(n.key)}', 'fixed')" class="shrink-0 px-2.5 rounded-lg bg-emerald-600 text-white font-bold">Báo đã khắc phục</button></div>`) : ''}
          </div>`;
        }).join('') : '<div class="p-6 text-center text-slate-400">Bạn chưa có thông báo 5S nào.</div>'}
      </div>`);
    this.updateUserInterface();
  };

  P.ack5SNotice = function (key, status) {
    const n = this.my5SNotices().find(x => x.key === key);
    if (!n || n.kind !== 'dept') return;
    const me = (this.getCurrentUser() || {});
    const input = document.getElementById('ack-' + key);
    const e = n.ev;
    e.acks = Object.assign({}, e.acks || {});
    const t = this.nowServer();
    e.acks[normCode(me.code)] = { status, note: input ? input.value.trim() : '', name: me.name || '', at: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}` };
    this.saveData();
    if (this.authToken) this.flushOutbox();
    this.showToast('✅ Đã báo Ban chỉ đạo 5S: khu vực đã được khắc phục.');
    this.open5SNoticesModal();
  };

  // Quả chuông: thêm mục "Thông báo 5S của tôi"
  const origCenter = P.openNotificationsCenterModal;
  P.openNotificationsCenterModal = function () {
    const r = origCenter.apply(this, arguments);
    const mine = this.my5SNotices();
    if (mine.length) {
      const box = document.querySelector('#modal-container .space-y-4');
      if (box && box.children.length > 1 && !box.querySelector('#vpi-notif-5s')) {
        const open = this.myOpen5SNotices().length;
        const el = document.createElement('button');
        el.id = 'vpi-notif-5s';
        el.type = 'button';
        el.onclick = () => this.open5SNoticesModal();
        el.className = `w-full p-3 rounded-2xl text-left text-xs font-bold flex items-center justify-between ${open ? 'bg-red-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'}`;
        el.innerHTML = `<span>🔔 Thông báo 5S của tôi: ${open ? `<strong>${open} cần xử lý</strong>` : 'đã xem hết'}</span><span>Mở ›</span>`;
        box.insertBefore(el, box.children[1]);
      }
    }
    return r;
  };

  const origPull = P.pullStateFromServer;
  P.pullStateFromServer = function () {
    const p = origPull.apply(this, arguments);
    Promise.resolve(p).then(() => { try { this.check5SNotices(); } catch (e) {} });
    return p;
  };

  const startV31 = () => {
    const app = window.app5s;
    if (!app) { setTimeout(startV31, 400); return; }
    setTimeout(() => { try { app.check5SNotices(); app.updateUserInterface(); } catch (e) {} }, 3000);
    // Qua nửa đêm: vẽ lại để Lịch sử / Khu vực 5S tự sang ngày mới
    let day = app.getTodayDateString();
    setInterval(() => {
      const d = app.getTodayDateString();
      if (d !== day) {
        day = d;
        if (app.scheduleState) { app.scheduleState.selectedDate = d; }
        if (app.resetScheduleToToday) app.resetScheduleToToday();
        if (!app.isUserBusy || !app.isUserBusy()) app.render();
      }
    }, 60000);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startV31); else startV31();
})();
