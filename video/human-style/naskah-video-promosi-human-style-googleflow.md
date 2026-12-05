# Naskah Video Promosi — Sigap Buronan
### Versi Live-Action / Gaya Manusia (untuk Google Flow / Veo)

**Durasi:** 60 detik, dipecah jadi **8 shot** @ ±6–8 detik (sesuai batas generate sekali jalan di Google Flow)
**Format:** Vertikal 9:16, 1080×1920
**Gaya:** Live-action fotorealistik — manusia sungguhan, lokasi nyata, pencahayaan sinematik. Bukan motion graphics/ilustrasi vektor.
**Cara pakai:** Generate tiap shot satu per satu di Google Flow pakai prompt bahasa Inggris di bawah (prompt Inggris memberi hasil lebih stabil di Veo dibanding prompt Indonesia), lalu susun berurutan di editor (CapCut/Premiere/DaVinci) sesuai urutan di naskah ini, tambahkan VO + musik + teks judul di tahap akhir.

---

## Catatan Penting Sebelum Generate

1. **Konsistensi karakter/wajah antar-shot tidak dijamin otomatis** oleh Google Flow kecuali kamu memakai fitur *Ingredients to Video* / referensi gambar karakter yang sama di tiap prompt. Kalau mau karakter yang sama persis muncul di beberapa shot (mis. "petugas" di Shot 4 & 5), upload 1 foto referensi wajah/karakter yang sama dan sertakan di tiap prompt terkait, atau generate dulu 1 shot, ambil frame-nya, pakai sebagai referensi gambar untuk shot berikutnya.
2. **Tambahkan negative prompt** di tiap generate untuk menghindari artefak umum: `text, watermark, logo, subtitles, blurry, distorted face, extra fingers, low quality`.
3. **Jangan minta Flow membuat UI aplikasi/dashboard sungguhan** (Shot 4–6) — AI video generator tidak bisa mereplikasi UI produk asli secara akurat. Untuk bagian ini, dua opsi:
   - **Opsi A (disarankan):** tetap pakai cuplikan layar ASLI aplikasi (sudah ada di paket sebelumnya: `clips/dashboard.mp4`, `clips/buronan.mp4`, `clips/cctv.mp4`, `clips/deteksi.mp4`) sebagai insert/cutaway di antara shot manusia, dikomposit di laptop/monitor yang muncul di video Flow pakai editor (green screen/tracking sederhana atau sekadar cut langsung ke screen-recording).
   - **Opsi B:** pakai Flow hanya untuk shot manusia + lingkungan (petugas di depan monitor kosong/generic), lalu di tahap editing tempelkan screen-recording asli ke layar monitor tersebut.
4. **Teks judul/CTA/logo** (seperti "SIGAP BURONAN", tombol "Unduh Sekarang") ditambahkan belakangan di editor sebagai overlay teks — jangan minta Flow menulis teks di dalam video karena hasil tipografi AI video generator biasanya berantakan/typo.
5. **Durasi:** kalau Flow kamu hanya bisa generate 8 detik per klip, 8 shot × ~7.5s rata-rata = pas 60 detik setelah di-trim sedikit tiap potongan di editor untuk transisi.

---

## SHOT 1 — Hook: Buronan Kabur di Malam Hari (0:00–0:07)

**Narasi (VO):**
> "Setiap hari, buronan berkeliaran bebas — tepat di depan mata kita."

**Deskripsi Visual (Indonesia):**
Gang sempit perkotaan di malam hari, lampu jalan redup berkedip. Seorang pria memakai jaket hoodie gelap berjalan cepat lalu menengok ke belakang dengan gelisah sebelum menghilang ke persimpangan gang. Kamera handheld sedikit goyang mengikuti dari belakang, mood tegang/thriller.

**Prompt Google Flow (English):**
```
Cinematic thriller shot, vertical 9:16. A man in a dark hoodie walks quickly through a narrow, dimly lit urban alley at night, wet pavement reflecting flickering streetlights. He glances nervously over his shoulder before disappearing around a corner. Handheld tracking camera follows from behind at a low angle, slight camera shake, shallow depth of field, moody blue-and-orange cinematic lighting, tense atmosphere, photorealistic, 35mm film grain.

Negative prompt: text, watermark, subtitles, logo, blurry face, distorted hands, low quality, extra limbs
```

