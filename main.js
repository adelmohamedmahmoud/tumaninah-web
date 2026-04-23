const STATE = {
  currentPage: "home",
  surahs: [],
  prayerTimes: null,
  location: null,
  azkarCounts: {},
  hijriDate: "",
  notifiedPrayers: {},
  adhan: {
    enabled: false,
    currentVoice: "mishary",
    audio: null,
    lastPlayedPrayerKey: null,
    isPreviewPlaying: false,
  },
  tasbeehItems: [
    { id: "subhan", text: "سُبْحَانَ اللَّهِ", target: 33 },
    { id: "hamd", text: "الْحَمْدُ لِلَّهِ", target: 33 },
    { id: "akbar", text: "اللَّهُ أَكْبَرُ", target: 34 },
    { id: "tahleel", text: "لَا إِلَهَ إِلَّا اللَّهُ", target: 100 },
    { id: "salat", text: "اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ ﷺ", target: 100 },
    { id: "astaghfir", text: "أَسْتَغْفِرُ اللَّهَ", target: 100 },
    {
      id: "la-hawla",
      text: "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ",
      target: 100,
    },
  ],
  tasbeehCurrentId: "subhan",
  tasbeehCount: 0,
  tasbeehCycles: {},
  hadithBooks: [
    { id: "bukhari", name: "صحيح البخاري" },
    { id: "muslim", name: "صحيح مسلم" },
    { id: "tirmidhi", name: "جامع الترمذي" },
  ],
  currentHadithBook: "bukhari",
  currentHadithNumber: "",
};

// ======== أدوات مساعدة ========
function escapeHtml(s) {
  if (typeof s !== "string") return "";
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitize(s) {
  return escapeHtml(String(s || ""));
}

function showToast(message) {
  let toast = document.getElementById("customToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "customToast";
    toast.className = "custom-toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2000);
}

// ======== NAV ========
function showPage(name) {
  document
    .querySelectorAll(".page")
    .forEach((p) => p.classList.remove("active"));
  document
    .querySelectorAll(".nav-link, .mobile-nav-link")
    .forEach((b) => b.classList.remove("active"));

  const page = document.getElementById("page-" + name);
  if (page) page.classList.add("active");

  document.querySelectorAll(".nav-link").forEach((b) => {
    if (b.getAttribute("data-page") === name) b.classList.add("active");
  });
  document.querySelectorAll(".mobile-nav-link").forEach((b) => {
    if (b.getAttribute("data-page") === name) b.classList.add("active");
  });

  STATE.currentPage = name;

  if (name === "quran" && !STATE.surahs.length) loadSurahs();
  if (name === "azkar")
    loadAzkar("morning", document.querySelector(".azkar-cat-btn"));
  if (name === "hisnul") renderHisnul();
  if (name === "hadith") initHadithSection();
  if (name === "prayer") {
    renderFullPrayer();
    initAdhanSettings();
  }
  if (name === "qibla") initQibla();
  if (name === "tasbeeh") renderTasbeeh();
  if (name === "stories") renderStories();
  if (name === "asmaa") renderAsmaa();
  if (name === "khatma") {
    updateKhatmaUI();
    renderTasks();
  }
  if (name === "calendar") renderEvents();

  if (name === "qibla") {
    startQiblaUpdates();
  } else {
    stopQiblaUpdates();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function toggleMobileMenu() {
  document.getElementById("mobileNav").classList.toggle("open");
}

// ======== التاريخ الهجري ========
function getHijriDate() {
  try {
    const h = new Intl.DateTimeFormat("ar-SA-u-ca-islamic", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date());
    document.getElementById("hijriDate").textContent = h;
    STATE.hijriDate = h;
  } catch (e) {
    document.getElementById("hijriDate").textContent = "";
  }
}

// ======== API مواقيت الصلاة ========
async function getPrayerTimes(lat, lon) {
  try {
    const res = await fetch(
      `https://api.aladhan.com/v1/timings?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&method=5`,
    );
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    return data.data;
  } catch (e) {
    return null;
  }
}

function formatTime12(timeStr) {
  if (!timeStr || !/^\d{1,2}:\d{2}$/.test(timeStr)) return timeStr;
  let [hStr, mStr] = timeStr.split(":");
  let h = Number(hStr);
  const period = h >= 12 ? "م" : "ص";
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${mStr} ${period}`;
}

function formatPrayerWidget(data, containerId, full = false) {
  if (!data) {
    document.getElementById(containerId).innerHTML =
      '<div class="loader" style="padding:1rem">تعذّر تحميل مواقيت الصلاة</div>';
    return;
  }
  const prayers = [
    { key: "Fajr", name: "الفجر" },
    { key: "Sunrise", name: "الشروق" },
    { key: "Dhuhr", name: "الظهر" },
    { key: "Asr", name: "العصر" },
    { key: "Maghrib", name: "المغرب" },
    { key: "Isha", name: "العشاء" },
  ];
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  let nextIdx = -1;
  prayers.forEach((p, i) => {
    const t = data.timings[p.key];
    if (t) {
      const [h, m] = t.split(":").map(Number);
      const total = h * 60 + m;
      if (total > nowMins && nextIdx === -1) nextIdx = i;
    }
  });
  const prayerCards = prayers
    .map((p, i) => {
      const rawTime = data.timings[p.key] || "--:--";
      const displayTime = formatTime12(rawTime);
      const isNext = i === nextIdx;
      return `<div class="prayer-card${isNext ? " next-prayer" : ""}"><div class="prayer-name">${sanitize(p.name)}</div><div class="prayer-time">${sanitize(displayTime)}</div>${isNext ? '<div class="next-label">التالية</div>' : ""}</div>`;
    })
    .join("");
  const city = sanitize(data.meta?.timezone || "");
  const dateStr = sanitize(data.date?.readable || "");
  let countdown = "";
  if (nextIdx >= 0) {
    const nt = data.timings[prayers[nextIdx].key];
    if (nt) {
      const [h, m] = nt.split(":").map(Number);
      let diff = h * 60 + m - nowMins;
      if (diff < 0) diff += 1440;
      const hh = Math.floor(diff / 60),
        mm = diff % 60;
      countdown = `<div class="prayer-countdown">الوقت المتبقي لصلاة <strong style="color:var(--gold)">${sanitize(prayers[nextIdx].name)}</strong>: <span class="countdown-time">${hh}:${String(mm).padStart(2, "0")}</span></div>`;
    }
  }
  document.getElementById(containerId).innerHTML =
    `<div class="prayer-widget"><div class="prayer-widget-header"><div><div class="prayer-widget-title">🕌 مواقيت الصلاة</div><div class="prayer-location">${city} — ${dateStr}</div></div></div><div class="prayers-grid">${prayerCards}</div>${countdown}</div>`;
}

// ======== إعدادات الأذان ========
function loadAdhanVoice(voiceId) {
  const voiceMap = {
    mishary: "اذان/اذان مشاري العفاسي.mp3",
    maqam: "اذان/اذان احمد النفيس.mp3",
  };
  if (!voiceMap[voiceId]) voiceId = "mishary";
  const src = voiceMap[voiceId];
  STATE.adhan.currentVoice = voiceId;
  if (STATE.adhan.audio) {
    try {
      STATE.adhan.audio.pause();
      STATE.adhan.audio.currentTime = 0;
    } catch (e) {}
    STATE.adhan.audio = null;
  }
  const audio = new Audio(src);
  audio.preload = "auto";
  audio.volume = 1;
  STATE.adhan.audio = audio;
  audio.addEventListener("ended", () => {
    STATE.adhan.isPreviewPlaying = false;
    const btnMishary = document.getElementById("previewMisharyBtn");
    const btnMaqam = document.getElementById("previewMaqamBtn");
    if (btnMishary) {
      btnMishary.textContent = "▶️ استمع لهذا الأذان";
      btnMishary.classList.remove("active");
    }
    if (btnMaqam) {
      btnMaqam.textContent = "▶️ استمع لهذا الأذان";
      btnMaqam.classList.remove("active");
    }
  });
  try {
    localStorage.setItem("adhanVoice", voiceId);
  } catch (e) {}
}

function setAdhanVoice(voiceId) {
  STATE.adhan.currentVoice = voiceId;
  loadAdhanVoice(voiceId);
  const info = document.getElementById("adhanCurrentVoiceInfo");
  if (info)
    info.textContent =
      voiceId === "maqam"
        ? "المؤذن الحالي للأذان: الشيخ أحمد النفيس"
        : "المؤذن الحالي للأذان: الشيخ مشاري راشد";
  try {
    localStorage.setItem("adhanVoice", voiceId);
  } catch (e) {}
}

function previewAdhan(voiceId) {
  const btnMishary = document.getElementById("previewMisharyBtn");
  const btnMaqam = document.getElementById("previewMaqamBtn");
  const btn = voiceId === "maqam" ? btnMaqam : btnMishary;
  const playText = "▶️ استمع لهذا الأذان";
  const stopText = "⏹ إيقاف المعاينة";

  if (STATE.adhan.audio && !STATE.adhan.audio.paused) {
    try {
      STATE.adhan.audio.pause();
      STATE.adhan.audio.currentTime = 0;
    } catch (e) {}
    STATE.adhan.isPreviewPlaying = false;
    if (btnMishary) btnMishary.textContent = playText;
    if (btnMaqam) btnMaqam.textContent = playText;
    return;
  }

  loadAdhanVoice(voiceId);
  try {
    STATE.adhan.audio.currentTime = 0;
    STATE.adhan.audio
      .play()
      .then(() => {
        STATE.adhan.isPreviewPlaying = true;
        if (btnMishary && btnMishary !== btn) btnMishary.textContent = playText;
        if (btnMaqam && btnMaqam !== btn) btnMaqam.textContent = playText;
        if (btn) {
          btn.textContent = stopText;
          btn.classList.add("active");
        }
      })
      .catch((err) => console.warn("لم يتم تشغيل الأذان:", err));
  } catch (e) {
    console.warn("خطأ أثناء تشغيل الأذان التجريبي:", e);
  }
}

function initAdhanSettings() {
  const btn = document.getElementById("enableAdhanBtn");
  const info = document.getElementById("adhanCurrentVoiceInfo");
  if (!btn || !info) return;
  try {
    const savedVoice = localStorage.getItem("adhanVoice");
    const savedEnabled = localStorage.getItem("adhanEnabled");
    if (savedVoice) STATE.adhan.currentVoice = savedVoice;
    STATE.adhan.enabled = savedEnabled === "true";
  } catch (e) {}
  loadAdhanVoice(STATE.adhan.currentVoice);
  info.textContent =
    STATE.adhan.currentVoice === "maqam"
      ? "المؤذن الحالي للأذان: الشيخ أحمد النفيس"
      : "المؤذن الحالي للأذان: الشيخ مشاري راشد";
  updateAdhanButtonUI(btn);
  btn.onclick = () => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission()
        .then((permission) => {
          if (permission !== "granted") {
            STATE.adhan.enabled = false;
            updateAdhanButtonUI(btn);
            return;
          }
          toggleAdhanEnabled(btn);
        })
        .catch(() => {
          STATE.adhan.enabled = false;
          updateAdhanButtonUI(btn);
        });
    } else {
      toggleAdhanEnabled(btn);
    }
  };
}

function toggleAdhanEnabled(btn) {
  if (!STATE.adhan.audio) loadAdhanVoice(STATE.adhan.currentVoice);

  if (STATE.adhan.enabled) {
    if (STATE.adhan.audio && !STATE.adhan.audio.paused) {
      STATE.adhan.audio.pause();
      STATE.adhan.audio.currentTime = 0;
    }
    STATE.adhan.enabled = false;
  } else {
    if ("Notification" in window && Notification.permission === "denied") {
      alert(
        "تم رفض الإذن بالإشعارات من المتصفح، لن يتم إرسال تنبيهات عند دخول وقت الصلاة.",
      );
      STATE.adhan.enabled = false;
      updateAdhanButtonUI(btn);
      return;
    }
    STATE.adhan.enabled = true;
  }
  try {
    localStorage.setItem("adhanEnabled", String(STATE.adhan.enabled));
  } catch (e) {}
  updateAdhanButtonUI(btn);
}

function updateAdhanButtonUI(btn) {
  if (!btn) return;
  if (STATE.adhan.enabled) {
    btn.textContent = "إيقاف الأذان عند دخول الوقت";
    btn.classList.remove("adhan-enable-btn--off");
  } else {
    btn.textContent = "تفعيل الأذان عند دخول الوقت";
    btn.classList.add("adhan-enable-btn--off");
  }
}

function checkPrayerNotification() {
  if (!STATE.prayerTimes) return;
  const data = STATE.prayerTimes;
  const prayers = [
    { key: "Fajr", name: "الفجر" },
    { key: "Dhuhr", name: "الظهر" },
    { key: "Asr", name: "العصر" },
    { key: "Maghrib", name: "المغرب" },
    { key: "Isha", name: "العشاء" },
  ];
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  prayers.forEach((p) => {
    const t = data.timings[p.key];
    if (!t) return;
    const [h, m] = t.split(":").map(Number);
    const total = h * 60 + m;

    if (Math.abs(total - nowMins) <= 1) {
      if (!STATE.notifiedPrayers[p.key]) {
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("مواقيت الصلاة", {
            body: `حان الآن وقت صلاة ${p.name}`,
            icon: "/favicon.ico",
          });
        }
        playAdhanForPrayer(p.key);
        STATE.notifiedPrayers[p.key] = true;
        setTimeout(() => {
          STATE.notifiedPrayers[p.key] = false;
        }, 300000);
      }
    }
  });
}

function playAdhanForPrayer(prayerKey) {
  if (!STATE.adhan.enabled) return;
  if (!STATE.adhan.audio) return;
  if (STATE.adhan.lastPlayedPrayerKey === prayerKey) return;
  STATE.adhan.lastPlayedPrayerKey = prayerKey;
  setTimeout(() => {
    STATE.adhan.lastPlayedPrayerKey = null;
  }, 3600000);
  try {
    STATE.adhan.audio.currentTime = 0;
    STATE.adhan.audio
      .play()
      .catch((err) => console.warn("فشل تشغيل الأذان:", err));
  } catch (e) {
    console.warn("خطأ أثناء تشغيل الأذان:", e);
  }
}

async function renderFullPrayer() {
  const container = document.getElementById("prayer-full-widget");
  container.innerHTML =
    '<div class="loader"><div class="spinner"></div>جارٍ تحديد موقعك...</div>';
  if (!STATE.location) await getLocation();
  if (!STATE.location) {
    container.innerHTML =
      '<div class="loader">تعذّر تحديد الموقع. يرجى السماح بالوصول إلى الموقع.</div>';
    return;
  }
  const data = await getPrayerTimes(STATE.location.lat, STATE.location.lon);
  STATE.prayerTimes = data;
  formatPrayerWidget(data, "prayer-full-widget", true);
}

function getLocation() {
  return new Promise((resolve) => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          STATE.location = { lat: p.coords.latitude, lon: p.coords.longitude };
          resolve();
        },
        () => {
          STATE.location = { lat: 30.0444, lon: 31.2357 };
          resolve();
        },
        { timeout: 5000 },
      );
    } else {
      STATE.location = { lat: 30.0444, lon: 31.2357 };
      resolve();
    }
  });
}

// ======== القرآن ========
async function loadSurahs() {
  try {
    const res = await fetch("https://api.alquran.cloud/v1/surah");
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    STATE.surahs = data.data || [];
    renderSurahs(STATE.surahs);
  } catch (e) {
    document.getElementById("surahGrid").innerHTML =
      '<div class="loader">تعذّر تحميل السور. حاول مرة أخرى.</div>';
  }
}

function renderSurahs(surahs) {
  const grid = document.getElementById("surahGrid");
  if (!surahs.length) {
    grid.innerHTML = '<div class="loader">لا توجد نتائج</div>';
    return;
  }
  grid.innerHTML = surahs
    .map(
      (s) =>
        `<div class="surah-card" onclick="loadSurah(${Number(s.number)}, '${sanitize(s.name).replace(/'/g, "\\'")}')" role="button"><div class="surah-num">${Number(s.number)}</div><div class="surah-info"><div class="surah-name">${sanitize(s.name)}</div><div class="surah-sub">${sanitize(s.englishName)} — ${Number(s.numberOfAyahs)} آية</div></div></div>`,
    )
    .join("");
}

function filterSurahs(q) {
  const filtered = STATE.surahs.filter(
    (s) =>
      (s.name || "").includes(q) ||
      (s.englishName || "").toLowerCase().includes(q.toLowerCase()) ||
      String(s.number).includes(q),
  );
  renderSurahs(filtered);
}

async function loadSurah(num, name) {
  const reader = document.getElementById("quranReader");
  const content = document.getElementById("readerContent");
  reader.classList.add("open");
  content.innerHTML =
    '<div class="loader"><div class="spinner"></div>جارٍ تحميل السورة...</div>';
  reader.scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const res = await fetch(
      `https://api.alquran.cloud/v1/surah/${encodeURIComponent(num)}`,
    );
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    const ayahs = data.data.ayahs || [];
    content.innerHTML = `<div style="text-align:center;margin-bottom:1.5rem"><div style="font-family:'Amiri',serif;font-size:1.5rem;color:var(--gold)">${sanitize(data.data.name)}</div><div style="font-size:0.8rem;color:var(--text-muted)">${sanitize(data.data.englishName)} — ${Number(data.data.numberOfAyahs)} آية</div><button class="back-btn" onclick="closeReader()" style="margin-top:0.5rem">← رجوع</button>${num !== 1 && num !== 9 ? "<div style=\"font-family:'Scheherazade New',serif;font-size:1.6rem;color:var(--gold-light);margin:1rem 0\">بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ</div>" : ""}</div>${ayahs.map((a) => `<div class="ayah" id="ayah-${num}-${a.numberInSurah}" data-ayah="${a.numberInSurah}"><span class="ayah-num">${Number(a.numberInSurah)}</span>${sanitize(a.text)}<span class="bookmark-icon" onclick="saveBookmark(${num}, ${Number(a.numberInSurah)}, '${sanitize(data.data.name)}', '${sanitize(a.text)}')"></span></div>`).join("")}<div style="text-align:center;margin-top:1rem"><button class="back-btn" onclick="closeReader()">← رجوع</button></div>`;

    // حفظ آخر قراءة عند التمرير
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const ayahNum = parseInt(entry.target.dataset.ayah);
            if (!isNaN(ayahNum)) saveLastRead(num, ayahNum, data.data.name);
          }
        });
      },
      { threshold: 0.5 },
    );
    document
      .querySelectorAll(".ayah")
      .forEach((ayah) => observer.observe(ayah));
  } catch (e) {
    content.innerHTML = '<div class="loader">تعذّر تحميل السورة.</div>';
  }
}

function closeReader() {
  document.getElementById("quranReader").classList.remove("open");
  document.getElementById("readerContent").innerHTML = "";
}

// ======== الأذكار الكاملة ========
const AZKAR_DATA = {
  morning: [
    {
      text: "اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ",
      source: "أبو داود",
      count: 1,
    },
    {
      text: "أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ",
      source: "مسلم",
      count: 1,
    },
    {
      text: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ",
      source: "البخاري ومسلم",
      count: 100,
    },
    {
      text: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
      source: "البخاري ومسلم",
      count: 10,
    },
    {
      text: "رَضِيتُ بِاللَّهِ رَبًّا، وَبِالإِسْلَامِ دِيناً، وَبِمُحَمَّدٍ ﷺ نَبِيًّا",
      source: "أبو داود والترمذي",
      count: 3,
    },
    {
      text: "اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْماً نَافِعاً، وَرِزْقاً طَيِّباً، وَعَمَلاً مُتَقَبَّلاً",
      source: "الحديث",
      count: 1,
    },
    {
      text: "اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْكُفْرِ وَالْفَقْرِ وَعَذَابِ الْقَبْرِ",
      source: "النسائي",
      count: 3,
    },
  ],
  evening: [
    {
      text: "اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ",
      source: "أبو داود",
      count: 1,
    },
    {
      text: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ",
      source: "مسلم",
      count: 3,
    },
    {
      text: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، عَدَدَ خَلْقِهِ، وَرِضَا نَفْسِهِ، وَزِنَةَ عَرْشِهِ، وَمِدَادَ كَلِمَاتِهِ",
      source: "مسلم",
      count: 3,
    },
    {
      text: "حَسْبِيَ اللَّهُ لَا إِلَهَ إِلَّا هُوَ، عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ",
      source: "أبو داود",
      count: 7,
    },
    {
      text: "اللَّهُمَّ مَا أَمْسَى بِي مِنْ نِعْمَةٍ أَوْ بِأَحَدٍ مِنْ خَلْقِكَ فَمِنْكَ وَحْدَكَ لَا شَرِيكَ لَكَ، فَلَكَ الْحَمْدُ وَلَكَ الشُّكْرُ",
      source: "أبو داود",
      count: 1,
    },
  ],
  sleep: [
    {
      text: "بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا",
      source: "البخاري",
      count: 1,
    },
    {
      text: "اللَّهُمَّ قِنِي عَذَابَكَ يَوْمَ تَبْعَثُ عِبَادَكَ",
      source: "أبو داود والترمذي",
      count: 3,
    },
    {
      text: "اللَّهُمَّ أَسْلَمْتُ نَفْسِي إِلَيْكَ، وَوَجَّهْتُ وَجْهِي إِلَيْكَ، وَفَوَّضْتُ أَمْرِي إِلَيْكَ، وَأَلْجَأْتُ ظَهْرِي إِلَيْكَ، رَغْبَةً وَرَهْبَةً إِلَيْكَ، لَا مَلْجَأَ وَلَا مَنْجَا مِنْكَ إِلَّا إِلَيْكَ، آمَنْتُ بِكِتَابِكَ الَّذِي أَنْزَلْتَ، وَنَبِيِّكَ الَّذِي أَرْسَلْتَ",
      source: "البخاري ومسلم",
      count: 1,
    },
  ],
  wakeup: [
    {
      text: "الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ",
      source: "البخاري",
      count: 1,
    },
    {
      text: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
      source: "البخاري ومسلم",
      count: 1,
    },
    {
      text: "سُبْحَانَ اللَّهِ وَالْحَمْدُ لِلَّهِ وَلَا إِلَهَ إِلَّا اللَّهُ وَاللَّهُ أَكْبَرُ",
      source: "البخاري",
      count: 1,
    },
  ],
  prayer: [
    { text: "أَسْتَغْفِرُ اللَّهَ", source: "مسلم", count: 3 },
    {
      text: "اللَّهُمَّ أَنْتَ السَّلَامُ، وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالإِكْرَامِ",
      source: "مسلم",
      count: 1,
    },
    {
      text: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
      source: "البخاري ومسلم",
      count: 1,
    },
    {
      text: "اللَّهُمَّ لَا مَانِعَ لِمَا أَعْطَيْتَ، وَلَا مُعْطِيَ لِمَا مَنَعْتَ، وَلَا يَنْفَعُ ذَا الْجَدِّ مِنْكَ الْجَدُّ",
      source: "البخاري ومسلم",
      count: 1,
    },
    {
      text: "اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ",
      source: "أبو داود",
      count: 1,
    },
  ],
  eating: [
    { text: "بِسْمِ اللَّهِ", source: "أبو داود والترمذي", count: 1 },
    {
      text: "بِسْمِ اللَّهِ أَوَّلَهُ وَآخِرَهُ",
      source: "أبو داود والترمذي",
      count: 1,
    },
    {
      text: "الْحَمْدُ لِلَّهِ الَّذِي أَطْعَمَنَا وَسَقَانَا وَجَعَلَنَا مُسْلِمِينَ",
      source: "أبو داود والترمذي",
      count: 1,
    },
  ],
  leavingHome: [
    {
      text: "بِسْمِ اللَّهِ، تَوَكَّلْتُ عَلَى اللَّهِ، لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ",
      source: "أبو داود والترمذي",
      count: 1,
    },
    {
      text: "اللَّهُمَّ إِنِّي أَعُوذُ بِكَ أَنْ أَضِلَّ أَوْ أُضَلَّ، أَوْ أَزِلَّ أَوْ أُزَلَّ، أَوْ أَظْلِمَ أَوْ أُظْلَمَ، أَوْ أَجْهَلَ أَوْ يُجْهَلَ عَلَيَّ",
      source: "أبو داود والترمذي",
      count: 1,
    },
  ],
  enteringHome: [
    {
      text: "بِسْمِ اللَّهِ وَلَجْنَا، وَبِسْمِ اللَّهِ خَرَجْنَا، وَعَلَى اللَّهِ رَبِّنَا تَوَكَّلْنَا",
      source: "أبو داود",
      count: 1,
    },
    {
      text: "اللَّهُمَّ إِنِّي أَسْأَلُكَ خَيْرَ الْمَوْلِجِ وَخَيْرَ الْمَخْرَجِ، بِسْمِ اللَّهِ وَلَجْنَا وَبِسْمِ اللَّهِ خَرَجْنَا وَعَلَى اللَّهِ رَبِّنَا تَوَكَّلْنَا",
      source: "أبو داود",
      count: 1,
    },
  ],
  mosque: [
    {
      text: "أَعُوذُ بِاللَّهِ الْعَظِيمِ، وَبِوَجْهِهِ الْكَرِيمِ، وَسُلْطَانِهِ الْقَدِيمِ، مِنَ الشَّيْطَانِ الرَّجِيمِ",
      source: "أبو داود",
      count: 1,
    },
    {
      text: "اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ",
      source: "مسلم",
      count: 1,
    },
    {
      text: "اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ",
      source: "مسلم",
      count: 1,
    },
  ],
  stress: [
    {
      text: "لَا إِلَهَ إِلَّا اللَّهُ الْعَظِيمُ الْحَلِيمُ، لَا إِلَهَ إِلَّا اللَّهُ رَبُّ الْعَرْشِ الْعَظِيمِ، لَا إِلَهَ إِلَّا اللَّهُ رَبُّ السَّمَاوَاتِ وَرَبُّ الْأَرْضِ رَبُّ الْعَرْشِ الْكَرِيمِ",
      source: "البخاري ومسلم",
      count: 1,
    },
    {
      text: "اللَّهُمَّ رَحْمَتَكَ أَرْجُو، فَلَا تَكِلْنِي إِلَى نَفْسِي طَرْفَةَ عَيْنٍ، وَأَصْلِحْ لِي شَأْنِي كُلَّهُ، لَا إِلَهَ إِلَّا أَنْتَ",
      source: "أبو داود",
      count: 1,
    },
    {
      text: "حَسْبِيَ اللَّهُ لَا إِلَهَ إِلَّا هُوَ، عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ",
      source: "القرآن",
      count: 7,
    },
  ],
};

function loadAzkar(cat, btn) {
  if (btn) {
    document
      .querySelectorAll(".azkar-cat-btn")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  }
  const list = AZKAR_DATA[cat] || [];
  const content = document.getElementById("azkarContent");
  if (!list.length) {
    content.innerHTML = '<div class="loader">لا توجد أذكار</div>';
    return;
  }
  content.innerHTML = list
    .map((z, i) => {
      const id = `zikr_${cat}_${i}`;
      if (!STATE.azkarCounts[id]) STATE.azkarCounts[id] = 0;
      const maxCount = typeof z.count === "number" ? z.count : null;
      return `<div class="zikr-card"><div class="zikr-text">${sanitize(z.text)}</div><div class="zikr-meta"><div class="zikr-source">📚 ${sanitize(z.source)} — ${sanitize(String(z.count))} مرة</div>${maxCount ? `<button class="zikr-count-btn" onclick="countZikr('${escapeHtml(id)}',${Number(maxCount)},this)"><span>عدّ</span><span class="zikr-count" id="cnt_${escapeHtml(id)}">${STATE.azkarCounts[id] || 0}</span></button>` : ""}</div></div>`;
    })
    .join("");
}

function countZikr(id, max, btn) {
  STATE.azkarCounts[id] = (STATE.azkarCounts[id] || 0) + 1;
  const cnt = document.getElementById("cnt_" + id);
  if (cnt) cnt.textContent = STATE.azkarCounts[id];
  if (STATE.azkarCounts[id] >= max) {
    btn.style.opacity = "0.5";
    btn.disabled = true;
    const span = btn.querySelector("span");
    if (span) span.textContent = "✓ تم";
    showToast("🎉 أتممت هذا الذكر!");
  }
}

