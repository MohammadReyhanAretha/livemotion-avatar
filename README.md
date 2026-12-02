# LiveMotion Avatar — Real-Time 3D VTuber Face & Emotion Studio

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Netlify-00C7B7?style=for-the-badge&logo=netlify&logoColor=white)](https://livemotion-avatar.netlify.app)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-FaceLandmarker-0097A7?style=for-the-badge&logo=google&logoColor=white)](https://developers.google.com/mediapipe)

Aplikasi studio **VTuber 3D real-time berbasis browser (100% client-side)** yang melacak pose kepala, lirikan mata, kedipan, *lip-sync*, dan **5 emosi wajah** langsung dari webcam menggunakan **MediaPipe Face Landmarker**, **Three.js**, dan **`@pixiv/three-vrm`**.

🔗 **Coba Live Demo:** https://livemotion-avatar.netlify.app

---

## Fitur Utama

- **Real-Time Face Tracking & 5-Emotion Classifier**
  - Melacak rotasi kepala (`pitch`, `yaw`, `roll`), kedipan mata independen kiri/kanan, lirikan bola mata (*Eye LookAt*), dan *lip-sync* 52 ARKit blendshapes.
  - Klasifikasi otomatis 5 ekspresi (**Neutral, Happy, Sad, Angry, Scary**) dengan tombol **Kalibrasi Wajah Netral** personal agar deteksi akurat di berbagai kondisi pencahayaan & bentuk wajah.
  - **One Euro Filter + Quaternion Slerp + Velocity Damping** untuk gerakan halus bebas *jitter* dengan slider *Smoothing* real-time.
- **Dukungan Custom `.vrm` (VRM 0.x & VRM 1.0)**
  - Dilengkapi karakter bawaan **Areth (VRoid 3D + Seragam)** dengan **Visor Emas lepas/pasang** serta fisika rambut *SpringBones*.
  - Pengunjung dapat langsung mengunggah atau *drag & drop* file `.vrm` pribadi mereka (buatan VRoid Studio, Blender, dll.) — tersimpan otomatis secara lokal di **IndexedDB** browser.
- **Siap untuk Streaming & OBS**
  - Preset framing kamera otomatis (**Close-up**, **Upper Body**, **Wide**) yang menyesuaikan tinggi asli tiap model `.vrm`.
  - Pilihan latar studio (**Blueprint**, **Violet**, **Light**) dan **Green OBS** (*Chroma Key* bersih tanpa lantai/grid).
  - Mode **Cermin (Mirror)**, monitor webcam PiP dengan overlay titik wajah, serta kontrol cepat preview 5 emosi.
- **100% Client-Side & Privacy-First**
  - Seluruh inferensi MediaPipe dan rendering 3D berjalan lokal di perangkat pengguna. Video webcam dan file `.vrm` tidak pernah dikirim ke server mana pun.

---

## Panduan Ekspresi Webcam (Mode Auto)

| Emosi | Ekspresi Wajah di Webcam |
| :--- | :--- |
| **😐 Neutral** | Wajah rileks biasa |
| **😄 Happy** | Tersenyum lebar |
| **😢 Sad** | Mata menyipit / ditahan setengah terpejam, atau cemberut |
| **😠 Angry** | Alis mengkerut tajam ke bawah |
| **😱 Scary** | Mulut terbuka lebar + mata melebar / alis naik |

> **Tip:** Jika deteksi emosi terasa kurang pas, rilekskan wajah lalu klik **🎯 Kalibrasi Wajah Netral**.

---

## Tech Stack

- **Frontend & Build:** TypeScript, Vite 6
- **3D Rendering & VRM:** Three.js, `@pixiv/three-vrm` (VRM 0.x & 1.0, SpringBones, MToon, ExpressionManager, LookAt)
- **Computer Vision / AI:** `@mediapipe/tasks-vision` (`FaceLandmarker` GPU/CPU fallback)
- **Signal Processing:** Custom One Euro Filter, Smooth Dead-Zone, Velocity-Adaptive Quaternion Slerp
- **Storage & Deployment:** IndexedDB (local `.vrm` persistence), Netlify CDN (HTTPS + `Permissions-Policy`)

---

## Struktur Proyek

```text
src/
├── main.ts                      # Entry point, UI controls, drag & drop .vrm, animation loop
├── avatar/
│   ├── AvatarInterface.ts       # Shared avatar interface & Quaternion Slerp / Position smoothers
│   ├── VrmAvatar.ts             # VRM 0.x/1.0 rig driver, expressions, lookAt, emotion VFX sprites
│   └── CommanderCustomizer.ts   # Procedural 3D uniform, cape, & detachable gold visor for Areth
├── mocap/
│   ├── MediaPipeTracker.ts      # Webcam stream, MediaPipe FaceLandmarker lifecycle & face overlay
│   ├── MocapSolver.ts           # Head pose matrix solver, 5-emotion classifier, neutral calibration
│   └── OneEuroFilter.ts         # One Euro Filter, smooth dead-zone & velocity-damped scalar
├── scene/
│   └── StudioScene.ts           # Three.js studio lighting, camera presets & OBS Chroma Key
├── utils/
│   └── vrmStorage.ts            # IndexedDB persistence for user-uploaded .vrm models
└── types/
    └── mocap.ts                 # Strict TypeScript interfaces for mocap frames & configs
```

---

## Menjalankan Secara Lokal

```bash
# 1. Install dependencies
npm install

# 2. Jalankan development server
npm run dev

# 3. Build produksi (output di folder dist/)
npm run build
```

---

## Deploy

Proyek ini sudah dilengkapi konfigurasi siap pakai untuk **Netlify** (`netlify.toml`, `public/_headers`) maupun **Vercel** (`vercel.json`):
- **Build command:** `npm run build`
- **Publish / Output directory:** `dist`
- **Catatan:** Akses webcam browser membutuhkan **HTTPS** (otomatis aktif di Netlify/Vercel atau `localhost`).