**Gerak Kamera:** Handheld tracking shot dari belakang, mengikuti subjek berjalan menjauh, sedikit low-angle untuk kesan mencekam.

**Musik/SFX:** Synth tegang ringan, langkah kaki di aspal basah, sirine sangat jauh dan samar.

---

## SHOT 2 — Masalah: Petugas Kewalahan dengan Cara Lama (0:07–0:14)

**Narasi (VO):**
> "Cara lama terlalu lambat — laporan terlambat, peluang menutup kasus menghilang."

**Deskripsi Visual (Indonesia):**
Ruang kerja kepolisian sederhana, malam hari. Seorang petugas (pria/wanita paruh baya berseragam) duduk di meja dikelilingi tumpukan berkas kertas dan papan foto buronan manual (pinboard dengan foto & benang merah). Ia mengusap wajah, lelah, melirik jam dinding yang menunjukkan larut malam.

**Prompt Google Flow (English):**
```
Cinematic medium shot, vertical 9:16. A tired police officer in uniform sits at a cluttered desk at night, surrounded by stacks of paper case files and a corkboard with photos connected by red string pins. He rubs his face in frustration and glances up at a wall clock showing late hours. Warm desk lamp lighting contrasted with cool blue ambient light, photorealistic, shallow depth of field, slow subtle camera push-in, documentary realism.

Negative prompt: text, watermark, subtitles, logo, blurry face, distorted hands, low quality, extra limbs, cartoon
```

**Gerak Kamera:** Slow push-in (dolly in perlahan) mendekati wajah petugas untuk menekankan kelelahan/frustrasi.

**Musik/SFX:** Musik tetap tegang, suara detik jam dinding, kertas berdesir.

---

## SHOT 3 — Transisi ke Solusi: Notifikasi di Ponsel (0:14–0:19)

**Narasi (VO):**
> "Sekarang, ada Sigap Buronan — sistem deteksi wajah berbasis AI yang bekerja 24 jam."

**Deskripsi Visual (Indonesia):**
Close-up tangan memegang smartphone, layar menyala menampilkan notifikasi masuk (layar bisa dibiarkan generic/blur di video AI — teks notifikasi asli ditambahkan belakangan di editor). Cahaya layar menerangi wajah petugas yang tadi di Shot 2, kini menunduk melihat ponsel dengan ekspresi mulai tertarik/berharap.

**Prompt Google Flow (English):**
```
Cinematic close-up shot, vertical 9:16. A police officer's hands hold a smartphone, the screen glowing softly and illuminating his face from below in a dark office. He looks down at the phone with a growing expression of interest and hope, replacing his earlier tired expression. Smooth slow camera tilt from the phone screen up to his face. Soft blue screen light, photorealistic, cinematic color grade.

Negative prompt: text, watermark, subtitles, logo, UI elements, app interface, blurry face, low quality
```

**Gerak Kamera:** Tilt lambat dari layar ponsel naik ke wajah petugas.

**Musik/SFX:** Synth pulse naik, satu "ping" notifikasi tegas. Transisi mood dari tegang ke optimis.

---

## SHOT 4 — Demo: Petugas Memantau Dashboard (0:19–0:27)

**Narasi (VO):**
> "Semua aktivitas terpantau dalam satu dashboard — deteksi, laporan, sampai eskalasi."

**Deskripsi Visual (Indonesia):**
Ruang kerja modern di siang/sore hari, pencahayaan terang dan rapi (kontras dengan Shot 2 yang berantakan — menandakan "sistem baru"). Petugas yang sama duduk tegak percaya diri di depan laptop/monitor besar, wajah diterangi cahaya layar biru, sesekali mengetuk layar sambil tersenyum tipis puas. **Layar monitor dibiarkan kosong/generic terang di video Flow** — cuplikan dashboard asli ditempelkan di tahap editing (lihat Catatan Penting poin 3).

