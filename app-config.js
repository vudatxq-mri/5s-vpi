/**
 * =========================================================================
 * CẤU HÌNH TRUNG TÂM HỆ THỐNG 5S - BỆNH VIỆN VĨNH PHÚC VPI
 * =========================================================================
 * Khi bàn giao cho Bệnh viện quản lý hoặc chuyển máy chủ mới,
 * Tổ CNTT / Phòng QLCL chỉ cần cập nhật các thông số trong file này
 * (không cần tìm sửa rải rác trong mã nguồn).
 */
(function (global) {
  'use strict';

  const CONFIG = {
    // 1. Địa chỉ máy chủ API khi chạy trên App Mobile (iOS / Android Capacitor).
    //    - Trên Web cùng tên miền (Vercel), hệ thống tự dùng đường dẫn tương đối "/api/...".
    //    - Trước khi build bản iOS/Android chính thức, thay bằng tên miền chính thức của Bệnh viện:
    //      VD: 'https://5s.benhvienvinhphucvpi.vn'
    apiBaseUrl: 'https://5s.benhvienvinhphucvpi.vn',

    // 2. Thông tin đơn vị chủ quản & hỗ trợ kỹ thuật mặc định
    //    (Admin có thể sửa trực tiếp trên App và lưu đồng bộ lên máy chủ)
    hospitalName: 'Bệnh viện Vĩnh Phúc VPI',
    hospitalShortName: '5S VPI',
    departmentName: 'Hội đồng Quản lý Chất lượng & Ban Chỉ đạo 5S Toàn viện',
    adminUnit: 'Phòng Quản lý Chất lượng & Tổ CNTT',
    adminLabel: 'Quản trị viên 5S VPI',
    // Liên hệ hỗ trợ hiển thị ở chân trang, màn hình đăng nhập, Cài đặt (sau bàn giao: đổi sang email / hotline của Bệnh viện)
    supportEmail: 'vudatxq@gmail.com',
    hotline: '+84916306115',
    hotlineTel: '0916306115',
    copyright: 'Hệ thống Quản lý 5S — Bệnh viện Vĩnh Phúc VPI',
    // Dòng ghi công tác giả: "Phát triển bởi ..."
    developerCredit: 'Vũ Đạt, Bệnh viện Vĩnh Phúc VPI',

    // 3. Chức danh / Người ký mặc định trên mẫu In Báo Cáo A4
    officerRoleTitle: 'CÁN BỘ GIÁM SÁT 5S TOÀN VIỆN',
    officerSigner: 'Đại diện Hội đồng 5S',
    directorRoleTitle: 'TRƯỞNG BAN CHỈ ĐẠO 5S BỆNH VIỆN',
    directorSigner: 'Trưởng Ban Chỉ đạo 5S',

    // 4. Mã tài khoản Admin chính mặc định (khớp với biến môi trường ADMIN_CODES trên máy chủ)
    // TẠM THỜI giữ 'BV-345' (Admin của hệ thống đang chạy) cho tới khi chuyển sang hệ thống của Bệnh viện;
    // sau bàn giao xóa 'BV-345' ở đây và trong biến ADMIN_CODES trên Vercel.
    primaryAdminCodes: ['ADMIN-VPI', 'BV-345'],

    // 5. Đường dẫn trang Pháp lý bắt buộc của App Store & Google Play
    privacyUrl: 'privacy.html',
    supportUrl: 'support.html',

    // 6. Phiên bản ứng dụng
    appVersion: '3.3.0',
  };

  function isNativePlatform() {
    try {
      return !!(global.Capacitor && typeof global.Capacitor.isNativePlatform === 'function' && global.Capacitor.isNativePlatform());
    } catch (e) {
      return false;
    }
  }

  function getPlatform() {
    try {
      return (global.Capacitor && typeof global.Capacitor.getPlatform === 'function')
        ? global.Capacitor.getPlatform()
        : 'web';
    } catch (e) {
      return 'web';
    }
  }

  function getPlugin(name) {
    try {
      return (global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins[name]) || null;
    } catch (e) {
      return null;
    }
  }

  function getApiBaseUrl() {
    if (isNativePlatform()) {
      const override = (function () {
        try { return localStorage.getItem('vpi_5s_api_base_override') || ''; } catch (e) { return ''; }
      })();
      return String(override || CONFIG.apiBaseUrl || '').trim().replace(/\/+$/, '');
    }
    return '';
  }

  // Lưu / đọc token song song ở Native Preferences (chống iOS tự xóa localStorage sau 7 ngày)
  async function persistNativeToken(key, value) {
    const Prefs = getPlugin('Preferences');
    if (!Prefs || !isNativePlatform()) return;
    try {
      if (value) await Prefs.set({ key: String(key), value: String(value) });
      else await Prefs.remove({ key: String(key) });
    } catch (e) {}
  }

  async function restoreNativeToken(key) {
    const Prefs = getPlugin('Preferences');
    if (!Prefs || !isNativePlatform()) return null;
    try {
      const res = await Prefs.get({ key: String(key) });
      return (res && res.value) || null;
    } catch (e) {
      return null;
    }
  }

  // Chụp ảnh bằng Camera gốc (Native Camera Plugin) trên iOS / Android
  async function captureNativePhoto() {
    const Camera = getPlugin('Camera');
    if (!Camera || !isNativePlatform()) return null;
    const photo = await Camera.getPhoto({
      quality: 80,
      allowEditing: false,
      resultType: 'dataUrl',
      source: 'CAMERA',
      direction: 'REAR',
      correctOrientation: true,
      width: 1280,
      height: 1280,
    });
    return (photo && photo.dataUrl) || null;
  }

  // Chia sẻ hoặc mở trang ngoài trên App Native
  async function shareOrOpenUrl(title, text, url) {
    const Share = getPlugin('Share');
    if (Share && isNativePlatform()) {
      try {
        await Share.share({ title: title || '5S VPI', text: text || '', url: url || undefined });
        return true;
      } catch (e) {}
    }
    return false;
  }

  // Khởi tạo giao diện Native (StatusBar, SplashScreen, nút Back Android)
  function initNativeShell() {
    if (!isNativePlatform()) return;
    document.documentElement.classList.add('native-mobile-app', 'platform-' + getPlatform());
    const onReady = () => {
      if (document.body) {
        document.body.classList.add('native-mobile-app', 'platform-' + getPlatform());
        document.body.classList.remove('mobile-frame-mode');
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onReady);
    } else {
      onReady();
    }

    const StatusBar = getPlugin('StatusBar');
    if (StatusBar) {
      try {
        StatusBar.setBackgroundColor && StatusBar.setBackgroundColor({ color: '#059669' }).catch(() => {});
        StatusBar.setStyle && StatusBar.setStyle({ style: 'DARK' }).catch(() => {});
      } catch (e) {}
    }

    const SplashScreen = getPlugin('SplashScreen');
    if (SplashScreen && SplashScreen.hide) {
      global.addEventListener('load', () => {
        setTimeout(() => { SplashScreen.hide().catch(() => {}); }, 350);
      });
    }

    const AppPlugin = getPlugin('App');
    if (AppPlugin && AppPlugin.addListener) {
      try {
        AppPlugin.addListener('backButton', ({ canGoBack }) => {
          const modal = document.getElementById('modal-container');
          if (modal && modal.children.length > 0 && global.app5s && global.app5s.closeModal) {
            global.app5s.closeModal();
            return;
          }
          if (canGoBack) global.history.back();
          else AppPlugin.exitApp && AppPlugin.exitApp();
        });
      } catch (e) {}
    }
  }

  global.VPI_5S_CONFIG = CONFIG;
  global.VPI_5S_NATIVE = {
    isNative: isNativePlatform,
    getPlatform,
    getPlugin,
    getApiBaseUrl,
    persistNativeToken,
    restoreNativeToken,
    captureNativePhoto,
    shareOrOpenUrl,
    initNativeShell,
  };

  initNativeShell();
})(window);