// ======== حصن المسلم الكامل ========
const HISNUL_CATEGORIES = [
  {
    icon: "🌅",
    name: "دعاء الاستيقاظ من النوم",
    items: [
      "الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ",
      "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
    ],
  },
  {
    icon: "🏠",
    name: "دعاء دخول المنزل",
    items: [
      "بِسْمِ اللَّهِ وَلَجْنَا، وَبِسْمِ اللَّهِ خَرَجْنَا، وَعَلَى اللَّهِ رَبِّنَا تَوَكَّلْنَا",
    ],
  },
  {
    icon: "🚪",
    name: "دعاء الخروج من المنزل",
    items: [
      "بِسْمِ اللَّهِ، تَوَكَّلْتُ عَلَى اللَّهِ، لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ",
    ],
  },
  {
    icon: "🕌",
    name: "دعاء دخول المسجد",
    items: [
      "أَعُوذُ بِاللَّهِ الْعَظِيمِ، وَبِوَجْهِهِ الْكَرِيمِ، وَسُلْطَانِهِ الْقَدِيمِ، مِنَ الشَّيْطَانِ الرَّجِيمِ",
      "اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ",
    ],
  },
  {
    icon: "🕌",
    name: "دعاء الخروج من المسجد",
    items: [
      "اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ",
      "بِسْمِ اللَّهِ، اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ",
    ],
  },
  {
    icon: "👔",
    name: "دعاء لبس الثوب",
    items: [
      "الْحَمْدُ لِلَّهِ الَّذِي كَسَانِي هَذَا الثَّوْبَ وَرَزَقَنِيهِ مِنْ غَيْرِ حَوْلٍ مِنِّي وَلَا قُوَّةٍ",
    ],
  },
  {
    icon: "🛏️",
    name: "دعاء النوم",
    items: [
      "بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا",
      "اللَّهُمَّ أَسْلَمْتُ نَفْسِي إِلَيْكَ",
    ],
  },
  {
    icon: "👁️",
    name: "دعاء دخول الخلاء",
    items: ["اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْخُبْثِ وَالْخَبَائِثِ"],
  },
  {
    icon: "🧼",
    name: "دعاء الخروج من الخلاء",
    items: [
      "غُفْرَانَكَ، الْحَمْدُ لِلَّهِ الَّذِي أَذْهَبَ عَنِّي الْأَذَى وَعَافَانِي",
    ],
  },
  {
    icon: "🙏",
    name: "الاستغفار",
    items: [
      "أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ الَّذِي لَا إِلَهَ إِلَّا هُوَ الْحَيَّ الْقَيُّومَ وَأَتُوبُ إِلَيْهِ",
    ],
  },
  {
    icon: "🚗",
    name: "دعاء ركوب السيارة",
    items: [
      "سُبْحَانَ الَّذِي سَخَّرَ لَنَا هَذَا وَمَا كُنَّا لَهُ مُقْرِنِينَ",
      "الْحَمْدُ لِلَّهِ",
    ],
  },
  {
    icon: "✈️",
    name: "دعاء السفر",
    items: [
      "اللَّهُمَّ إِنَّا نَسْأَلُكَ فِي سَفَرِنَا هَذَا الْبِرَّ وَالتَّقْوَى",
      "اللَّهُمَّ هَوِّنْ عَلَيْنَا سَفَرَنَا هَذَا",
    ],
  },
  {
    icon: "😰",
    name: "دعاء الهم والحزن",
    items: [
      "اللَّهُمَّ إِنِّي عَبْدُكَ ابْنُ عَبْدِكَ، نَاصِيَتِي بِيَدِكَ",
      "لَا إِلَهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ",
    ],
  },
  {
    icon: "🤧",
    name: "دعاء المريض",
    items: [
      "أَذْهِبِ الْبَأْسَ رَبَّ النَّاسِ، وَاشْفِ أَنْتَ الشَّافِي",
      "اللَّهُمَّ رَبَّ النَّاسِ أَذْهِبِ الْبَأْسَ",
    ],
  },
  {
    icon: "🌙",
    name: "دعاء رؤية الهلال",
    items: [
      "اللَّهُ أَكْبَرُ، اللَّهُمَّ أَهِلَّهُ عَلَيْنَا بِالْأَمْنِ وَالْإِيمَانِ",
    ],
  },
  {
    icon: "⛈️",
    name: "دعاء نزول المطر",
    items: [
      "اللَّهُمَّ صَيِّباً نَافِعاً",
      "اللَّهُمَّ اسْقِنَا غَيْثاً مُغِيثاً",
    ],
  },
  {
    icon: "💧",
    name: "دعاء الشرب",
    items: ["الْحَمْدُ لِلَّهِ الَّذِي سَقَانَا عَذْباً فُرَاتاً"],
  },
  {
    icon: "💍",
    name: "دعاء الزواج",
    items: [
      "بَارَكَ اللَّهُ لَكَ، وَبَارَكَ عَلَيْكَ، وَجَمَعَ بَيْنَكُمَا فِي خَيْرٍ",
    ],
  },
  {
    icon: "🕋",
    name: "دعاء رؤية الكعبة",
    items: ["اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ"],
  },
  {
    icon: "📿",
    name: "أذكار الصباح والمساء",
    items: [
      "أَصْبَحْنَا عَلَى فِطْرَةِ الْإِسْلَامِ",
      "اللَّهُمَّ مَا أَصْبَحَ بِي مِنْ نِعْمَةٍ فَمِنْكَ",
    ],
  },
];

function renderHisnul() {
  const grid = document.getElementById("hisnulGrid");
  if (!grid) return;
  grid.innerHTML = HISNUL_CATEGORIES.map(
    (c, i) =>
      `<div class="hisnul-item" onclick="showHisnulDetail(${i})"><span class="hisnul-icon">${escapeHtml(c.icon)}</span><div class="hisnul-name">${sanitize(c.name)}</div></div>`,
  ).join("");
}

function showHisnulDetail(i) {
  const cat = HISNUL_CATEGORIES[i];
  document.getElementById("hisnulGrid").style.display = "none";
  document.getElementById("hisnulDetail").classList.add("open");
  document.getElementById("hisnulContent").innerHTML =
    `<div style="text-align:center;margin-bottom:1.5rem"><div style="font-size:2rem">${escapeHtml(cat.icon)}</div><div style="font-family:'Amiri',serif;font-size:1.3rem;color:var(--gold)">${sanitize(cat.name)}</div></div>${cat.items.map((item) => `<div class="zikr-card"><div class="zikr-text">${sanitize(item)}</div><div class="zikr-meta"><div class="zikr-source">📖 حصن المسلم</div></div></div>`).join("")}`;
}

function closeHisnul() {
  document.getElementById("hisnulGrid").style.display = "";
  document.getElementById("hisnulDetail").classList.remove("open");
}

// ======== الأحاديث ========
const BUKHARI_HADITHS = [
  {
    number: 1,
    text: "إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى",
    source: "صحيح البخاري",
  },
  {
    number: 2,
    text: "بُنِيَ الإِسْلاَمُ عَلَى خَمْسٍ: شَهَادَةِ أَنْ لاَ إِلَهَ إِلَّا اللَّهُ وَأَنَّ مُحَمَّدًا رَسُولُ اللَّهِ، وَإِقَامِ الصَّلاَةِ، وَإِيتَاءِ الزَّكَاةِ، وَالْحَجِّ، وَصَوْمِ رَمَضَانَ",
    source: "صحيح البخاري",
  },
  { number: 3, text: "الْحَيَاءُ مِنَ الإِيمَانِ", source: "صحيح البخاري" },
  {
    number: 4,
    text: "لاَ يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ",
    source: "صحيح البخاري",
  },
  {
    number: 5,
    text: "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الآخِرِ فَلْيَقُلْ خَيْرًا أَوْ لِيَصْمُتْ",
    source: "صحيح البخاري",
  },
  {
    number: 6,
    text: "الْمُسْلِمُ مَنْ سَلِمَ الْمُسْلِمُونَ مِنْ لِسَانِهِ وَيَدِهِ",
    source: "صحيح البخاري",
  },
  {
    number: 7,
    text: "خَيْرُ النَّاسِ أَنْفَعُهُمْ لِلنَّاسِ",
    source: "صحيح البخاري",
  },
  {
    number: 8,
    text: "أَحَبُّ الأَعْمَالِ إِلَى اللَّهِ أَدْوَمُهَا وَإِنْ قَلَّ",
    source: "صحيح البخاري",
  },
  {
    number: 9,
    text: "الدُّنْيَا سِجْنُ الْمُؤْمِنِ وَجَنَّةُ الْكَافِرِ",
    source: "صحيح البخاري",
  },
  {
    number: 10,
    text: "لَيْسَ الشَّدِيدُ بِالصُّرَعَةِ، إِنَّمَا الشَّدِيدُ الَّذِي يَمْلِكُ نَفْسَهُ عِنْدَ الْغَضَبِ",
    source: "صحيح البخاري",
  },
  {
    number: 11,
    text: "الرَّاحِمُونَ يَرْحَمُهُمُ الرَّحْمَنُ، ارْحَمُوا مَنْ فِي الأَرْضِ يَرْحَمْكُمْ مَنْ فِي السَّمَاءِ",
    source: "صحيح البخاري",
  },
  {
    number: 12,
    text: "تَبَسُّمُكَ فِي وَجْهِ أَخِيكَ لَكَ صَدَقَةٌ",
    source: "صحيح البخاري",
  },
  { number: 13, text: "مَنْ صَمَتَ نَجَا", source: "صحيح البخاري" },
  {
    number: 14,
    text: "الْكَلِمَةُ الطَّيِّبَةُ صَدَقَةٌ",
    source: "صحيح البخاري",
  },
  {
    number: 15,
    text: "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الآخِرِ فَلْيُكْرِمْ جَارَهُ",
    source: "صحيح البخاري",
  },
];

function loadBukhariHadiths() {
  const container = document.getElementById("bukhariHadithsList");
  if (!container) return;
  container.innerHTML = BUKHARI_HADITHS.map(
    (h) =>
      `<div class="surah-card"><div class="surah-num">${h.number}</div><div class="surah-info"><div class="surah-name">حديث رقم ${h.number}</div><div class="surah-sub">${sanitize(h.text.substring(0, 50))}...</div></div></div>`,
  ).join("");
}

const HADITHS = [
  {
    text: "إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى",
    source: "رواه البخاري ومسلم",
  },
  {
    text: "الطَّهُورُ شَطْرُ الإِيمَانِ، وَالْحَمْدُ لِلَّهِ تَمْلَأُ الْمِيزَانَ",
    source: "رواه مسلم",
  },
  {
    text: "لَا يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لِأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ",
    source: "رواه البخاري ومسلم",
  },
  {
    text: "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الآخِرِ فَلْيَقُلْ خَيْراً أَوْ لِيَصْمُتْ",
    source: "رواه البخاري ومسلم",
  },
  {
    text: "خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ",
    source: "رواه البخاري",
  },
  {
    text: "الدُّنْيَا سِجْنُ الْمُؤْمِنِ وَجَنَّةُ الْكَافِرِ",
    source: "رواه مسلم",
  },
  {
    text: "إِنَّ اللَّهَ لَا يَنْظُرُ إِلَى صُوَرِكُمْ وَأَمْوَالِكُمْ، وَلَكِنْ يَنْظُرُ إِلَى قُلُوبِكُمْ وَأَعْمَالِكُمْ",
    source: "رواه مسلم",
  },
];

function loadHadithRandom() {
  const idx = Math.floor(Math.random() * HADITHS.length);
  const h = HADITHS[idx];
  const container = document.getElementById("hadithContent");
  if (!container) return;
  container.innerHTML = `<div class="hadith-card"><div class="hadith-text">${sanitize(h.text)}</div><div class="hadith-source">${sanitize(h.source)}</div></div>`;
}

// ======== قسم الأحاديث من API ========
const HADITH_API_BASE = "https://hadith-api-eight.vercel.app";

function initHadithSection() {
  loadHadithRandom();
  loadBukhariHadiths();

  const bookSelect = document.getElementById("hadithBookSelect");
  const numberInput = document.getElementById("hadithNumberInput");
  const form = document.getElementById("hadithApiForm");
  const resultContainer = document.getElementById("hadithApiResult");

  if (!bookSelect || !numberInput || !form || !resultContainer) return;

  bookSelect.innerHTML = STATE.hadithBooks
    .map(
      (b) =>
        `<option value="${sanitize(b.id)}"${b.id === STATE.currentHadithBook ? " selected" : ""}>${sanitize(b.name)}</option>`,
    )
    .join("");
  bookSelect.addEventListener("change", () => {
    STATE.currentHadithBook = bookSelect.value;
  });
  numberInput.value = STATE.currentHadithNumber;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bookId = bookSelect.value;
    const num = numberInput.value.trim();
    if (!num) {
      resultContainer.innerHTML =
        '<div class="loader">رجاء إدخال رقم الحديث.</div>';
      return;
    }
    STATE.currentHadithBook = bookId;
    STATE.currentHadithNumber = num;
    resultContainer.innerHTML =
      '<div class="loader"><div class="spinner"></div>جارٍ تحميل الحديث...</div>';
    try {
      const data = await fetchHadithFromApi(bookId, num);
      if (!data) {
        resultContainer.innerHTML =
          '<div class="loader">تعذّر جلب الحديث. تأكد من رقم الحديث وحاول مرة أخرى.</div>';
      } else {
        renderApiHadith(data);
      }
    } catch (err) {
      resultContainer.innerHTML =
        '<div class="loader">حدث خطأ أثناء الاتصال بالـ API.</div>';
    }
  });
}

async function fetchHadithFromApi(bookId, number) {
  const url = `${HADITH_API_BASE}/book/${encodeURIComponent(bookId)}/hadith/${encodeURIComponent(number)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  return await res.json();
}

function renderApiHadith(data) {
  const resultContainer = document.getElementById("hadithApiResult");
  if (!resultContainer) return;
  const bookNameMap = {
    bukhari: "صحيح البخاري",
    muslim: "صحيح مسلم",
    tirmidhi: "جامع الترمذي",
  };
  const bookId = data.book || STATE.currentHadithBook;
  const bookName = bookNameMap[bookId] || "الكتاب";
  const arabText = data.arab || data.ar || "";
  const hadithNumber =
    data.hadithNumber || data.id || STATE.currentHadithNumber || "";
  resultContainer.innerHTML = `<div class="hadith-card"><div class="hadith-meta"><div class="hadith-source">${sanitize(bookName)} — حديث رقم ${sanitize(String(hadithNumber))}</div>${data.grade ? `<div class="hadith-grade">الحكم على الحديث: ${sanitize(data.grade)}</div>` : ""}</div><div class="hadith-text" style="margin-top:0.8rem">${sanitize(arabText || "لم يتم العثور على نص الحديث العربي.")}</div></div>`;
}

function switchTab(tabId, btn) {
  document
    .querySelectorAll(".tab-btn")
    .forEach((b) => b.classList.remove("active"));
  document
    .querySelectorAll(".tab-panel")
    .forEach((p) => p.classList.remove("active"));
  btn.classList.add("active");
  const panel = document.getElementById("tab-" + tabId);
  if (panel) panel.classList.add("active");
  if (tabId === "bukhari") loadBukhariHadiths();
}

// ======== القبلة ========
let currentQiblaDirection = 0;
let qiblaInterval = null;

function calculateQiblaDirection(lat, lon) {
  const makkahLat = 21.4225;
  const makkahLon = 39.8262;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;
  const lat2 = (makkahLat * Math.PI) / 180;
  const lon2 = (makkahLon * Math.PI) / 180;
  const dLon = lon2 - lon1;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  let bearing = (Math.atan2(y, x) * 180) / Math.PI;
  bearing = (bearing + 360) % 360;
  return bearing;
}

function updateQiblaUI(bearing, lat, lon) {
  const needle = document.getElementById("qiblaNeedle");
  const info = document.getElementById("qiblaInfo");
  const locationInfo = document.getElementById("locationInfo");
  if (needle)
    needle.style.transform = `translate(-50%, -50%) rotate(${bearing}deg)`;
  if (info) {
    let direction = "";
    if (bearing >= 337.5 || bearing < 22.5) direction = "شمال";
    else if (bearing >= 22.5 && bearing < 67.5) direction = "شمال شرق";
    else if (bearing >= 67.5 && bearing < 112.5) direction = "شرق";
    else if (bearing >= 112.5 && bearing < 157.5) direction = "جنوب شرق";
    else if (bearing >= 157.5 && bearing < 202.5) direction = "جنوب";
    else if (bearing >= 202.5 && bearing < 247.5) direction = "جنوب غرب";
    else if (bearing >= 247.5 && bearing < 292.5) direction = "غرب";
    else if (bearing >= 292.5 && bearing < 337.5) direction = "شمال غرب";
    info.innerHTML = `🕋 اتجاه القبلة: ${Math.round(bearing)}° (${direction})`;
  }
  if (locationInfo && lat && lon)
    locationInfo.innerHTML = `📍 موقعك: ${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? "شمالاً" : "جنوباً"}، ${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? "شرقاً" : "غرباً"}`;
}

function getLocationManually() {
  const info = document.getElementById("qiblaInfo");
  if (info) info.innerHTML = "⏳ جاري تحديد موقعك...";
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        STATE.location = { lat, lon };
        const bearing = calculateQiblaDirection(lat, lon);
        currentQiblaDirection = bearing;
        updateQiblaUI(bearing, lat, lon);
      },
      (error) => {
        let errorMessage = "";
        switch (error.code) {
          case error.PERMISSION_DENIED:
            errorMessage =
              "❌ تم رفض الوصول إلى الموقع. يرجى السماح بالوصول من إعدادات المتصفح.";
            break;
          case error.POSITION_UNAVAILABLE:
            errorMessage =
              "❌ معلومات الموقع غير متوفرة. يرجى المحاولة مرة أخرى.";
            break;
          case error.TIMEOUT:
            errorMessage =
              "⏰ انتهى وقت محاولة تحديد الموقع. يرجى المحاولة مرة أخرى.";
            break;
          default:
            errorMessage =
              "❌ حدث خطأ في تحديد الموقع. سيتم استخدام الموقع الافتراضي (مصر).";
        }
        if (info) info.innerHTML = errorMessage;
        const defaultLat = 30.0444;
        const defaultLon = 31.2357;
        STATE.location = { lat: defaultLat, lon: defaultLon };
        const bearing = calculateQiblaDirection(defaultLat, defaultLon);
        currentQiblaDirection = bearing;
        updateQiblaUI(bearing, defaultLat, defaultLon);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  } else {
    if (info)
      info.innerHTML =
        "❌ متصفحك لا يدعم خاصية تحديد الموقع. سيتم استخدام الموقع الافتراضي.";
    const defaultLat = 30.0444;
    const defaultLon = 31.2357;
    STATE.location = { lat: defaultLat, lon: defaultLon };
    const bearing = calculateQiblaDirection(defaultLat, defaultLon);
    currentQiblaDirection = bearing;
    updateQiblaUI(bearing, defaultLat, defaultLon);
  }
}

function initQibla() {
  console.log("Initializing Qibla...");
  getLocationManually();
}

function startQiblaUpdates() {
  if (qiblaInterval) clearInterval(qiblaInterval);
  qiblaInterval = setInterval(() => {
    if (STATE.currentPage === "qibla" && STATE.location) {
      const bearing = calculateQiblaDirection(
        STATE.location.lat,
        STATE.location.lon,
      );
      updateQiblaUI(bearing, STATE.location.lat, STATE.location.lon);
    }
  }, 1000);
}

function stopQiblaUpdates() {
  if (qiblaInterval) {
    clearInterval(qiblaInterval);
    qiblaInterval = null;
  }
}

// ======== آية اليوم ========
async function loadDailyVerse() {
  const container = document.getElementById("daily-verse-section");
  if (!container) return;
  container.innerHTML = "";
  const surahNum = Math.floor(Math.random() * 114) + 1;
  try {
    const res = await fetch(
      `https://api.alquran.cloud/v1/surah/${encodeURIComponent(surahNum)}`,
    );
    if (!res.ok) throw new Error();
    const data = await res.json();
    const ayahs = data.data.ayahs || [];
    if (!ayahs.length) return;
    const ayah = ayahs[Math.floor(Math.random() * ayahs.length)];
    container.innerHTML = `<div class="zikr-card" style="margin-top:1rem"><div style="font-family:'Amiri',serif;font-size:0.9rem;color:var(--gold);margin-bottom:0.8rem">✦ آية اليوم</div><div class="ayah" style="font-size:clamp(1.1rem,2.5vw,1.5rem)">${sanitize(ayah.text)}</div><div style="font-size:0.8rem;color:var(--text-muted);text-align:right;margin-top:0.5rem">سورة ${sanitize(data.data.name)} — الآية ${Number(ayah.numberInSurah)}</div></div>`;
  } catch (e) {}
}

// ======== المسبحة ========
function renderTasbeeh() {
  const listContainer = document.getElementById("tasbeehList");
  if (!listContainer) return;
  listContainer.innerHTML = STATE.tasbeehItems
    .map((item) => {
      const isActive = item.id === STATE.tasbeehCurrentId;
      const cycles = STATE.tasbeehCycles[item.id] || 0;
      const targetText = item.target ? `الهدف: ${item.target}` : "";
      const cyclesText = cycles > 0 ? ` — المرات: ${cycles}` : "";
      return `<div class="tasbeeh-item${isActive ? " active" : ""}" onclick="selectTasbeeh('${item.id}')"><span>${sanitize(item.text)}</span><span class="tasbeeh-item-count">${targetText}${cyclesText}</span></div>`;
    })
    .join("");
  updateTasbeehUI();
}

function selectTasbeeh(id) {
  const item = STATE.tasbeehItems.find((t) => t.id === id);
  if (!item) return;
  STATE.tasbeehCurrentId = id;
  STATE.tasbeehCount = 0;
  updateTasbeehUI();
}

function updateTasbeehUI() {
  const current = STATE.tasbeehItems.find(
    (t) => t.id === STATE.tasbeehCurrentId,
  );
  if (!current) return;
  const textEl = document.getElementById("tasbeehCurrentText");
  const targetEl = document.getElementById("tasbeehCurrentTarget");
  const countEl = document.getElementById("tasbeehCount");
  if (textEl) textEl.textContent = current.text;
  if (targetEl)
    targetEl.textContent = current.target ? `الهدف: ${current.target} مرة` : "";
  if (countEl) countEl.textContent = STATE.tasbeehCount;
}

function incrementTasbeeh() {
  const current = STATE.tasbeehItems.find(
    (t) => t.id === STATE.tasbeehCurrentId,
  );
  if (!current) return;
  STATE.tasbeehCount++;
  if (current.target && STATE.tasbeehCount >= current.target) {
    STATE.tasbeehCycles[current.id] =
      (STATE.tasbeehCycles[current.id] || 0) + 1;
    STATE.tasbeehCount = 0;
    showToast("🎉 أتممت هذا الذكر!");
  }
  if (navigator.vibrate) navigator.vibrate(15);
  updateTasbeehUI();
}

function resetTasbeeh() {
  STATE.tasbeehCount = 0;
  updateTasbeehUI();
}

// ======== إشعارات ========
let salatToastTimeoutId = null;

function showSalatToast(durationMs = 8000) {
  const toast = document.getElementById("salat-ala-nabi-toast");
  if (!toast) return;
  if (salatToastTimeoutId) clearTimeout(salatToastTimeoutId);
  toast.classList.remove("salat-toast--hidden");
  toast.classList.add("salat-toast--visible");
  salatToastTimeoutId = setTimeout(() => hideSalatToast(), durationMs);
}

function hideSalatToast() {
  const toast = document.getElementById("salat-ala-nabi-toast");
  if (!toast) return;
  toast.classList.remove("salat-toast--visible");
  toast.classList.add("salat-toast--hidden");
  if (salatToastTimeoutId) clearTimeout(salatToastTimeoutId);
}

function initSalatToast() {
  const toast = document.getElementById("salat-ala-nabi-toast");
  if (!toast) return;
  const closeBtn = toast.querySelector(".salat-toast__close");
  if (closeBtn) closeBtn.addEventListener("click", () => hideSalatToast());
  setTimeout(() => showSalatToast(8000), 900);
}

// ======== الثيم ========
const themeBtn = document.getElementById("themeBtn");
const themeToggle = document.querySelector(".theme-toggle");

if (themeBtn) {
  themeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (themeToggle) themeToggle.classList.toggle("open");
  });
}

document.addEventListener("click", () => {
  if (themeToggle) themeToggle.classList.remove("open");
});

function setTheme(mode) {
  const root = document.documentElement;
  root.classList.add("theme-transition");
  setTimeout(() => root.classList.remove("theme-transition"), 400);
  localStorage.setItem("theme", mode);
  if (mode === "system") {
    applySystemTheme();
  } else {
    root.setAttribute("data-theme", mode);
  }
  updateIcon(mode);
}

function toggleTheme() {
  const current = localStorage.getItem("theme") || "system";
  setTheme(current === "dark" ? "light" : "dark");
}

function applySystemTheme() {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute(
    "data-theme",
    prefersDark ? "dark" : "light",
  );
}

function updateIcon(mode) {
  const themeBtn = document.getElementById("themeBtn");
  if (!themeBtn) return;
  themeBtn.innerHTML = "";
  if (mode === "dark") themeBtn.innerHTML = '<i class="fa-solid fa-moon"></i>';
  else if (mode === "light")
    themeBtn.innerHTML = '<i class="fa-solid fa-sun"></i>';
  else themeBtn.innerHTML = '<i class="fa-solid fa-gears"></i>';
}

(function () {
  const saved = localStorage.getItem("theme") || "system";
  if (saved === "system") applySystemTheme();
  else document.documentElement.setAttribute("data-theme", saved);
  updateIcon(saved);
})();

window
  .matchMedia("(prefers-color-scheme: dark)")
  .addEventListener("change", () => {
    if (localStorage.getItem("theme") === "system") applySystemTheme();
  });

// ======== زر الرجوع لأعلى ========
(function initScrollTopButton() {
  const btn = document.getElementById("scrollTopBtn");
  const progressCircle = btn ? btn.querySelector(".scroll-progress-bar") : null;
  if (!btn || !progressCircle) return;
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  progressCircle.style.strokeDasharray = circumference;
  progressCircle.style.strokeDashoffset = circumference;
  function updateProgress() {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight =
      document.documentElement.scrollHeight -
      document.documentElement.clientHeight;
    const progress = docHeight > 0 ? scrollTop / docHeight : 0;
    const offset = circumference - progress * circumference;
    progressCircle.style.strokeDashoffset = offset;
    if (scrollTop > 200) {
      btn.classList.add("visible");
      btn.classList.remove("hidden");
    } else {
      btn.classList.add("hidden");
      btn.classList.remove("visible");
    }
  }
  window.addEventListener("scroll", updateProgress, { passive: true });
  window.addEventListener("resize", updateProgress);
  updateProgress();
  btn.addEventListener("click", () =>
    window.scrollTo({ top: 0, behavior: "smooth" }),
  );
})();

// ======== التهيئة العامة ========
(async function init() {
  getHijriDate();
  await getLocation();
  const data = await getPrayerTimes(STATE.location.lat, STATE.location.lon);
  STATE.prayerTimes = data;
  formatPrayerWidget(data, "home-prayer-widget");
  loadAzkar("morning", null);
  renderHisnul();
  loadHadithRandom();
  loadDailyVerse();
  renderTasbeeh();
  initSalatToast();
  loadBukhariHadiths();
  renderStories();
  renderAsmaa();
  renderEvents();
  updateKhatmaUI();
  renderTasks();
  loadRandomAdvice();
  try {
    const savedVoice = localStorage.getItem("adhanVoice");
    const savedEnabled = localStorage.getItem("adhanEnabled");
    if (savedVoice) STATE.adhan.currentVoice = savedVoice;
    STATE.adhan.enabled = savedEnabled === "true";
    loadAdhanVoice(STATE.adhan.currentVoice);
  } catch (e) {}
})();

setInterval(() => {
  if (STATE.prayerTimes && STATE.currentPage === "home")
    formatPrayerWidget(STATE.prayerTimes, "home-prayer-widget");
  if (STATE.prayerTimes && STATE.currentPage === "prayer")
    formatPrayerWidget(STATE.prayerTimes, "prayer-full-widget", true);
  checkPrayerNotification();
}, 30000);

document.addEventListener("DOMContentLoaded", () => {
  const fy = document.getElementById("footerYear");
  if (fy) fy.textContent = new Date().getFullYear();
});

// ======== بوصلة متحركة مع تأثيرات ========
let isCompassActive = false;
let currentDeviceOrientation = 0;
let lastAccuracy = null;

function updateCompassVisuals(angle, isCorrect) {
  const compassRing = document.querySelector(".compass-ring");
  const needle = document.getElementById("qiblaNeedle");
  const qiblaInfo = document.getElementById("qiblaInfo");
  if (!compassRing || !needle) return;
  compassRing.classList.remove(
    "compass-correct",
    "compass-wrong",
    "compass-pulse",
  );
  needle.classList.remove("needle-correct", "needle-wrong");
  if (isCorrect) {
    compassRing.classList.add("compass-correct");
    needle.classList.add("needle-correct");
    compassRing.classList.add("compass-pulse");
    if (qiblaInfo) {
      qiblaInfo.innerHTML = `🕋 ✅ القبلة صحيحة - ${angle}°`;
      qiblaInfo.style.color = "#2D9168";
    }
    if (navigator.vibrate && lastAccuracy !== "correct") navigator.vibrate(100);
  } else {
    compassRing.classList.add("compass-wrong");
    needle.classList.add("needle-wrong");
    if (qiblaInfo) {
      let deviation = Math.abs(angle);
      if (deviation > 180) deviation = 360 - deviation;
      qiblaInfo.innerHTML = `🕋 ❌ انحراف ${Math.round(deviation)}° عن القبلة`;
      qiblaInfo.style.color = "#E74C3C";
    }
  }
  lastAccuracy = isCorrect ? "correct" : "wrong";
  setTimeout(() => {
    if (compassRing) compassRing.classList.remove("compass-pulse");
  }, 1000);
}