**Prompt Google Flow (English):**
```
Cinematic medium shot, vertical 9:16. A confident police officer sits upright at a clean modern desk in a bright office, looking intently at a large blank glowing monitor screen, face lit by soft blue screen light. He taps the screen with a satisfied, focused expression. Clean modern office environment, natural daylight mixed with screen glow, photorealistic, steady camera, slight slow push-in, professional corporate tone.

Negative prompt: text, watermark, subtitles, logo, visible UI on screen, app interface, blurry face, low quality
```

**Gerak Kamera:** Steady, slow push-in halus ke arah petugas & layar.

**Musik/SFX:** Whoosh masuk, musik mulai optimis/korporat. Chime notifikasi halus.

---

## SHOT 5 — Demo: Match Terdeteksi (0:27–0:34)

**Narasi (VO):**
> "Begitu wajah buronan terekam, sistem langsung mencocokkan dengan database — lengkap dengan notifikasi otomatis."

**Deskripsi Visual (Indonesia):**
Close-up ekspresi petugas yang sama, matanya membesar sedikit kaget-senang melihat sesuatu di layar (reaksi "match ditemukan"), lalu ia bergegas meraih radio komunikasi/telepon di meja. Energi mulai naik dibanding shot sebelumnya.

**Prompt Google Flow (English):**
```
Cinematic close-up shot, vertical 9:16. The same police officer's face lights up with alert surprise as he looks at his monitor screen, eyes widening with recognition. He quickly reaches for a radio handset on his desk. Fast but smooth camera motion, dynamic energy, bright modern office lighting, photorealistic, shallow depth of field.

Negative prompt: text, watermark, subtitles, logo, visible UI on screen, blurry face, low quality, distorted hands
```

**Gerak Kamera:** Whip-pan halus atau quick push-in mengikuti momen "aha", energik.

**Musik/SFX:** Notification chime tegas ("match"), tempo musik naik.

---

## SHOT 6 — Demo: Ruang Kontrol CCTV (0:34–0:42)

**Narasi (VO):**
> "Terhubung langsung ke CCTV yang sudah ada, tanpa perangkat tambahan. AI mendeteksi wajah secara otomatis, dan setiap riwayat tersimpan rapi."

**Deskripsi Visual (Indonesia):**
Ruang kontrol CCTV kecil dengan beberapa layar monitor di dinding (layar dibiarkan generic/menyala terang — konten asli ditempel belakangan). Petugas berbeda (operator CCTV) duduk mengawasi, kamera bergerak pan pelan menyusuri deretan monitor lalu berhenti di wajah operator yang tenang dan waspada.

**Prompt Google Flow (English):**
```
Cinematic wide shot, vertical 9:16. A small CCTV control room with a wall of glowing monitor screens, a calm and alert security operator sitting at the console watching them. Camera slowly pans across the wall of screens before settling on the operator's focused face. Cool blue ambient lighting from the screens, photorealistic, smooth slow pan, professional security control room atmosphere.

Negative prompt: text, watermark, subtitles, logo, visible footage on screens, UI elements, blurry face, low quality
```

**Gerak Kamera:** Slow pan menyusuri deretan layar, berhenti di wajah operator.

**Musik/SFX:** Tempo musik terus naik, subtle camera-shutter tick.

---

## SHOT 7 — Demo: Warga Melapor Lewat Ponsel (0:42–0:50)

**Narasi (VO):**
> "Warga pun bisa melapor temuan langsung dari ponsel — kapan saja, di mana saja."

**Deskripsi Visual (Indonesia):**
Lokasi outdoor siang hari (trotoar/taman kota), seorang warga biasa (bukan petugas — pakaian kasual) berhenti berjalan, mengangkat ponselnya, mengetik sesuatu dengan ekspresi serius-peduli, lalu mengangguk puas setelah menekan tombol (seolah berhasil mengirim laporan). **Layar ponsel dibiarkan generic** — UI aplikasi asli ditempel belakangan.

**Prompt Google Flow (English):**
```
Cinematic medium shot, vertical 9:16. A casually dressed young woman stands on a city sidewalk in daylight, holding up her smartphone with a focused, concerned expression as she types. She taps the screen once more and nods with quiet satisfaction. Natural outdoor daylight, soft bokeh city background, photorealistic, steady handheld camera with slight natural movement, warm approachable tone.

Negative prompt: text, watermark, subtitles, logo, visible app UI on phone screen, blurry face, low quality
```

