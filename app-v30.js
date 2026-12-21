/**
 * 5S VPI - BẢN V30 (10/12/2026) - nạp SAU app.js và app-v29.js
 *  1. Hòm thư 2 chiều: Admin trả lời CBNV kèm trạng thái xử lý (Đã tiếp nhận / Đang xử lý / Đã xử lý xong / Chưa xử lý được),
 *     CBNV xem phản hồi, gửi thêm ý kiến, được báo khi có phản hồi mới
 *  2. Cài đặt App trên máy tính (Chrome / Edge / Safari) và điện thoại
 *  3. Chịu tải: báo cáo dài chia nhỏ, đồng bộ ngay khi người dùng quay lại thao tác
 *  4. Ảnh 5S: chỉ xem ảnh khoa/phòng mình (HĐQT, Ban giám đốc, Ban 5S: toàn viện / khu vực được giao)
 *  5. Thông báo khi có phiên bản mới, "Có gì mới", thông báo khi có thông báo toàn viện / khoa mới
 */
(function () {
  'use strict';
  if (typeof App5S === 'undefined') return;
  const P = App5S.prototype;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const jsq = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const normCode = (c) => String(c || '').trim().toUpperCase();
  const nowVN = () => new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  const APP_RELEASE = {
    version: 'V33b',
    date: '17/12/2026',
    notes: [
      'Tăng cường bảo mật & phân quyền toàn hệ thống: khóa chỉnh sửa tên đăng nhập, chống sửa lịch/ảnh chéo khoa, bảo vệ tài khoản Admin chính và khóa brute-force cho mọi tài khoản.',
      'An toàn dữ liệu: nút làm mới bộ nhớ đệm chỉ làm mới trên thiết bị, không bao giờ xóa dữ liệu máy chủ; đồng bộ chống xung đột khi nhiều sự kiện xảy ra cùng lúc.',
      'Ổn định gửi ảnh: lỗi ảnh thu nhỏ không còn làm gián đoạn việc ghi nhận ảnh 5S chính; đồng bộ chuẩn múi giờ Việt Nam trên máy chủ.',
      'Xuất Excel (CSV) theo đúng ngày được chọn và chống lỗi công thức Excel; tăng cường bảo vệ XSS trên giao diện lịch sử và bản in A4.',
      'Lịch sử: chọn nhanh Hôm nay / Hôm qua / 7 ngày / Tháng này / Quý này / Năm nay, ảnh nhóm theo từng ngày.',
      'Ảnh 5S nhẹ hơn mà vẫn rõ (1280px, WebP), danh sách dùng ảnh thu nhỏ nên tải nhanh, không giật.'
    ]
  };

  // =========================================================================
  // 1. HÒM THƯ 2 CHIỀU
  // =========================================================================
  const HS = {
    new: { label: 'Chưa xử lý', cls: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-700 dark:text-slate-200' },
    received: { label: 'Đã tiếp nhận', cls: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950 dark:text-sky-200' },
    processing: { label: 'Đang xử lý', cls: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-200' },
    done: { label: 'Đã xử lý xong', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200' },
    declined: { label: 'Chưa xử lý được', cls: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950 dark:text-red-200' }
  };
  const REPLY_TEMPLATES = {
    received: 'Admin đã tiếp nhận ý kiến của anh/chị và sẽ phản hồi sớm.',
    processing: 'Admin đang kiểm tra và xử lý, sẽ báo lại khi hoàn thành.',
    done: 'Vấn đề đã được xử lý xong. Cảm ơn anh/chị đã góp ý.',
    declined: 'Hiện chưa xử lý được nội dung này. Lý do: '
  };
  const PW_TOPIC = 'Cấp lại mật khẩu';

  P.msgHandleStatus = function (m) {
    if (m && HS[m.handle_status]) return m.handle_status;
    return m && m.reply ? 'done' : 'new';
  };
  P.msgStatusBadge = function (m) {
    const s = HS[this.msgHandleStatus(m)];
    return `<span class="shrink-0 inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${s.cls}">${s.label}</span>`;
  };
  // Luồng trao đổi: tin gốc + các phản hồi (bản cũ chỉ có 1 trường reply)
  P.msgThread = function (m) {
    if (Array.isArray(m.replies) && m.replies.length) return m.replies;
    return m.reply ? [{ from: 'admin', text: m.reply, at: m.reply_date || '', status: this.msgHandleStatus(m) }] : [];
  };
  P.msgThreadHtml = function (m, viewer) {
    return this.msgThread(m).map(r => {
      const admin = r.from !== 'user';
      const who = admin ? `Admin${r.by_name ? ' (' + esc(r.by_name) + ')' : ''}` : (viewer === 'user' ? 'Bạn gửi thêm' : `${esc(r.by_name || m.sender_name || 'CBNV')} gửi thêm`);
      return `
        <div class="text-[11.5px] p-2.5 rounded-xl border ${admin ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100' : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 ml-4'} space-y-1">
          <div class="flex items-center justify-between gap-2 text-[10px] font-bold opacity-80">
            <span>${admin ? '↳ ' : ''}${who}${admin && r.status && HS[r.status] ? ' • ' + HS[r.status].label : ''}</span><span>${esc(r.at || '')}</span>
          </div>
          <div class="leading-relaxed whitespace-pre-line">${esc(r.text)}</div>
        </div>`;
    }).join('');
  };

  // Tin Admin chưa đọc: chưa đánh dấu đã đọc, không phải tin của chính Admin (tin cũ đã trả lời trước V30 coi như đã đọc)
  P.getUnreadInbox = function () {
    if (!this.isInboxOwner()) return [];
    const me = normCode((this.getCurrentUser() || {}).code);
    return (this.data.admin_messages || []).filter(m => m && !m.admin_read && normCode(m.sender_code) !== me &&
      !(m.reply && !Array.isArray(m.replies)));
  };

  P.openAdminInboxModal = function () {
    const owner = this.isInboxOwner();
    const canReply = owner || this.isHospitalLeaderOrSupervisor();
    const messages = (this.data.admin_messages || []).filter(Boolean);
    const unread = this.getUnreadInbox();
    if (!this.inboxNewIds || !this.inboxModalOpen) this.inboxNewIds = new Set(unread.map(m => String(m.id)));
    else unread.forEach(m => this.inboxNewIds.add(String(m.id)));
    this.inboxModalOpen = true;
    const flt = this.inboxFilter || 'open';
    const isOpen = (m) => !['done', 'declined'].includes(this.msgHandleStatus(m));
    const list = messages.filter(m => flt === 'all' || (flt === 'open' && isOpen(m)) || (flt === 'pw' && m.topic === PW_TOPIC) || (flt === 'closed' && !isOpen(m)));
    const perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    const staffBy = new Map((this.data.staff || []).map(s => [normCode(s.code), s]));
    const fbtn = (id, label, n) => `<button onclick="app5s.inboxFilter='${id}'; app5s.openAdminInboxModal()" class="px-2.5 py-1.5 rounded-xl font-bold text-[11px] ${flt === id ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">${label} (${n})</button>`;
    const html = `
      <div class="p-5 space-y-3 max-h-[85vh] overflow-y-auto no-scrollbar">
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
          <div class="flex items-center space-x-2">
            <div class="w-9 h-9 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold"><i data-lucide="inbox" class="w-5 h-5"></i></div>
            <div>
              <h3 class="text-sm font-black text-slate-900 dark:text-white">HỘP THƯ TIN NHẮN & GÓP Ý ADMIN</h3>
              <p class="text-[10px] text-indigo-600 font-bold">${this.inboxNewIds.size ? `${this.inboxNewIds.size} tin mới` : 'Không có tin mới'} • ${messages.filter(isOpen).length} tin chưa xử lý xong</p>
            </div>
          </div>
          <button onclick="app5s.closeModal()" class="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        ${owner ? `
          <div class="flex items-center justify-between gap-2 p-2.5 rounded-2xl text-[11px] ${perm === 'granted' ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200' : 'bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'}">
            <span>${perm === 'granted' ? '🔔 Đã bật thông báo tin nhắn mới trên máy này.' : perm === 'denied' ? '🔕 Trình duyệt đang chặn thông báo. Bật lại trong cài đặt trang để nhận báo tin mới.' : perm === 'unsupported' ? 'Máy này không hỗ trợ thông báo nổi; tin mới vẫn báo bằng chuông và dải đỏ khi mở app.' : 'Bật thông báo để biết ngay khi có tin nhắn / yêu cầu mới.'}</span>
            ${perm === 'default' ? `<button onclick="app5s.enableInboxNotifications()" class="shrink-0 px-2.5 py-1.5 rounded-xl bg-amber-600 text-white font-black">Bật thông báo</button>` : ''}
          </div>` : ''}
        <div class="flex flex-wrap gap-1.5">
          ${fbtn('open', 'Chưa xử lý xong', messages.filter(isOpen).length)}${fbtn('closed', 'Đã xử lý', messages.filter(m => !isOpen(m)).length)}${fbtn('pw', 'Cấp lại mật khẩu', messages.filter(m => m.topic === PW_TOPIC).length)}${fbtn('all', 'Tất cả', messages.length)}
        </div>
        <div class="space-y-3">
          ${list.length === 0 ? `<div class="text-center py-8 text-slate-400 text-xs"><i data-lucide="message-square-off" class="w-8 h-8 mx-auto mb-2 opacity-50"></i><p>Không có tin nhắn nào.</p></div>` : list.map(m => {
            const isNew = this.inboxNewIds.has(String(m.id));
            const isPw = m.topic === PW_TOPIC;
            const target = staffBy.get(normCode(m.sender_code));
            const canPw = isPw && isOpen(m) && target && this.canResetPasswordFor && this.canResetPasswordFor(target);
            return `
            <div class="p-3.5 rounded-2xl bg-white dark:bg-slate-800 border ${isNew ? 'border-red-400 ring-1 ring-red-300 dark:ring-red-800' : 'border-slate-200 dark:border-slate-700'} shadow-2xs space-y-2">
              <div class="flex items-start justify-between text-xs gap-2">
                <div class="flex items-center flex-wrap gap-1.5">
                  ${isNew ? '<span class="px-1.5 py-0.5 rounded-md bg-red-600 text-white text-[9px] font-black">MỚI</span>' : ''}
                  <strong class="text-slate-900 dark:text-white">${esc(m.sender_name)}</strong>
                  <span class="text-[10px] text-slate-400">[${esc(m.dept_name)}] • ${esc(m.topic)}</span>
                </div>
                ${this.msgStatusBadge(m)}
              </div>
              <div class="text-xs font-bold text-slate-800 dark:text-slate-100">${esc(m.title)}</div>
              <div class="text-[11.5px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl leading-relaxed whitespace-pre-line">${esc(m.content)}</div>
              ${this.msgThreadHtml(m, 'admin')}
              ${canPw ? `<button onclick="app5s.openPasswordResetModal('${jsq(target.code)}', '${jsq(m.id)}')" class="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black">🔑 Cấp lại mật khẩu cho ${esc(target.name)} (${esc(target.code)})</button>` : ''}
              <div class="flex items-center justify-between pt-1">
                <span class="text-[10px] text-slate-400">🕒 ${esc(m.date)}</span>
                ${canReply ? `<button onclick="app5s.openReplyModal('${jsq(m.id)}')" class="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">✍️ Trả lời / Cập nhật xử lý</button>` : ''}
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    this.showModal(html);
    if (owner && unread.length) {
      const at = nowVN();
      unread.forEach(m => { m.admin_read = true; m.admin_read_at = at; });
      this.saveData();
    }
    this.updateInboxIndicators();
  };

  P.quickReplyMessage = function (msgId) { this.openReplyModal(msgId); };

  P.openReplyModal = function (msgId) {
    const m = (this.data.admin_messages || []).find(x => x && String(x.id) === String(msgId));
    if (!m) return;
    const cur = this.msgHandleStatus(m);
    const def = cur === 'new' ? 'received' : cur;
    const opts = ['received', 'processing', 'done', 'declined'];
    this.showModal(`
      <div class="p-5 space-y-3 max-h-[85vh] overflow-y-auto no-scrollbar text-xs">
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2.5">
          <div>
            <h3 class="text-sm font-black text-slate-900 dark:text-white">TRẢ LỜI & CẬP NHẬT XỬ LÝ</h3>
            <p class="text-[11px] text-slate-500">Gửi tới: ${esc(m.sender_name)} (${esc(m.sender_code)}) • ${esc(m.dept_name)}</p>
          </div>
          <button onclick="app5s.openAdminInboxModal()" class="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-1">
          <div class="font-bold text-slate-900 dark:text-white">${esc(m.title)}</div>
          <div class="text-slate-600 dark:text-slate-300 whitespace-pre-line">${esc(m.content)}</div>
        </div>
        ${this.msgThreadHtml(m, 'admin')}
        <div>
          <div class="font-bold text-slate-700 dark:text-slate-300 mb-1.5">Trạng thái xử lý (CBNV sẽ thấy):</div>
          <div class="grid grid-cols-2 gap-1.5">
            ${opts.map(o => `
              <label class="flex items-center gap-2 p-2 rounded-xl border cursor-pointer ${HS[o].cls}">
                <input type="radio" name="reply-status" value="${o}" ${o === def ? 'checked' : ''} onchange="app5s.useReplyTemplate('${o}')" class="w-4 h-4">
                <span class="font-bold">${HS[o].label}</span>
              </label>`).join('')}
          </div>
        </div>
        <label class="block">
          <span class="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nội dung trả lời:</span>
          <textarea id="reply-text" rows="4" maxlength="1000" class="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 text-slate-900 dark:text-white">${esc(REPLY_TEMPLATES[def])}</textarea>
        </label>
        <div class="flex gap-2">
          <button onclick="app5s.openAdminInboxModal()" class="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">Quay lại</button>
          <button id="reply-send-btn" onclick="app5s.submitAdminReply('${jsq(m.id)}')" class="flex-[2] py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black">Gửi phản hồi cho CBNV</button>
        </div>
      </div>`);
  };

  // Đổi trạng thái: thay câu mẫu nếu ô trả lời đang là câu mẫu khác (không ghi đè nội dung Admin đã tự gõ)
  P.useReplyTemplate = function (status) {
    const ta = document.getElementById('reply-text');
    if (!ta) return;
    const v = ta.value.trim();
    if (!v || Object.values(REPLY_TEMPLATES).some(t => t.trim() === v)) ta.value = REPLY_TEMPLATES[status] || '';
  };

  P.submitAdminReply = function (msgId) {
    const m = (this.data.admin_messages || []).find(x => x && String(x.id) === String(msgId));
    if (!m) return;
    const sel = document.querySelector('input[name="reply-status"]:checked');
    const status = sel ? sel.value : 'received';
    const text = (document.getElementById('reply-text') || {}).value || '';
    if (!text.trim()) { this.showToast('⚠️ Vui lòng nhập nội dung trả lời.'); return; }
    const me = this.getCurrentUser() || {};
    const at = nowVN();
    const replies = this.msgThread(m).slice();
    replies.push({ from: 'admin', by_code: me.code || '', by_name: me.name || '', status, text: text.trim().slice(0, 1000), at });
    Object.assign(m, {
      replies, handle_status: status, reply: text.trim().slice(0, 1000), reply_date: at, status: 'replied',
      read_by_user: false, admin_read: true, handled_by: me.code || ''
    });
    this.saveData();
    if (this.authToken) this.flushOutbox();
    this.showToast(`✅ Đã gửi phản hồi (${HS[status].label}) tới ${m.sender_name || 'CBNV'}.`);
    this.openAdminInboxModal();
  };

  // ---- Phía CBNV: hòm thư của tôi ----
  P.myMessages = function () {
    const user = this.getCurrentUser();
    if (!user) return [];
    const code = normCode(user.code);
    return (this.data.admin_messages || []).filter(m => m && normCode(m.sender_code) === code);
  };

  P.openMyMessagesModal = function () {
    const user = this.getCurrentUser() || {};
    const mine = this.myMessages();
    // Đánh dấu đã đọc phản hồi (chỉ lưu khi có thay đổi)
    let changed = false;
    mine.forEach(m => { if (m.reply && !m.read_by_user) { m.read_by_user = true; changed = true; } });
    if (changed) this.saveData();
    const html = `
      <div class="p-5 space-y-4 max-h-[85vh] overflow-y-auto no-scrollbar">
        <div class="flex items-center justify-between border-b pb-3">
          <div class="flex items-center space-x-2">
            <div class="w-9 h-9 rounded-2xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold"><i data-lucide="message-square" class="w-5 h-5"></i></div>
            <div>
              <h3 class="text-sm font-black text-slate-900 dark:text-white">HÒM THƯ CỦA TÔI – PHẢN HỒI TỪ ADMIN</h3>
              <p class="text-[10px] text-indigo-600 font-bold">${esc(user.name || '')} (${esc(user.code || '')}) • chỉ bạn và Admin xem được</p>
            </div>
          </div>
          <button onclick="app5s.closeModal()" class="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="space-y-3">
          ${mine.length === 0 ? `
            <div class="text-center py-8 text-slate-400 text-xs space-y-2">
              <i data-lucide="inbox" class="w-8 h-8 mx-auto opacity-40"></i>
              <p>Bạn chưa gửi tin nhắn hoặc ý kiến đóng góp nào tới Admin.</p>
            </div>` : mine.map(m => {
            const st = this.msgHandleStatus(m);
            return `
            <div class="p-3.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xs space-y-2">
              <div class="flex items-start justify-between gap-2 text-xs">
                <span class="font-bold text-slate-900 dark:text-white">${esc(m.title)}</span>
                ${this.msgStatusBadge(m)}
              </div>
              <div class="text-[11.5px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl">
                <div class="text-[9.5px] text-slate-400 font-bold mb-0.5">Nội dung bạn gửi (${esc(m.date)}):</div>
                <div class="whitespace-pre-line">${esc(m.content)}</div>
              </div>
              ${this.msgThreadHtml(m, 'user')}
              ${st === 'new' ? '<div class="text-[10.5px] text-slate-500 italic">⏳ Admin chưa xử lý. Bạn sẽ được thông báo khi có phản hồi.</div>' : ''}
              ${st !== 'done' ? `
                <div class="flex gap-1.5">
                  <input id="followup-${esc(m.id)}" type="text" maxlength="1000" placeholder="Gửi thêm ý kiến / bổ sung thông tin..." class="flex-1 min-w-0 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2 text-xs text-slate-900 dark:text-white">
                  <button onclick="app5s.sendUserFollowUp('${jsq(m.id)}')" class="shrink-0 px-3 rounded-xl bg-indigo-600 text-white text-xs font-bold">Gửi</button>
                </div>` : ''}
            </div>`;
          }).join('')}
        </div>
        <button onclick="app5s.openFeedbackModal()" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs flex items-center justify-center space-x-1.5 transition">
          <i data-lucide="plus" class="w-4 h-4"></i><span>Soạn Tin Nhắn / Góp Ý Mới Cho Admin</span>
        </button>
      </div>`;
    this.showModal(html);
  };

  P.sendUserFollowUp = function (msgId) {
    const m = (this.data.admin_messages || []).find(x => x && String(x.id) === String(msgId));
    const input = document.getElementById('followup-' + msgId);
    const text = input ? input.value.trim() : '';
    if (!m || !text) { this.showToast('⚠️ Vui lòng nhập nội dung.'); return; }
    const me = this.getCurrentUser() || {};
    const replies = this.msgThread(m).slice();
    replies.push({ from: 'user', by_code: me.code || '', by_name: me.name || '', text: text.slice(0, 1000), at: nowVN() });
    m.replies = replies;
    m.admin_read = false;
    this.saveData();
    if (this.authToken) this.flushOutbox();
    this.showToast('✅ Đã gửi thêm ý kiến tới Admin.');
    this.openMyMessagesModal();
  };

  // Thông báo cho CBNV khi Admin trả lời (và giữ thông báo tin mới cho Admin của bản V29)
  const USER_REPLY_KEY = 'vpi_5s_reply_notified_v30';
  const origCheckInbox = P.checkInboxNotifications;
  P.checkInboxNotifications = function () {
    if (origCheckInbox) origCheckInbox.apply(this, arguments);
    if (this.isInboxOwner() || !this.getCurrentUser()) return;
    const pending = this.myMessages().filter(m => m.reply && !m.read_by_user);
    let seen;
    try { seen = new Set(JSON.parse(lsGet(USER_REPLY_KEY, '[]'))); } catch (e) { seen = new Set(); }
    const keyOf = (m) => `${m.id}|${this.msgThread(m).length}`;
    const fresh = pending.filter(m => !seen.has(keyOf(m)));
    if (!fresh.length) return;
    fresh.forEach(m => seen.add(keyOf(m)));
    lsSet(USER_REPLY_KEY, JSON.stringify(Array.from(seen).slice(-300)));
    const m = fresh[0];
    const title = fresh.length === 1 ? `💬 Admin đã phản hồi: ${HS[this.msgHandleStatus(m)].label}` : `💬 Admin đã phản hồi ${fresh.length} tin nhắn của bạn`;
    this.showToast(title + ' – bấm nút Hòm thư để xem.');
    try { this.playNotificationChime(); } catch (e) {}
    if (this.showSystemNotification) this.showSystemNotification(title, String(m.reply || '').slice(0, 140));
  };

  // =========================================================================
  // 2. CÀI ĐẶT APP (máy tính & điện thoại)
  // =========================================================================
  let installPrompt = null;
  const isStandalone = () => {
    try { return window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true; } catch (e) { return false; }
  };
  const refreshInstallButtons = () => {
    const show = !isStandalone();
    document.querySelectorAll('[data-install-app]').forEach(el => { el.style.display = show ? '' : 'none'; });
  };
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; refreshInstallButtons(); });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    refreshInstallButtons();
    if (window.app5s) window.app5s.showToast('✅ Đã cài đặt App 5S VPI. Mở từ biểu tượng trên màn hình / thanh Start.');
  });

  // V33d: nút cài đặt trong màn hình đăng nhập & chân trang (thanh đầu trang bị ẩn trên điện thoại)
  P.installButtonHtml = function () {
    const native = window.VPI_5S_NATIVE && window.VPI_5S_NATIVE.isNative && window.VPI_5S_NATIVE.isNative();
    if (isStandalone() || native) return '';
    if (!this.getCurrentUser()) return ''; // V33e: màn hình đăng nhập đã có thanh cài đặt trên cùng
    return `<button type="button" data-install-app onclick="app5s.installApp()" class="w-full py-2.5 px-3 rounded-xl border border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-black flex items-center justify-center space-x-1.5"><i data-lucide="download" class="w-4 h-4"></i><span>Cài App 5S ra màn hình chính</span></button>`;
  };

  // V33e: thanh cài đặt trên cùng cho điện thoại (tự gắn vào trang, không phụ thuộc app.js)
  const INSTALL_HIDE_KEY = 'vpi_5s_install_bar_hidden_until';
  const mountInstallBar = () => {
    const native = window.VPI_5S_NATIVE && window.VPI_5S_NATIVE.isNative && window.VPI_5S_NATIVE.isNative();
    const small = window.matchMedia('(max-width: 1023px)').matches;
    const cur = document.getElementById('install-bar-5s');
    const hidden = Number(lsGet(INSTALL_HIDE_KEY, '0')) > Date.now();
    if (isStandalone() || native || !small || hidden) { if (cur) cur.remove(); return; }
    if (cur) return;
    const bar = document.createElement('div');
    bar.id = 'install-bar-5s';
    bar.className = 'no-print';
    bar.style.cssText = 'display:flex;align-items:center;gap:8px;flex-shrink:0;padding:8px 10px;background:#4338ca;color:#fff;font-size:13px;z-index:40;position:relative';
    bar.innerHTML = '<button type="button" id="install-bar-btn" style="flex:1;min-height:42px;border:0;border-radius:12px;background:#fff;color:#3730a3;font-weight:800;font-size:14px;cursor:pointer">⬇️ Cài App 5S ra màn hình chính</button>'
      + '<button type="button" id="install-bar-close" aria-label="Để sau" style="min-width:42px;min-height:42px;border:0;background:transparent;color:#fff;font-size:20px;cursor:pointer">×</button>';
    document.body.insertBefore(bar, document.body.firstChild);
    bar.querySelector('#install-bar-btn').onclick = () => window.app5s && window.app5s.installApp();
    bar.querySelector('#install-bar-close').onclick = () => { lsSet(INSTALL_HIDE_KEY, String(Date.now() + 86400000)); bar.remove(); };
  };
  if (document.body) mountInstallBar(); else document.addEventListener('DOMContentLoaded', mountInstallBar);
  window.addEventListener('resize', mountInstallBar);
  window.addEventListener('appinstalled', () => { const b = document.getElementById('install-bar-5s'); if (b) b.remove(); });

  P.installApp = async function () {
    if (isStandalone()) { this.showToast('App 5S VPI đã được cài đặt và đang chạy như một ứng dụng.'); return; }
    if (installPrompt) {
      try {
        installPrompt.prompt();
        const r = await installPrompt.userChoice;
        if (r && r.outcome === 'accepted') this.showToast('⏳ Đang cài đặt App 5S VPI...');
      } catch (e) { this.openInstallGuide(); }
      installPrompt = null;
      return;
    }
    this.openInstallGuide();
  };

  P.openInstallGuide = function () {
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const edge = /Edg\//.test(ua);
    const chrome = /Chrome\//.test(ua) && !edge;
    const firefox = /Firefox\//.test(ua);
    const safariMac = /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Edg/.test(ua) && !ios;
    const box = (title, steps, hi) => `
      <div class="p-3 rounded-2xl border ${hi ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'} space-y-1">
        <div class="font-black text-slate-900 dark:text-white">${title}${hi ? ' <span class="text-[10px] text-emerald-700 dark:text-emerald-300">(máy bạn đang dùng)</span>' : ''}</div>
        <ol class="list-decimal pl-5 space-y-0.5 text-slate-600 dark:text-slate-300">${steps.map(s => `<li>${s}</li>`).join('')}</ol>
      </div>`;
    this.showModal(`
      <div class="p-5 space-y-3 max-h-[85vh] overflow-y-auto no-scrollbar text-xs">
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2.5">
          <div>
            <h3 class="text-sm font-black text-slate-900 dark:text-white">CÀI ĐẶT APP 5S VPI</h3>
            <p class="text-[11px] text-slate-500">Cài một lần, mở như phần mềm trên máy tính / điện thoại. Không cần tải từ kho ứng dụng.</p>
          </div>
          <button onclick="app5s.closeModal()" class="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        ${installPrompt ? `<button onclick="app5s.installApp()" class="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black">⬇️ CÀI ĐẶT NGAY TRÊN MÁY NÀY</button>` : ''}
        ${box('Máy tính – Google Chrome (Windows / macOS)', ['Mở App 5S VPI bằng Chrome.', 'Bấm biểu tượng <b>Cài đặt</b> (màn hình có mũi tên) ở cuối thanh địa chỉ, hoặc menu <b>⋮ → Truyền, lưu và chia sẻ → Cài đặt trang dưới dạng ứng dụng</b>.', 'Bấm <b>Cài đặt</b>. App có biểu tượng trên màn hình Desktop và thanh Start / Dock.'], chrome && !android)}
        ${box('Máy tính – Microsoft Edge (Windows)', ['Mở App 5S VPI bằng Edge.', 'Bấm biểu tượng <b>Ứng dụng có sẵn</b> trên thanh địa chỉ, hoặc menu <b>… → Ứng dụng → Cài đặt trang này dưới dạng ứng dụng</b>.', 'Bấm <b>Cài đặt</b>, có thể chọn ghim vào thanh tác vụ.'], edge)}
        ${box('Máy Mac – Safari', ['Mở App 5S VPI bằng Safari (macOS Sonoma trở lên).', 'Menu <b>Tệp (File) → Thêm vào Dock</b>.'], safariMac)}
        ${box('iPhone / iPad – Safari', ['Mở App 5S VPI bằng Safari.', 'Bấm nút <b>Chia sẻ</b> (ô vuông có mũi tên lên).', 'Chọn <b>Thêm vào MH chính</b> → <b>Thêm</b>.'], ios)}
        ${box('Điện thoại Android – Chrome', ['Mở App 5S VPI bằng Chrome.', 'Menu <b>⋮ → Cài đặt ứng dụng</b> (hoặc <b>Thêm vào màn hình chính</b>).'], android)}
        ${box('Redmi / Xiaomi / POCO – khi menu không có mục trên hoặc cài xong không thấy biểu tượng', ['Mở <b>Cài đặt</b> của điện thoại → <b>Ứng dụng → Quản lý ứng dụng → Chrome → Quyền khác</b>.', 'Bật <b>Lối tắt trên màn hình chính</b>.', 'Vào CH Play cập nhật <b>Google Chrome</b>, tắt hẳn Chrome rồi mở lại App và cài lại.', 'Vẫn không có: bấm <b>⋮ → ★</b> để lưu dấu trang, rồi nhấn giữ màn hình chính → <b>Tiện ích → Chrome → Dấu trang</b> để đưa ra ngoài.'], android && /Redmi|Xiaomi|POCO|MIUI/i.test(ua))}
        ${firefox ? '<div class="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200">Firefox trên máy tính chưa hỗ trợ cài đặt ứng dụng web. Vui lòng mở App bằng Chrome hoặc Edge để cài đặt.</div>' : ''}
        <p class="text-[10.5px] text-slate-400">Bản đã cài tự cập nhật khi có phiên bản mới; dữ liệu dùng chung với bản trên trình duyệt.</p>
      </div>`);
  };

  // =========================================================================
  // 3. CHỊU TẢI & ĐỒNG BỘ
  // =========================================================================
  // Báo cáo khoảng ngày dài (quý, năm) tải thành nhiều phần ≤ 92 ngày (mỗi phản hồi nhỏ, không vượt giới hạn máy chủ)
  P.fetchReportChunked = async function (from, to) {
    const add = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const parts = [];
    for (let s = from; s <= to; s = add(s, 92)) {
      const e = add(s, 91) < to ? add(s, 91) : to;
      parts.push([s, e]);
    }
    let rows = [], today = null;
    for (const [s, e] of parts) {
      const res = await this.apiFetch(`report?from=${s}&to=${e}`);
      rows = rows.concat((res && res.rows) || []);
      today = (res && res.today) || today;
    }
    return { rows, today: today || this.getTodayDateString() };
  };

  // Người dùng quay lại thao tác sau khi để yên > 2 phút: đồng bộ ngay (không chờ chu kỳ 45 giây)
  let lastActive = Date.now();
  const onActive = () => {
    const app = window.app5s;
    const idle = Date.now() - lastActive > 120000;
    lastActive = Date.now();
    if (idle && app && app.authToken && document.visibilityState === 'visible') {
      app.pullStateFromServer().finally(() => app.scheduleNextPull());
    }
  };
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, onActive, { capture: true, passive: true }));

  // =========================================================================
  // 4. ẢNH 5S: QUYỀN XEM (khớp với máy chủ)
  // =========================================================================
  const origViewDept = P.canUserViewDeptPhotos;
  P.canUserViewDeptPhotos = function (deptId) {
    if (this.isBoardMember && this.isBoardMember()) return true;
    return origViewDept.call(this, deptId);
  };

  // Tài khoản thường (chỉ gửi ảnh): ẩn MỌI lối vào Báo cáo / Xuất Excel / In báo cáo còn sót ở các màn hình
  // (các hàm này cũng đã bị chặn khi gọi, máy chủ từ chối /api/report)
  const REPORT_ENTRY = ['openDailySummaryModal', 'printDailyEvaluationReport', 'openGoogleSheetSyncModal', 'openCustomPrintModal', 'exportScheduleToExcel', 'exportStatsCsv', 'printStats']
    .map(f => `[onclick*="${f}"]`).join(',');
  const origUI = P.updateUserInterface;
  P.updateUserInterface = function () {
    const r = origUI.apply(this, arguments);
    try {
      const hide = !this.canUseReports();
      document.querySelectorAll('#app-container ' + REPORT_ENTRY.split(',').join(', #app-container ')).forEach(el => {
        if (hide) el.style.display = 'none'; else if (el.style.display === 'none') el.style.display = '';
      });
    } catch (e) {}
    return r;
  };

  // =========================================================================
  // 5. THÔNG BÁO PHIÊN BẢN MỚI, "CÓ GÌ MỚI", THÔNG BÁO TOÀN VIỆN / KHOA MỚI
  // =========================================================================
  P.showUpdateBanner = function () {
    if (document.getElementById('vpi-update-banner')) return;
    const bar = document.createElement('div');
    bar.id = 'vpi-update-banner';
    bar.setAttribute('role', 'status');
    bar.className = 'fixed left-1/2 -translate-x-1/2 bottom-24 z-50 w-[calc(100%-32px)] max-w-md p-3 rounded-2xl bg-slate-900 text-white shadow-2xl flex items-center gap-3 text-xs';
    bar.innerHTML = '<span class="text-lg">🆕</span><span class="flex-1"><b>Đã có phiên bản mới của App 5S VPI.</b><br>Bấm Cập nhật để dùng bản mới nhất.</span>';
    const btn = document.createElement('button');
    btn.className = 'shrink-0 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-black';
    btn.textContent = 'Cập nhật';
    btn.onclick = () => {
      // Còn ảnh / thay đổi chưa gửi: gửi trước rồi mới tải lại
      const app = window.app5s;
      const go = () => location.reload();
      if (app && app.outbox && app.outbox.length && app.authToken) {
        btn.textContent = 'Đang gửi dữ liệu...';
        Promise.resolve(app.flushOutbox()).finally(go);
      } else go();
    };
    const later = document.createElement('button');
    later.className = 'shrink-0 px-2 py-2 rounded-xl text-slate-300';
    later.textContent = 'Để sau';
    later.onclick = () => bar.remove();
    bar.appendChild(btn);
    bar.appendChild(later);
    document.body.appendChild(bar);
    try { this.playNotificationChime(); } catch (e) {}
  };
  window.addEventListener('vpi-update-ready', () => { if (window.app5s) window.app5s.showUpdateBanner(); });

  const RELEASE_KEY = 'vpi_5s_release_seen';
  P.openWhatsNew = function () {
    lsSet(RELEASE_KEY, APP_RELEASE.version);
    this.showModal(`
      <div class="p-5 space-y-3 text-xs">
        <div class="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2.5">
          <div>
            <h3 class="text-sm font-black text-slate-900 dark:text-white">CÓ GÌ MỚI – APP 5S VPI ${APP_RELEASE.version}</h3>
            <p class="text-[11px] text-slate-500">Cập nhật ngày ${APP_RELEASE.date}</p>
          </div>
          <button onclick="app5s.closeModal()" class="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <ul class="list-disc pl-5 space-y-1.5 text-slate-700 dark:text-slate-200">${APP_RELEASE.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
        <button onclick="app5s.closeModal()" class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black">Đã hiểu</button>
      </div>`);
  };

  // Thông báo toàn viện + thông báo của khoa mình: báo khi có thông báo mới hoặc được sửa
  const NOTICE_KEY = 'vpi_5s_notice_seen_v30';
  P.activeNotices = function () {
    const h = this.data.hospital || {};
    const out = [];
    if (h.notice && h.notice.enabled) out.push(Object.assign({ scope: 'hospital' }, h.notice));
    const dept = this.getUserDepartmentId ? this.getUserDepartmentId() : null;
    const dn = dept != null && h.dept_notices ? h.dept_notices[dept] : null;
    if (dn && dn.enabled) out.push(Object.assign({ scope: 'department' }, dn));
    return out;
  };
  P.checkNoticeNotifications = function () {
    if (!this.getCurrentUser()) return;
    const list = this.activeNotices();
    const keyOf = (n) => `${n.scope}|${n.updatedAt || n.time || ''}|${n.title || ''}|${String(n.content || '').length}`;
    const raw = lsGet(NOTICE_KEY, null);
    let seen;
    try { seen = new Set(JSON.parse(raw || '[]')); } catch (e) { seen = new Set(); }
    const fresh = list.filter(n => !seen.has(keyOf(n)));
    list.forEach(n => seen.add(keyOf(n)));
    lsSet(NOTICE_KEY, JSON.stringify(Array.from(seen).slice(-100)));
    if (raw === null || !fresh.length) return; // lần đầu trên máy này: chỉ ghi nhận, không báo dồn
    const n = fresh[0];
    const title = `📢 ${n.scope === 'hospital' ? 'Thông báo toàn viện' : 'Thông báo của khoa'}: ${n.title || 'Thông báo mới'}`;
    this.showToast(title);
    try { this.playNotificationChime(); } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([150, 80, 150]); } catch (e) {}
    if (this.showSystemNotification) this.showSystemNotification(title, String(n.content || '').slice(0, 160));
  };

  // Dải thông báo đầu trang: thông báo toàn viện, nếu không có thì thông báo của khoa mình
  const origNoticeBanner = P.updateNoticeBanner;
  P.updateNoticeBanner = function () {
    const r = origNoticeBanner.apply(this, arguments);
    const h = this.data.hospital || {};
    if (!(h.notice && h.notice.enabled)) {
      const dn = this.activeNotices().find(n => n.scope === 'department');
      const banner = document.getElementById('emergency-notice-banner');
      const textEl = document.getElementById('notice-banner-text');
      if (dn && banner && textEl) {
        banner.classList.remove('hidden');
        textEl.innerText = `[Khoa] ${dn.content || dn.title}`;
      }
    }
    return r;
  };

  const origPull = P.pullStateFromServer;
  P.pullStateFromServer = function () {
    const p = origPull.apply(this, arguments);
    Promise.resolve(p).then(() => { try { this.checkNoticeNotifications(); } catch (e) {} });
    return p;
  };

  // Nút "Cài đặt App" trên thanh đầu trang & kiểm tra "Có gì mới" sau khi cập nhật
  const startV30 = () => {
    const app = window.app5s;
    if (!app) { setTimeout(startV30, 400); return; }
    refreshInstallButtons();
    setTimeout(() => {
      try { app.checkNoticeNotifications(); } catch (e) {}
      const seen = lsGet(RELEASE_KEY, null);
      if (app.getCurrentUser() && seen !== APP_RELEASE.version) {
        const modalOpen = document.querySelector('#modal-container') && document.querySelector('#modal-container').children.length;
        if (!modalOpen) app.openWhatsNew();
      }
    }, 2500);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startV30); else startV30();
})();