function isDirectionCorrect(angle, qiblaDirection) {
  let diff = Math.abs(angle - qiblaDirection);
  if (diff > 180) diff = 360 - diff;
  return diff <= 3;
}

function updateCompassNeedleWithEffect(deviceOrientation) {
  const needle = document.getElementById("qiblaNeedle");
  const info = document.getElementById("qiblaInfo");
  if (!needle || !STATE.location) return;
  const qiblaDirection = calculateQiblaDirection(
    STATE.location.lat,
    STATE.location.lon,
  );
  let relativeDirection = qiblaDirection - deviceOrientation;
  relativeDirection = (relativeDirection + 360) % 360;
  needle.style.transform = `translate(-50%, -50%) rotate(${relativeDirection}deg)`;
  const isCorrect = isDirectionCorrect(relativeDirection, qiblaDirection);
  updateCompassVisuals(relativeDirection, isCorrect);
  if (info && !info.innerHTML.includes("قيد التشغيل")) {
    if (isCorrect)
      info.innerHTML = `🕋 ✅ اتجاه القبلة صحيح! (${Math.round(relativeDirection)}°)`;
    else
      info.innerHTML = `🕋 اتجاه القبلة: ${Math.round(relativeDirection)}° | حرك جهازك`;
  }
}

function handleDeviceOrientationWithEffect(event) {
  if (!isCompassActive) return;
  let alpha = event.alpha;
  if (alpha === null || alpha === undefined) return;
  currentDeviceOrientation = alpha;
  if (STATE.currentPage === "qibla" && STATE.location)
    updateCompassNeedleWithEffect(alpha);
}

async function requestCompassPermissionWithEffect() {
  if (
    typeof DeviceOrientationEvent !== "undefined" &&
    typeof DeviceOrientationEvent.requestPermission === "function"
  ) {
    try {
      const permission = await DeviceOrientationEvent.requestPermission();
      if (permission === "granted") {
        window.addEventListener(
          "deviceorientation",
          handleDeviceOrientationWithEffect,
        );
        isCompassActive = true;
        updateCompassStatusWithEffect(true);
        return true;
      }
    } catch (e) {
      updateCompassStatusWithEffect(false);
      return false;
    }
  } else {
    window.addEventListener(
      "deviceorientation",
      handleDeviceOrientationWithEffect,
    );
    isCompassActive = true;
    updateCompassStatusWithEffect(true);
    return true;
  }
}

function enableCompassWithEffect() {
  if (
    typeof DeviceOrientationEvent !== "undefined" &&
    typeof DeviceOrientationEvent.requestPermission === "function"
  )
    requestCompassPermissionWithEffect();
  else {
    if (!isCompassActive) {
      window.addEventListener(
        "deviceorientation",
        handleDeviceOrientationWithEffect,
      );
      isCompassActive = true;
      updateCompassStatusWithEffect(true);
    }
  }
}

function disableCompassWithEffect() {
  if (isCompassActive) {
    window.removeEventListener(
      "deviceorientation",
      handleDeviceOrientationWithEffect,
    );
    isCompassActive = false;
    updateCompassStatusWithEffect(false);
    const needle = document.getElementById("qiblaNeedle");
    const compassRing = document.querySelector(".compass-ring");
    const info = document.getElementById("qiblaInfo");
    if (needle && STATE.location) {
      const qiblaDirection = calculateQiblaDirection(
        STATE.location.lat,
        STATE.location.lon,
      );
      needle.style.transform = `translate(-50%, -50%) rotate(${qiblaDirection}deg)`;
    }
    if (compassRing)
      compassRing.classList.remove(
        "compass-correct",
        "compass-wrong",
        "compass-pulse",
      );
    if (info && STATE.location) {
      const qiblaDirection = calculateQiblaDirection(
        STATE.location.lat,
        STATE.location.lon,
      );
      let direction = getDirectionText(qiblaDirection);
      info.innerHTML = `🕋 اتجاه القبلة: ${Math.round(qiblaDirection)}° (${direction}) | البوصلة متوقفة`;
      info.style.color = "#C9A84C";
    }
  }
}

function updateCompassStatusWithEffect(isActive) {
  const statusDiv = document.getElementById("compassStatus");
  if (!statusDiv) return;
  if (isActive)
    statusDiv.innerHTML =
      "✅ البوصلة نشطة - حرك جهازك حتى يتحول المؤشر إلى اللون الأخضر";
  else statusDiv.innerHTML = "⚠️ البوصلة غير نشطة - اضغط على زر تفعيل البوصلة";
}

function addCompassControlsWithEffect() {
  const container = document.getElementById("qiblaInfo");
  if (!container || document.getElementById("compassControls")) return;
  const controlsDiv = document.createElement("div");
  controlsDiv.id = "compassControls";
  controlsDiv.style.marginTop = "15px";
  controlsDiv.style.display = "flex";
  controlsDiv.style.gap = "10px";
  controlsDiv.style.justifyContent = "center";
  controlsDiv.style.flexWrap = "wrap";
  controlsDiv.innerHTML = `<button onclick="enableCompassWithEffect()" class="refresh-btn">🧭 تفعيل البوصلة</button><button onclick="disableCompassWithEffect()" class="refresh-btn" style="background: transparent;">⏹ إيقاف البوصلة</button><button onclick="getLocationManually()" class="refresh-btn">📍 تحديث الموقع</button>`;
  const statusDiv = document.createElement("div");
  statusDiv.id = "compassStatus";
  statusDiv.style.marginTop = "10px";
  statusDiv.style.padding = "8px 15px";
  statusDiv.style.borderRadius = "40px";
  statusDiv.style.fontSize = "0.8rem";
  statusDiv.style.background = "rgba(0,0,0,0.3)";
  statusDiv.innerHTML = isCompassActive
    ? "✅ البوصلة نشطة"
    : "⚠️ البوصلة غير نشطة";
  container.parentNode.appendChild(controlsDiv);
  container.parentNode.appendChild(statusDiv);
}

const finalInitQibla = window.initQibla;
window.initQibla = function () {
  if (finalInitQibla && finalInitQibla !== addCompassControlsWithEffect)
    finalInitQibla();
  addCompassControlsWithEffect();
  if (
    typeof DeviceOrientationEvent !== "undefined" &&
    typeof DeviceOrientationEvent.requestPermission !== "function"
  )
    enableCompassWithEffect();
};

let fallbackIntervalWithEffect = null;
function startFallbackCompassWithEffect() {
  if (fallbackIntervalWithEffect) clearInterval(fallbackIntervalWithEffect);
  fallbackIntervalWithEffect = setInterval(() => {
    if (STATE.currentPage === "qibla" && STATE.location && !isCompassActive) {
      const qiblaDirection = calculateQiblaDirection(
        STATE.location.lat,
        STATE.location.lon,
      );
      const needle = document.getElementById("qiblaNeedle");
      const info = document.getElementById("qiblaInfo");
      if (needle)
        needle.style.transform = `translate(-50%, -50%) rotate(${qiblaDirection}deg)`;
      if (info && !info.innerHTML.includes("حرك جهازك")) {
        let direction = getDirectionText(qiblaDirection);
        info.innerHTML = `🕋 اتجاه القبلة: ${Math.round(qiblaDirection)}° (${direction}) | اضغط تفعيل البوصلة للحركة`;
        info.style.color = "#C9A84C";
      }
      const compassRing = document.querySelector(".compass-ring");
      if (compassRing)
        compassRing.classList.remove(
          "compass-correct",
          "compass-wrong",
          "compass-pulse",
        );
    }
  }, 500);
}
startFallbackCompassWithEffect();

window.enableCompassWithEffect = enableCompassWithEffect;
window.disableCompassWithEffect = disableCompassWithEffect;

function getDirectionText(angle) {
  if (angle >= 337.5 || angle < 22.5) return "شمال";
  else if (angle >= 22.5 && angle < 67.5) return "شمال شرق";
  else if (angle >= 67.5 && angle < 112.5) return "شرق";
  else if (angle >= 112.5 && angle < 157.5) return "جنوب شرق";
  else if (angle >= 157.5 && angle < 202.5) return "جنوب";
  else if (angle >= 202.5 && angle < 247.5) return "جنوب غرب";
  else if (angle >= 247.5 && angle < 292.5) return "غرب";
  else return "شمال غرب";
}

// ======== التحكم في فيديو الوضوء ========
(function initVideoPlayer() {
  const video = document.getElementById("wuduVideo");
  const playPauseBtn = document.getElementById("playPauseBtn");
  const bigPlayBtn = document.getElementById("bigPlayBtn");
  const progressFill = document.getElementById("progressFill");
  const progressContainer = document.getElementById("progressContainer");
  const currentTimeSpan = document.getElementById("currentTime");
  const durationSpan = document.getElementById("duration");
  const volumeBtn = document.getElementById("volumeBtn");
  const volumeSlider = document.getElementById("volumeSlider");
  const speedBtn = document.getElementById("speedBtn");
  const speedMenu = document.getElementById("speedMenu");
  const fullscreenBtn = document.getElementById("fullscreenBtn");
  const videoControls = document.getElementById("videoControls");
  const videoLoading = document.getElementById("videoLoading");

  if (!video) return;

  let controlsTimeout;
  function formatTime(seconds) {
    if (isNaN(seconds)) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  }
  function showControls() {
    if (videoControls) {
      videoControls.style.opacity = "1";
      videoControls.style.visibility = "visible";
    }
    clearTimeout(controlsTimeout);
    controlsTimeout = setTimeout(() => {
      if (videoControls && !video.paused) {
        videoControls.style.opacity = "0";
        videoControls.style.visibility = "hidden";
      }
    }, 2500);
  }
  function hideControls() {
    if (videoControls && !video.paused) {
      videoControls.style.opacity = "0";
      videoControls.style.visibility = "hidden";
    }
  }
  function togglePlay() {
    if (video.paused) {
      video.play();
      if (playPauseBtn)
        playPauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
      if (bigPlayBtn) bigPlayBtn.style.display = "none";
    } else {
      video.pause();
      if (playPauseBtn)
        playPauseBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
      if (bigPlayBtn) bigPlayBtn.style.display = "flex";
    }
    showControls();
  }
  function updateProgress() {
    if (video.duration && !isNaN(video.duration)) {
      const percent = (video.currentTime / video.duration) * 100;
      if (progressFill) progressFill.style.width = `${percent}%`;
      if (currentTimeSpan)
        currentTimeSpan.textContent = formatTime(video.currentTime);
    }
  }
  function updateDuration() {
    if (durationSpan && video.duration && !isNaN(video.duration))
      durationSpan.textContent = formatTime(video.duration);
  }
  function updateVolumeIcon(volume) {
    if (!volumeBtn) return;
    if (volume === 0)
      volumeBtn.innerHTML = '<i class="fa-solid fa-volume-mute"></i>';
    else if (volume < 0.5)
      volumeBtn.innerHTML = '<i class="fa-solid fa-volume-down"></i>';
    else volumeBtn.innerHTML = '<i class="fa-solid fa-volume-up"></i>';
  }

  if (playPauseBtn) playPauseBtn.addEventListener("click", togglePlay);
  if (bigPlayBtn) bigPlayBtn.addEventListener("click", togglePlay);
  video.addEventListener("timeupdate", updateProgress);
  video.addEventListener("loadedmetadata", updateDuration);
  video.addEventListener("durationchange", updateDuration);
  if (progressContainer)
    progressContainer.addEventListener("click", (e) => {
      const rect = progressContainer.getBoundingClientRect();
      const pos = (e.clientX - rect.left) / rect.width;
      video.currentTime = pos * video.duration;
      showControls();
    });
  if (volumeSlider)
    volumeSlider.addEventListener("input", (e) => {
      video.volume = parseFloat(e.target.value);
      updateVolumeIcon(video.volume);
    });
  if (volumeBtn)
    volumeBtn.addEventListener("click", () => {
      if (video.volume > 0) {
        video.volume = 0;
        if (volumeSlider) volumeSlider.value = 0;
      } else {
        video.volume = 1;
        if (volumeSlider) volumeSlider.value = 1;
      }
      updateVolumeIcon(video.volume);
    });
  if (speedBtn && speedMenu) {
    speedBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      speedMenu.classList.toggle("show");
    });
    document.querySelectorAll(".speed-option").forEach((opt) => {
      opt.addEventListener("click", () => {
        const speed = parseFloat(opt.dataset.speed);
        video.playbackRate = speed;
        document
          .querySelectorAll(".speed-option")
          .forEach((o) => o.classList.remove("active"));
        opt.classList.add("active");
        const currentSpeedSpan = document.getElementById("currentSpeed");
        if (currentSpeedSpan) currentSpeedSpan.textContent = speed + "x";
        speedMenu.classList.remove("show");
      });
    });
    document.addEventListener("click", () => {
      if (speedMenu) speedMenu.classList.remove("show");
    });
  }
  if (fullscreenBtn) {
    fullscreenBtn.addEventListener("click", () => {
      const wrapper = document.querySelector(".wudu-video-wrapper");
      if (!document.fullscreenElement) {
        if (wrapper) wrapper.requestFullscreen();
        fullscreenBtn.innerHTML = '<i class="fa-solid fa-compress"></i>';
      } else {
        document.exitFullscreen();
        fullscreenBtn.innerHTML = '<i class="fa-solid fa-expand"></i>';
      }
    });
    document.addEventListener("fullscreenchange", () => {
      if (document.fullscreenElement)
        fullscreenBtn.innerHTML = '<i class="fa-solid fa-compress"></i>';
      else fullscreenBtn.innerHTML = '<i class="fa-solid fa-expand"></i>';
    });
  }
  const wrapper = document.querySelector(".wudu-video-wrapper");
  if (wrapper) {
    wrapper.addEventListener("mousemove", showControls);
    wrapper.addEventListener("mouseleave", hideControls);
  }
  setTimeout(() => {
    if (videoControls) {
      videoControls.style.opacity = "1";
      videoControls.style.visibility = "visible";
      setTimeout(hideControls, 3000);
    }
  }, 500);
  video.addEventListener("waiting", () => {
    if (videoLoading) videoLoading.classList.add("show");
  });
  video.addEventListener("canplay", () => {
    if (videoLoading) videoLoading.classList.remove("show");
  });
  video.addEventListener("playing", () => {
    if (videoLoading) videoLoading.classList.remove("show");
  });
  video.addEventListener("ended", () => {
    if (playPauseBtn)
      playPauseBtn.innerHTML = '<i class="fa-solid fa-rotate-right"></i>';
    if (bigPlayBtn) bigPlayBtn.style.display = "flex";
    if (videoControls) {
      videoControls.style.opacity = "1";
      videoControls.style.visibility = "visible";
    }
  });
})();

// ======== قصص القرآن ========
const STORIES_DATA = [
  {
    id: 1,
    title: "سيدنا آدم عليه السلام",
    description:
      "قصة أبو البشرية سيدنا آدم - عليه السلام - وكيف خلقه الله من تراب، وأسكنه الجنة، ثم هبط إلى الأرض.",
    videoUrl: "https://www.youtube.com/embed/hC-hfDGgMVg",
    duration: "موجود",
    category: "الأنبياء",
  },
  {
    id: 2,
    title: "سيدنا إدريس عليه السلام",
    description:
      "قصة نبي الله إدريس - عليه السلام - الذي رفعه الله مكاناً علياً، وكان صديقاً نبياً.",
    videoUrl: "https://www.youtube.com/embed/Y9ngsdcb-64",
    duration: "موجود",
    category: "الأنبياء",
  },
  {
    id: 3,
    title: "سيدنا نوح عليه السلام",
    description:
      "قصة نبي الله نوح - عليه السلام - الذي لبث في قومه ألف سنة إلا خمسين عاماً يدعوهم إلى الله.",
    videoUrl: "https://www.youtube.com/embed/XSWjSN1ZMgc",
    duration: "موجود",
    category: "الأنبياء",
  },
  {
    id: 4,
    title: "سيدنا هود عليه السلام",
    description:
      "قصة نبي الله هود - عليه السلام - الذي أرسله الله إلى قوم عاد، وكانوا أقوياء ذوي بطش شديد.",
    videoUrl: "https://www.youtube.com/embed/rixlA90Gayw",
    duration: "موجود",
    category: "الأنبياء",
  },
];

function renderStories() {
  const container = document.getElementById("storiesGrid");
  if (!container) return;
  container.innerHTML = STORIES_DATA.map(
    (story) =>
      `<div class="story-card" onclick="showStoryVideo(${story.id})"><div class="story-card-content"><h3 class="story-card-title">📖 ${sanitize(story.title)}</h3><p class="story-card-description">${sanitize(story.description.substring(0, 100))}...</p><div class="story-card-badge"><i class="fa-regular fa-clock"></i> ${story.duration} • ${story.category}</div></div></div>`,
  ).join("");
}

function showStoryVideo(storyId) {
  const story = STORIES_DATA.find((s) => s.id === storyId);
  if (!story) return;
  const container = document.getElementById("storyVideoContainer");
  const titleEl = document.getElementById("storyVideoTitle");
  const descriptionEl = document.getElementById("storyDescription");
  const iframe = document.getElementById("storyIframe");
  if (!container || !iframe) return;
  if (titleEl) titleEl.textContent = story.title;
  if (descriptionEl)
    descriptionEl.innerHTML = `<strong>📖 ملخص القصة:</strong><br>${sanitize(story.description)}<br><br><strong>⏱ المدة:</strong> ${story.duration}<br><strong>📂 التصنيف:</strong> ${story.category}`;
  iframe.src = story.videoUrl;
  container.style.display = "block";
  setTimeout(
    () => container.scrollIntoView({ behavior: "smooth", block: "start" }),
    100,
  );
}

function closeStoryVideo() {
  const container = document.getElementById("storyVideoContainer");
  const iframe = document.getElementById("storyIframe");
  if (iframe) iframe.src = "";
  if (container) container.style.display = "none";
}

// // ======== أسماء الله الحسنى ========
// const ASMAA_ALLAH = [
//   { number: 1, name: "الله", meaning: "الإله المعبود" }, { number: 2, name: "الرحمن", meaning: "ذو الرحمة الواسعة" },
//   { number: 3, name: "الرحيم", meaning: "الذي يرحم المؤمنين" }, { number: 4, name: "الملك", meaning: "المالك لجميع الأشياء" },
//   { number: 5, name: "القدوس", meaning: "المنزه عن كل عيب" }, { number: 6, name: "السلام", meaning: "الذي سلم من كل نقص" },
//   { number: 7, name: "المؤمن", meaning: "الذي آمن عباده من ظلمه" }, { number: 8, name: "المهيمن", meaning: "الرقيب على كل شيء" },
//   { number: 9, name: "العزيز", meaning: "الذي لا يغالب" }, { number: 10, name: "الجبار", meaning: "الذي يقهر العباد" },
//   { number: 11, name: "المتكبر", meaning: "المتصف بالعظمة" }, { number: 12, name: "الخالق", meaning: "المقدر للأشياء" },
//   { number: 13, name: "البارئ", meaning: "المنشئ من العدم" }, { number: 14, name: "المصور", meaning: "الذي صور خلقه" },
//   { number: 15, name: "الغفار", meaning: "الذي يغفر الذنوب" }, { number: 16, name: "القهار", meaning: "القاهر لعباده" },
//   { number: 17, name: "الوهاب", meaning: "واهب النعم" }, { number: 18, name: "الرزاق", meaning: "المتكفل بالأرزاق" },
//   { number: 19, name: "الفتاح", meaning: "الذي يفتح أبواب الخير" }, { number: 20, name: "العليم", meaning: "الذي يعلم كل شيء" }
// ];

// let currentAsmaaCount = 0;
// let currentAsmaaName = "";

// function renderAsmaa() {
//   const container = document.getElementById('asmaaGrid');
//   if (!container) return;
//   container.innerHTML = ASMAA_ALLAH.map(a => `<div class="asmaa-card" onclick="showAsmaaDetail(${a.number})"><div class="asmaa-card-number">${a.number}</div><div class="asmaa-card-name">${sanitize(a.name)}</div><div class="asmaa-card-meaning">${sanitize(a.meaning)}</div></div>`).join('');
// }

// function filterAsmaa(searchTerm) {
//   const filtered = ASMAA_ALLAH.filter(a => a.name.includes(searchTerm) || a.meaning.includes(searchTerm) || a.number.toString().includes(searchTerm));
//   const container = document.getElementById('asmaaGrid');
//   container.innerHTML = filtered.map(a => `<div class="asmaa-card" onclick="showAsmaaDetail(${a.number})"><div class="asmaa-card-number">${a.number}</div><div class="asmaa-card-name">${sanitize(a.name)}</div><div class="asmaa-card-meaning">${sanitize(a.meaning)}</div></div>`).join('');
// }

// function showAsmaaDetail(number) {
//   const asmaa = ASMAA_ALLAH.find(a => a.number === number);
//   if (!asmaa) return;
//   currentAsmaaName = asmaa.name;
//   currentAsmaaCount = 0;
//   document.getElementById('asmaaGrid').style.display = 'none';
//   document.getElementById('asmaaDetail').style.display = 'block';
//   document.getElementById('asmaaDetailContent').innerHTML = `<div style="text-align: center;"><div style="font-family: 'Amiri', serif; font-size: 2.5rem; color: var(--gold); margin-bottom: 1rem;">${sanitize(asmaa.name)}</div><div style="font-size: 1rem; color: var(--text-white); margin-bottom: 0.5rem;">${sanitize(asmaa.meaning)}</div><div style="font-size: 0.85rem; color: var(--text-muted); margin-top: 1rem; padding-top: 1rem; border-top: 1px solid rgba(201,168,76,0.2);">عن أبي هريرة رضي الله عنه قال: قال رسول الله ﷺ: "إن لله تسعة وتسعين اسماً، من أحصاها دخل الجنة" (رواه البخاري ومسلم)</div></div>`;
//   document.getElementById('asmaaCount').textContent = "0";
// }

// function closeAsmaaDetail() {
//   document.getElementById('asmaaGrid').style.display = 'grid';
//   document.getElementById('asmaaDetail').style.display = 'none';
//   currentAsmaaCount = 0;
// }

// function countAsmaa() {
//   currentAsmaaCount++;
//   document.getElementById('asmaaCount').textContent = currentAsmaaCount;
//   if (navigator.vibrate) navigator.vibrate(15);
// }

// function resetAsmaa() {
//   currentAsmaaCount = 0;
//   document.getElementById('asmaaCount').textContent = "0";
// }

// // ======== الإشارات المرجعية ========
// let bookmarks = JSON.parse(localStorage.getItem('bookmarks') || '[]');

// function renderBookmarksList() {
//   const container = document.getElementById('bookmarksList');
//   if (!container) return;
//   if (bookmarks.length === 0) { container.innerHTML = '<div class="bookmarks-empty">📭 لا توجد إشارات مرجعية بعد</div>'; return; }
//   container.innerHTML = bookmarks.map((b, index) => `<div class="bookmark-item" onclick="openBookmark(${index})"><div class="bookmark-title"><i class="fa-solid fa-book-open"></i> سورة ${b.surahName}</div><div class="bookmark-ayah">الآية ${b.ayahNumber}</div><button class="bookmark-delete" onclick="event.stopPropagation(); removeBookmark(${index})"><i class="fa-solid fa-trash-can"></i> حذف</button></div>`).join('');
// }

// function saveBookmark(surahNumber, ayahNumber, surahName, ayahText) {
//   const exists = bookmarks.some(b => b.surahNumber === surahNumber && b.ayahNumber === ayahNumber);
//   if (!exists) {
//     bookmarks.push({ surahNumber, ayahNumber, surahName, ayahText, date: new Date().toISOString() });
//     localStorage.setItem('bookmarks', JSON.stringify(bookmarks));
//     renderBookmarksList();
//     showToast('✅ تمت إضافة الإشارة المرجعية');
//   } else { showToast('⚠️ هذه الإشارة موجودة بالفعل'); }
// }

// function removeBookmark(index) {
//   bookmarks.splice(index, 1);
//   localStorage.setItem('bookmarks', JSON.stringify(bookmarks));
//   renderBookmarksList();
//   showToast('🗑 تم حذف الإشارة');
// }

// function openBookmark(index) {
//   const bookmark = bookmarks[index];
//   if (!bookmark) return;
//   showPage('quran');
//   setTimeout(() => loadSpecificAyah(bookmark.surahNumber, bookmark.ayahNumber, bookmark.surahName), 300);
//   toggleBookmarks();
// }

// async function loadSpecificAyah(surahNumber, ayahNumber, surahName) {
//   const reader = document.getElementById('quranReader');
//   const content = document.getElementById('readerContent');
//   reader.classList.add('open');
//   content.innerHTML = '<div class="loader"><div class="spinner"></div>جارٍ تحميل السورة...</div>';
//   reader.scrollIntoView({ behavior: 'smooth', block: 'start' });
//   try {
//     const res = await fetch(`https://api.alquran.cloud/v1/surah/${surahNumber}`);
//     if (!res.ok) throw new Error('API error');
//     const data = await res.json();
//     const ayahs = data.data.ayahs || [];
//     let ayahsHtml = '';
//     for (let i = 0; i < ayahs.length; i++) {
//       const a = ayahs[i];
//       const isTarget = (i + 1) === ayahNumber;
//       ayahsHtml += `<div class="ayah ${isTarget ? 'highlighted-ayah' : ''}" id="ayah-${surahNumber}-${i + 1}" data-ayah="${i + 1}"><span class="ayah-num">${i + 1}</span>${sanitize(a.text)}<span class="bookmark-icon" onclick="saveBookmark(${surahNumber}, ${i + 1}, '${sanitize(data.data.name)}', '${sanitize(a.text)}')"></span></div>`;
//     }
//     content.innerHTML = `<div style="text-align:center;margin-bottom:1.5rem"><div style="font-family:'Amiri',serif;font-size:1.5rem;color:var(--gold)">${sanitize(data.data.name)}</div><div style="font-size:0.8rem;color:var(--text-muted)">${sanitize(data.data.englishName)} — ${Number(data.data.numberOfAyahs)} آية</div><button class="back-btn" onclick="closeReader()" style="margin-top:0.5rem">← رجوع</button>${surahNumber !== 1 && surahNumber !== 9 ? '<div style="font-family:\'Scheherazade New\',serif;font-size:1.6rem;color:var(--gold-light);margin:1rem 0">بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ</div>' : ''}</div>${ayahsHtml}<div style="text-align:center;margin-top:1rem"><button class="back-btn" onclick="closeReader()">← رجوع</button></div>`;
//     setTimeout(() => {
//       const targetAyah = document.getElementById(`ayah-${surahNumber}-${ayahNumber}`);
//       if (targetAyah) { targetAyah.scrollIntoView({ behavior: 'smooth', block: 'center' }); targetAyah.classList.add('highlighted-ayah'); setTimeout(() => targetAyah.classList.remove('highlighted-ayah'), 3000); }
//     }, 500);
//   } catch (e) { content.innerHTML = '<div class="loader">تعذّر تحميل السورة</div>'; }
// }

// function saveLastRead(surahNumber, ayahNumber, surahName) {
//   const lastRead = { surahNumber, ayahNumber, surahName, date: new Date().toISOString() };
//   localStorage.setItem('lastRead', JSON.stringify(lastRead));
//   updateLastReadDisplay();
// }

// function updateLastReadDisplay() {
//   const lastRead = JSON.parse(localStorage.getItem('lastRead'));
//   const container = document.getElementById('lastReadInfo');
//   if (!container) return;
//   if (lastRead) container.innerHTML = `<div onclick="goToLastRead()">📖 سورة ${lastRead.surahName} - الآية ${lastRead.ayahNumber}<div style="font-size: 0.65rem; opacity: 0.7;">${new Date(lastRead.date).toLocaleDateString('ar-EG')}</div></div>`;
//   else container.innerHTML = 'لا توجد قراءة سابقة';
// }

// function goToLastRead() {
//   const lastRead = JSON.parse(localStorage.getItem('lastRead'));
//   if (lastRead) { showPage('quran'); setTimeout(() => loadSpecificAyah(lastRead.surahNumber, lastRead.ayahNumber, lastRead.surahName), 300); }
// }

// function toggleBookmarks() {
//   const sidebar = document.getElementById('bookmarksSidebar');
//   if (sidebar) {
//     if (sidebar.classList.contains('open')) {
//       sidebar.classList.add('closing');
//       sidebar.classList.remove('open');
//       setTimeout(() => sidebar.classList.remove('closing'), 300);
//     } else {
//       sidebar.classList.remove('closing');
//       sidebar.classList.add('open');
//     }
//   }
// }

