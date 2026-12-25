# Shakil Pay Connect

Android companion app for pairing one store at a time and forwarding only recognized bKash, Nagad, or Rocket transaction SMS to that store's payment webhook.

## Pair Secrate

1. Sign in to Secrate as the owner and open **Purchase → Payment Gateways**.
2. In **Shakil Pay Connect · Android app**, generate the one-time QR. It expires in two minutes.
3. Install and open the APK, scan the QR, and confirm the displayed `secrate.shop` host.
4. Grant SMS receive permission and turn on payment SMS sync.

The QR is single-use. The returned app token is encrypted at rest with Android Keystore. The Secrate owner can revoke a paired app from Payment Gateways. Pairing does not require a separate Secrate login in the app.

The app filters for a bKash/Nagad/Rocket brand, transaction ID, and amount before forwarding. Offline work is queued by WorkManager. The server still decides whether an SMS matches a Secrate order; the app never marks an order paid by itself.

While SMS sync is enabled and Android SMS permission is granted, the app sends a small authenticated heartbeat at most every 15 minutes. Payment Gateways shows the last check-in, sync/permission state, and last received payment SMS. The admin's **Test connection** button refreshes that server-side status; it cannot wake or directly ping a phone that is offline.

For timely background delivery, open the app once after install, enable SMS sync, and allow unrestricted battery use when Android asks. A normal swipe-away does not unregister the SMS broadcast receiver; a user force-stop, revoked SMS permission, powered-off phone, or manufacturer-specific task killer can still stop background work. WorkManager may defer heartbeats while Android is in deep idle.

## Build

Open this directory in Android Studio, or run `gradlew.bat assembleDebug`. The debug APK is at `app/build/outputs/apk/debug/app-debug.apk`.

## App updates

Shakil Pay checks `web/dist/ShakilPay-update.json` at startup and about every five minutes while open. **Settings → Check for updates** also checks immediately. The app downloads only an HTTPS APK from this repository, checks its SHA-256 against the manifest, and then opens Android's installer. Android still requires the user to confirm installation; the app cannot silently install itself.

To publish an update, raise `versionCode` and `versionName` in `app/build.gradle`, build the APK, then run `node publish_update.cjs` from this folder. Commit and push both generated `web/public` and `web/dist` APK/manifest files. Keep the APK signing certificate the same between releases so Android accepts the update over the installed app. The existing pre-updater 2.0.0 app needs a one-time manual install of 2.0.1; later releases can use the in-app updater.

The current debug build is signed with the machine's Android debug certificate, so future updates must use that same certificate unless the project is migrated to a stable release key. The current app pairs one website at a time; safe shared-number routing across multiple isolated sites needs a central tenant-aware payment broker before enabling it.
