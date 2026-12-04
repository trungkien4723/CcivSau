# Building CcivSau apps

The browser app is also packaged as a local Android app and a Windows desktop installer. Both packages load the built files from `dist/` and do not depend on the Cloudflare site at runtime.

## Android APK

Requirements: Node.js 20, JDK 21, and Android SDK command-line tools.

```sh
npm ci
npm install --no-save --package-lock=false @capacitor/core@7 @capacitor/cli@7 @capacitor/android@7
npx cap add android
npm run build:apk
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. This debug APK is suitable for local installation. A public APK that can receive seamless upgrades must be signed with a persistent project-owned Android signing key.

## Windows packages

Build the Windows installer on Windows with Node.js 20:

```powershell
npm ci
npm install --no-save --package-lock=false electron@37 electron-builder@26
npm run build:exe
```

The NSIS installer and a portable ZIP are written to `artifacts/desktop/`. Extract the ZIP anywhere and run `CcivSau.exe`; it does not install the game. Both packages can be run without administrator permissions. Code signing can be added with a Windows Authenticode certificate.

The GitHub Actions workflow builds both Windows packages and the Android APK, then stores them as workflow artifacts. The web app remains available through the existing Cloudflare Pages deployment.