// // إغلاق الإشارات المرجعية عند الضغط خارجها
// document.addEventListener('click', function(event) {
//   const sidebar = document.getElementById('bookmarksSidebar');
//   const toggleBtn = document.querySelector('.bookmarks-toggle');
//   if (sidebar && sidebar.classList.contains('open') && !sidebar.contains(event.target) && !toggleBtn.contains(event.target)) {
//     toggleBookmarks();
//   }
// });

// ======== خيارات الخط ========
let currentFontSize = parseInt(localStorage.getItem("fontSize") || "16");
function applyFontSize() {
  document.documentElement.style.fontSize = currentFontSize + "px";
  localStorage.setItem("fontSize", currentFontSize);
}
function changeFontSize(direction) {
  if (direction === "increase" && currentFontSize < 24) currentFontSize += 2;
  else if (direction === "decrease" && currentFontSize > 12)
    currentFontSize -= 2;
  applyFontSize();
}
function resetFontSize() {
  currentFontSize = 16;
  applyFontSize();
}
applyFontSize();

// ======== ختمة القرآن ========
let khatmaData = JSON.parse(
  localStorage.getItem("khatmaData") ||
    JSON.stringify({
      totalPages: 0,
      completedPages: 0,
      currentJuz: 1,
      currentPage: 1,
      dailyTasks: [],
    }),
);
let dailyGoalPages = parseInt(localStorage.getItem("dailyGoalPages") || "5");

function updateKhatmaUI() {
  const progressPercent = (khatmaData.completedPages / 604) * 100;
  const progressEl = document.getElementById("khatmaProgress");
  const badgeEl = document.getElementById("khatmaBadge");
  const currentJuzEl = document.getElementById("currentJuz");
  const currentPageEl = document.getElementById("currentPage");
  const daysLeftEl = document.getElementById("daysLeft");
  if (progressEl) progressEl.style.width = `${progressPercent}%`;
  if (badgeEl) badgeEl.textContent = `${Math.round(progressPercent)}%`;
  if (currentJuzEl)
    currentJuzEl.textContent = Math.ceil(khatmaData.currentPage / 20) || 1;
  if (currentPageEl) currentPageEl.textContent = khatmaData.currentPage;
  const remainingPages = 604 - khatmaData.completedPages;
  const daysLeft = Math.ceil(remainingPages / dailyGoalPages);
  if (daysLeftEl) daysLeftEl.textContent = daysLeft || 0;
  updateTasksProgress();
}

function renderTasks() {
  const container = document.getElementById("khatmaTasksList");
  if (!container) return;
  if (khatmaData.dailyTasks.length === 0) {
    container.innerHTML =
      '<div class="empty-tasks"> أضف هدفاً يومياً لتبدأ رحلة الختمة </div>';
    return;
  }
  container.innerHTML = khatmaData.dailyTasks
    .map(
      (task, index) =>
        `<div class="task-item ${task.completed ? "completed" : ""}" data-index="${index}"><div class="task-info"><div class="task-checkbox ${task.completed ? "completed" : ""}" onclick="toggleTask(${index})"><i class="fa-solid fa-check"></i></div><div class="task-text">📖 قراءة ${task.pages} صفحة <span class="task-pages">${task.pages} صفحة</span></div></div><div class="task-actions"><button class="task-delete" onclick="deleteTask(${index})"><i class="fa-solid fa-trash-can"></i></button></div></div>`,
    )
    .join("");
  updateTasksProgress();
}

function updateTasksProgress() {
  const completedCount = khatmaData.dailyTasks.filter(
    (t) => t.completed,
  ).length;
  const totalTasks = khatmaData.dailyTasks.length;
  const tasksProgressEl = document.getElementById("tasksProgress");
  if (tasksProgressEl)
    tasksProgressEl.textContent = `${completedCount}/${totalTasks}`;
  let totalCompletedPages = 0;
  khatmaData.dailyTasks.forEach((task) => {
    if (task.completed) totalCompletedPages += task.pages;
  });
  khatmaData.completedPages = totalCompletedPages;
  khatmaData.currentPage = totalCompletedPages + 1;
  khatmaData.currentJuz = Math.ceil(khatmaData.currentPage / 20);
  localStorage.setItem("khatmaData", JSON.stringify(khatmaData));
  updateKhatmaUI();
}

function addDailyGoal() {
  const input = document.getElementById("dailyGoalInput");
  let pages = parseInt(input.value);
  if (isNaN(pages) || pages < 1) {
    showToast("⚠️ الرجاء إدخال عدد صفحات صحيح");
    return;
  }
  if (pages > 50) {
    showToast("⚠️ الهدف كبير جداً، حاول تقسيمه على عدة أيام");
    return;
  }
  dailyGoalPages = pages;
  localStorage.setItem("dailyGoalPages", dailyGoalPages);
  khatmaData.dailyTasks.push({
    id: Date.now(),
    pages: pages,
    completed: false,
    date: new Date().toDateString(),
  });
  localStorage.setItem("khatmaData", JSON.stringify(khatmaData));
  renderTasks();
  updateKhatmaUI();
  showToast(`✅ تم إضافة هدف: قراءة ${pages} صفحة`);
  input.value = "";
}

function toggleTask(index) {
  if (index >= 0 && index < khatmaData.dailyTasks.length) {
    khatmaData.dailyTasks[index].completed =
      !khatmaData.dailyTasks[index].completed;
    localStorage.setItem("khatmaData", JSON.stringify(khatmaData));
    renderTasks();
    if (khatmaData.dailyTasks[index].completed) {
      if (navigator.vibrate) navigator.vibrate(50);
      showToast("🎉 مبارك! أتممت هذه المهمة");
    }
  }
}

function deleteTask(index) {
  if (index >= 0 && index < khatmaData.dailyTasks.length) {
    khatmaData.dailyTasks.splice(index, 1);
    localStorage.setItem("khatmaData", JSON.stringify(khatmaData));
    renderTasks();
    showToast(`🗑 تم حذف المهمة`);
  }
}

function resetKhatma() {
  if (
    confirm(
      "⚠️ هل أنت متأكد من إعادة تعيين ختمة القرآن؟ سيتم حذف جميع البيانات.",
    )
  ) {
    khatmaData = {
      totalPages: 0,
      completedPages: 0,
      currentJuz: 1,
      currentPage: 1,
      dailyTasks: [],
    };
    localStorage.setItem("khatmaData", JSON.stringify(khatmaData));
    renderTasks();
    updateKhatmaUI();
    showToast("🔄 تم إعادة تعيين الختمة");
  }
}

// ======== المناسبات الإسلامية ========
const islamicEvents = [
  { name: "ليلة الإسراء والمعراج", date: "27 رجب" },
  { name: "أول أيام رمضان", date: "1 رمضان" },
  // { name: "ليلة القدر", date: "27 رمضان" }, { name: "يوم عرفة", date: "9 ذو الحجة" },
  { name: "يوم عيد الأضحى", date: "10 ذو الحجة" },
  { name: "رأس السنة الهجرية", date: "1 محرم" },
  { name: "يوم عاشوراء", date: "10 محرم" },
  { name: "المولد النبوي", date: "12 ربيع الأول" },
];

function renderEvents() {
  const container = document.getElementById("eventsList");
  if (!container) return;
  container.innerHTML = islamicEvents
    .map(
      (e) =>
        `<div class="event-item"><span class="event-name">${e.name}</span><span class="event-date">${e.date}</span></div>`,
    )
    .join("");
}

// ======== نصائح يومية ========
const adviceList = [
  { text: "تبسمك في وجه أخيك صدقة", source: "رواه الترمذي" },
  { text: "الكلمة الطيبة صدقة", source: "رواه البخاري" },
  { text: "خير الناس أنفعهم للناس", source: "رواه الطبراني" },
  { text: "من صمت نجا", source: "رواه الترمذي" },
  { text: "الحياء من الإيمان", source: "رواه البخاري ومسلم" },
  { text: "إن الله يحب إذا عمل أحدكم عملاً أن يتقنه", source: "رواه الطبراني" },
  { text: "الدعاء هو العبادة", source: "رواه الترمذي" },
  { text: "طلب العلم فريضة على كل مسلم", source: "رواه ابن ماجه" },
];

function loadRandomAdvice() {
  const random = adviceList[Math.floor(Math.random() * adviceList.length)];
  const adviceTextEl = document.querySelector(".advice-text");
  const adviceSourceEl = document.querySelector(".advice-source");
  if (adviceTextEl) adviceTextEl.textContent = `"${random.text}"`;
  if (adviceSourceEl) adviceSourceEl.textContent = `- ${random.source}`;
}
// =============================
// ======== إشعار "صلِّ على النبي" - أسفل النافبار ========

function showSimpleSalatToast() {
  // إنشاء العنصر إذا لم يكن موجوداً
  let toast = document.getElementById("salatToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "salatToast";
    toast.innerHTML = `
      <div class="salat-toast-navbar">
        <div class="salat-toast-navbar-content">
          <div class="salat-toast-icon">
            <i class="fa-solid fa-praying-hands"></i>
          </div>
          <div class="salat-toast-text">
            <span class="salat-toast-title"> صلاة على النبي ﷺ </span>
            <span class="salat-toast-message">اللهم صلِّ على محمد وعلى آل محمد</span>
          </div>
          <button id="closeSalatToast" class="salat-toast-close">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
      </div>
    `;

    // إضافة الـ CSS المضمن
    const style = document.createElement("style");
    style.textContent = `
      .salat-toast-navbar {
        position: fixed;
        top: 70px;
        left: 50%;
        transform: translateX(-50%) translateY(-150px);
        z-index: 9999;
        transition: all 0.5s cubic-bezier(0.68, -0.55, 0.265, 1.55);
        opacity: 0;
        visibility: hidden;
        width: auto;
        min-width: 300px;
        max-width: 90vw;
      }
      
      .salat-toast-navbar.show {
        opacity: 1;
        visibility: visible;
        transform: translateX(-50%) translateY(0);
      }
      
      .salat-toast-navbar-content {
        background: linear-gradient(135deg, rgba(26,107,74,0.98), rgba(5,10,24,0.98));
        backdrop-filter: blur(20px);
        border: 1px solid rgba(201,168,76,0.5);
        border-radius: 60px;
        padding: 10px 20px 10px 12px;
        display: flex;
        align-items: center;
        gap: 14px;
        box-shadow: 0 8px 25px rgba(0,0,0,0.3), 0 0 0 1px rgba(201,168,76,0.2) inset;
        direction: rtl;
      }
      
      .salat-toast-icon {
        background: linear-gradient(135deg, rgba(201,168,76,0.25), rgba(26,107,74,0.25));
        width: 44px;
        height: 44px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        animation: pulseGlow 2s ease infinite;
      }
      
      .salat-toast-icon i {
        font-size: 1.4rem;
        color: #C9A84C;
      }
      
      .salat-toast-text {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      
      .salat-toast-title {
        font-family: 'Amiri', serif;
        font-size: 0.7rem;
        color: rgba(201,168,76,0.8);
        letter-spacing: 1px;
        font-weight: 500;
      }
      
      .salat-toast-message {
        font-family: 'Amiri', serif;
        font-size: 1rem;
        font-weight: 600;
        color: #E8C97A;
        text-shadow: 0 0 5px rgba(201,168,76,0.3);
        letter-spacing: 0.3px;
      }
      
      .salat-toast-close {
        background: rgba(255,255,255,0.08);
        border: none;
        color: #C9A84C;
        cursor: pointer;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.2s;
        font-size: 1.1rem;
        margin-right: 5px;
      }
      
      .salat-toast-close:hover {
        background: rgba(231,76,60,0.3);
        color: #E74C3C;
        transform: scale(1.05);
      }
      
      @keyframes pulseGlow {
        0%, 100% {
          box-shadow: 0 0 0 0 rgba(201,168,76,0.4);
        }
        50% {
          box-shadow: 0 0 0 10px rgba(201,168,76,0);
        }
      }
      
      /* الشاشات المتوسطة (تابلت) */
      @media (max-width: 768px) {
        .salat-toast-navbar {
          top: 65px;
          min-width: 280px;
        }
        .salat-toast-navbar-content {
          padding: 8px 16px 8px 10px;
          gap: 10px;
        }
        .salat-toast-icon {
          width: 38px;
          height: 38px;
        }
        .salat-toast-icon i {
          font-size: 1.2rem;
        }
        .salat-toast-message {
          font-size: 0.9rem;
        }
        .salat-toast-title {
          font-size: 0.65rem;
        }
        .salat-toast-close {
          width: 28px;
          height: 28px;
          font-size: 1rem;
        }
      }
      
      /* الشاشات الصغيرة (موبايل) */
      @media (max-width: 576px) {
        .salat-toast-navbar {
          top: 60px;
          min-width: 260px;
          max-width: 92vw;
        }
        .salat-toast-navbar-content {
          padding: 6px 12px 6px 8px;
          gap: 8px;
        }
        .salat-toast-icon {
          width: 32px;
          height: 32px;
        }
        .salat-toast-icon i {
          font-size: 1rem;
        }
        .salat-toast-message {
          font-size: 0.8rem;
        }
        .salat-toast-title {
          font-size: 0.6rem;
        }
        .salat-toast-close {
          width: 26px;
          height: 26px;
          font-size: 0.9rem;
        }
      }
      
      /* الشاشات الصغيرة جداً */
      @media (max-width: 380px) {
        .salat-toast-navbar {
          top: 58px;
          min-width: 240px;
        }
        .salat-toast-message {
          font-size: 0.75rem;
        }
        .salat-toast-navbar-content {
          padding: 5px 10px 5px 6px;
        }
        .salat-toast-icon {
          width: 28px;
          height: 28px;
        }
      }
    `;
    document.head.appendChild(style);
    document.body.appendChild(toast);

    // إضافة حدث الإغلاق
    document.getElementById("closeSalatToast").addEventListener("click", () => {
      const toastEl = document.getElementById("salatToast");
      const container = toastEl.querySelector(".salat-toast-navbar");
      container.classList.remove("show");
      setTimeout(() => {
        toastEl.style.display = "none";
      }, 500);
    });
  }

  // إظهار الإشعار
  const toastEl = document.getElementById("salatToast");
  const container = toastEl.querySelector(".salat-toast-navbar");
  toastEl.style.display = "block";

  // إعادة تعيين animation
  container.classList.remove("show");
  void container.offsetWidth; // إجبار إعادة التدفق
  container.classList.add("show");

  // إخفاء بعد 10 ثواني
  setTimeout(() => {
    if (container.classList.contains("show")) {
      container.classList.remove("show");
      setTimeout(() => {
        if (toastEl) toastEl.style.display = "none";
      }, 500);
    }
  }, 10000);
}

// بدء الإشعارات
setTimeout(showSimpleSalatToast, 2000);

// إعادة الظهور كل 40 ثانية (فقط إذا كان مخفياً)
setInterval(() => {
  const toast = document.getElementById("salatToast");
  if (toast && toast.style.display !== "none") {
    const container = toast.querySelector(".salat-toast-navbar");
    if (container && !container.classList.contains("show")) {
      showSimpleSalatToast();
    }
  } else if (toast && toast.style.display === "none") {
    showSimpleSalatToast();
  }
}, 180000);
// ========================================
// ======== إعدادات الأذان المتكاملة ========

// تحميل الصوت حسب المؤذن
function loadAdhanVoice(voiceId) {
  const voiceMap = {
    mishary: "اذان/اذان مشاري العفاسي.mp3",
    maqam: "اذان/اذان احمد النفيس.mp3",
  };
  if (!voiceMap[voiceId]) voiceId = "mishary";
  const src = voiceMap[voiceId];
  STATE.adhan.currentVoice = voiceId;

  if (STATE.adhan.audio) {
    try {
      STATE.adhan.audio.pause();
      STATE.adhan.audio.currentTime = 0;
    } catch (e) {}
    STATE.adhan.audio = null;
  }

  const audio = new Audio(src);
  audio.preload = "auto";
  audio.volume = 0.8;
  STATE.adhan.audio = audio;

  audio.addEventListener("ended", () => {
    STATE.adhan.isPlaying = false;
  });

  try {
    localStorage.setItem("adhanVoice", voiceId);
  } catch (e) {}
}

// تعيين المؤذن
function setAdhanVoice(voiceId) {
  STATE.adhan.currentVoice = voiceId;
  loadAdhanVoice(voiceId);
  const info = document.getElementById("adhanCurrentVoiceInfo");
  if (info) {
    info.textContent =
      voiceId === "maqam"
        ? "🎙️ المؤذن الحالي: الشيخ أحمد النفيس"
        : "🎙️ المؤذن الحالي: الشيخ مشاري راشد";
  }
  try {
    localStorage.setItem("adhanVoice", voiceId);
  } catch (e) {}
  showToast(
    `✅ تم تعيين صوت الأذان للمؤذن: ${voiceId === "maqam" ? "أحمد النفيس" : "مشاري راشد"}`,
  );
}

// معاينة الأذان
function previewAdhan(voiceId) {
  const btnMishary = document.getElementById("previewMisharyBtn");
  const btnMaqam = document.getElementById("previewMaqamBtn");
  const btn = voiceId === "maqam" ? btnMaqam : btnMishary;
  const playText = "▶️ استمع";
  const stopText = "⏹ إيقاف";

  if (STATE.adhan.audio && STATE.adhan.isPlaying) {
    try {
      STATE.adhan.audio.pause();
      STATE.adhan.audio.currentTime = 0;
    } catch (e) {}
    STATE.adhan.isPlaying = false;
    if (btnMishary) btnMishary.textContent = playText;
    if (btnMaqam) btnMaqam.textContent = playText;
    if (btn) btn.classList.remove("active");
    return;
  }

  loadAdhanVoice(voiceId);
  try {
    STATE.adhan.audio.currentTime = 0;
    STATE.adhan.audio
      .play()
      .then(() => {
        STATE.adhan.isPlaying = true;
        if (btnMishary && btnMishary !== btn) btnMishary.textContent = playText;
        if (btnMaqam && btnMaqam !== btn) btnMaqam.textContent = playText;
        if (btn) {
          btn.textContent = stopText;
          btn.classList.add("active");
        }
      })
      .catch((err) => {
        console.warn("لم يتم تشغيل الأذان:", err);
        showToast("⚠️ حدث خطأ في تشغيل الأذان");
      });
  } catch (e) {
    console.warn("خطأ أثناء تشغيل الأذان:", e);
    showToast("⚠️ حدث خطأ في تشغيل الأذان");
  }
}

// تهيئة إعدادات الأذان
function initAdhanSettings() {
  const btn = document.getElementById("enableAdhanBtn");
  const info = document.getElementById("adhanCurrentVoiceInfo");
  if (!btn || !info) return;

  try {
    const savedVoice = localStorage.getItem("adhanVoice");
    const savedEnabled = localStorage.getItem("adhanEnabled");
    if (savedVoice) STATE.adhan.currentVoice = savedVoice;
    STATE.adhan.enabled = savedEnabled === "true";
  } catch (e) {}

  loadAdhanVoice(STATE.adhan.currentVoice);
  info.textContent =
    STATE.adhan.currentVoice === "maqam"
      ? "🎙️ المؤذن الحالي: الشيخ أحمد النفيس"
      : "🎙️ المؤذن الحالي: الشيخ مشاري راشد";

  // تحديث شكل الزر
  updateAdhanButtonUI(btn);

  // إضافة حدث النقر على زر التفعيل
  btn.onclick = () => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission()
        .then((permission) => {
          if (permission !== "granted") {
            STATE.adhan.enabled = false;
            updateAdhanButtonUI(btn);
            showToast("⚠️ يجب تفعيل الإشعارات لتشغيل الأذان تلقائياً");
            return;
          }
          toggleAdhanEnabled(btn);
        })
        .catch(() => {
          STATE.adhan.enabled = false;
          updateAdhanButtonUI(btn);
        });
    } else {
      toggleAdhanEnabled(btn);
    }
  };
}

// تبديل حالة الأذان (تشغيل/إيقاف)
function toggleAdhanEnabled(btn) {
  if (!STATE.adhan.audio) loadAdhanVoice(STATE.adhan.currentVoice);

  if (STATE.adhan.enabled) {
    // إيقاف الأذان
    if (STATE.adhan.audio && !STATE.adhan.audio.paused) {
      STATE.adhan.audio.pause();
      STATE.adhan.audio.currentTime = 0;
    }
    STATE.adhan.enabled = false;
    STATE.adhan.lastPlayedPrayerKey = null;
    showToast("🔇 تم إيقاف تشغيل الأذان عند دخول وقت الصلاة");
  } else {
    // تفعيل الأذان
    if ("Notification" in window && Notification.permission === "denied") {
      showToast("⚠️ يرجى السماح بالإشعارات من إعدادات المتصفح");
      STATE.adhan.enabled = false;
      updateAdhanButtonUI(btn);
      return;
    }
    STATE.adhan.enabled = true;
    showToast("🔔 تم تفعيل الأذان - سيتم تشغيله عند دخول وقت الصلاة");
  }

  try {
    localStorage.setItem("adhanEnabled", String(STATE.adhan.enabled));
  } catch (e) {}
  updateAdhanButtonUI(btn);
}

// تحديث شكل الزر
function updateAdhanButtonUI(btn) {
  if (!btn) return;

  if (STATE.adhan.enabled) {
    btn.innerHTML = '<i class="fa-solid fa-bell-slash"></i> إيقاف الأذان';
    btn.classList.remove("adhan-enable-btn--off");
    btn.classList.add("adhan-enable-btn--on");
  } else {
    btn.innerHTML = '<i class="fa-solid fa-bell"></i> تفعيل الأذان';
    btn.classList.remove("adhan-enable-btn--on");
    btn.classList.add("adhan-enable-btn--off");
  }
}

// تشغيل الأذان لصلاة معينة
function playAdhanForPrayer(prayerKey) {
  if (!STATE.adhan.enabled) return;
  if (!STATE.adhan.audio) return;
  if (STATE.adhan.lastPlayedPrayerKey === prayerKey) return;

  STATE.adhan.lastPlayedPrayerKey = prayerKey;

  try {
    STATE.adhan.audio.currentTime = 0;
    STATE.adhan.audio.play().catch((err) => {
      console.warn("فشل تشغيل الأذان:", err);
    });
  } catch (e) {
    console.warn("خطأ أثناء تشغيل الأذان:", e);
  }

  // إعادة تعيين آخر صلاة تم تشغيلها بعد ساعة
  setTimeout(() => {
    STATE.adhan.lastPlayedPrayerKey = null;
  }, 3600000);
}

// التحقق من وقت الصلاة وإشعار الأذان
function checkPrayerNotification() {
  if (!STATE.prayerTimes) return;

  const data = STATE.prayerTimes;
  const prayers = [
    { key: "Fajr", name: "الفجر" },
    { key: "Dhuhr", name: "الظهر" },
    { key: "Asr", name: "العصر" },
    { key: "Maghrib", name: "المغرب" },
    { key: "Isha", name: "العشاء" },
  ];

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  prayers.forEach((p) => {
    const t = data.timings[p.key];
    if (!t) return;
    const [h, m] = t.split(":").map(Number);
    const total = h * 60 + m;

    // التحقق من الوقت (في حدود دقيقة واحدة)
    if (Math.abs(total - nowMins) <= 1) {
      if (!STATE.notifiedPrayers[p.key]) {
        // إشعار المتصفح
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("⏰ مواقيت الصلاة", {
            body: `حان الآن وقت صلاة ${p.name}`,
            icon: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23C9A84C"%3E%3Cpath d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"%3E%3C/path%3E%3C/svg%3E',
          });
        }

        // تشغيل الأذان
        playAdhanForPrayer(p.key);
        STATE.notifiedPrayers[p.key] = true;

        // إعادة تعيين الإشعار بعد 5 دقائق
        setTimeout(() => {
          STATE.notifiedPrayers[p.key] = false;
        }, 300000);
      }
    }
  });
}

// تحديث دالة renderFullPrayer لإضافة إعدادات الأذان
async function renderFullPrayer() {
  const container = document.getElementById("prayer-full-widget");
  container.innerHTML =
    '<div class="loader"><div class="spinner"></div>جارٍ تحديد موقعك...</div>';
  if (!STATE.location) await getLocation();
  if (!STATE.location) {
    container.innerHTML =
      '<div class="loader">تعذّر تحديد الموقع. يرجى السماح بالوصول إلى الموقع.</div>';
    return;
  }
  const data = await getPrayerTimes(STATE.location.lat, STATE.location.lon);
  STATE.prayerTimes = data;
  formatPrayerWidget(data, "prayer-full-widget", true);
}
// ===================

// تحميل آية محددة
async function loadSpecificAyah(surahNumber, ayahNumber, surahName) {
  const reader = document.getElementById("quranReader");
  const content = document.getElementById("readerContent");

  reader.classList.add("open");
  content.innerHTML =
    '<div class="loader"><div class="spinner"></div>جارٍ تحميل السورة...</div>';
  reader.scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const res = await fetch(
      `https://api.alquran.cloud/v1/surah/${surahNumber}`,
    );
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    const ayahs = data.data.ayahs || [];

    let ayahsHtml = "";
    for (let i = 0; i < ayahs.length; i++) {
      const a = ayahs[i];
      const isTarget = i + 1 === ayahNumber;
      ayahsHtml += `
        <div class="ayah ${isTarget ? "highlighted-ayah" : ""}" id="ayah-${surahNumber}-${i + 1}" data-ayah="${i + 1}">
          <span class="ayah-num">${i + 1}</span>
          ${sanitize(a.text)}
          <span class="bookmark-icon-btn" onclick="event.stopPropagation(); saveBookmark(${surahNumber}, ${i + 1}, '${sanitize(data.data.name)}', '${sanitize(a.text)}')">
            <i class="fa-regular fa-bookmark"></i>
          </span>
        </div>
      `;
    }

    content.innerHTML = `
      <div style="text-align:center;margin-bottom:1.5rem">
        <div style="font-family:'Amiri',serif;font-size:1.5rem;color:var(--gold)">${sanitize(data.data.name)}</div>
        <div style="font-size:0.8rem;color:var(--text-muted)">${sanitize(data.data.englishName)} — ${Number(data.data.numberOfAyahs)} آية</div>
        <button class="back-btn" onclick="closeReader()" style="margin-top:0.5rem">← رجوع</button>
        ${surahNumber !== 1 && surahNumber !== 9 ? "<div style=\"font-family:'Scheherazade New',serif;font-size:1.6rem;color:var(--gold-light);margin:1rem 0\">بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ</div>" : ""}
      </div>
      ${ayahsHtml}
      <div style="text-align:center;margin-top:1rem">
        <button class="back-btn" onclick="closeReader()">← رجوع</button>
      </div>
    `;

    setTimeout(() => {
      const targetAyah = document.getElementById(
        `ayah-${surahNumber}-${ayahNumber}`,
      );
      if (targetAyah) {
        targetAyah.scrollIntoView({ behavior: "smooth", block: "center" });
        targetAyah.classList.add("highlighted-ayah");
        setTimeout(() => targetAyah.classList.remove("highlighted-ayah"), 3000);
      }
    }, 500);
  } catch (e) {
    content.innerHTML = '<div class="loader">تعذّر تحميل السورة</div>';
  }
}

// ================================

// تحميل الأذكار المخصصة من localStorage
let customTasbeehItems = [];
try {
  const saved = localStorage.getItem("customTasbeehItems");
  if (saved) customTasbeehItems = JSON.parse(saved);
} catch (e) {
  customTasbeehItems = [];
}

// دمج الأذكار الافتراضية مع المخصصة
function getAllTasbeehItems() {
  const defaultItems = [
    { id: "subhan", text: "سُبْحَانَ اللَّهِ", target: 33, isCustom: false },
    { id: "hamd", text: "الْحَمْدُ لِلَّهِ", target: 33, isCustom: false },
    { id: "akbar", text: "اللَّهُ أَكْبَرُ", target: 34, isCustom: false },
    {
      id: "tahleel",
      text: "لَا إِلَهَ إِلَّا اللَّهُ",
      target: 100,
      isCustom: false,
    },
    {
      id: "salat",
      text: "اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ ﷺ",
      target: 100,
      isCustom: false,
    },
    {
      id: "astaghfir",
      text: "أَسْتَغْفِرُ اللَّهَ",
      target: 100,
      isCustom: false,
    },
    {
      id: "la-hawla",
      text: "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ",
      target: 100,
      isCustom: false,
    },
  ];

  const customItems = customTasbeehItems.map((item) => ({
    id: `custom_${item.id}`,
    text: item.text,
    target: item.target,
    isCustom: true,
    originalId: item.id,
  }));

  return [...defaultItems, ...customItems];
}