**Gerak Kamera:** Handheld natural, framing medium shot, sedikit gerak organik (bukan tripod kaku).

**Musik/SFX:** UI tap sound lembut, musik tetap di nada hangat/positif.

---

## SHOT 8 — Dampak & CTA: Lingkungan yang Lebih Aman (0:50–1:00)

**Narasi (VO):**
> "Dengan teknologi yang tepat, rasa aman kembali ke masyarakat. Sigap Buronan — bersama mencari, bersama menjaga keamanan. Unduh sekarang."

**Deskripsi Visual (Indonesia):**
Shot penutup yang hangat: suasana lingkungan perumahan/jalan kota di sore hari (golden hour), warga beraktivitas normal dengan tenang — anak-anak bermain, orang-orang berjalan santai — menyiratkan rasa aman. Bisa diakhiri dengan petugas (dari Shot 2/4/5) dan warga (dari Shot 7) saling berpapasan/mengangguk ramah di jalan, lalu kamera naik perlahan ke langit sore sebagai penutup (ruang kosong untuk logo & tombol CTA ditempel di editor).

**Prompt Google Flow (English):**
```
Cinematic wide shot, vertical 9:16. A peaceful neighborhood street at golden hour, warm sunset light, children playing safely in the background, people walking calmly. A police officer and a young woman passing each other give a friendly nod. Camera slowly tilts upward from the street level to the warm orange sky. Photorealistic, warm golden hour color grade, slow graceful camera movement, uplifting emotional tone.

Negative prompt: text, watermark, subtitles, logo, blurry faces, distorted hands, low quality
```

**Gerak Kamera:** Slow tilt-up dari level jalan menuju langit, gerakan lembut dan anggun sebagai penutup emosional.

**Musik/SFX:** Musik mencapai puncak emosional positif lalu resolve, fade out di detik terakhir.

**Catatan editing khusus shot ini:** sisakan 2–3 detik terakhir dengan langit/area kosong untuk overlay logo "SIGAP BURONAN" + tombol "Unduh Sekarang" (dibuat terpisah sebagai teks/motion graphics ringan, bukan dari Flow).

---

## Ringkasan Urutan & Durasi

| Shot | Adegan | Durasi | Lokasi/Subjek |
|---|---|---|---|
| 1 | Hook — buronan kabur | 0:00–0:07 | Gang kota, malam |
| 2 | Masalah — petugas kewalahan | 0:07–0:14 | Kantor polisi lama, malam |
| 3 | Transisi — notifikasi ponsel | 0:14–0:19 | Close-up ponsel & wajah petugas |
| 4 | Demo dashboard | 0:19–0:27 | Kantor modern, siang |
| 5 | Demo match terdeteksi | 0:27–0:34 | Close-up petugas, kantor modern |
| 6 | Demo CCTV | 0:34–0:42 | Ruang kontrol CCTV |
| 7 | Demo mobile warga | 0:42–0:50 | Trotoar kota, siang |
| 8 | Dampak & CTA | 0:50–1:00 | Lingkungan perumahan, golden hour |

## Langkah Produksi Setelah Naskah Ini

1. Generate Shot 1–8 satu per satu di Google Flow pakai prompt Inggris di atas (simpan tiap hasil dengan nama `shot1.mp4` ... `shot8.mp4`).
2. Import semua shot ke editor (CapCut/Premiere/DaVinci Resolve), susun sesuai urutan tabel.
3. Untuk Shot 4, 5, 6, 7: tempelkan cuplikan layar ASLI aplikasi (`clips/dashboard.mp4`, `clips/buronan.mp4`, `clips/cctv.mp4`, `clips/deteksi.mp4`, atau rekaman mobile) ke area monitor/ponsel kosong lewat crop/track sederhana, atau cut-away langsung ke screen-recording selama 1–2 detik di tengah shot.
4. Tambahkan VO sesuai naskah tiap shot (rekam atau text-to-speech), musik latar sesuai mood yang disebutkan, dan overlay teks judul/CTA di Shot 8.
5. Render akhir vertikal 1080×1920, format MP4.