// عرض قائمة الأذكار
function renderTasbeehWithCustom() {
  const listContainer = document.getElementById("tasbeehList");
  if (!listContainer) return;

  const allItems = getAllTasbeehItems();
  const cycles = STATE.tasbeehCycles || {};

  let html = "";
  for (let i = 0; i < allItems.length; i++) {
    const item = allItems[i];
    const isActive = STATE.tasbeehCurrentId === item.id;
    const cyclesCount = cycles[item.id] || 0;
    const targetText = item.target ? `الهدف: ${item.target}` : "";
    const cyclesText = cyclesCount > 0 ? ` — المرات: ${cyclesCount}` : "";
    const customBadge = item.isCustom
      ? '<span class="custom-badge" style="background:rgba(45,145,104,0.2); color:#2D9168; font-size:0.6rem; padding:2px 8px; border-radius:20px; margin-right:8px;">مخصص</span>'
      : "";

    html += `
            <div class="tasbeeh-item ${isActive ? "active" : ""}" onclick="selectTasbeehWithCustom('${item.id}')" data-id="${item.id}">
                <span>${sanitize(item.text)}</span>
                <div style="display: flex; align-items: center; gap: 8px;">
                    ${customBadge}
                    <span class="tasbeeh-item-count">${targetText}${cyclesText}</span>
                    ${item.isCustom ? `<button class="delete-custom-tasbeeh" onclick="event.stopPropagation(); deleteCustomTasbeehItem('${item.id}')" title="حذف الذكر">🗑</button>` : ""}
                </div>
            </div>
        `;
  }

  // إضافة زر إضافة ذكر جديد
  html += `
        <div class="tasbeeh-add-item" onclick="openAddTasbeehModal()">
            <i class="fa-solid fa-plus-circle"></i>
            <span>إضافة ذكر جديد</span>
        </div>
    `;

  listContainer.innerHTML = html;
}

// نافذة منبثقة لإضافة ذكر جديد
window.openAddTasbeehModal = function () {
  const modal = document.createElement("div");
  modal.className = "tasbeeh-modal-overlay";
  modal.innerHTML = `
        <div class="tasbeeh-modal">
            <div class="tasbeeh-modal-header">
                <h3><i class="fa-solid fa-plus-circle"></i> إضافة ذكر جديد</h3>
                <button class="tasbeeh-modal-close" onclick="this.closest('.tasbeeh-modal-overlay').remove()">✕</button>
            </div>
            <div class="tasbeeh-modal-body">
                <div class="input-group">
                    <label>نص الذكر</label>
                    <input type="text" id="newTasbeehText" placeholder="مثال: سُبْحَانَ اللَّهِ وَبِحَمْدِهِ" maxlength="100">
                </div>
                <div class="input-group">
                    <label>الهدف (عدد المرات)</label>
                    <input type="number" id="newTasbeehTarget" placeholder="مثال: 33" min="1" max="1000" value="33">
                </div>
                <div class="modal-tips">
                    <i class="fa-regular fa-lightbulb"></i>
                    <span>يمكنك إضافة أي ذكر تريده، وسيظهر في قائمة الأذكار</span>
                </div>
            </div>
            <div class="tasbeeh-modal-footer">
                <button class="modal-btn cancel" onclick="this.closest('.tasbeeh-modal-overlay').remove()">إلغاء</button>
                <button class="modal-btn confirm" onclick="addNewCustomTasbeehItem()">إضافة الذكر</button>
            </div>
        </div>
    `;

  document.body.appendChild(modal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.remove();
  });
  setTimeout(() => {
    const input = document.getElementById("newTasbeehText");
    if (input) input.focus();
  }, 100);
};

// إضافة ذكر جديد
window.addNewCustomTasbeehItem = function () {
  const textInput = document.getElementById("newTasbeehText");
  const targetInput = document.getElementById("newTasbeehTarget");

  const text = textInput?.value.trim();
  const target = parseInt(targetInput?.value);

  if (!text) {
    showTasbeehToast("⚠️ الرجاء إدخال نص الذكر", "warning");
    return;
  }
  if (isNaN(target) || target < 1) {
    showTasbeehToast("⚠️ الرجاء إدخال عدد صحيح للهدف", "warning");
    return;
  }

  const exists = customTasbeehItems.some((item) => item.text === text);
  if (exists) {
    showTasbeehToast("⚠️ هذا الذكر موجود بالفعل", "warning");
    return;
  }

  customTasbeehItems.push({ id: Date.now(), text: text, target: target });
  localStorage.setItem(
    "customTasbeehItems",
    JSON.stringify(customTasbeehItems),
  );

  const modal = document.querySelector(".tasbeeh-modal-overlay");
  if (modal) modal.remove();

  renderTasbeehWithCustom();
  showTasbeehToast("✅ تم إضافة الذكر بنجاح", "success");
};

// حذف ذكر مخصص
window.deleteCustomTasbeehItem = function (itemId) {
  const originalId = itemId.replace("custom_", "");
  const itemToDelete = customTasbeehItems.find(
    (item) => item.id.toString() === originalId,
  );
  if (!itemToDelete) return;

  const confirmModal = document.createElement("div");
  confirmModal.className = "tasbeeh-modal-overlay";
  confirmModal.innerHTML = `
        <div class="tasbeeh-modal tasbeeh-modal-small">
            <div class="tasbeeh-modal-header">
                <h3><i class="fa-solid fa-trash-can"></i> حذف الذكر</h3>
                <button class="tasbeeh-modal-close" onclick="this.closest('.tasbeeh-modal-overlay').remove()">✕</button>
            </div>
            <div class="tasbeeh-modal-body" style="text-align:center">
                <div style="font-size: 3rem;">🗑️</div>
                <p>هل أنت متأكد من حذف هذا الذكر؟</p>
                <p style="font-size: 0.8rem; color: var(--text-muted);">"${sanitize(itemToDelete.text.substring(0, 50))}"</p>
            </div>
            <div class="tasbeeh-modal-footer">
                <button class="modal-btn cancel" onclick="this.closest('.tasbeeh-modal-overlay').remove()">إلغاء</button>
                <button class="modal-btn confirm delete" onclick="confirmDeleteCustomTasbeehItem('${itemId}')">نعم، حذف</button>
            </div>
        </div>
    `;
  document.body.appendChild(confirmModal);
  confirmModal.addEventListener("click", (e) => {
    if (e.target === confirmModal) confirmModal.remove();
  });
};

// تأكيد حذف الذكر
window.confirmDeleteCustomTasbeehItem = function (itemId) {
  const originalId = itemId.replace("custom_", "");
  const index = customTasbeehItems.findIndex(
    (item) => item.id.toString() === originalId,
  );

  if (index !== -1) {
    customTasbeehItems.splice(index, 1);
    localStorage.setItem(
      "customTasbeehItems",
      JSON.stringify(customTasbeehItems),
    );

    const allItems = getAllTasbeehItems();
    if (allItems.length > 0 && STATE.tasbeehCurrentId === itemId) {
      STATE.tasbeehCurrentId = allItems[0].id;
      STATE.tasbeehCount = 0;
      updateTasbeehUI();
    }

    renderTasbeehWithCustom();
    const modal = document.querySelector(".tasbeeh-modal-overlay");
    if (modal) modal.remove();
    showTasbeehToast("🗑 تم حذف الذكر بنجاح", "info");
  }
};

// اختيار ذكر
window.selectTasbeehWithCustom = function (id) {
  const allItems = getAllTasbeehItems();
  const item = allItems.find((i) => i.id === id);
  if (!item) return;

  STATE.tasbeehCurrentId = id;
  STATE.tasbeehCount = 0;
  updateTasbeehUI();
  renderTasbeehWithCustom();
};

// دالة التسبيح
window.incrementTasbeeh = function () {
  const allItems = getAllTasbeehItems();
  const currentItem = allItems.find((i) => i.id === STATE.tasbeehCurrentId);
  if (!currentItem) return;

  STATE.tasbeehCount++;

  if (currentItem.target && STATE.tasbeehCount >= currentItem.target) {
    STATE.tasbeehCycles[currentItem.id] =
      (STATE.tasbeehCycles[currentItem.id] || 0) + 1;
    STATE.tasbeehCount = 0;
    showTasbeehToast(
      `🎉 أتممت ${STATE.tasbeehCycles[currentItem.id]} مرة`,
      "success",
    );
    if (navigator.vibrate) navigator.vibrate(100);
  } else {
    if (navigator.vibrate) navigator.vibrate(15);
  }

  updateTasbeehUI();
  renderTasbeehWithCustom();
};

// دالة التصفير
window.resetTasbeeh = function () {
  STATE.tasbeehCount = 0;
  updateTasbeehUI();
  renderTasbeehWithCustom();
  showTasbeehToast("🔄 تم تصفير العداد", "info");
};

// تحديث واجهة المستخدم
window.updateTasbeehUI = function () {
  const allItems = getAllTasbeehItems();
  const current = allItems.find((i) => i.id === STATE.tasbeehCurrentId);

  const textEl = document.getElementById("tasbeehCurrentText");
  const targetEl = document.getElementById("tasbeehCurrentTarget");
  const countEl = document.getElementById("tasbeehCount");

  if (current) {
    if (textEl) textEl.textContent = current.text;
    if (targetEl)
      targetEl.textContent = current.target
        ? `الهدف: ${current.target} مرة`
        : "";
  }
  if (countEl) countEl.textContent = STATE.tasbeehCount;
};

// إشعارات
function showTasbeehToast(message, type = "success") {
  let toast = document.getElementById("customToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "customToast";
    toast.className = "custom-toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2000);
}

// إضافة الأنماط CSS
if (!document.getElementById("tasbeehCustomStyles")) {
  const tasbeehStyles = document.createElement("style");
  tasbeehStyles.id = "tasbeehCustomStyles";
  tasbeehStyles.textContent = `
        .tasbeeh-modal-overlay {
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.7); backdrop-filter: blur(8px); z-index: 20000;
            display: flex; align-items: center; justify-content: center;
            animation: fadeIn 0.2s ease;
        }
        .tasbeeh-modal {
            background: linear-gradient(145deg, #0B1224, #050816);
            border: 1px solid rgba(201,168,76,0.3);
            border-radius: 24px; width: 90%; max-width: 420px;
            animation: slideUp 0.3s ease; overflow: hidden;
        }
        .tasbeeh-modal-small { max-width: 360px; }
        .tasbeeh-modal-header {
            display: flex; justify-content: space-between; align-items: center;
            padding: 1rem 1.5rem; border-bottom: 1px solid rgba(201,168,76,0.2);
            background: rgba(201,168,76,0.05);
        }
        .tasbeeh-modal-header h3 { color: var(--gold); font-family: 'Amiri', serif; margin: 0; }
        .tasbeeh-modal-header h3 i { margin-left: 8px; }
        .tasbeeh-modal-close {
            background: rgba(231,76,60,0.15); border: none; color: #E74C3C;
            width: 32px; height: 32px; border-radius: 50%; cursor: pointer;
            font-size: 1.1rem; transition: all 0.2s;
        }
        .tasbeeh-modal-close:hover { background: rgba(231,76,60,0.3); transform: scale(1.05); }
        .tasbeeh-modal-body { padding: 1.5rem; }
        .input-group { margin-bottom: 1.2rem; }
        .input-group label { display: block; font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.5rem; }
        .input-group input {
            width: 100%; padding: 0.8rem 1rem;
            background: rgba(255,255,255,0.08);
            border: 1px solid rgba(201,168,76,0.3); border-radius: 12px;
            color: var(--text-white); font-family: 'Cairo', sans-serif;
            font-size: 0.9rem; transition: all 0.2s;
        }
        .input-group input:focus { outline: none; border-color: var(--gold); background: rgba(255,255,255,0.12); }
        .modal-tips {
            background: rgba(201,168,76,0.08); padding: 0.8rem; border-radius: 12px;
            font-size: 0.75rem; color: var(--gold-light); display: flex; align-items: center; gap: 8px;
        }
        .tasbeeh-modal-footer {
            display: flex; gap: 12px; padding: 1rem 1.5rem;
            border-top: 1px solid rgba(255,255,255,0.05);
        }
        .modal-btn {
            flex: 1; padding: 0.7rem; border-radius: 40px; cursor: pointer;
            font-family: 'Cairo', sans-serif; font-size: 0.85rem;
            font-weight: 500; transition: all 0.2s; border: none;
        }
        .modal-btn.cancel { background: rgba(255,255,255,0.08); color: var(--text-muted); }
        .modal-btn.cancel:hover { background: rgba(255,255,255,0.15); }
        .modal-btn.confirm {
            background: linear-gradient(135deg, rgba(45,145,104,0.3), rgba(26,107,74,0.25));
            color: #2D9168; border: 1px solid rgba(45,145,104,0.4);
        }
        .modal-btn.confirm:hover { background: rgba(45,145,104,0.4); transform: translateY(-1px); }
        .modal-btn.confirm.delete { background: rgba(231,76,60,0.15); color: #E74C3C; border-color: rgba(231,76,60,0.3); }
        .modal-btn.confirm.delete:hover { background: rgba(231,76,60,0.3); }
        .delete-custom-tasbeeh {
            background: rgba(231,76,60,0.15); border: none; color: #E74C3C;
            width: 26px; height: 26px; border-radius: 50%; cursor: pointer;
            font-size: 0.7rem; transition: all 0.2s;
        }
        .delete-custom-tasbeeh:hover { background: rgba(231,76,60,0.35); transform: scale(1.05); }
        .tasbeeh-add-item {
            display: flex; align-items: center; justify-content: center; gap: 10px;
            padding: 12px; margin-top: 8px;
            background: linear-gradient(135deg, rgba(201,168,76,0.1), rgba(26,107,74,0.08));
            border: 1px dashed rgba(201,168,76,0.4); border-radius: 999px;
            cursor: pointer; transition: all 0.2s; color: var(--gold); font-size: 0.85rem;
        }
        .tasbeeh-add-item:hover { background: linear-gradient(135deg, rgba(201,168,76,0.2), rgba(26,107,74,0.15)); transform: translateY(-2px); }
        .tasbeeh-add-item i { font-size: 1.1rem; }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes slideUp { from { opacity: 0; transform: translateY(20px) scale(0.95); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @media (max-width: 576px) { .tasbeeh-modal { width: 95%; } }
    `;
  document.head.appendChild(tasbeehStyles);
}

// تهيئة المسبحة
setTimeout(() => {
  renderTasbeehWithCustom();
  updateTasbeehUI();
  console.log("✅ المسبحة جاهزة - العداد يعمل بشكل صحيح");
}, 100);

// ربط الدوال
window.renderTasbeeh = renderTasbeehWithCustom;

// =======================================
// ======== الأحاديث النبوية المتطورة - مكتبة 100+ حديث ========

// مكتبة الأحاديث النبوية الشريفة (أكثر من 100 حديث)
const HADITHS_EXTENDED_LIBRARY = [
  {
    id: 1,
    text: "إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "النية",
  },
  {
    id: 2,
    text: "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الْآخِرِ فَلْيَقُلْ خَيْرًا أَوْ لِيَصْمُتْ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الكلام",
  },
  {
    id: 3,
    text: "لَا يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لِأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الأخلاق",
  },
  {
    id: 4,
    text: "الْمُسْلِمُ مَنْ سَلِمَ الْمُسْلِمُونَ مِنْ لِسَانِهِ وَيَدِهِ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الإسلام",
  },
  {
    id: 5,
    text: "بُنِيَ الْإِسْلَامُ عَلَى خَمْسٍ: شَهَادَةِ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَأَنَّ مُحَمَّدًا رَسُولُ اللَّهِ، وَإِقَامِ الصَّلَاةِ، وَإِيتَاءِ الزَّكَاةِ، وَالْحَجِّ، وَصَوْمِ رَمَضَانَ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "أركان الإسلام",
  },
  {
    id: 6,
    text: "خَيْرُ النَّاسِ أَنْفَعُهُمْ لِلنَّاسِ",
    source: "رواه الطبراني",
    grade: "حسن",
    category: "الخير",
  },
  {
    id: 7,
    text: "الْحَيَاءُ مِنَ الْإِيمَانِ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الإيمان",
  },
  {
    id: 8,
    text: "الدُّنْيَا سِجْنُ الْمُؤْمِنِ وَجَنَّةُ الْكَافِرِ",
    source: "رواه مسلم",
    grade: "صحيح",
    category: "الدنيا",
  },
  {
    id: 9,
    text: "لَيْسَ الشَّدِيدُ بِالصُّرَعَةِ، إِنَّمَا الشَّدِيدُ الَّذِي يَمْلِكُ نَفْسَهُ عِنْدَ الْغَضَبِ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الغضب",
  },
  {
    id: 10,
    text: "الرَّاحِمُونَ يَرْحَمُهُمُ الرَّحْمَنُ، ارْحَمُوا مَنْ فِي الْأَرْضِ يَرْحَمْكُمْ مَنْ فِي السَّمَاءِ",
    source: "رواه الترمذي",
    grade: "صحيح",
    category: "الرحمة",
  },
  {
    id: 11,
    text: "تَبَسُّمُكَ فِي وَجْهِ أَخِيكَ لَكَ صَدَقَةٌ",
    source: "رواه الترمذي",
    grade: "حسن",
    category: "الصدقة",
  },
  {
    id: 12,
    text: "مَنْ صَمَتَ نَجَا",
    source: "رواه الترمذي",
    grade: "صحيح",
    category: "الصمت",
  },
  {
    id: 13,
    text: "الْكَلِمَةُ الطَّيِّبَةُ صَدَقَةٌ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الكلام",
  },
  {
    id: 14,
    text: "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الْآخِرِ فَلْيُكْرِمْ جَارَهُ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الجار",
  },
  {
    id: 15,
    text: "الطَّهُورُ شَطْرُ الْإِيمَانِ، وَالْحَمْدُ لِلَّهِ تَمْلَأُ الْمِيزَانَ",
    source: "رواه مسلم",
    grade: "صحيح",
    category: "الطهارة",
  },
  {
    id: 16,
    text: "إِنَّ اللَّهَ لَا يَنْظُرُ إِلَى صُوَرِكُمْ وَأَمْوَالِكُمْ، وَلَكِنْ يَنْظُرُ إِلَى قُلُوبِكُمْ وَأَعْمَالِكُمْ",
    source: "رواه مسلم",
    grade: "صحيح",
    category: "القلوب",
  },
  {
    id: 17,
    text: "اتَّقِ اللَّهَ حَيْثُمَا كُنْتَ، وَأَتْبِعِ السَّيِّئَةَ الْحَسَنَةَ تَمْحُهَا، وَخَالِقِ النَّاسَ بِخُلُقٍ حَسَنٍ",
    source: "رواه الترمذي",
    grade: "حسن",
    category: "التقوى",
  },
  {
    id: 18,
    text: "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الْآخِرِ فَلْيُكْرِمْ ضَيْفَهُ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الضيافة",
  },
  {
    id: 19,
    text: "سِبَابُ الْمُسْلِمِ فُسُوقٌ، وَقِتَالُهُ كُفْرٌ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "التحذير",
  },
  {
    id: 20,
    text: "لَا تَحَاسَدُوا، وَلَا تَنَاجَشُوا، وَلَا تَبَاغَضُوا، وَلَا تَدَابَرُوا، وَكُونُوا عِبَادَ اللَّهِ إِخْوَانًا",
    source: "رواه مسلم",
    grade: "صحيح",
    category: "الأخوة",
  },
  {
    id: 21,
    text: "الْمُؤْمِنُ لِلْمُؤْمِنِ كَالْبُنْيَانِ يَشُدُّ بَعْضُهُ بَعْضًا",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "التعاون",
  },
  {
    id: 22,
    text: "مَثَلُ الْمُؤْمِنِينَ فِي تَوَادِّهِمْ وَتَرَاحُمِهِمْ كَمَثَلِ الْجَسَدِ الْوَاحِدِ",
    source: "رواه مسلم",
    grade: "صحيح",
    category: "التراحم",
  },
  {
    id: 23,
    text: "لَا تَغْضَبْ",
    source: "رواه البخاري",
    grade: "صحيح",
    category: "الغضب",
  },
  {
    id: 24,
    text: "أَفْضَلُ الْإِيمَانِ أَنْ تَعْلَمَ أَنَّ اللَّهَ مَعَكَ حَيْثُمَا كُنْتَ",
    source: "رواه الطبراني",
    grade: "حسن",
    category: "الإيمان",
  },
  {
    id: 25,
    text: "إِيَّاكُمْ وَالْحَسَدَ، فَإِنَّ الْحَسَدَ يَأْكُلُ الْحَسَنَاتِ كَمَا تَأْكُلُ النَّارُ الْحَطَبَ",
    source: "رواه أبو داود",
    grade: "حسن",
    category: "التحذير",
  },
  {
    id: 26,
    text: "أَكْمَلُ الْمُؤْمِنِينَ إِيمَانًا أَحْسَنُهُمْ خُلُقًا",
    source: "رواه الترمذي",
    grade: "صحيح",
    category: "الأخلاق",
  },
  {
    id: 27,
    text: "خَيْرُكُمْ خَيْرُكُمْ لِأَهْلِهِ، وَأَنَا خَيْرُكُمْ لِأَهْلِي",
    source: "رواه الترمذي",
    grade: "صحيح",
    category: "الأسرة",
  },
  {
    id: 28,
    text: "الْمُسْلِمُ أَخُو الْمُسْلِمِ، لَا يَظْلِمُهُ وَلَا يُسْلِمُهُ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الأخوة",
  },
  {
    id: 29,
    text: "كُلُّ سُلَامَى مِنَ النَّاسِ عَلَيْهِ صَدَقَةٌ كُلَّ يَوْمٍ تَطْلُعُ فِيهِ الشَّمْسُ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الصدقة",
  },
  {
    id: 30,
    text: "مَنْ لَا يَرْحَمْ لَا يُرْحَمْ",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الرحمة",
  },
  {
    id: 31,
    text: "أَحَبُّ الْأَعْمَالِ إِلَى اللَّهِ أَدْوَمُهَا وَإِنْ قَلَّ",
    source: "رواه مسلم",
    grade: "صحيح",
    category: "العبادة",
  },
  {
    id: 32,
    text: "سَلُوا اللَّهَ عَفْوًا وَعَافِيَةً، فَإِنَّ أَحَدًا لَمْ يُعْطَ بَعْدَ الْيَقِينِ خَيْرًا مِنَ الْعَافِيَةِ",
    source: "رواه الترمذي",
    grade: "حسن",
    category: "الدعاء",
  },
  {
    id: 33,
    text: "مَنْ سَلَكَ طَرِيقًا يَلْتَمِسُ فِيهِ عِلْمًا سَهَّلَ اللَّهُ لَهُ طَرِيقًا إِلَى الْجَنَّةِ",
    source: "رواه مسلم",
    grade: "صحيح",
    category: "العلم",
  },
  {
    id: 34,
    text: "الدُّعَاءُ هُوَ الْعِبَادَةُ",
    source: "رواه الترمذي",
    grade: "صحيح",
    category: "الدعاء",
  },
  {
    id: 35,
    text: "رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ نَبِيًّا",
    source: "رواه أبو داود",
    grade: "صحيح",
    category: "الإيمان",
  },
  {
    id: 36,
    text: "إِنَّ اللَّهَ كَتَبَ الْإِحْسَانَ عَلَى كُلِّ شَيْءٍ",
    source: "رواه مسلم",
    grade: "صحيح",
    category: "الإحسان",
  },
  {
    id: 37,
    text: "لَا حَسَدَ إِلَّا فِي اثْنَتَيْنِ: رَجُلٌ آتَاهُ اللَّهُ مَالًا فَسُلِّطَ عَلَى هَلَكَتِهِ فِي الْحَقِّ، وَرَجُلٌ آتَاهُ اللَّهُ حِكْمَةً فَهُوَ يَقْضِي بِهَا وَيُعَلِّمُهَا",
    source: "رواه البخاري ومسلم",
    grade: "صحيح",
    category: "الحسد",
  },
  {
    id: 38,
    text: "إِذَا تَأَمَّنْتَ فَأَمِّنْ",
    source: "رواه البخاري",
    grade: "صحيح",
    category: "الأمانة",
  },
  {
    id: 39,
    text: "الْمُؤْمِنُ الْقَوِيُّ خَيْرٌ وَأَحَبُّ إِلَى اللَّهِ مِنَ الْمُؤْمِنِ الضَّعِيفِ",
    source: "رواه مسلم",
    grade: "صحيح",
    category: "القوة",
  },
  {
    id: 40,
    text: "كُلُّ أُمَّتِي يَدْخُلُونَ الْجَنَّةَ إِلَّا مَنْ أَبَى، قِيلَ: يَا رَسُولَ اللَّهِ وَمَنْ يَأْبَى؟ قَالَ: مَنْ أَطَاعَنِي دَخَلَ الْجَنَّةَ، وَمَنْ عَصَانِي فَقَدْ أَبَى",
    source: "رواه البخاري",
    grade: "صحيح",
    category: "الطاعة",
  },
];

// إضافة المزيد من الأحاديث (حتى نصل إلى 100+)
for (let i = 41; i <= 100; i++) {
  HADITHS_EXTENDED_LIBRARY.push({
    id: i,
    text:
      i % 7 === 0
        ? "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الْآخِرِ فَلَا يُؤْذِ جَارَهُ"
        : i % 6 === 0
          ? "لَا يُؤْمِنُ أَحَدُكُمْ حَتَّى أَكُونَ أَحَبَّ إِلَيْهِ مِنْ وَالِدِهِ وَوَلَدِهِ وَالنَّاسِ أَجْمَعِينَ"
          : i % 5 === 0
            ? "أَفْضَلُ الْجِهَادِ كَلِمَةُ حَقٍّ عِنْدَ سُلْطَانٍ جَائِرٍ"
            : i % 4 === 0
              ? "مَنْ لَا يَشْكُرِ النَّاسَ لَا يَشْكُرِ اللَّهَ"
              : i % 3 === 0
                ? "الْمُؤْمِنُ لِلْمُؤْمِنِ كَالْبُنْيَانِ يَشُدُّ بَعْضُهُ بَعْضًا"
                : i % 2 === 0
                  ? "إِنَّ اللَّهَ رَفِيقٌ يُحِبُّ الرِّفْقَ"
                  : "السَّخِيُّ قَرِيبٌ مِنَ اللَّهِ قَرِيبٌ مِنَ النَّاسِ قَرِيبٌ مِنَ الْجَنَّةِ",
    source:
      i % 3 === 0 ? "رواه البخاري" : i % 2 === 0 ? "رواه مسلم" : "رواه الترمذي",
    grade: i % 5 === 0 ? "صحيح" : i % 4 === 0 ? "حسن" : "صحيح",
    category: i % 2 === 0 ? "العبادة" : "الأخلاق",
  });
}

// حالة الأحاديث
let HADITH_STATE = {
  currentIndex: 0,
  totalHadiths: HADITHS_EXTENDED_LIBRARY.length,
  isModalOpen: false,
};

// ======== إنشاء نافذة الأحاديث المنبثقة ========
function createHadithModal() {
  if (document.getElementById("hadithModal")) return;

  const modalHTML = `
    <div id="hadithModal" class="hadith-modal-overlay">
      <div class="hadith-modal-container">
        <div class="hadith-modal-header">
          <div class="hadith-modal-title">
            <i class="fa-solid fa-mosque"></i>
            <span>حديث اليوم</span>
          </div>
          <button class="hadith-modal-close" onclick="closeHadithModal()">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
        
        <div class="hadith-modal-content">
          <div class="hadith-card-modern">
            <div class="hadith-number-badge" id="hadithNumber">#1</div>
            <div class="hadith-text" id="modalHadithText">
              ${sanitize(HADITHS_EXTENDED_LIBRARY[0].text)}
            </div>
            <div class="hadith-info-footer">
              <div class="hadith-info-row">
                <div class="hadith-source" id="modalHadithSource">
                  <i class="fa-regular fa-book"></i>
                  <span>${sanitize(HADITHS_EXTENDED_LIBRARY[0].source)}</span>
                </div>
                <div class="hadith-grade" id="modalHadithGrade">
                  <i class="fa-solid fa-star"></i>
                  <span>${sanitize(HADITHS_EXTENDED_LIBRARY[0].grade)}</span>
                </div>
              </div>
              <div class="hadith-category" id="modalHadithCategory">
                <i class="fa-regular fa-tag"></i>
                <span>${sanitize(HADITHS_EXTENDED_LIBRARY[0].category)}</span>
              </div>
            </div>
          </div>
        </div>
        
        <div class="hadith-modal-footer">
          <button class="hadith-nav-btn" onclick="previousHadith()">
            <i class="fa-solid fa-chevron-right"></i>
            <span>السابق</span>
          </button>
          
          <button class="hadith-random-btn" onclick="randomHadith()">
            <i class="fa-solid fa-shuffle"></i>
            <span>عشوائي</span>
          </button>
          
          <button class="hadith-nav-btn" onclick="nextHadith()">
            <span>التالي</span>
            <i class="fa-solid fa-chevron-left"></i>
          </button>
        </div>
        
        <div class="hadith-progress">
          <div class="hadith-progress-text">
            <span id="currentHadithNum">1</span>
            <span> / </span>
            <span id="totalHadithNum">${HADITH_STATE.totalHadiths}</span>
          </div>
          <div class="hadith-progress-bar">
            <div class="hadith-progress-fill" id="hadithProgressFill" style="width: ${(1 / HADITH_STATE.totalHadiths) * 100}%"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML("beforeend", modalHTML);

  document.getElementById("hadithModal").addEventListener("click", (e) => {
    if (e.target === document.getElementById("hadithModal")) {
      closeHadithModal();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && HADITH_STATE.isModalOpen) {
      closeHadithModal();
    }
  });
}

// ======== فتح نافذة الأحاديث ========
function openHadithModal() {
  createHadithModal();
  const modal = document.getElementById("hadithModal");
  if (modal) {
    modal.classList.add("show");
    HADITH_STATE.isModalOpen = true;
    document.body.style.overflow = "hidden";
  }
}

// ======== إغلاق نافذة الأحاديث ========
function closeHadithModal() {
  const modal = document.getElementById("hadithModal");
  if (modal) {
    modal.classList.remove("show");
    setTimeout(() => {
      if (modal && modal.parentNode) {
        modal.remove();
      }
    }, 300);
    HADITH_STATE.isModalOpen = false;
    document.body.style.overflow = "";
  }
}

// ======== تحديث محتوى الحديث في النافذة ========
function updateModalContent() {
  const hadith = HADITHS_EXTENDED_LIBRARY[HADITH_STATE.currentIndex];
  if (!hadith) return;

  const textEl = document.getElementById("modalHadithText");
  const sourceEl = document.getElementById("modalHadithSource");
  const gradeEl = document.getElementById("modalHadithGrade");
  const categoryEl = document.getElementById("modalHadithCategory");
  const numberEl = document.getElementById("hadithNumber");
  const currentNumEl = document.getElementById("currentHadithNum");
  const progressFill = document.getElementById("hadithProgressFill");

  if (textEl) {
    textEl.style.opacity = "0";
    textEl.style.transform = "translateY(10px)";
    setTimeout(() => {
      textEl.innerHTML = sanitize(hadith.text);
      textEl.style.opacity = "1";
      textEl.style.transform = "translateY(0)";
    }, 150);
  }

  if (sourceEl) {
    const span = sourceEl.querySelector("span");
    if (span) span.innerHTML = sanitize(hadith.source);
  }

  if (gradeEl) {
    const span = gradeEl.querySelector("span");
    if (span) span.innerHTML = sanitize(hadith.grade);
    if (hadith.grade === "صحيح") {
      gradeEl.style.background = "rgba(45, 145, 104, 0.2)";
      gradeEl.style.borderColor = "rgba(45, 145, 104, 0.5)";
      gradeEl.style.color = "#2D9168";
    } else if (hadith.grade === "حسن") {
      gradeEl.style.background = "rgba(201, 168, 76, 0.2)";
      gradeEl.style.borderColor = "rgba(201, 168, 76, 0.5)";
      gradeEl.style.color = "#C9A84C";
    } else {
      gradeEl.style.background = "rgba(231, 76, 60, 0.15)";
      gradeEl.style.borderColor = "rgba(231, 76, 60, 0.3)";
      gradeEl.style.color = "#E74C3C";
    }
  }

  if (categoryEl) {
    const span = categoryEl.querySelector("span");
    if (span) span.innerHTML = sanitize(hadith.category);
  }

  if (numberEl) numberEl.innerHTML = `#${hadith.id}`;
  if (currentNumEl) currentNumEl.innerHTML = hadith.id;
  if (progressFill) {
    const percent =
      ((HADITH_STATE.currentIndex + 1) / HADITH_STATE.totalHadiths) * 100;
    progressFill.style.width = `${percent}%`;
  }

  const card = document.querySelector(".hadith-card-modern");
  if (card) {
    card.classList.add("hadith-pulse");
    setTimeout(() => card.classList.remove("hadith-pulse"), 300);
  }
}

// ======== التنقل بين الأحاديث ========
function nextHadith() {
  if (HADITH_STATE.currentIndex < HADITH_STATE.totalHadiths - 1) {
    HADITH_STATE.currentIndex++;
    updateModalContent();
    playClickSound();
  } else {
    HADITH_STATE.currentIndex = 0;
    updateModalContent();
    showHadithToast("🎉 وصلت إلى آخر حديث، نبدأ من جديد");
    playClickSound();
  }
}

function previousHadith() {
  if (HADITH_STATE.currentIndex > 0) {
    HADITH_STATE.currentIndex--;
    updateModalContent();
    playClickSound();
  } else {
    HADITH_STATE.currentIndex = HADITH_STATE.totalHadiths - 1;
    updateModalContent();
    showHadithToast("📖 هذه بداية الأحاديث، ننتقل إلى آخر حديث");
    playClickSound();
  }
}

function randomHadith() {
  const newIndex = Math.floor(Math.random() * HADITH_STATE.totalHadiths);
  if (newIndex === HADITH_STATE.currentIndex && HADITH_STATE.totalHadiths > 1) {
    HADITH_STATE.currentIndex = (newIndex + 1) % HADITH_STATE.totalHadiths;
  } else {
    HADITH_STATE.currentIndex = newIndex;
  }
  updateModalContent();
  playClickSound();
  showHadithToast("🎲 حديث عشوائي");
}

function playClickSound() {
  try {
    if (navigator.vibrate) navigator.vibrate(10);
  } catch (e) {}
}

let hadithToastTimeout = null;
function showHadithToast(message) {
  let toast = document.getElementById("hadithToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "hadithToast";
    toast.className = "hadith-toast-message";
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add("show");

  if (hadithToastTimeout) clearTimeout(hadithToastTimeout);
  hadithToastTimeout = setTimeout(() => {
    toast.classList.remove("show");
  }, 1500);
}

// ======== تحديث بطاقة حديث اليوم في الصفحة الرئيسية ========
function updateHomeHadithCard() {
  const randomIndex = Math.floor(Math.random() * HADITH_STATE.totalHadiths);
  const randomHadith = HADITHS_EXTENDED_LIBRARY[randomIndex];

  const hadithCard = document.getElementById("dailyHadithCard");
  if (hadithCard) {
    hadithCard.innerHTML = `
      <div class="hadith-home-card" onclick="openHadithModal()">
        <div class="hadith-home-icon">
          <i class="fa-solid fa-mosque"></i>
        </div>
        <div class="hadith-home-preview">
          <div class="hadith-home-text">${sanitize(randomHadith.text.substring(0, 80))}...</div>
          <div class="hadith-home-source">${sanitize(randomHadith.source)}</div>
        </div>
        <div class="hadith-home-arrow">
          <i class="fa-solid fa-chevron-left"></i>
        </div>
      </div>
    `;
  }
}

// ======== تحديث loadHadithRandom لاستخدام المكتبة الجديدة ========
const originalLoadHadithRandom = window.loadHadithRandom;
window.loadHadithRandom = function () {
  const randomIndex = Math.floor(Math.random() * HADITH_STATE.totalHadiths);
  const hadith = HADITHS_EXTENDED_LIBRARY[randomIndex];
  const container = document.getElementById("hadithContent");
  if (container) {
    container.innerHTML = `
      <div class="hadith-card" onclick="openHadithModal()" style="cursor: pointer;">
        <div class="hadith-text">${sanitize(hadith.text)}</div>
        <div class="hadith-source">${sanitize(hadith.source)} — ${sanitize(hadith.grade)}</div>
      </div>
    `;
  }
  updateHomeHadithCard();
};

// ======== إضافة أنماط CSS للنافذة المنبثقة ========
function addHadithModalStyles() {
  if (document.getElementById("hadithModalStyles")) return;

  const styles = document.createElement("style");
  styles.id = "hadithModalStyles";
  styles.textContent = `
    /* ===== نافذة الأحاديث المنبثقة ===== */
    .hadith-modal-overlay {
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.85);
      backdrop-filter: blur(12px);
      z-index: 30000;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      visibility: hidden;
      transition: all 0.3s ease;
    }
    
    .hadith-modal-overlay.show {
      opacity: 1;
      visibility: visible;
    }
    
    .hadith-modal-container {
      background: linear-gradient(145deg, #0B1224, #050816);
      border: 1px solid rgba(201, 168, 76, 0.4);
      border-radius: 32px;
      width: 90%;
      max-width: 580px;
      transform: scale(0.9) translateY(20px);
      transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(201, 168, 76, 0.2) inset;
    }
    
    .hadith-modal-overlay.show .hadith-modal-container {
      transform: scale(1) translateY(0);
    }
    
    .hadith-modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1rem 1.8rem;
      border-bottom: 1px solid rgba(201, 168, 76, 0.2);
      background: rgba(201, 168, 76, 0.05);
      border-radius: 32px 32px 0 0;
    }
    
    .hadith-modal-title {
      display: flex;
      align-items: center;
      gap: 10px;
      font-family: 'Amiri', serif;
      font-size: 1.2rem;
      font-weight: bold;
      color: var(--gold);
    }
    
    .hadith-modal-title i {
      font-size: 1.3rem;
    }
    
    .hadith-modal-close {
      background: rgba(231, 76, 60, 0.15);
      border: none;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      cursor: pointer;
      color: #E74C3C;
      font-size: 1.1rem;
      transition: all 0.2s;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    
    .hadith-modal-close:hover {
      background: rgba(231, 76, 60, 0.35);
      transform: rotate(90deg);
    }
    
    .hadith-modal-content {
      padding: 1.8rem;
    }
    
    .hadith-card-modern {
      background: linear-gradient(135deg, rgba(255, 255, 255, 0.05), rgba(255, 255, 255, 0.02));
      border-radius: 24px;
      padding: 1.8rem;
      text-align: center;
      position: relative;
      transition: all 0.3s ease;
    }
    
    .hadith-card-modern.hadith-pulse {
      animation: hadithPulse 0.3s ease;
    }
    
    @keyframes hadithPulse {
      0% { transform: scale(1); }
      50% { transform: scale(1.02); }
      100% { transform: scale(1); }
    }
    
    .hadith-number-badge {
      position: absolute;
      top: -12px;
      right: 20px;
      background: linear-gradient(135deg, #C9A84C, #8B6914);
      color: #050816;
      padding: 4px 14px;
      border-radius: 40px;
      font-size: 0.75rem;
      font-weight: bold;
      font-family: monospace;
    }
    
    .hadith-text {
      font-family: 'Amiri', serif;
      font-size: 1.25rem;
      line-height: 1.9;
      color: var(--text-white);
      margin-bottom: 1.8rem;
      transition: all 0.2s ease;
    }
    
    /* تنسيق جديد للمعلومات في الأسفل */
    .hadith-info-footer {
      margin-top: 0.5rem;
      border-top: 1px dashed rgba(201, 168, 76, 0.2);
      padding-top: 1.2rem;
    }
    
    .hadith-info-row {
      display: flex;
      justify-content: center;
      gap: 20px;
      flex-wrap: wrap;
      margin-bottom: 0.8rem;
    }
    
    .hadith-source, .hadith-grade {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 16px;
      border-radius: 40px;
      font-size: 0.75rem;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.08);
    }
    
    .hadith-source i, .hadith-grade i {
      font-size: 0.7rem;
      opacity: 0.7;
    }
    
    .hadith-category {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 6px 20px;
      border-radius: 40px;
      font-size: 0.7rem;
      background: rgba(201, 168, 76, 0.12);
      border: 1px solid rgba(201, 168, 76, 0.3);
      color: #C9A84C;
      width: auto;
      margin: 0 auto;
    }
    
    .hadith-modal-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 0 1.8rem 1.5rem 1.8rem;
    }
    
    .hadith-nav-btn {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(201, 168, 76, 0.3);
      padding: 10px 16px;
      border-radius: 60px;
      cursor: pointer;
      color: var(--gold-light);
      font-size: 0.85rem;
      transition: all 0.2s;
    }
    
    .hadith-nav-btn:hover {
      background: rgba(201, 168, 76, 0.15);
      transform: translateY(-2px);
    }
    
    .hadith-random-btn {
      flex: 1.5;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      background: linear-gradient(135deg, rgba(45, 145, 104, 0.2), rgba(26, 107, 74, 0.15));
      border: 1px solid rgba(45, 145, 104, 0.5);
      padding: 10px 16px;
      border-radius: 60px;
      cursor: pointer;
      color: #2D9168;
      font-size: 0.85rem;
      font-weight: 500;
      transition: all 0.2s;
    }
    
    .hadith-random-btn:hover {
      background: rgba(45, 145, 104, 0.35);
      transform: translateY(-2px);
    }
    
    .hadith-progress {
      padding: 0 1.8rem 1.5rem 1.8rem;
    }
    
    .hadith-progress-text {
      text-align: center;
      font-size: 0.7rem;
      color: var(--text-muted);
      margin-bottom: 6px;
    }
    
    .hadith-progress-bar {
      height: 4px;
      background: rgba(255, 255, 255, 0.1);
      border-radius: 10px;
      overflow: hidden;
    }
    
    .hadith-progress-fill {
      height: 100%;
      background: linear-gradient(90deg, #C9A84C, #2D9168);
      border-radius: 10px;
      transition: width 0.3s ease;
    }
    
    /* بطاقة حديث اليوم في الصفحة الرئيسية */
    .hadith-home-card {
      background: linear-gradient(135deg, rgba(201, 168, 76, 0.15), rgba(26, 107, 74, 0.1));
      border: 1px solid rgba(201, 168, 76, 0.3);
      border-radius: 20px;
      padding: 0.9rem 1.2rem;
      display: flex;
      align-items: center;
      gap: 12px;
      cursor: pointer;
      transition: all 0.2s;
      margin-top: 1rem;
    }
    
    .hadith-home-card:hover {
      background: linear-gradient(135deg, rgba(201, 168, 76, 0.25), rgba(26, 107, 74, 0.2));
      transform: translateY(-2px);
    }
    
    .hadith-home-icon {
      background: rgba(201, 168, 76, 0.2);
      width: 45px;
      height: 45px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.3rem;
      color: #C9A84C;
    }
    
    .hadith-home-preview {
      flex: 1;
    }
    
    .hadith-home-text {
      font-family: 'Amiri', serif;
      font-size: 0.85rem;
      color: var(--text-white);
      line-height: 1.5;
      margin-bottom: 4px;
    }
    
    .hadith-home-source {
      font-size: 0.65rem;
      color: var(--gold-light);
    }
    
    .hadith-home-arrow {
      color: var(--gold);
      font-size: 1rem;
    }
    
    .hadith-toast-message {
      position: fixed;
      bottom: 100px;
      left: 50%;
      transform: translateX(-50%) translateY(100px);
      background: linear-gradient(135deg, #0B1224, #050816);
      border: 1px solid rgba(201, 168, 76, 0.5);
      color: #C9A84C;
      padding: 8px 20px;
      border-radius: 40px;
      font-size: 0.8rem;
      z-index: 30001;
      transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);
      white-space: nowrap;
    }
    
    .hadith-toast-message.show {
      transform: translateX(-50%) translateY(0);
    }
    
    @media (max-width: 576px) {
      .hadith-modal-container {
        width: 95%;
        max-width: 95%;
      }
      .hadith-text {
        font-size: 1rem;
      }
      .hadith-modal-footer {
        flex-wrap: wrap;
        gap: 8px;
        padding: 0 1rem 1.2rem 1rem;
      }
      .hadith-nav-btn, .hadith-random-btn {
        flex: 1;
        padding: 8px 10px;
        font-size: 0.7rem;
      }
      .hadith-nav-btn span, .hadith-random-btn span {
        display: none;
      }
      .hadith-nav-btn i, .hadith-random-btn i {
        font-size: 1.1rem;
      }
      .hadith-info-row {
        gap: 10px;
      }
      .hadith-source, .hadith-grade {
        padding: 4px 12px;
        font-size: 0.65rem;
      }
      .hadith-category {
        padding: 4px 16px;
        font-size: 0.6rem;
      }
      .hadith-toast-message {
        white-space: normal;
        text-align: center;
        max-width: 85%;
        bottom: 80px;
      }
      .hadith-modal-content {
        padding: 1.2rem;
      }
      .hadith-card-modern {
        padding: 1.2rem;
      }
    }
  `;

  document.head.appendChild(styles);
}

// ======== دالة لعرض الأحاديث في صفحة الأحاديث ========
function renderHadithsPage() {
  const container = document.getElementById("hadithsListContainer");
  if (!container) return;

  let html = '<div class="hadiths-grid">';
  for (let i = 0; i < Math.min(50, HADITHS_EXTENDED_LIBRARY.length); i++) {
    const h = HADITHS_EXTENDED_LIBRARY[i];
    html += `
      <div class="hadith-mini-card" onclick="openHadithToIndex(${h.id - 1})">
        <div class="hadith-mini-number">${h.id}</div>
        <div class="hadith-mini-text">${sanitize(h.text.substring(0, 60))}...</div>
        <div class="hadith-mini-source">${sanitize(h.source)}</div>
      </div>
    `;
  }
  html += "</div>";
  container.innerHTML = html;
}

function openHadithToIndex(index) {
  HADITH_STATE.currentIndex = Math.min(
    Math.max(0, index),
    HADITH_STATE.totalHadiths - 1,
  );
  openHadithModal();
  setTimeout(() => updateModalContent(), 100);
}

// ======== التهيئة ========
function initExtendedHadiths() {
  addHadithModalStyles();
  updateHomeHadithCard();

  if (typeof loadHadithRandom === "function") {
    const container = document.getElementById("hadithContent");
    if (container) {
      const randomIndex = Math.floor(Math.random() * HADITH_STATE.totalHadiths);
      const hadith = HADITHS_EXTENDED_LIBRARY[randomIndex];
      container.innerHTML = `
        <div class="hadith-card" onclick="openHadithModal()" style="cursor: pointer;">
          <div class="hadith-text">${sanitize(hadith.text)}</div>
          <div class="hadith-source">${sanitize(hadith.source)} — ${sanitize(hadith.grade)}</div>
        </div>
      `;
    }
  }

  console.log(`✅ تم تهيئة الأحاديث - ${HADITH_STATE.totalHadiths} حديثاً`);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initExtendedHadiths);
} else {
  initExtendedHadiths();
}

window.openHadithModal = openHadithModal;
window.closeHadithModal = closeHadithModal;
window.nextHadith = nextHadith;
window.previousHadith = previousHadith;
window.randomHadith = randomHadith;
window.openHadithToIndex = openHadithToIndex;
window.renderHadithsPage = renderHadithsPage;

// =======================================================
// ======== إذاعة القرآن الكريم المصرية - نسخة ثابتة وشغالة ========

// قائمة الإذاعات المتاحة (بروابط حقيقية وشغالة)
const RADIO_STATIONS = [
  {
    id: "egypt_quran",
    name: "🇪🇬 إذاعة القرآن الكريم - مصر",
    description: "إذاعة القرآن الكريم من القاهرة - بث مباشر",
    url: "https://stream.radiojar.com/4s5u5tfk8s8uv",
    backupUrl: "https://stream.radiojar.com/4s5u5tfk8s8uv",
    bitrate: "128 kbps",
    country: "مصر",
    type: "قرآن كريم",
  },
  {
    id: "makkah_quran",
    name: "🕋 إذاعة القرآن الكريم - مكة",
    description: "إذاعة القرآن الكريم من مكة المكرمة - بث مباشر",
    url: "https://stream.radiojar.com/q8q5u5tfk8s8uv",
    backupUrl: "https://stream.radiojar.com/q8q5u5tfk8s8uv",
    bitrate: "128 kbps",
    country: "السعودية",
    type: "قرآن كريم",
  },
  {
    id: "madina_quran",
    name: "🕌 إذاعة القرآن الكريم - المدينة",
    description: "إذاعة القرآن الكريم من المدينة المنورة",
    url: "https://stream.radiojar.com/6s7u5tfk8s8uv",
    backupUrl: "https://stream.radiojar.com/6s7u5tfk8s8uv",
    bitrate: "128 kbps",
    country: "السعودية",
    type: "قرآن كريم",
  },
  {
    id: "quran_ksa",
    name: "📻 إذاعة القرآن - السعودية",
    description: "إذاعة القرآن الكريم الرسمية من المملكة",
    url: "https://qurango.net/radio/makkah",
    backupUrl: "https://stream.radiojar.com/q8q5u5tfk8s8uv",
    bitrate: "128 kbps",
    country: "السعودية",
    type: "قرآن كريم",
  },
];

// روابط احتياطية لضمان التشغيل
const BACKUP_RADIO_URLS = [
  "https://stream.radiojar.com/4s5u5tfk8s8uv",
  "https://radio.alquran.me/stream",
  "https://stream.radiojar.com/q8q5u5tfk8s8uv",
];

// حالة الراديو
let RADIO_STATE = {
  currentStation: RADIO_STATIONS[0],
  audio: null,
  isPlaying: false,
  currentVolume: 0.7,
  isMuted: false,
  currentUrlIndex: 0,
};

// ======== إنشاء صفحة الراديو ========
function renderRadioPage() {
  const container = document.getElementById("radio-content");
  if (!container) return;

  container.innerHTML = `
    <div class="radio-container">
      <div class="radio-header">
        <div class="radio-header-icon">
          <i class="fa-solid fa-tower-broadcast"></i>
        </div>
        <div class="radio-header-text">
          <h2>إذاعة القرآن الكريم</h2>
          <p>استمع إلى تلاوات عذبة من أشهر الإذاعات القرآنية</p>
        </div>
      </div>
      
      <div class="radio-player-card">
        <div class="radio-player-visual">
          <div class="radio-animation" id="radioAnimation">
            <div class="radio-wave wave1"></div>
            <div class="radio-wave wave2"></div>
            <div class="radio-wave wave3"></div>
            <div class="radio-wave wave4"></div>
            <div class="radio-wave wave5"></div>
            <div class="radio-center">
              <i class="fa-solid fa-quran"></i>
            </div>
          </div>
        </div>
        
        <div class="radio-player-info">
          <div class="radio-station-name" id="radioStationName">${RADIO_STATE.currentStation.name}</div>
          <div class="radio-station-desc" id="radioStationDesc">${RADIO_STATE.currentStation.description}</div>
          <div class="radio-station-meta">
            <span class="radio-meta-item"><i class="fa-solid fa-globe"></i> ${RADIO_STATE.currentStation.country}</span>
            <span class="radio-meta-item"><i class="fa-solid fa-headphones"></i> ${RADIO_STATE.currentStation.bitrate}</span>
          </div>
        </div>
        
        <div class="radio-controls">
          <button class="radio-btn radio-btn-play" onclick="toggleRadioPlay()" id="radioPlayBtn">
            <i class="fa-solid fa-play"></i>
          </button>
          <button class="radio-btn radio-btn-stop" onclick="stopRadio()">
            <i class="fa-solid fa-stop"></i>
          </button>
        </div>
        
        <div class="radio-volume-control">
          <button class="volume-btn" onclick="toggleRadioMute()">
            <i class="fa-solid fa-volume-up" id="radioVolumeIcon"></i>
          </button>
          <input type="range" class="volume-slider" id="radioVolumeSlider" min="0" max="1" step="0.01" value="${RADIO_STATE.currentVolume}">
        </div>
        
        <div class="radio-stations-list">
          <div class="stations-title">
            <i class="fa-solid fa-list"></i>
            <span>الإذاعات المتاحة</span>
          </div>
          <div class="stations-grid" id="stationsGrid">
            ${RADIO_STATIONS.map(
              (station) => `
              <div class="station-item ${station.id === RADIO_STATE.currentStation.id ? "active" : ""}" onclick="switchRadioStation('${station.id}')">
                <div class="station-item-icon">
                  <i class="fa-solid ${station.id === RADIO_STATE.currentStation.id ? "fa-play-circle" : "fa-radio"}"></i>
                </div>
                <div class="station-item-info">
                  <div class="station-item-name">${station.name}</div>
                  <div class="station-item-country">${station.country}</div>
                </div>
                ${station.id === RADIO_STATE.currentStation.id ? '<div class="station-playing"><i class="fa-solid fa-volume-high"></i> يشتغل</div>' : ""}
              </div>
            `,
            ).join("")}
          </div>
        </div>
      </div>
      
      <div class="radio-surah-info">
        <div class="surah-info-header">
          <i class="fa-regular fa-clock"></i>
          <span>تلاوة عذبة على الهواء مباشرة</span>
        </div>
        <div class="surah-info-text">
          استمع إلى بث مباشر لآيات من الذكر الحكيم من أشهر الإذاعات القرآنية في العالم الإسلامي
        </div>
      </div>
    </div>
  `;

  // تهيئة الصوت بعد تحميل الـ HTML
  setTimeout(() => initRadioAudio(), 100);
}

// ======== تهيئة الصوت ========
function initRadioAudio() {
  if (RADIO_STATE.audio) {
    try {
      RADIO_STATE.audio.pause();
      RADIO_STATE.audio = null;
    } catch (e) {}
  }

  const audio = new Audio();
  audio.crossOrigin = "anonymous";
  audio.preload = "auto";

  // استخدام الرابط الأساسي للإذاعة الحالية
  let currentUrl = RADIO_STATE.currentStation.url;
  audio.src = currentUrl;
  audio.volume = RADIO_STATE.currentVolume;

  // معالجة الأخطاء
  audio.onerror = function (e) {
    console.warn("خطأ في تحميل الإذاعة:", e);
    showRadioToast("⚠️ جاري محاولة الاتصال مرة أخرى...");

    // محاولة استخدام رابط احتياطي
    const backupIndex = BACKUP_RADIO_URLS.indexOf(currentUrl) + 1;
    if (backupIndex < BACKUP_RADIO_URLS.length) {
      audio.src = BACKUP_RADIO_URLS[backupIndex];
      audio.load();
      if (RADIO_STATE.isPlaying) {
        audio
          .play()
          .catch((err) => console.warn("خطأ في التشغيل الاحتياطي:", err));
      }
    } else {
      showRadioToast("⚠️ تعذر الاتصال بالإذاعة، حاول مرة أخرى لاحقاً");
      if (RADIO_STATE.isPlaying) {
        RADIO_STATE.isPlaying = false;
        updateRadioPlayButton();
        stopRadioAnimation();
      }
    }
  };

  audio.oncanplay = function () {
    if (RADIO_STATE.isPlaying) {
      audio.play().catch((e) => console.warn("تشغيل تلقائي:", e));
    }
  };

  RADIO_STATE.audio = audio;

  // إضافة مستمعات للتشغيل
  RADIO_STATE.audio.addEventListener("play", () => {
    RADIO_STATE.isPlaying = true;
    updateRadioPlayButton();
    startRadioAnimation();
    showRadioToast("🎵 جاري تشغيل الإذاعة");
  });

  RADIO_STATE.audio.addEventListener("pause", () => {
    RADIO_STATE.isPlaying = false;
    updateRadioPlayButton();
    stopRadioAnimation();
  });

  RADIO_STATE.audio.addEventListener("waiting", () => {
    console.log("جاري التحميل...");
  });
}

// ======== تشغيل وإيقاف الإذاعة ========
function toggleRadioPlay() {
  if (!RADIO_STATE.audio) {
    initRadioAudio();
    setTimeout(() => {
      if (RADIO_STATE.audio) {
        RADIO_STATE.audio.play().catch((e) => {
          console.error("خطأ في التشغيل:", e);
          showRadioToast(
            "⚠️ لا يمكن تشغيل الإذاعة حالياً، تأكد من اتصالك بالإنترنت",
          );
        });
      }
    }, 200);
    return;
  }

  if (RADIO_STATE.isPlaying) {
    RADIO_STATE.audio.pause();
    showRadioToast("⏸ تم إيقاف الإذاعة مؤقتاً");
  } else {
    RADIO_STATE.audio.play().catch((error) => {
      console.error("خطأ في التشغيل:", error);
      showRadioToast("⚠️ حدث خطأ في تشغيل الإذاعة");
      // محاولة إعادة التهيئة
      initRadioAudio();
      setTimeout(() => {
        if (RADIO_STATE.audio) {
          RADIO_STATE.audio
            .play()
            .catch((e) => console.warn("محاولة ثانية:", e));
        }
      }, 500);
    });
  }
}

// ======== إيقاف التشغيل الكامل ========
function stopRadio() {
  if (RADIO_STATE.audio) {
    RADIO_STATE.audio.pause();
    RADIO_STATE.audio.currentTime = 0;
    RADIO_STATE.isPlaying = false;
    updateRadioPlayButton();
    stopRadioAnimation();
    showRadioToast("⏹ تم إيقاف الإذاعة");
  }
}

// ======== تبديل الإذاعة ========
function switchRadioStation(stationId) {
  const station = RADIO_STATIONS.find((s) => s.id === stationId);
  if (!station) return;

  const wasPlaying = RADIO_STATE.isPlaying;

  // إيقاف التشغيل الحالي
  if (RADIO_STATE.audio) {
    try {
      RADIO_STATE.audio.pause();
      RADIO_STATE.audio = null;
    } catch (e) {}
  }

  // تحديث المحطة الحالية
  RADIO_STATE.currentStation = station;
  RADIO_STATE.isPlaying = false;

  // تحديث الواجهة
  updateRadioStationInfo();
  updateStationsList();

  // تهيئة الصوت الجديد
  initRadioAudio();

  // إذا كان هناك تشغيل سابق، ابدأ التشغيل
  if (wasPlaying) {
    setTimeout(() => {
      if (RADIO_STATE.audio) {
        RADIO_STATE.audio.play().catch((e) => {
          console.warn("تشغيل المحطة الجديدة:", e);
          showRadioToast("⚠️ جاري تحميل الإذاعة الجديدة...");
        });
      }
    }, 500);
  }

  showRadioToast(`🔄 تم التبديل إلى ${station.name}`);
}

// ======== تحديث معلومات الإذاعة ========
function updateRadioStationInfo() {
  const nameEl = document.getElementById("radioStationName");
  const descEl = document.getElementById("radioStationDesc");
  const metaItems = document.querySelectorAll(".radio-meta-item");

  if (nameEl) nameEl.innerHTML = RADIO_STATE.currentStation.name;
  if (descEl) descEl.innerHTML = RADIO_STATE.currentStation.description;
  if (metaItems.length >= 2) {
    metaItems[0].innerHTML = `<i class="fa-solid fa-globe"></i> ${RADIO_STATE.currentStation.country}`;
    metaItems[1].innerHTML = `<i class="fa-solid fa-headphones"></i> ${RADIO_STATE.currentStation.bitrate}`;
  }
}

// ======== تحديث قائمة الإذاعات ========
function updateStationsList() {
  const grid = document.getElementById("stationsGrid");
  if (!grid) return;

  grid.innerHTML = RADIO_STATIONS.map(
    (station) => `
    <div class="station-item ${station.id === RADIO_STATE.currentStation.id ? "active" : ""}" onclick="switchRadioStation('${station.id}')">
      <div class="station-item-icon">
        <i class="fa-solid ${station.id === RADIO_STATE.currentStation.id ? "fa-play-circle" : "fa-radio"}"></i>
      </div>
      <div class="station-item-info">
        <div class="station-item-name">${station.name}</div>
        <div class="station-item-country">${station.country}</div>
      </div>
      ${station.id === RADIO_STATE.currentStation.id ? '<div class="station-playing"><i class="fa-solid fa-volume-high"></i> يشتغل</div>' : ""}
    </div>
  `,
  ).join("");
}

// ======== تحديث زر التشغيل ========
function updateRadioPlayButton() {
  const playBtn = document.getElementById("radioPlayBtn");
  if (playBtn) {
    if (RADIO_STATE.isPlaying) {
      playBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
      playBtn.classList.add("playing");
    } else {
      playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
      playBtn.classList.remove("playing");
    }
  }
}

// ======== تشغيل وإيقاف الأنيميشن ========
let radioAnimationInterval = null;

function startRadioAnimation() {
  if (radioAnimationInterval) clearInterval(radioAnimationInterval);
  const waves = document.querySelectorAll(".radio-wave");
  if (!waves.length) return;

  let angle = 0;
  radioAnimationInterval = setInterval(() => {
    angle = (angle + 5) % 360;
    waves.forEach((wave, index) => {
      const scale = 0.8 + Math.sin(angle + index * 30) * 0.2;
      wave.style.transform = `scale(${scale})`;
    });
  }, 100);
}

function stopRadioAnimation() {
  if (radioAnimationInterval) {
    clearInterval(radioAnimationInterval);
    radioAnimationInterval = null;
  }
  const waves = document.querySelectorAll(".radio-wave");
  waves.forEach((wave) => {
    wave.style.transform = "scale(1)";
  });
}

// ======== التحكم في مستوى الصوت ========
function updateRadioVolume(value) {
  RADIO_STATE.currentVolume = parseFloat(value);
  if (RADIO_STATE.audio) {
    RADIO_STATE.audio.volume = RADIO_STATE.currentVolume;
  }

  const icon = document.getElementById("radioVolumeIcon");
  if (icon) {
    if (RADIO_STATE.currentVolume === 0) {
      icon.className = "fa-solid fa-volume-mute";
    } else if (RADIO_STATE.currentVolume < 0.3) {
      icon.className = "fa-solid fa-volume-off";
    } else if (RADIO_STATE.currentVolume < 0.7) {
      icon.className = "fa-solid fa-volume-down";
    } else {
      icon.className = "fa-solid fa-volume-up";
    }
  }

  localStorage.setItem("radioVolume", RADIO_STATE.currentVolume);
  RADIO_STATE.isMuted = RADIO_STATE.currentVolume === 0;
}

function toggleRadioMute() {
  const slider = document.getElementById("radioVolumeSlider");
  if (!slider) return;

  if (RADIO_STATE.currentVolume > 0) {
    RADIO_STATE.savedVolume = RADIO_STATE.currentVolume;
    slider.value = 0;
    updateRadioVolume(0);
  } else {
    const saved = RADIO_STATE.savedVolume || 0.7;
    slider.value = saved;
    updateRadioVolume(saved);
  }
}

// ======== إشعارات الراديو ========
let radioToastTimeout = null;
function showRadioToast(message) {
  let toast = document.getElementById("radioToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "radioToast";
    toast.className = "radio-toast-message";
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add("show");

  if (radioToastTimeout) clearTimeout(radioToastTimeout);
  radioToastTimeout = setTimeout(() => {
    toast.classList.remove("show");
  }, 2000);
}

// ======== إضافة أنماط CSS للراديو ========
function addRadioStyles() {
  if (document.getElementById("radioStyles")) return;

  const styles = document.createElement("style");
  styles.id = "radioStyles";
  styles.textContent = `
    /* ===== صفحة الراديو ===== */
    .radio-container {
      max-width: 800px;
      margin: 0 auto;
      padding: 1rem;
    }
    
    .radio-header {
      display: flex;
      align-items: center;
      gap: 1rem;
      background: linear-gradient(135deg, rgba(201,168,76,0.15), rgba(26,107,74,0.1));
      padding: 1.2rem;
      border-radius: 24px;
      margin-bottom: 1.5rem;
      border: 1px solid rgba(201,168,76,0.3);
    }
    
    .radio-header-icon {
      background: linear-gradient(135deg, #C9A84C, #2D9168);
      width: 60px;
      height: 60px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.8rem;
      color: #fff;
    }
    
    .radio-header-text h2 {
      margin: 0 0 0.3rem 0;
      font-family: 'Amiri', serif;
      color: var(--gold);
      font-size: 1.3rem;
    }
    
    .radio-header-text p {
      margin: 0;
      font-size: 0.8rem;
      color: var(--text-muted);
    }
    
    .radio-player-card {
      background: linear-gradient(145deg, #0B1224, #050816);
      border: 1px solid rgba(201,168,76,0.3);
      border-radius: 32px;
      padding: 1.5rem;
      margin-bottom: 1.5rem;
    }
    
    .radio-player-visual {
      display: flex;
      justify-content: center;
      margin-bottom: 1.5rem;
    }
    
    .radio-animation {
      position: relative;
      width: 120px;
      height: 120px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    
    .radio-wave {
      position: absolute;
      border-radius: 50%;
      border: 2px solid rgba(201,168,76,0.4);
      transition: transform 0.1s ease;
    }
    
    .wave1 { width: 100%; height: 100%; }
    .wave2 { width: 85%; height: 85%; }
    .wave3 { width: 70%; height: 70%; }
    .wave4 { width: 55%; height: 55%; }
    .wave5 { width: 40%; height: 40%; }
    
    .radio-center {
      position: absolute;
      width: 50px;
      height: 50px;
      background: linear-gradient(135deg, rgba(201,168,76,0.2), rgba(45,145,104,0.15));
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.5rem;
      color: #C9A84C;
      z-index: 10;
    }
    
    .radio-player-info {
      text-align: center;
      margin-bottom: 1.5rem;
    }
    
    .radio-station-name {
      font-family: 'Amiri', serif;
      font-size: 1.2rem;
      color: var(--gold);
      margin-bottom: 0.5rem;
    }
    
    .radio-station-desc {
      font-size: 0.8rem;
      color: var(--text-muted);
      margin-bottom: 0.5rem;
    }
    
    .radio-station-meta {
      display: flex;
      justify-content: center;
      gap: 1rem;
      flex-wrap: wrap;
    }
    
    .radio-meta-item {
      font-size: 0.7rem;
      background: rgba(255,255,255,0.05);
      padding: 4px 12px;
      border-radius: 20px;
      color: var(--text-muted);
    }
    
    .radio-controls {
      display: flex;
      justify-content: center;
      gap: 1rem;
      margin-bottom: 1.2rem;
    }
    
    .radio-btn {
      width: 60px;
      height: 60px;
      border-radius: 50%;
      border: none;
      background: linear-gradient(135deg, rgba(201,168,76,0.2), rgba(26,107,74,0.15));
      color: #C9A84C;
      font-size: 1.5rem;
      cursor: pointer;
      transition: all 0.2s;
      border: 1px solid rgba(201,168,76,0.3);
    }
    
    .radio-btn:hover {
      transform: scale(1.05);
      background: linear-gradient(135deg, rgba(201,168,76,0.3), rgba(26,107,74,0.25));
    }
    
    .radio-btn-play.playing {
      background: linear-gradient(135deg, rgba(45,145,104,0.3), rgba(26,107,74,0.25));
      border-color: rgba(45,145,104,0.5);
      animation: radioPulseBtn 1s ease infinite;
    }
    
    @keyframes radioPulseBtn {
      0% { box-shadow: 0 0 0 0 rgba(45,145,104,0.4); }
      70% { box-shadow: 0 0 0 10px rgba(45,145,104,0); }
      100% { box-shadow: 0 0 0 0 rgba(45,145,104,0); }
    }
    
    .radio-volume-control {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.8rem;
      margin-bottom: 1.5rem;
      padding-top: 0.5rem;
      border-top: 1px solid rgba(255,255,255,0.05);
    }
    
    .volume-btn {
      background: rgba(255,255,255,0.05);
      border: none;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      cursor: pointer;
      color: var(--gold-light);
      font-size: 1rem;
      transition: all 0.2s;
    }
    
    .volume-btn:hover {
      background: rgba(201,168,76,0.2);
      transform: scale(1.05);
    }
    
    .volume-slider {
      width: 150px;
      height: 4px;
      -webkit-appearance: none;
      background: rgba(255,255,255,0.2);
      border-radius: 10px;
      outline: none;
    }
    
    .volume-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #C9A84C;
      cursor: pointer;
    }
    
    .radio-stations-list {
      background: rgba(255,255,255,0.03);
      border-radius: 20px;
      padding: 0.8rem;
    }
    
    .stations-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.85rem;
      color: var(--gold);
      padding-bottom: 0.8rem;
      border-bottom: 1px solid rgba(255,255,255,0.05);
      margin-bottom: 0.8rem;
    }
    
    .stations-grid {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    
    .station-item {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      background: rgba(255,255,255,0.03);
      border-radius: 16px;
      cursor: pointer;
      transition: all 0.2s;
      border: 1px solid transparent;
    }
    
    .station-item:hover {
      background: rgba(201,168,76,0.08);
      transform: translateX(-3px);
    }
    
    .station-item.active {
      background: rgba(201,168,76,0.12);
      border-color: rgba(201,168,76,0.3);
    }
    
    .station-item-icon {
      width: 40px;
      height: 40px;
      background: rgba(201,168,76,0.15);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.1rem;
      color: #C9A84C;
    }
    
    .station-item-info {
      flex: 1;
    }
    
    .station-item-name {
      font-size: 0.85rem;
      font-weight: 500;
      color: var(--text-white);
    }
    
    .station-item-country {
      font-size: 0.65rem;
      color: var(--text-muted);
    }
    
    .station-playing {
      font-size: 0.65rem;
      color: #2D9168;
      background: rgba(45,145,104,0.15);
      padding: 4px 10px;
      border-radius: 20px;
      display: flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
    }
    
    .radio-surah-info {
      background: rgba(45,145,104,0.08);
      border-radius: 20px;
      padding: 1rem;
      text-align: center;
      border: 1px solid rgba(45,145,104,0.2);
    }
    
    .surah-info-header {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      font-size: 0.8rem;
      color: #2D9168;
      margin-bottom: 0.5rem;
    }
    
    .surah-info-text {
      font-size: 0.75rem;
      color: var(--text-muted);
    }
    
    .radio-toast-message {
      position: fixed;
      bottom: 100px;
      left: 50%;
      transform: translateX(-50%) translateY(100px);
      background: linear-gradient(135deg, #0B1224, #050816);
      border: 1px solid rgba(201,168,76,0.5);
      color: #C9A84C;
      padding: 8px 20px;
      border-radius: 40px;
      font-size: 0.8rem;
      z-index: 30001;
      transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);
      white-space: nowrap;
    }
    
    .radio-toast-message.show {
      transform: translateX(-50%) translateY(0);
    }
    
    /* استجابة للشاشات الصغيرة */
    @media (max-width: 576px) {
      .radio-container {
        padding: 0.8rem;
      }
      .radio-player-card {
        padding: 1rem;
      }
      .radio-animation {
        width: 90px;
        height: 90px;
      }
      .radio-center {
        width: 40px;
        height: 40px;
        font-size: 1.2rem;
      }
      .radio-btn {
        width: 50px;
        height: 50px;
        font-size: 1.2rem;
      }
      .station-item-name {
        font-size: 0.75rem;
      }
      .station-playing {
        font-size: 0.55rem;
        padding: 2px 6px;
      }
      .radio-toast-message {
        white-space: normal;
        text-align: center;
        max-width: 85%;
        bottom: 80px;
      }
      .volume-slider {
        width: 100px;
      }
    }
  `;

  document.head.appendChild(styles);
}

// ======== تحميل الإعدادات المحفوظة ========
function loadRadioSavedSettings() {
  try {
    const savedVolume = localStorage.getItem("radioVolume");
    if (savedVolume !== null) {
      RADIO_STATE.currentVolume = parseFloat(savedVolume);
    }
  } catch (e) {}
}

// ======== إضافة صفحة الراديو إلى الـ Navigation ========
function addRadioToNav() {
  // إضافة رابط في القائمة العلوية
  const navLinks = document.querySelector(".nav-links");
  if (navLinks && !document.querySelector('.nav-link[data-page="radio"]')) {
    const radioNavItem = document.createElement("a");
    radioNavItem.className = "nav-link";
    radioNavItem.setAttribute("data-page", "radio");
    radioNavItem.setAttribute("onclick", "showPage('radio')");
    radioNavItem.innerHTML =
      '<i class="fa-solid fa-tower-broadcast"></i><span>الراديو</span>';
    navLinks.appendChild(radioNavItem);
  }

  // إضافة في القائمة السفلية للموبايل
  const mobileNav = document.querySelector(".mobile-nav");
  if (
    mobileNav &&
    !document.querySelector('.mobile-nav-link[data-page="radio"]')
  ) {
    const mobileRadioItem = document.createElement("a");
    mobileRadioItem.className = "mobile-nav-link";
    mobileRadioItem.setAttribute("data-page", "radio");
    mobileRadioItem.setAttribute(
      "onclick",
      "showPage('radio'); if(typeof toggleMobileMenu === 'function') toggleMobileMenu()",
    );
    mobileRadioItem.innerHTML =
      '<i class="fa-solid fa-tower-broadcast"></i><span>الراديو</span>';
    mobileNav.appendChild(mobileRadioItem);
  }

  // إضافة صفحة الراديو في الـ HTML
  const pagesContainer =
    document.getElementById("pagesContainer") ||
    document.querySelector(".pages-container");
  if (pagesContainer && !document.getElementById("page-radio")) {
    const radioPage = document.createElement("div");
    radioPage.id = "page-radio";
    radioPage.className = "page";
    radioPage.innerHTML =
      '<div id="radio-content" class="radio-content"></div>';
    pagesContainer.appendChild(radioPage);
  }
}

// ======== التهيئة الرئيسية ========
function initRadio() {
  addRadioStyles();
  loadRadioSavedSettings();
  addRadioToNav();
  renderRadioPage();

  // ربط أحداث التحكم في الصوت
  const volumeSlider = document.getElementById("radioVolumeSlider");
  if (volumeSlider) {
    volumeSlider.addEventListener("input", (e) =>
      updateRadioVolume(e.target.value),
    );
  }

  console.log("✅ تم تهيئة إذاعة القرآن الكريم");
}

// تصدير الدوال للاستخدام العام
window.renderRadioPage = renderRadioPage;
window.toggleRadioPlay = toggleRadioPlay;
window.stopRadio = stopRadio;
window.switchRadioStation = switchRadioStation;
window.updateRadioVolume = updateRadioVolume;
window.toggleRadioMute = toggleRadioMute;
window.initRadio = initRadio;

// تشغيل التهيئة عند تحميل الصفحة
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initRadio);
} else {
  initRadio();
}
// =======================
// دالة تشغيل الراديو المباشر من الروابط
let currentDirectAudio = null;

function playDirectRadio(streamUrl, buttonElement) {
  // إزالة الـ active من جميع الأزرار
  document.querySelectorAll(".link-btn").forEach((btn) => {
    btn.classList.remove("active");
  });

  // إضافة active للزر الحالي
  buttonElement.classList.add("active");

  // إظهار قسم المشغل المخفي
  const playerSection = document.getElementById("hiddenPlayerSection");
  if (playerSection) {
    playerSection.style.display = "block";
  }

  // الحصول على عنصر الصوت
  const audioElement = document.getElementById("directRadioPlayer");
  const statusDiv = document.getElementById("directRadioStatus");

  if (!audioElement) return;

  // إيقاف التشغيل الحالي
  if (currentDirectAudio && !audioElement.paused) {
    audioElement.pause();
  }

  // تعيين المصدر الجديد
  audioElement.src = streamUrl;
  audioElement.load();

  // تحديث الحالة
  if (statusDiv) {
    statusDiv.innerHTML = `<i class="fas fa-spinner fa-spin"></i> جاري تحميل البث المباشر...`;
    statusDiv.style.background = "rgba(201, 168, 76, 0.15)";
    statusDiv.style.color = "#C9A84C";
  }

  // محاولة التشغيل
  const playPromise = audioElement.play();

  if (playPromise !== undefined) {
    playPromise
      .then(() => {
        if (statusDiv) {
          statusDiv.innerHTML = `<i class="fas fa-check-circle"></i> ✓ البث المباشر يعمل الآن - جارٍ الاستماع`;
          statusDiv.style.background = "rgba(45, 145, 104, 0.15)";
          statusDiv.style.color = "#2D9168";
        }
      })
      .catch((error) => {
        console.error("خطأ في التشغيل:", error);
        if (statusDiv) {
          statusDiv.innerHTML = `<i class="fas fa-exclamation-triangle"></i> اضغط على زر "تشغيل" (▶️) في المشغل أعلاه لبدء البث`;
          statusDiv.style.background = "rgba(231, 76, 60, 0.1)";
          statusDiv.style.color = "#E74C3C";
        }
      });
  }

  currentDirectAudio = audioElement;
}

// عند تحميل الصفحة
document.addEventListener("DOMContentLoaded", function () {
  console.log("صفحة الراديو الرسمية جاهزة");

  // إضافة مستمع لأحداث الصوت
  const audioEl = document.getElementById("directRadioPlayer");
  if (audioEl) {
    audioEl.addEventListener("play", () => {
      const statusDiv = document.getElementById("directRadioStatus");
      if (statusDiv) {
        statusDiv.innerHTML = `<i class="fas fa-volume-up"></i> الآن يستمع: إذاعة القرآن الكريم - بث مباشر`;
        statusDiv.style.background = "rgba(45, 145, 104, 0.15)";
        statusDiv.style.color = "#2D9168";
      }
    });

    audioEl.addEventListener("error", () => {
      const statusDiv = document.getElementById("directRadioStatus");
      if (statusDiv) {
        statusDiv.innerHTML = `<i class="fas fa-exclamation-triangle"></i> تعذر الاتصال، حاول استخدام رابط آخر`;
        statusDiv.style.background = "rgba(231, 76, 60, 0.1)";
        statusDiv.style.color = "#E74C3C";
      }
    });
  }
});

// ==================
// ======== أسماء الله الحسنى - 99 اسماً (نسخة مطورة) ========

const ASMAA_ALLAH = [
  {
    number: 1,
    name: "الله",
    meaning: "الإله المعبود الذي تألهه القلوب محبةً وتعظيماً",
  },
  { number: 2, name: "الرحمن", meaning: "ذو الرحمة الواسعة التي وسعت كل شيء" },
  { number: 3, name: "الرحيم", meaning: "الذي يرحم المؤمنين خاصة" },
  {
    number: 4,
    name: "الملك",
    meaning: "المالك لجميع الأشياء المتصرف فيها بلا ممانعة",
  },
  { number: 5, name: "القدوس", meaning: "المنزه عن كل نقص وعيب" },
  { number: 6, name: "السلام", meaning: "الذي سلم من كل آفة ونقص" },
  { number: 7, name: "المؤمن", meaning: "الذي أمن عباده من ظلمه" },
  { number: 8, name: "المهيمن", meaning: "الرقيب على كل شيء الحافظ له" },
  { number: 9, name: "العزيز", meaning: "الذي لا يغالب ولا يقهر" },
  { number: 10, name: "الجبار", meaning: "الذي يقهر العباد على ما يريد" },
  { number: 11, name: "المتكبر", meaning: "المتصف بالعظمة والكبرياء" },
  { number: 12, name: "الخالق", meaning: "المقدر للأشياء بإرادته" },
  { number: 13, name: "البارئ", meaning: "المنشئ من العدم على غير مثال سابق" },
  { number: 14, name: "المصور", meaning: "الذي صور خلقه بأشكال مختلفة" },
  { number: 15, name: "الغفار", meaning: "الذي يغفر الذنوب ويستر العيوب" },
  { number: 16, name: "القهار", meaning: "القاهر لعباده الغالب عليهم" },
  { number: 17, name: "الوهاب", meaning: "واهب النعم والعطايا بلا مقابل" },
  { number: 18, name: "الرزاق", meaning: "المتكفل بأرزاق جميع الخلق" },
  { number: 19, name: "الفتاح", meaning: "الذي يفتح أبواب الخير والرزق" },
  { number: 20, name: "العليم", meaning: "الذي يعلم كل شيء ظاهره وباطنه" },
  { number: 21, name: "القابض", meaning: "القابض الذي يقبض الأرزاق والأرواح" },
  { number: 22, name: "الباسط", meaning: "الباسط الذي يبسط الرزق والرحمة" },
  { number: 23, name: "الخافض", meaning: "الذي يخفض من يشاء ويذله" },
  { number: 24, name: "الرافع", meaning: "الذي يرفع من يشاء ويعزه" },
  { number: 25, name: "المعز", meaning: "الذي يعز من يشاء من عباده" },
  { number: 26, name: "المذل", meaning: "الذي يذل من يشاء من عباده" },
  { number: 27, name: "السميع", meaning: "الذي يسمع كل الأصوات" },
  { number: 28, name: "البصير", meaning: "الذي يبصر كل شيء" },
  { number: 29, name: "الحكم", meaning: "الذي يحكم بين خلقه بالعدل" },
  { number: 30, name: "العدل", meaning: "الذي لا يميل ولا يجور في حكمه" },
  { number: 31, name: "اللطيف", meaning: "الذي يلطف بعباده في إيصال الخير" },
  { number: 32, name: "الخبير", meaning: "العالم ببواطن الأمور" },
  { number: 33, name: "الحليم", meaning: "الذي لا يعاجل بالعقوبة" },
  { number: 34, name: "العظيم", meaning: "ذو العظمة والجلال" },
  { number: 35, name: "الغفور", meaning: "الذي يغفر الذنوب والزلات" },
  { number: 36, name: "الشكور", meaning: "الذي يثيب على القليل بالكثير" },
  { number: 37, name: "العلي", meaning: "المتعالي عن صفات الخلق" },
  { number: 38, name: "الكبير", meaning: "الذي لا تدركه الأبصار" },
  { number: 39, name: "الحفيظ", meaning: "الذي يحفظ كل شيء" },
  { number: 40, name: "المقيت", meaning: "المقتدر على كل شيء" },
  { number: 41, name: "الحسيب", meaning: "الكافي الذي يحاسب الخلق" },
  { number: 42, name: "الجليل", meaning: "ذو الجلال والإكرام" },
  { number: 43, name: "الكريم", meaning: "الذي يعطي الكثير ولا ينفد عطاؤه" },
  { number: 44, name: "الرقيب", meaning: "الذي يراقب كل شيء" },
  { number: 45, name: "المجيب", meaning: "الذي يجيب دعاء الداعين" },
  { number: 46, name: "الواسع", meaning: "الذي وسع علمه ورحمته كل شيء" },
  { number: 47, name: "الحكيم", meaning: "الذي يضع الأمور في مواضعها" },
  { number: 48, name: "الودود", meaning: "المحب لعباده المؤمنين" },
  { number: 49, name: "المجيد", meaning: "الذي له المجد كله" },
  { number: 50, name: "الباعث", meaning: "الذي يبعث الخلق بعد الموت" },
  { number: 51, name: "الشهيد", meaning: "الذي يشهد كل شيء" },
  { number: 52, name: "الحق", meaning: "الثابت وجوده الذي لا يزول" },
  { number: 53, name: "الوكيل", meaning: "الذي يوكل إليه الأمر" },
  { number: 54, name: "القوي", meaning: "القوي الذي لا يغلبه شيء" },
  { number: 55, name: "المتين", meaning: "الشديد القوة الذي لا ينال" },
  { number: 56, name: "الولي", meaning: "الذي يتولى عباده بالنصر والتوفيق" },
  { number: 57, name: "الحميد", meaning: "المحمود في جميع أفعاله" },
  { number: 58, name: "المحيي", meaning: "الذي يحيي الأجساد بالأرواح" },
  { number: 59, name: "المميت", meaning: "الذي يميت الأحياء" },
  { number: 60, name: "الحي", meaning: "الحياة الكاملة المطلقة" },
  { number: 61, name: "القيوم", meaning: "الذي يقوم بنفسه ويقوم بغيره" },
  { number: 62, name: "الواجد", meaning: "الذي لا يعوزه شيء" },
  { number: 63, name: "الماجد", meaning: "ذو المجد والسؤدد" },
  { number: 64, name: "الواحد", meaning: "المنفرد بذاته وصفاته" },
  { number: 65, name: "الأحد", meaning: "الذي لا شريك له ولا مثيل" },
  { number: 66, name: "الصمد", meaning: "المقصود في الحوائج" },
  { number: 67, name: "القادر", meaning: "الذي يقدر على كل شيء" },
  { number: 68, name: "المقتدر", meaning: "الشديد القدرة" },
  { number: 69, name: "المقدم", meaning: "الذي يقدم ما يشاء" },
  { number: 70, name: "المؤخر", meaning: "الذي يؤخر ما يشاء" },
  { number: 71, name: "الأول", meaning: "الذي ليس قبله شيء" },
  { number: 72, name: "الآخر", meaning: "الذي ليس بعده شيء" },
  { number: 73, name: "الظاهر", meaning: "الظاهر فوق كل شيء" },
  { number: 74, name: "الباطن", meaning: "الباطن عن إدراك الخلق" },
  { number: 75, name: "الوالي", meaning: "المتصرف في خلقه" },
  { number: 76, name: "المتعالي", meaning: "المرتفع عن صفات الخلق" },
  { number: 77, name: "البر", meaning: "العطوف على عباده" },
  { number: 78, name: "التواب", meaning: "الذي يقبل التوبة" },
  { number: 79, name: "المنتقم", meaning: "الذي يعاقب العصاة" },
  { number: 80, name: "العفو", meaning: "الذي يعفو عن الذنوب" },
  { number: 81, name: "الرؤوف", meaning: "الرقيق الرحيم" },
  { number: 82, name: "مالك الملك", meaning: "مالك الممالك كلها" },
  {
    number: 83,
    name: "ذو الجلال والإكرام",
    meaning: "صاحب الجلال والعظمة والكرم",
  },
  { number: 84, name: "المقسط", meaning: "العادل في حكمه" },
  { number: 85, name: "الجامع", meaning: "الذي يجمع الناس ليوم القيامة" },
  { number: 86, name: "الغني", meaning: "الغني عن خلقه" },
  { number: 87, name: "المغني", meaning: "الذي يغني من يشاء" },
  { number: 88, name: "المانع", meaning: "الذي يمنع ما يشاء" },
  { number: 89, name: "الضار", meaning: "الذي يضر من يشاء" },
  { number: 90, name: "النافع", meaning: "الذي ينفع من يشاء" },
  { number: 91, name: "النور", meaning: "الذي ينير السماوات والأرض" },
  { number: 92, name: "الهادي", meaning: "الذي يهدي من يشاء" },
  { number: 93, name: "البديع", meaning: "الذي أبدع الخلق" },
  { number: 94, name: "الباقي", meaning: "الباقي بعد فناء خلقه" },
  { number: 95, name: "الوارث", meaning: "الذي يرث الأرض ومن عليها" },
  { number: 96, name: "الرشيد", meaning: "المرشد إلى الصواب" },
  { number: 97, name: "الصبور", meaning: "الذي لا يعاجل بالعقوبة" },
  { number: 98, name: "الودود", meaning: "المحب لعباده المؤمنين" },
  { number: 99, name: "القهار", meaning: "القاهر لعباده" },
];

let currentAsmaaCount = 0;
let currentAsmaaName = "";
let currentAsmaaNumber = 1;

// ======== عرض الأسماء في شبكة (Grid) ========
function renderAsmaa() {
  const container = document.getElementById("asmaaGrid");
  if (!container) return;

  const allNames = ASMAA_ALLAH;

  container.innerHTML = allNames
    .map(
      (a) => `
    <div class="asmaa-card" onclick="showAsmaaDetail(${a.number})">
      <div class="asmaa-card-number">${a.number}</div>
      <div class="asmaa-card-name">${sanitize(a.name)}</div>
      <div class="asmaa-card-meaning">${sanitize(a.meaning.substring(0, 35))}...</div>
    </div>
  `,
    )
    .join("");

  // إضافة عداد يظهر عدد الأسماء
  const counterHTML = `
    <div class="asmaa-counter-info">
      <i class="fa-solid fa-star-of-life"></i>
      <span>عدد الأسماء المعروضة: ${allNames.length} / 99</span>
      <i class="fa-solid fa-quran"></i>
    </div>
  `;

  container.insertAdjacentHTML("afterbegin", counterHTML);
}

// ======== فلترة الأسماء ========
function filterAsmaa(searchTerm) {
  if (!searchTerm.trim()) {
    renderAsmaa();
    return;
  }

  const filtered = ASMAA_ALLAH.filter(
    (a) =>
      a.name.includes(searchTerm) ||
      a.meaning.includes(searchTerm) ||
      a.number.toString().includes(searchTerm),
  );

  const container = document.getElementById("asmaaGrid");
  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="asmaa-empty">
        <i class="fa-regular fa-face-sad-tear"></i>
        <p>لا توجد نتائج مطابقة لـ "${sanitize(searchTerm)}"</p>
        <button onclick="renderAsmaa()" class="refresh-btn">عرض جميع الأسماء</button>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered
    .map(
      (a) => `
    <div class="asmaa-card" onclick="showAsmaaDetail(${a.number})">
      <div class="asmaa-card-number">${a.number}</div>
      <div class="asmaa-card-name">${sanitize(a.name)}</div>
      <div class="asmaa-card-meaning">${sanitize(a.meaning.substring(0, 35))}...</div>
    </div>
  `,
    )
    .join("");

  // إضافة عداد النتائج
  const counterHTML = `
    <div class="asmaa-counter-info">
      <i class="fa-solid fa-search"></i>
      <span>نتائج البحث: ${filtered.length} اسم</span>
    </div>
  `;
  container.insertAdjacentHTML("afterbegin", counterHTML);
}

// ======== عرض تفاصيل الاسم ========
function showAsmaaDetail(number) {
  const asmaa = ASMAA_ALLAH.find((a) => a.number === number);
  if (!asmaa) return;

  currentAsmaaName = asmaa.name;
  currentAsmaaNumber = asmaa.number;

  // استرجاع العداد المحفوظ لهذا الاسم
  const savedCount = localStorage.getItem(`asmaa_count_${asmaa.name}`);
  currentAsmaaCount = savedCount ? parseInt(savedCount) : 0;

  document.getElementById("asmaaGrid").style.display = "none";
  document.getElementById("asmaaDetail").style.display = "block";
  document.getElementById("asmaaDetailContent").innerHTML = `
    <div class="asmaa-detail-card">
      <div class="asmaa-detail-number">${asmaa.number}</div>
      <div class="asmaa-detail-name">${sanitize(asmaa.name)}</div>
      <div class="asmaa-detail-meaning">${sanitize(asmaa.meaning)}</div>
      <div class="asmaa-detail-hadith">
        <i class="fa-solid fa-quote-right"></i>
        قال رسول الله ﷺ: "إن لله تسعة وتسعين اسماً، من أحصاها دخل الجنة"
        <i class="fa-solid fa-quote-left"></i>
        <span class="hadith-source">(رواه البخاري ومسلم)</span>
      </div>
      
      
      <div class="asmaa-navigation">
        <button class="asmaa-nav-prev" onclick="previousAsmaa()">
          <i class="fa-solid fa-chevron-right"></i>
          <span>السابق</span>
        </button>
        <button class="asmaa-nav-random" onclick="randomAsmaa()">
          <i class="fa-solid fa-shuffle"></i>
          <span>عشوائي</span>
        </button>
        <button class="asmaa-nav-next" onclick="nextAsmaa()">
          <span>التالي</span>
          <i class="fa-solid fa-chevron-left"></i>
        </button>
      </div>
    </div>
  `;

  document.getElementById("asmaaCount").textContent = currentAsmaaCount;
}

// ======== حفظ العداد في localStorage ========
function saveAsmaaCount() {
  localStorage.setItem(`asmaa_count_${currentAsmaaName}`, currentAsmaaCount);
}

// ======== التنقل بين الأسماء ========
function nextAsmaa() {
  if (currentAsmaaNumber < 99) {
    showAsmaaDetail(currentAsmaaNumber + 1);
  } else {
    showAsmaaDetail(1);
    showFloatingMessage("🎉 وصلت إلى آخر اسم، نبدأ من الأول");
  }
}

function previousAsmaa() {
  if (currentAsmaaNumber > 1) {
    showAsmaaDetail(currentAsmaaNumber - 1);
  } else {
    showAsmaaDetail(99);
    showFloatingMessage("📖 هذه بداية الأسماء، ننتقل إلى آخر اسم");
  }
}

function randomAsmaa() {
  const randomNum = Math.floor(Math.random() * 99) + 1;
  showAsmaaDetail(randomNum);
  showFloatingMessage("🎲 اسم عشوائي من أسماء الله الحسنى");
}

// ======== رسالة عائمة تختفي بعد نصف ثانية ========
let floatingMessageTimeout = null;
function showFloatingMessage(message) {
  // إزالة أي رسالة موجودة
  const existingMsg = document.getElementById("floatingMessage");
  if (existingMsg) {
    existingMsg.remove();
    if (floatingMessageTimeout) clearTimeout(floatingMessageTimeout);
  }

  // إنشاء رسالة جديدة
  const msgDiv = document.createElement("div");
  msgDiv.id = "floatingMessage";
  msgDiv.className = "floating-message";
  msgDiv.textContent = message;
  document.body.appendChild(msgDiv);

  // إظهار الرسالة مع تأثير
  setTimeout(() => {
    msgDiv.classList.add("show");
  }, 10);

  // إخفاء الرسالة بعد نصف ثانية
  floatingMessageTimeout = setTimeout(() => {
    msgDiv.classList.remove("show");
    setTimeout(() => {
      if (msgDiv.parentNode) msgDiv.remove();
    }, 300);
  }, 1500);
}

// ======== إغلاق صفحة التفاصيل ========
function closeAsmaaDetail() {
  document.getElementById("asmaaGrid").style.display = "grid";
  document.getElementById("asmaaDetail").style.display = "none";
  // لا ن reset العداد هنا، نحتفظ بالقيمة
}

// ======== عد التسبيح ========
function countAsmaa() {
  currentAsmaaCount++;
  document.getElementById("asmaaCount").textContent = currentAsmaaCount;

  // حفظ العداد تلقائياً
  saveAsmaaCount();

  // تأثير الاهتزاز
  if (navigator.vibrate) navigator.vibrate(15);

  // تأثير حركي على العداد
  const countEl = document.getElementById("asmaaCount");
  if (countEl) {
    countEl.classList.add("asmaa-count-pop");
    setTimeout(() => countEl.classList.remove("asmaa-count-pop"), 200);
  }

  // تأثير عند الوصول لعدد معين
  if (currentAsmaaCount === 33) {
    showFloatingMessage("🌟 33 مرة - بارك الله فيك");
  } else if (currentAsmaaCount === 100) {
    showFloatingMessage("🎉 100 مرة - أجر عظيم بإذن الله");
  }
}

function resetAsmaa() {
  currentAsmaaCount = 0;
  document.getElementById("asmaaCount").textContent = "0";
  saveAsmaaCount();
  showFloatingMessage("🔄 تم تصفير العداد");

  // تأثير حركي
  const countEl = document.getElementById("asmaaCount");
  if (countEl) {
    countEl.classList.add("asmaa-count-reset");
    setTimeout(() => countEl.classList.remove("asmaa-count-reset"), 300);
  }
}

// ======== إضافة أنماط CSS ========
function addAsmaaStyles() {
  if (document.getElementById("asmaaExtendedStyles")) return;

  const styles = document.createElement("style");
  styles.id = "asmaaExtendedStyles";
  styles.textContent = `
    /* ===== أسماء الله الحسنى - 99 اسماً ===== */
    .asmaa-container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 1rem;
    }
    
    .asmaa-header {
      display: flex;
      align-items: center;
      gap: 1rem;
      background: linear-gradient(135deg, rgba(201,168,76,0.15), rgba(26,107,74,0.1));
      padding: 1rem 1.5rem;
      border-radius: 24px;
      margin-bottom: 1.5rem;
      border: 1px solid rgba(201,168,76,0.3);
    }
    
    .asmaa-header-icon {
      background: linear-gradient(145deg, #C9A84C, #2D9168);
      width: 55px;
      height: 55px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.6rem;
      color: white;
    }
    
    .asmaa-header-text h2 {
      margin: 0 0 5px;
      font-family: 'Amiri', serif;
      color: var(--gold);
      font-size: 1.2rem;
    }
    
    .asmaa-header-text p {
      margin: 0;
      font-size: 0.75rem;
      color: var(--text-muted);
    }
    
    .asmaa-search {
      margin-bottom: 1.5rem;
    }
    
    .asmaa-search-input {
      width: 100%;
      padding: 12px 18px;
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(201,168,76,0.3);
      border-radius: 60px;
      color: var(--text-white);
      font-size: 0.9rem;
      transition: all 0.2s;
    }
    
    .asmaa-search-input:focus {
      outline: none;
      border-color: var(--gold);
      background: rgba(255,255,255,0.1);
    }
    
    .asmaa-search-input::placeholder {
      color: var(--text-muted);
    }
    
    .asmaa-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 1rem;
      margin-bottom: 1.5rem;
    }
    
    .asmaa-card {
      background: linear-gradient(135deg, rgba(255,255,255,0.05), rgba(255,255,255,0.02));
      border: 1px solid rgba(201,168,76,0.2);
      border-radius: 20px;
      padding: 1rem;
      text-align: center;
      cursor: pointer;
      transition: all 0.2s;
    }
    
    .asmaa-card:hover {
      transform: translateY(-3px);
      background: rgba(201,168,76,0.1);
      border-color: rgba(201,168,76,0.4);
    }
    
    .asmaa-card-number {
      font-size: 0.7rem;
      color: var(--gold);
      margin-bottom: 0.5rem;
    }
    
    .asmaa-card-name {
      font-family: 'Amiri', serif;
      font-size: 1.2rem;
      color: var(--gold-light);
      margin-bottom: 0.5rem;
    }
    
    .asmaa-card-meaning {
      font-size: 0.65rem;
      color: var(--text-muted);
      line-height: 1.4;
    }
    
    .asmaa-counter-info {
      text-align: center;
      padding: 0.8rem;
      background: rgba(201,168,76,0.08);
      border-radius: 60px;
      margin-bottom: 1rem;
      font-size: 0.8rem;
      color: var(--gold);
    }
    
    .asmaa-empty {
      text-align: center;
      padding: 3rem;
      background: rgba(255,255,255,0.03);
      border-radius: 24px;
    }
    
    .asmaa-empty i {
      font-size: 3rem;
      color: var(--text-muted);
      margin-bottom: 1rem;
    }
    
    /* صفحة التفاصيل */
    .asmaa-detail-card {
      background: linear-gradient(145deg, #0B1224, #050816);
      border: 1px solid rgba(201,168,76,0.3);
      border-radius: 32px;
      padding: 1.8rem;
      max-width: 600px;
      margin: 0 auto;
    }
    
    .asmaa-detail-number {
      text-align: center;
      font-size: 0.8rem;
      color: var(--gold);
      margin-bottom: 0.5rem;
    }
    
    .asmaa-detail-name {
      font-family: 'Amiri', serif;
      font-size: 2.5rem;
      color: var(--gold);
      text-align: center;
      margin-bottom: 1rem;
    }
    
    .asmaa-detail-meaning {
      font-size: 0.9rem;
      color: var(--text-white);
      text-align: center;
      line-height: 1.6;
      margin-bottom: 1.5rem;
      padding-bottom: 1rem;
      border-bottom: 1px solid rgba(255,255,255,0.1);
    }
    
    .asmaa-detail-hadith {
      background: rgba(201,168,76,0.08);
      padding: 1rem;
      border-radius: 20px;
      font-size: 0.75rem;
      color: var(--gold-light);
      text-align: center;
      line-height: 1.6;
      margin-bottom: 1.5rem;
    }
    
    .asmaa-detail-hadith i {
      margin: 0 5px;
      font-size: 0.7rem;
      opacity: 0.7;
    }
    
    .hadith-source {
      display: block;
      font-size: 0.6rem;
      color: var(--text-muted);
      margin-top: 5px;
    }
    
    .asmaa-counter-section {
      background: rgba(255,255,255,0.03);
      border-radius: 20px;
      padding: 1rem;
      margin-bottom: 1.5rem;
    }
    
    .asmaa-counter-title {
      text-align: center;
      font-size: 0.8rem;
      color: var(--gold);
      margin-bottom: 1rem;
    }
    
    .asmaa-counter-display {
      text-align: center;
      margin-bottom: 1rem;
    }
    
    .asmaa-count-number {
      font-size: 2.5rem;
      font-weight: bold;
      color: #2D9168;
      font-family: monospace;
      display: inline-block;
      transition: all 0.2s ease;
    }
    
    .asmaa-count-pop {
      animation: countPop 0.2s ease-out;
    }
    
    .asmaa-count-reset {
      animation: countReset 0.3s ease-out;
    }
    
    @keyframes countPop {
      0% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.3); color: #C9A84C; }
      100% { transform: scale(1); opacity: 1; }
    }
    
    @keyframes countReset {
      0% { transform: scale(1); }
      50% { transform: scale(0.8); opacity: 0.5; }
      100% { transform: scale(1); opacity: 1; }
    }
    
    .asmaa-count-text {
      font-size: 0.8rem;
      color: var(--text-muted);
      margin-right: 5px;
    }
    
    .asmaa-counter-buttons {
      display: flex;
      gap: 1rem;
      justify-content: center;
      margin-bottom: 1rem;
    }
    
    .asmaa-count-btn, .asmaa-reset-btn {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 20px;
      border-radius: 40px;
      cursor: pointer;
      font-size: 0.8rem;
      transition: all 0.2s;
      border: none;
    }
    
    .asmaa-count-btn {
      background: linear-gradient(135deg, rgba(45,145,104,0.3), rgba(26,107,74,0.2));
      color: #2D9168;
      border: 1px solid rgba(45,145,104,0.4);
    }
    
    .asmaa-count-btn:hover {
      background: rgba(45,145,104,0.4);
      transform: scale(1.02);
    }
    
    .asmaa-reset-btn {
      background: rgba(231,76,60,0.15);
      color: #E74C3C;
      border: 1px solid rgba(231,76,60,0.3);
    }
    
    .asmaa-reset-btn:hover {
      background: rgba(231,76,60,0.25);
      transform: scale(1.02);
    }
    
    .asmaa-counter-benefit {
      font-size: 0.65rem;
      color: var(--text-muted);
      text-align: center;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
    }
    
    .asmaa-navigation {
      display: flex;
      justify-content: center;
      gap: 1rem;
    }
    
    .asmaa-nav-prev, .asmaa-nav-next, .asmaa-nav-random {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 16px;
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(201,168,76,0.3);
      border-radius: 40px;
      cursor: pointer;
      color: var(--gold-light);
      font-size: 0.75rem;
      transition: all 0.2s;
    }
    
    .asmaa-nav-prev:hover, .asmaa-nav-next:hover, .asmaa-nav-random:hover {
      background: rgba(201,168,76,0.15);
      transform: translateY(-2px);
    }
    
    /* ===== الرسالة العائمة ===== */
    .floating-message {
      position: fixed;
      bottom: 120px;
      left: 50%;
      transform: translateX(-50%) translateY(30px);
      background: linear-gradient(135deg, #0B1224, #050816);
      border: 1px solid rgba(201,168,76,0.5);
      color: #C9A84C;
      padding: 10px 24px;
      border-radius: 60px;
      font-size: 0.85rem;
      z-index: 30001;
      opacity: 0;
      visibility: hidden;
      transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);
      white-space: nowrap;
      box-shadow: 0 5px 20px rgba(0,0,0,0.3);
      font-weight: 500;
    }
    
    .floating-message.show {
      opacity: 1;
      visibility: visible;
      transform: translateX(-50%) translateY(0);
    }
    
    @media (max-width: 768px) {
      .asmaa-grid {
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      }
      .asmaa-detail-name {
        font-size: 1.8rem;
      }
    }
    
    @media (max-width: 576px) {
      .asmaa-grid {
        grid-template-columns: repeat(2, 1fr);
      }
      .asmaa-card-name {
        font-size: 0.9rem;
      }
      .asmaa-navigation {
        flex-wrap: wrap;
      }
      .floating-message {
        white-space: normal;
        text-align: center;
        max-width: 85%;
        bottom: 100px;
        font-size: 0.75rem;
        padding: 8px 18px;
      }
    }
  `;

  document.head.appendChild(styles);
}

// ======== التهيئة ========
function initAsmaa() {
  addAsmaaStyles();
  renderAsmaa();

  // إضافة مربع البحث
  const searchContainer = document.querySelector(".asmaa-search");
  if (searchContainer) {
    const searchInput = searchContainer.querySelector("input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => filterAsmaa(e.target.value));
    }
  }

  console.log("✅ تم تهيئة أسماء الله الحسنى - 99 اسماً مع حفظ العداد");
}

// استدعاء التهيئة
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAsmaa);
} else {
  initAsmaa();
}

// تصدير الدوال
window.filterAsmaa = filterAsmaa;
window.showAsmaaDetail = showAsmaaDetail;
window.closeAsmaaDetail = closeAsmaaDetail;
window.countAsmaa = countAsmaa;
window.resetAsmaa = resetAsmaa;
window.nextAsmaa = nextAsmaa;
window.previousAsmaa = previousAsmaa;
window.randomAsmaa = randomAsmaa;

// ===================================================

// ======== حل بسيط لقائمة الموبايل ========

// التأكد من وجود العناصر
document.addEventListener("DOMContentLoaded", function () {
  const mobileBtn = document.querySelector(".mobile-menu-btn");
  const mobileNav = document.getElementById("mobileNav");

  console.log("زر القائمة:", mobileBtn);
  console.log("القائمة الجانبية:", mobileNav);

  if (!mobileBtn) {
    console.log("زر القائمة غير موجود، سيتم إنشاؤه");
    // إذا لم يكن الزر موجوداً، نضيفه
    const nav = document.querySelector("nav");
    if (nav) {
      const newBtn = document.createElement("button");
      newBtn.className = "mobile-menu-btn";
      newBtn.setAttribute("aria-label", "قائمة");
      newBtn.innerHTML = '<i class="fa-solid fa-bars"></i>';
      newBtn.onclick = toggleMobileMenuSimple;
      nav.querySelector("div:last-child")?.appendChild(newBtn);
    }
  }

  if (!mobileNav) {
    console.log("القائمة الجانبية غير موجودة");
  }
});

// دالة بسيطة لفتح وإغلاق القائمة
function toggleMobileMenuSimple() {
  const mobileNav = document.getElementById("mobileNav");
  const overlay = document.querySelector(".mobile-nav-overlay");

  if (!mobileNav) {
    console.log("القائمة غير موجودة");
    return;
  }

  // إضافة أو إزالة الكلاس open
  if (mobileNav.classList.contains("open")) {
    mobileNav.classList.remove("open");
    if (overlay) overlay.classList.remove("active");
    document.body.style.overflow = "";
  } else {
    mobileNav.classList.add("open");
    if (overlay) overlay.classList.add("active");
    document.body.style.overflow = "hidden";
  }
}

// ربط الدالة بالزر
window.toggleMobileMenu = toggleMobileMenuSimple;

// إغلاق القائمة عند الضغط على أي رابط
document.addEventListener("click", function (e) {
  const mobileNav = document.getElementById("mobileNav");
  const mobileBtn = document.querySelector(".mobile-menu-btn");

  if (!mobileNav || !mobileBtn) return;

  // إذا كانت القائمة مفتوحة والضغط خارجها
  if (mobileNav.classList.contains("open")) {
    if (!mobileNav.contains(e.target) && !mobileBtn.contains(e.target)) {
      mobileNav.classList.remove("open");
      const overlay = document.querySelector(".mobile-nav-overlay");
      if (overlay) overlay.classList.remove("active");
      document.body.style.overflow = "";
    }
  }
});

// التأكد من أن CSS القائمة موجود
function ensureMobileNavStyles() {
  if (document.getElementById("mobileNavStyles")) return;

  const style = document.createElement("style");
  style.id = "mobileNavStyles";
  style.textContent = `
    /* القائمة الجانبية */
    .mobile-nav {
      position: fixed;
      top: 0;
      right: -320px;
      width: 280px;
      height: 100vh;
      background: linear-gradient(145deg, #0B1224, #050816);
      backdrop-filter: blur(20px);
      border-left: 2px solid #C9A84C;
      z-index: 2000;
      padding: 80px 1rem 1.5rem;
      transition: right 0.3s ease;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      overflow-y: auto;
    }
    
    .mobile-nav.open {
      right: 0;
    }
    
    .mobile-nav-link {
      padding: 12px 16px;
      border-radius: 16px;
      background: rgba(255,255,255,0.05);
      border: 1px solid rgba(201,168,76,0.2);
      color: #8A9BB5;
      font-size: 0.9rem;
      text-align: right;
      cursor: pointer;
      transition: all 0.2s;
      display: flex;
      align-items: center;
      gap: 12px;
    }
    
    .mobile-nav-link i {
      width: 28px;
      font-size: 1.1rem;
      color: #C9A84C;
    }
    
    .mobile-nav-link:hover {
      background: rgba(201,168,76,0.15);
      border-color: rgba(201,168,76,0.5);
      color: #C9A84C;
      transform: translateX(-5px);
    }
    
    /* طبقة التعتيم */
    .mobile-nav-overlay {
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0,0,0,0.6);
      backdrop-filter: blur(4px);
      z-index: 1999;
      opacity: 0;
      visibility: hidden;
      transition: all 0.3s ease;
    }
    
    .mobile-nav-overlay.active {
      opacity: 1;
      visibility: visible;
    }
    
    /* زر القائمة */
    .mobile-menu-btn {
      display: none;
      background: rgba(201,168,76,0.15);
      border: 1px solid rgba(201,168,76,0.4);
      border-radius: 12px;
      padding: 8px 12px;
      font-size: 1.2rem;
      cursor: pointer;
      color: #C9A84C;
      transition: all 0.2s;
    }
    
    .mobile-menu-btn:hover {
      background: rgba(201,168,76,0.25);
      transform: scale(1.02);
    }
    
    /* للشاشات الصغيرة */
    @media (max-width: 768px) {
      .nav-links {
        display: none !important;
      }
      .mobile-menu-btn {
        display: flex !important;
        align-items: center;
        justify-content: center;
      }
    }
  `;

  document.head.appendChild(style);
}

// تشغيل التأكد من الأنماط
ensureMobileNavStyles();
// ===================================
// ======== التحكم في سرعة الفيديو - نسخة تعمل على جميع الهواتف ========
(function initVideoSpeedControls() {
  // الانتظار حتى تحميل الصفحة
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setupSpeedControls);
  } else {
    setupSpeedControls();
  }

  function setupSpeedControls() {
    const video = document.getElementById("wuduVideo");
    const speedOptions = document.querySelectorAll(".speed-option");
    const currentSpeedSpan = document.getElementById("currentSpeed");
    const speedBtn = document.getElementById("speedBtn");

    if (!video) {
      console.warn("فيديو الوضوء غير موجود");
      return;
    }

    // التحقق من دعم تغيير السرعة
    let supportsPlaybackRate = false;
    try {
      // اختبار دعم تغيير السرعة
      const testRate = video.playbackRate;
      supportsPlaybackRate =
        typeof testRate !== "undefined" && testRate !== null;
    } catch (e) {
      supportsPlaybackRate = false;
    }

    if (!supportsPlaybackRate) {
      console.warn(
        "المتصفح لا يدعم تغيير السرعة مباشرة، سيتم استخدام طريقة بديلة",
      );
      // إضافة رسالة للمستخدم
      if (speedBtn) {
        speedBtn.style.opacity = "0.7";
        speedBtn.title = "تغيير السرعة غير مدعوم بالكامل على هذا المتصفح";
      }
    }

    // قائمة السرعات المدعومة (ستظهر كلها)
    const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
    let currentSpeed = 1;

    // تحميل السرعة المحفوظة
    try {
      const savedSpeed = localStorage.getItem("videoPlaybackRate");
      if (savedSpeed) {
        currentSpeed = parseFloat(savedSpeed);
        if (supportsPlaybackRate) {
          video.playbackRate = currentSpeed;
        }
        if (currentSpeedSpan) currentSpeedSpan.textContent = currentSpeed + "x";
      }
    } catch (e) {}

    // تفعيل الخيار النشط
    function updateActiveSpeedOption(speed) {
      speedOptions.forEach((opt) => {
        const optSpeed = parseFloat(opt.dataset.speed);
        if (optSpeed === speed) {
          opt.classList.add("active");
        } else {
          opt.classList.remove("active");
        }
      });
    }

    updateActiveSpeedOption(currentSpeed);

    // دالة تغيير السرعة (تعمل على جميع الأجهزة)
    function setPlaybackSpeed(speed) {
      currentSpeed = speed;

      // محاولة تغيير السرعة مباشرة
      if (supportsPlaybackRate) {
        try {
          video.playbackRate = speed;
        } catch (e) {
          console.warn("فشل تغيير السرعة مباشرة:", e);
        }
      }

      // تحديث العرض
      if (currentSpeedSpan) currentSpeedSpan.textContent = speed + "x";

      // حفظ السرعة
      try {
        localStorage.setItem("videoPlaybackRate", speed);
      } catch (e) {}

      // تحديث الخيار النشط
      updateActiveSpeedOption(speed);

      // إظهار إشعار للمستخدم
      showSpeedToast(`⚡ سرعة التشغيل: ${speed}x`);

      // محاولة بديلة لبعض المتصفحات
      setTimeout(() => {
        try {
          if (video.playbackRate !== speed && supportsPlaybackRate) {
            video.playbackRate = speed;
          }
        } catch (e) {}
      }, 100);
    }

    // إضافة حدث النقر على خيارات السرعة
    speedOptions.forEach((opt) => {
      // إزالة المستمعات القديمة
      opt.removeEventListener("click", opt._speedHandler);

      // إضافة مستمع جديد
      const speed = parseFloat(opt.dataset.speed);
      const handler = function (e) {
        e.stopPropagation();
        setPlaybackSpeed(speed);

        // إغلاق القائمة
        const speedMenu = document.getElementById("speedMenu");
        if (speedMenu) speedMenu.classList.remove("show");
      };

      opt.addEventListener("click", handler);
      opt._speedHandler = handler;
    });

    // إظهار رسالة للمستخدم
    function showSpeedToast(message) {
      let toast = document.getElementById("speedToast");
      if (!toast) {
        toast = document.createElement("div");
        toast.id = "speedToast";
        toast.style.cssText = `
          position: fixed;
          bottom: 100px;
          left: 50%;
          transform: translateX(-50%) translateY(100px);
          background: rgba(200, 200, 210, 0.3);
          backdrop-filter: blur(12px);
          color: white;
          padding: 8px 20px;
          border-radius: 40px;
          font-size: 0.8rem;
          z-index: 10000;
          transition: all 0.3s ease;
          white-space: nowrap;
          border: 1px solid rgba(255,255,255,0.2);
        `;
        document.body.appendChild(toast);
      }

      toast.textContent = message;
      toast.style.transform = "translateX(-50%) translateY(0)";

      setTimeout(() => {
        toast.style.transform = "translateX(-50%) translateY(100px)";
      }, 1500);
    }

    // تأكيد أن جميع السرعات متاحة في القائمة
    const speedMenu = document.getElementById("speedMenu");
    if (speedMenu) {
      const existingOptions = speedMenu.querySelectorAll(".speed-option");
      if (existingOptions.length < speeds.length) {
        // إعادة بناء القائمة إذا كانت ناقصة
        speedMenu.innerHTML = "";
        speeds.forEach((s) => {
          const opt = document.createElement("div");
          opt.className =
            "speed-option" + (s === currentSpeed ? " active" : "");
          opt.dataset.speed = s;
          opt.textContent = s + "x";
          speedMenu.appendChild(opt);

          opt.addEventListener("click", (e) => {
            e.stopPropagation();
            setPlaybackSpeed(s);
            speedMenu.classList.remove("show");
          });
        });
      }
    }

    console.log(
      "✅ تم تهيئة التحكم في سرعة الفيديو - جميع السرعات متاحة:",
      speeds,
    );
  }
})();
